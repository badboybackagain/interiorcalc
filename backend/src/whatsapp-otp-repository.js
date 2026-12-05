import { database, query, transaction } from "./db.js";
import { databaseConfigured } from "./config.js";
import { httpError } from "./repository.js";

const table = 'interior_calculator."WhatsAppOtpSession"';
const limits = 'interior_calculator."WhatsAppOtpRateLimit"';

export function whatsappOtpRepository(cfg, getDb = database) {
  async function withStorage(run) {
    if (!databaseConfigured(cfg.databaseUrl)) throw httpError(503, "Verification storage is unavailable");
    try { return await run(getDb()); }
    catch (error) {
      if (["42P01", "42501"].includes(error.code)) throw httpError(503, "WhatsApp verification setup is unavailable");
      throw error;
    }
  }
  const read = (sql, values) => withStorage(db => query(db, sql, values));
  const change = work => withStorage(db => transaction(db, work));
  return Object.freeze({
    async reserve(entry) {
      return change(async tx => {
        await tx.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", ["interior-otp:" + entry.idempotencyKey]);
        const { rows: [existing] } = await tx.query(`SELECT id,"providerReference",status,to_jsonb("expiresAt") AS "expiresAt",to_jsonb("nextResendAt") AS "nextResendAt",attempts,resends,
          "sessionHash","requestHash","phoneHash","createdAt" > now()-interval '15 minutes' AS recent
          FROM ${table} WHERE "idempotencyKey"=$1 FOR UPDATE`, [entry.idempotencyKey]);
        if (existing) {
          if (existing.sessionHash !== entry.sessionHash || existing.requestHash !== entry.requestHash || existing.phoneHash !== entry.phoneHash) {
            throw httpError(409, "Verification details changed; request a new code");
          }
          if (existing.status === "starting" && !existing.recent) throw httpError(410, "Request a new verification code");
          return { ...existing, created: false };
        }
        const checks = [];
        if (cfg.localApi !== true || cfg.otpStartRateLimitEnabled !== false) {
          for (const [kind, hash, max] of [["ip", entry.ipHash, 10], ["phone", entry.phoneHash, 5]]) {
            const { rows: [rate] } = await tx.query(`INSERT INTO ${limits} AS current (kind,"keyHash","windowStartedAt",attempts)
              VALUES ($1,$2,now(),1) ON CONFLICT (kind,"keyHash") DO UPDATE SET
              attempts=CASE WHEN current."windowStartedAt" <= now()-interval '1 hour' THEN 1 ELSE current.attempts+1 END,
              "windowStartedAt"=CASE WHEN current."windowStartedAt" <= now()-interval '1 hour' THEN now() ELSE current."windowStartedAt" END
              RETURNING attempts`, [kind, hash]);
            checks.push(rate.attempts > max);
          }
        }
        if (checks.some(Boolean)) return { rateLimited: true };
        const { rows: [row] } = await tx.query(`INSERT INTO ${table}
          (id,"idempotencyKey","sessionHash","phoneHash","requestHash",status)
          VALUES ($1,$2,$3,$4,$5,'starting') RETURNING id,status,attempts,resends`,
          [entry.id, entry.idempotencyKey, entry.sessionHash, entry.phoneHash, entry.requestHash]);
        return { ...row, created: true };
      }).then(result => {
        if (result.rateLimited) throw httpError(429, "Verification limit reached for this phone or network. Wait up to one hour before retrying.");
        return result;
      });
    },
    async setStarted(id, reference, expiresAt, nextResendAt) {
      const { rows: [row] } = await read(`UPDATE ${table} SET "providerReference"=$2,status='pending',"expiresAt"=$3,"nextResendAt"=$4
        WHERE id=$1 AND status='starting' RETURNING id,status,to_jsonb("expiresAt") AS "expiresAt",to_jsonb("nextResendAt") AS "nextResendAt",attempts,resends`, [id, reference, expiresAt, nextResendAt]);
      if (!row) {
        const { rows: [current] } = await read(`SELECT id,status,to_jsonb("expiresAt") AS "expiresAt",to_jsonb("nextResendAt") AS "nextResendAt",attempts,resends FROM ${table}
          WHERE id=$1 AND "providerReference"=$2 AND status NOT IN ('starting','canceled')`, [id, reference]);
        if (current) return current;
        throw httpError(409, "Verification session is no longer available");
      }
      return row;
    },
    async byId(id, sessionHash) {
      const { rows: [row] } = await read(`SELECT id,"idempotencyKey","providerReference","sessionHash","phoneHash","requestHash",status,
        to_jsonb("expiresAt") AS "expiresAt",to_jsonb("nextResendAt") AS "nextResendAt",attempts,resends FROM ${table} WHERE id=$1 AND "sessionHash"=$2`, [id, sessionHash]);
      if (!row) throw httpError(404, "Verification session not found");
      return row;
    },
    async reserveCheck(id) {
      const { rows: [row] } = await read(`UPDATE ${table} SET attempts=attempts+1
        WHERE id=$1 AND status='pending' AND "expiresAt">now() AND attempts<5 RETURNING attempts`, [id]);
      return row?.attempts;
    },
    async updateCheck(id, status) {
      const { rows: [row] } = await read(`UPDATE ${table} SET status=$2,
        "verifiedAt"=CASE WHEN $2='approved' THEN now() ELSE "verifiedAt" END
        WHERE id=$1 AND status='pending' AND "expiresAt">now()
        RETURNING id,status,to_jsonb("expiresAt") AS "expiresAt",to_jsonb("nextResendAt") AS "nextResendAt",attempts,resends`, [id, status]);
      if (!row) throw httpError(409, "Verification expired or reached its attempt limit");
      return row;
    },
    async syncStatus(id, status) {
      const { rows: [row] } = await read(`UPDATE ${table} SET status=$2,
        "verifiedAt"=CASE WHEN $2='approved' THEN now() ELSE "verifiedAt" END
        WHERE id=$1 AND status='pending' RETURNING id,status,to_jsonb("expiresAt") AS "expiresAt",to_jsonb("nextResendAt") AS "nextResendAt",attempts,resends`, [id, status]);
      if (row) return row;
      const { rows: [current] } = await read(`SELECT id,status,to_jsonb("expiresAt") AS "expiresAt",to_jsonb("nextResendAt") AS "nextResendAt",attempts,resends FROM ${table} WHERE id=$1`, [id]);
      return current;
    },
    async cancel(id) {
      await read(`UPDATE ${table} SET status='canceled' WHERE id=$1 AND status IN ('starting','pending','approved')`, [id]);
    },
    async assertSubmission({ idempotencyKey, requestHash, sessionHash, phoneHash }) {
      const { rows: [row] } = await read(`SELECT status,"requestHash","phoneHash",coalesce("expiresAt">now(),false) AS unexpired FROM ${table}
        WHERE "sessionHash"=$1 AND "idempotencyKey"=$2`, [sessionHash, idempotencyKey]);
      if (!row || !["approved","consumed"].includes(row.status) || row.requestHash !== requestHash || row.phoneHash !== phoneHash ||
          (row.status !== "consumed" && !row.unexpired)) throw httpError(403, "Verify this WhatsApp number before requesting the estimate");
      return true;
    },
    async updateResend(id, expiresAt, nextResendAt, priorResends) {
      const { rows: [row] } = await read(`UPDATE ${table} SET status='pending',"expiresAt"=$2,"nextResendAt"=$3,resends=resends+1
        WHERE id=$1 AND status='pending' AND resends=$4 AND resends < 3 AND "nextResendAt" <= now()
        RETURNING id,status,to_jsonb("expiresAt") AS "expiresAt",to_jsonb("nextResendAt") AS "nextResendAt",attempts,resends`, [id, expiresAt, nextResendAt, priorResends]);
      if (!row) throw httpError(429, "Please wait before requesting another code");
      return row;
    },
  });
}
