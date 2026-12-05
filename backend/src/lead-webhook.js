import { createHash, timingSafeEqual } from "node:crypto";
import { httpError } from "./repository.js";

const maximumAttempts = 5;
const workerBatchSize = 3;
const authMatch = /^Bearer ([^\s]+)$/i;
const hash = value => createHash("sha256").update(value).digest();
const workerSecretReady = secret => typeof secret === "string" && /^[!-~]{32,512}$/.test(secret);

function webhookTarget(cfg) {
  const settings = cfg.leadWebhook;
  if (cfg.deployment !== true || settings?.enabled !== true || !settings.url || !workerSecretReady(cfg.deliveryWorkerSecret)) return null;
  let url;
  try { url = new URL(settings.url); } catch { return null; }
  if (url.protocol !== "https:" || url.username || url.password || url.hash) return null;
  const { secret, authHeader } = settings;
  if ((secret && !/^[!-~]{1,2048}$/.test(secret)) ||
      (authHeader && (!secret || !/^(?:authorization|x-[a-z0-9-]{1,50})$/i.test(authHeader)))) return null;
  const headerName = authHeader || "Authorization";
  const headerValue = headerName.toLowerCase() === "authorization" ? "Bearer " + secret : secret;
  const timeoutMs = Number(settings.timeoutMs);
  return { url: url.href, authorization: secret ? { [headerName]: headerValue } : {},
    timeout: Number.isInteger(timeoutMs) && timeoutMs >= 50 && timeoutMs <= 5000 ? timeoutMs : 5000 };
}

export function leadPayload(job) {
  const { property, scope, package: tier, location, roomIds } = job.estimate.requirements;
  return {
    leadId: job.id, customerName: job.customerName, whatsappNumber: job.whatsappNumber, locality: job.locality,
    consent: job.contactConsent, consentVersion: job.consentVersion, propertyType: property.id, scope: scope.id,
    rooms: roomIds, package: tier.id, location: location.id, minimum: job.estimate.minimum, maximum: job.estimate.maximum,
    currency: job.estimate.currency, submittedAt: new Date(job.createdAt).toISOString(), source: job.source,
  };
}

export function createLeadWebhook(cfg, { fetch = globalThis.fetch, mapPayload = leadPayload } = {}) {
  const target = webhookTarget(cfg);
  return {
    configured: target !== null,
    async deliver(job) {
      if (!target) throw httpError(503, "Webhook delivery is unavailable");
      let body;
      try {
        body = JSON.stringify(mapPayload(job));
        if (!body) throw new Error("Payload mapping returned no body");
      } catch {
        return { accepted: false, retryable: false, error: "payload_error" };
      }
      const signal = AbortSignal.timeout(target.timeout);
      try {
        const response = await fetch(target.url, {
          method: "POST", redirect: "error", signal, body,
          headers: { "Content-Type": "application/json", "Idempotency-Key": job.id, ...target.authorization },
        });
        if (response.body) await response.body.cancel().catch(() => {});
        if (response.ok) return { accepted: true, httpStatus: response.status };
        return { accepted: false, retryable: response.status === 408 || response.status === 429 || response.status >= 500,
          error: "http_error", httpStatus: response.status };
      } catch {
        return { accepted: false, retryable: true, error: signal.aborted ? "timeout" : "network_error" };
      }
    },
  };
}

export function verifyDeliveryWorker(authorization, secret) {
  const candidate = authMatch.exec(authorization ?? "")?.[1];
  if (!candidate) throw httpError(401, "Delivery worker credentials are required");
  if (!workerSecretReady(secret)) throw httpError(503, "Delivery worker authorization is unavailable");
  if (!timingSafeEqual(hash(candidate), hash(secret))) throw httpError(401, "Delivery worker credentials are invalid");
}

export async function runEnquiryDeliveries(enquiries, webhook) {
  if (!webhook.configured) return { status: "not_configured", processed: 0 };
  const result = { status: "processed", processed: 0, accepted: 0, retryScheduled: 0, failed: 0 };
  for (let index = 0; index < workerBatchSize; index++) {
    const job = await enquiries.claimDelivery(maximumAttempts);
    if (!job) break;
    const { retryable, ...outcome } = await webhook.deliver(job);
    const nextDelaySeconds = retryable && job.attempts < maximumAttempts ? 30 * 2 ** (job.attempts - 1) : null;
    const recorded = await enquiries.finishDelivery(job, outcome.accepted ? outcome : { ...outcome, nextDelaySeconds });
    if (!recorded) continue;
    result.processed++;
    if (outcome.accepted) result.accepted++;
    else if (nextDelaySeconds !== null) result.retryScheduled++;
    else result.failed++;
  }
  return result;
}
