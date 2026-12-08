import { randomUUID } from "node:crypto";
import { audit } from "./admin-audit.js";
import { database, query, transaction } from "./db.js";
import { loadQuotationSettings } from "./quotation-settings.js";

const jobs = 'interior_calculator."CustomerQuotation"';
const leads = 'interior_calculator."Enquiry"';
const sessions = 'interior_calculator."WhatsAppOtpSession"';
const unavailable = error => error.code === "42P01";

export async function insertCustomerQuotation(tx, { id, demo, allowLocalDemoTest }) {
  const { rows: [check] } = await tx.query("SELECT to_regclass($1) IS NOT NULL AS present", [jobs]);
  if (!check.present) return;
  const branding = await loadQuotationSettings(tx.query, true);
  const localDemoAuto = demo && allowLocalDemoTest && branding.deliveryEnabled;
  await tx.query(`INSERT INTO ${jobs} ("enquiryId",reference,branding,"deliveryEnabled") VALUES ($1,$2,$3,$4)`,
    [id, `${branding.prefix}-${id}`, localDemoAuto ? { ...branding, localDemoAuto } : branding,
      Boolean(localDemoAuto || (!demo && branding.deliveryEnabled))]);
}

export function quotationRepository(getDb = database) {
  const read = (sql, params) => query(getDb(), sql, params);
  return {
    async source(id) {
      try {
        const { rows: [entry] } = await read(`SELECT q.reference,q."createdAt",q.branding,e."customerName",e."whatsappNumber",e.locality,e.snapshot
          FROM ${jobs} q JOIN ${leads} e ON e.id=q."enquiryId" WHERE q."enquiryId"=$1 AND q.pdf IS NOT NULL`, [id]);
        return entry;
      } catch (error) { if (!unavailable(error)) throw error; }
    },
    async get(id, sessionHash, admin = false, includePdf = false) {
      try {
        const { rows: [entry] } = await read(`SELECT q.reference,q.status,q."deliveryEnabled",q.pdf IS NOT NULL AS ready${includePdf ? ",q.pdf" : ""} FROM ${jobs} q
          JOIN ${leads} e ON e.id=q."enquiryId" WHERE q."enquiryId"=$1 AND ($3::boolean OR EXISTS (
            SELECT 1 FROM ${sessions} v WHERE v."idempotencyKey"=e."idempotencyKey" AND v."requestHash"=e."requestHash"
              AND v."sessionHash"=$2 AND v.status='consumed'))`, [id, sessionHash, admin]);
        return entry;
      } catch (error) { if (!unavailable(error)) throw error; }
    },
    async queueLocalTest(id, phone, actor, source = "super-admin") {
      try {
        return await transaction(getDb(), async tx => {
          const { rows: [queued] } = await tx.query(`UPDATE ${jobs} q SET "deliveryEnabled"=true,
            status='pending_upload',"nextAttemptAt"=now(),"lastError"=NULL
            FROM ${leads} e WHERE q."enquiryId"=$1 AND e.id=q."enquiryId"
              AND e.demo AND e."contactConsent" AND e."whatsappNumber"=$2 AND q.pdf IS NOT NULL
              AND q.status IN ('generated','not_configured') AND NOT q."deliveryEnabled" AND q.lease IS NULL
              AND EXISTS (SELECT 1 FROM ${sessions} v WHERE v."idempotencyKey"=e."idempotencyKey"
                AND v."requestHash"=e."requestHash" AND v.status='consumed')
            RETURNING q.status`, [id, phone]);
          if (queued) await audit(tx, actor, "LOCAL_QUOTATION_TEST_AUTHORIZED", id, { source });
          return queued;
        });
      } catch (error) { if (!unavailable(error)) throw error; }
    },
    async claim(enquiryId = null) {
      try {
        const { rows: [job] } = await read(`WITH next AS (
          SELECT "enquiryId" FROM ${jobs} WHERE "nextAttemptAt" <= now()
            AND ($2::uuid IS NULL OR "enquiryId"=$2) ORDER BY "nextAttemptAt"
          LIMIT 1 FOR UPDATE SKIP LOCKED
        ), claimed AS (
          UPDATE ${jobs} q SET lease=$1,"nextAttemptAt"=now()+interval '2 minutes'
          FROM next WHERE q."enquiryId"=next."enquiryId" RETURNING q.*
        ) SELECT c.*,e."customerName",e."whatsappNumber",e.locality,e.demo,e.snapshot
          FROM claimed c JOIN ${leads} e ON e.id=c."enquiryId"`, [randomUUID(), enquiryId]);
        return job;
      } catch (error) { if (!unavailable(error)) throw error; }
    },
    async finish(job, { status, delay = null, pdf = null, mediaPath = null, messageId = null, lastError = null }) {
      const { rowCount } = await read(`UPDATE ${jobs} SET status=$3,"nextAttemptAt"=CASE WHEN $4::int IS NULL THEN NULL ELSE now()+$4*interval '1 second' END,
        pdf=COALESCE($5,pdf),"mediaPath"=COALESCE($6,"mediaPath"),"messageId"=COALESCE($7,"messageId"),"lastError"=$8,lease=NULL
        WHERE "enquiryId"=$1 AND lease=$2`, [job.enquiryId, job.lease, status, delay, pdf, mediaPath, messageId, lastError]);
      return rowCount === 1;
    },
    async checkpoint(job, phase, binding) {
      const column = phase === "upload" ? '"uploadStartedAt"' : '"sendStartedAt"';
      const { rows: [row] } = await read(`UPDATE ${jobs} SET ${column}=COALESCE(${column},now()),"gatewayBinding"=COALESCE("gatewayBinding",$3)
        WHERE "enquiryId"=$1 AND lease=$2 AND ("gatewayBinding" IS NULL OR "gatewayBinding"=$3)
          AND (${column} IS NULL OR ${column} > now()-interval '23 hours 55 minutes') RETURNING "enquiryId"`, [job.enquiryId, job.lease, binding]);
      return Boolean(row);
    },
  };
}
