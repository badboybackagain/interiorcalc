import { randomUUID } from "node:crypto";
import { audit } from "./admin-audit.js";
import { databaseConfigured } from "./config.js";
import { database, query, transaction } from "./db.js";
import { httpError } from "./repository.js";
import { insertCustomerQuotation } from "./quotation-repository.js";

const leads = 'interior_calculator."Enquiry"';
const deliveries = 'interior_calculator."EnquiryDelivery"';
const submissionLookup = `SELECT e.id, e."requestHash", e.snapshot, d.status AS "notificationStatus"
  FROM ${leads} e JOIN ${deliveries} d ON d."enquiryId"=e.id WHERE e."idempotencyKey"=$1`;

export function enquiryRepository(cfg, getDb = database) {
  async function withStorage(run) {
    if (!databaseConfigured(cfg.databaseUrl)) throw httpError(503, "Enquiry storage is unavailable");
    try {
      return await run(getDb());
    } catch (error) {
      if (["42P01", "42501"].includes(error.code)) throw httpError(503, "Enquiry storage is unavailable");
      throw error;
    }
  }
  const read = (sql, params) => withStorage(db => query(db, sql, params));
  const change = work => withStorage(db => transaction(db, work));

  return {
    async findSubmission(key) {
      return (await read(submissionLookup, [key])).rows[0];
    },

    save(entry) {
      return change(async tx => {
        const { id, key, requestHash, contact, consentVersion, source, snapshot, notificationStatus, verification } = entry;
        let otpStatus;
        if (verification) {
          const { rows: [otp] } = await tx.query(`SELECT status,"requestHash","phoneHash" FROM interior_calculator."WhatsAppOtpSession"
            WHERE "sessionHash"=$1 AND "idempotencyKey"=$2 FOR UPDATE`, [verification.sessionHash, verification.idempotencyKey]);
          if (!otp || !["approved","consumed"].includes(otp.status) || otp.requestHash !== requestHash ||
              otp.phoneHash !== verification.phoneHash) {
            throw httpError(403, "Verify this WhatsApp number before requesting the estimate");
          }
          otpStatus = otp.status;
        }
        if (otpStatus === "consumed") {
          const { rows: [row] } = await tx.query(submissionLookup, [key]);
          if (!row || row.requestHash !== requestHash) throw httpError(409, "The verified enquiry could not be recovered");
          return { created: false, row };
        }
        const { rowCount } = await tx.query(`INSERT INTO ${leads}
          (id,"idempotencyKey","requestHash","customerName","whatsappNumber",locality,"contactConsent","consentVersion",source,demo,snapshot)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT ("idempotencyKey") DO NOTHING`,
          [id, key, requestHash, contact.name, contact.whatsappNumber, contact.locality, contact.consent, consentVersion,
            source, snapshot.result.demo, snapshot]);
        const created = rowCount === 1;
        if (created) {
          await tx.query(`INSERT INTO ${deliveries} ("enquiryId",status,"nextAttemptAt")
            VALUES ($1,$2,CASE WHEN $2='pending' THEN now() ELSE NULL END)`, [id, notificationStatus]);
          if (otpStatus === "approved") await insertCustomerQuotation(tx, {
            id, demo: snapshot.result.demo, allowLocalDemoTest: cfg.localApi && !cfg.deployment,
          });
        }
        const { rows: [row] } = await tx.query(submissionLookup, [key]);
        if (!row) throw new Error("Enquiry is missing its persisted notification record");
        if (row.requestHash !== requestHash) throw httpError(409, "This submission key has already been used for different details");
        if (verification && otpStatus === "approved") {
          await tx.query(`UPDATE interior_calculator."WhatsAppOtpSession" SET status='consumed',"consumedAt"=now()
            WHERE "sessionHash"=$1 AND "idempotencyKey"=$2 AND status='approved'`, [verification.sessionHash, verification.idempotencyKey]);
        }
        return { created, row };
      });
    },

    async list({ status, deliveryStatus, limit, offset }) {
      return (await read(`SELECT e.id,e."customerName",e.status,to_jsonb(e."createdAt") AS "createdAt",e.demo,
          e.snapshot #> '{result,requirements}' AS requirements, d.status AS "notificationStatus"
        FROM ${leads} e JOIN ${deliveries} d ON d."enquiryId"=e.id
        WHERE ($1::text IS NULL OR e.status=$1) AND ($2::text IS NULL OR d.status=$2)
        ORDER BY e."createdAt" DESC,e.id DESC LIMIT $3 OFFSET $4`, [status ?? null, deliveryStatus ?? null, limit, offset])).rows;
    },

    async detail(id) {
      const { rows: [record] } = await read(`SELECT e.id,e."customerName",e."whatsappNumber",e.locality,e."contactConsent",e."consentVersion",
          e.source,e.demo,e.status,to_jsonb(e."createdAt") AS "createdAt",e.snapshot,
          jsonb_build_object('status',d.status,'attempts',d.attempts,'nextAttemptAt',d."nextAttemptAt",
            'lastAttemptAt',d."lastAttemptAt",'acceptedAt',d."acceptedAt",
            'lastHttpStatus',d."lastHttpStatus",'lastError',d."lastError") AS notification
        FROM ${leads} e JOIN ${deliveries} d ON d."enquiryId"=e.id WHERE e.id=$1`, [id]);
      if (!record) throw httpError(404, "Enquiry not found");
      return record;
    },

    setStatus(id, status, actor) {
      return change(async tx => {
        const { rows: [record] } = await tx.query(`SELECT status FROM ${leads} WHERE id=$1 FOR UPDATE`, [id]);
        if (!record) throw httpError(404, "Enquiry not found");
        if (record.status !== status) {
          await tx.query(`UPDATE ${leads} SET status=$2 WHERE id=$1`, [id, status]);
          await audit(tx, actor, "ENQUIRY_STATUS_UPDATED", id, { previousStatus: record.status, status });
        }
        return { id, status };
      });
    },

    claimDelivery(maxAttempts) {
      return change(async tx => {
        const claimId = randomUUID();
        await tx.query(`WITH expired AS (
          SELECT "enquiryId" FROM ${deliveries} WHERE status='processing' AND
            "leaseExpiresAt"<=now() AND attempts >= $1 ORDER BY "leaseExpiresAt" LIMIT 10 FOR UPDATE SKIP LOCKED
        ) UPDATE ${deliveries} d SET status='failed',"claimId"=NULL,"leaseExpiresAt"=NULL,"lastError"='attempts_exhausted'
          FROM expired WHERE d."enquiryId"=expired."enquiryId"`, [maxAttempts]);
        const { rows: [job] } = await tx.query(`WITH due AS (
          SELECT d."enquiryId" FROM ${deliveries} d JOIN ${leads} e ON e.id=d."enquiryId" AND NOT e.demo
          JOIN interior_calculator."WhatsAppOtpSession" otp ON otp."idempotencyKey"=e."idempotencyKey"
            AND otp."requestHash"=e."requestHash" AND otp.status='consumed'
          WHERE d.attempts < $1 AND ((d.status IN ('pending','failed') AND d."nextAttemptAt" <= now())
            OR (d.status='processing' AND d."leaseExpiresAt" <= now()))
          ORDER BY coalesce(d."nextAttemptAt",d."leaseExpiresAt"),d."enquiryId"
          LIMIT 1 FOR UPDATE OF d SKIP LOCKED
        ) UPDATE ${deliveries} d SET status='processing',attempts=d.attempts+1,"claimId"=$2,
            "nextAttemptAt"=NULL,"leaseExpiresAt"=now()+interval '60 seconds',"lastAttemptAt"=now()
          FROM due JOIN ${leads} e ON e.id=due."enquiryId" WHERE d."enquiryId"=due."enquiryId"
          RETURNING e.id,e."customerName",e."whatsappNumber",e.locality,e."contactConsent",e."consentVersion",e.source,
            to_jsonb(e."createdAt") AS "createdAt",e.snapshot->'result' AS estimate,d.attempts,d."claimId"`, [maxAttempts, claimId]);
        return job;
      });
    },

    async finishDelivery(job, { accepted, nextDelaySeconds, error, httpStatus }) {
      const { rowCount } = await read(`UPDATE ${deliveries}
        SET status=CASE WHEN $3 THEN 'accepted' ELSE 'failed' END,
          "acceptedAt"=CASE WHEN $3 THEN now() ELSE NULL END,
          "nextAttemptAt"=CASE WHEN $4::integer IS NOT NULL THEN now()+make_interval(secs => $4) ELSE NULL END,
          "claimId"=NULL,"leaseExpiresAt"=NULL,"lastHttpStatus"=$5,"lastError"=$6
        WHERE "enquiryId"=$1 AND status='processing' AND "claimId"=$2`,
        [job.id, job.claimId, accepted, nextDelaySeconds ?? null, httpStatus ?? null, error ?? null]);
      return rowCount === 1;
    },
  };
}
