import { createHash, createHmac, randomUUID } from "node:crypto";
import { z } from "zod";
import { enquirySubmissionHash, parseEnquirySubmission } from "./enquiries.js";
import { httpError } from "./repository.js";
import { createWasmsNext } from "./wasmsnext.js";

const codeSchema = z.string().regex(/^[0-9]{4,10}$/);
const providerStatuses = new Set(["pending", "approved", "expired", "canceled", "max_attempts_reached", "failed"]);
const hash = value => createHash("sha256").update(value).digest("hex");
const phoneMask = phone => phone.slice(0, 3) + "••••••" + phone.slice(-3);
const withProviderDiagnostics = (error, status, message) => Object.assign(httpError(status, message), {
  providerCode: error.providerCode, providerFields: error.providerFields, providerScope: error.providerScope, retryAfter: error.retryAfter,
});
const remaining = value => Number.isSafeInteger(value) && value >= 0 ? value : null;
const timestamp = value => value && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : null;

export function createWhatsAppOtp({ repository, settings, encryptionKey, fetchImpl = fetch }) {
  const secret = encryptionKey ? Buffer.from(encryptionKey, /^[a-f0-9]{64}$/i.test(encryptionKey) ? "hex" : "base64") : null;
  const privateHash = value => {
    if (!secret || secret.length !== 32) throw httpError(503, "WhatsApp verification is not configured");
    return createHmac("sha256", secret).update(value).digest("hex");
  };
  async function provider() {
    const credentials = await settings.credentials();
    if (!credentials) throw httpError(503, "WhatsApp verification is not configured");
    return createWasmsNext({ baseUrl: credentials.gatewayUrl, accessToken: credentials.token, accountId: credentials.waAccountId, fetchImpl });
  }
  function verifyProviderStatus(value) {
    if (!providerStatuses.has(value)) throw httpError(502, "WhatsApp gateway returned an invalid verification status");
    return value;
  }
  function publicSession(row, phone) {
    return { verificationId: row.id, status: row.status, ...(phone ? { whatsappNumber: phoneMask(phone) } : {}),
      expiresAt: row.expiresAt, nextResendAt: row.nextResendAt };
  }
  const exclusive = (id, work) => repository.exclusive ? repository.exclusive(id, work) : work();
  return Object.freeze({
    async start({ body, idempotencyKey, sessionToken }) {
      const input = parseEnquirySubmission(body);
      const key = z.uuidv4().parse(idempotencyKey).toLowerCase();
      if (!sessionToken || typeof sessionToken !== "string") throw httpError(400, "Verification session is required");
      const requestHash = enquirySubmissionHash(input);
      const sessionHash = hash(sessionToken);
      const phoneHash = privateHash(input.contact.whatsappNumber);
      const gateway = await provider();
      const reserved = await repository.reserve({ id: randomUUID(), idempotencyKey: key, sessionHash, phoneHash, requestHash });
      if (reserved.status && reserved.status !== "starting") return publicSession(reserved, input.contact.whatsappNumber);
      return exclusive(sessionHash, async () => {
      if (repository.exclusive) {
        const current = await repository.byId(reserved.id, sessionHash);
        if (current.status !== "starting") return publicSession(current, input.contact.whatsappNumber);
      }
      let result;
      try { result = await gateway.start(input.contact.whatsappNumber, reserved.id); }
      catch (error) {
        if (error.status === 429) throw withProviderDiagnostics(error, 429, "WhatsApp verification is temporarily rate-limited. Try again later.");
        if (error.status === 401) throw withProviderDiagnostics(error, 503, "WASMSNext rejected the saved access token");
        if (error.status === 403) throw withProviderDiagnostics(error, 503, "WASMSNext OTP access is not enabled for this workspace");
        if (error.status === 402 || error.providerCode === "insufficient_credits") {
          throw withProviderDiagnostics(error, 503, "WASMSNext requires available workspace credits for OTP");
        }
        if (["channel_unavailable", "channel_not_available", "no_channel_available", "saved_sender_unavailable"].includes(error.providerCode)) {
          throw withProviderDiagnostics(error, 503, "WASMSNext has no active WhatsApp OTP channel or sender in this workspace");
        }
        if (["invalid_number", "invalid_recipient", "country_not_allowed", "recipient_address_unavailable"].includes(error.providerCode)) {
          throw withProviderDiagnostics(error, 422, "WASMSNext rejected the WhatsApp recipient");
        }
        if (error.providerCode === "validation_failed") {
          const fields = error.providerFields ?? [];
          const message = fields.includes("channels")
            ? "WASMSNext rejected the requested WhatsApp channel"
            : fields.some(field => ["to", "phone"].includes(field)) ? "WASMSNext rejected the recipient number"
              : "WASMSNext validation failed for the OTP request";
          throw withProviderDiagnostics(error, 422, message);
        }
        if (error.status === 422) throw withProviderDiagnostics(error, 422, "WASMSNext rejected the WhatsApp number or OTP channel");
        if (error.status === 503) throw withProviderDiagnostics(error, 503, "WASMSNext OTP service is temporarily unavailable");
        throw httpError(502, "Could not send a WhatsApp verification code");
      }
      const status = verifyProviderStatus(result?.status);
      if (status !== "pending" || result.mode !== "send" || result.channel !== "wa" ||
          !/^[A-Za-z0-9_-]{1,40}$/.test(result.reference ?? "") || !result.expires_at) {
        throw httpError(502, "WhatsApp gateway could not start verification");
      }
      const expiry = timestamp(result.expires_at);
      if (!expiry) throw httpError(502, "WhatsApp gateway returned an invalid expiry");
      const row = await repository.setStarted(reserved.id, result.reference, expiry, null);
      return publicSession(row, input.contact.whatsappNumber);
      });
    },
    async check({ id, code, sessionToken }) {
      const parsedCode = codeSchema.parse(code);
      const sessionHash = hash(sessionToken || "");
      const uuid = z.uuid().parse(id);
      const initial = await repository.byId(uuid, sessionHash);
      if (["approved", "consumed"].includes(initial.status)) return publicSession({ ...initial, status: "approved" });
      const gateway = await provider();
      return exclusive(uuid, async () => {
      const row = await repository.byId(uuid, sessionHash);
      if (row.status === "approved" || row.status === "consumed") return publicSession({ ...row, status: "approved" }, "");
      if (row.status !== "pending") throw httpError(409, "Verification is no longer pending");
      let result;
      try { result = await gateway.check(row.providerReference, parsedCode, privateHash(row.id + "|check|" + parsedCode)); }
      catch (error) {
        if (error.status === 410) { await repository.syncStatus(row.id, "expired"); throw httpError(410, "Verification code expired. Request a new code."); }
        if (error.status === 429) throw withProviderDiagnostics(error, 429, "WhatsApp verification is temporarily rate-limited. Try again later.");
        if (error.status === 503) throw withProviderDiagnostics(error, 503, "WASMSNext OTP service is temporarily unavailable");
        if (error.status !== 409) throw httpError(502, "Could not verify the WhatsApp code");
        result = await gateway.status(row.providerReference);
      }
      if (result?.reference !== row.providerReference) throw httpError(502, "WhatsApp gateway returned an invalid verification response");
      const status = verifyProviderStatus(result?.status);
      const next = status === "max_attempts_reached" ? "locked" : status;
      const updated = await repository.updateCheck(row.id, next);
      return { ...publicSession(updated), attemptsRemaining: remaining(result.attempts_remaining) };
      });
    },
    async resend({ id, sessionToken, idempotencyKey }) {
      const uuid = z.uuid().parse(id);
      const sessionHash = hash(sessionToken || "");
      const key = z.uuidv4().parse(idempotencyKey);
      await repository.byId(uuid, sessionHash);
      const gateway = await provider();
      return exclusive(uuid, async () => {
      const row = await repository.byId(uuid, sessionHash);
      if (row.status !== "pending") throw httpError(409, "Verification is no longer pending");
      let result;
      try { result = await gateway.resend(row.providerReference, privateHash(row.id + "|resend|" + key)); }
      catch (error) {
        if (error.status === 410) { await repository.syncStatus(row.id, "expired"); throw httpError(410, "Verification code expired. Send a new code."); }
        if ([409, 429, 503].includes(error.status)) throw error;
        throw httpError(502, "Could not resend the WhatsApp code");
      }
      const status = verifyProviderStatus(result?.status);
      if (status !== "pending" || result.reference !== row.providerReference || result.channel !== "wa" ||
          !result.expires_at || !Object.hasOwn(result, "next_resend_at")) throw httpError(502, "WhatsApp gateway could not resend verification");
      const expiry = new Date(result.expires_at);
      const next = result.next_resend_at ? new Date(result.next_resend_at) : null;
      if (!Number.isFinite(expiry.getTime()) || (next && !Number.isFinite(next.getTime()))) throw httpError(502, "WhatsApp gateway returned invalid resend timing");
      const updated = await repository.updateResend(row.id, expiry.toISOString(), next?.toISOString() ?? null);
      return { ...publicSession(updated), sendsRemaining: remaining(result.sends_remaining) };
      });
    },
    async status({ id, sessionToken }) {
      const row = await repository.byId(z.uuid().parse(id), hash(sessionToken || ""));
      if (row.status !== "pending") return publicSession(row, "");
      let result;
      try { result = await (await provider()).status(row.providerReference); }
      catch (error) {
        if ([429, 503].includes(error.status)) throw error;
        throw httpError(502, "Could not retrieve WhatsApp verification status");
      }
      if (result?.reference !== row.providerReference || result.mode !== "send") throw httpError(502, "WhatsApp gateway returned an invalid verification response");
      const status = verifyProviderStatus(result?.status);
      if (status !== "pending") return publicSession(await repository.syncStatus(row.id,
        status === "approved" ? "approved" : status === "expired" ? "expired" : status === "canceled" ? "canceled" :
          status === "max_attempts_reached" ? "locked" : "failed"), "");
      return publicSession(row, "");
    },
    async cancel({ id, sessionToken }) {
      const row = await repository.byId(z.uuid().parse(id), hash(sessionToken || ""));
      await repository.cancel(row.id);
      if (row.providerReference && row.status === "pending") {
        try { await (await provider()).cancel(row.providerReference); } catch { /* cancellation is best-effort; local state is still invalidated */ }
      }
      return { verificationId: row.id, status: "canceled" };
    },
    async assertSubmission({ idempotencyKey, requestHash, sessionHash, phone }) {
      const binding = { idempotencyKey, requestHash, sessionHash, phoneHash: privateHash(phone) };
      await repository.assertSubmission(binding);
      return binding;
    },
    sessionHash: sessionToken => hash(sessionToken || ""),
  });
}
