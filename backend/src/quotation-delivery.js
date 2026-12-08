import { createHash } from "node:crypto";
import { quotationCaption, quotationDocument, quotationFilename } from "./customer-quotation.js";
import { createWasmsNext } from "./wasmsnext.js";

function retryDelay(error, fallback = 60) {
  const value = error?.retryAfter;
  if (!value) return fallback;
  const seconds = /^\d+$/.test(value) ? Number(value) : Math.ceil((Date.parse(value) - Date.now()) / 1000);
  return Number.isSafeInteger(seconds) && seconds >= 0 ? Math.max(1, Math.min(seconds, 2_147_483_647)) : fallback;
}

const delivered = message => ["delivered", "read"].includes(message?.status) && Boolean(message.delivered_at || message.read_at);
const accepted = message => ["queued", "sending", "sent", "delivered", "read", "pending"].includes(message?.status);
const transient = error => !error?.status || error.status === 429 || error.status >= 500;

export async function processQuotation(job, { jobs, settings, loadBranding, fetchImpl, render = quotationDocument, allowLocalDemoTest = false }) {
  const finish = outcome => jobs.finish(job, outcome);
  if (!job.pdf) {
    let pdf;
    try { pdf = await render(job); }
    catch { return finish({ status: "pending_generation", delay: 120, lastError: "pdf_generation_failed" }); }
    return finish({ status: "generated", pdf, delay: 0 });
  }
  const automatic = !job.demo || job.branding.localDemoAuto === true;
  if (!job.deliveryEnabled || (job.demo && !allowLocalDemoTest) ||
      (automatic && !job.messageId && !(await loadBranding()).deliveryEnabled)) {
    return finish({ status: job.sendStartedAt ? "unknown" : "not_configured" });
  }
  const credentials = await settings.credentials();
  if (!credentials || !Number.isSafeInteger(credentials.waAccountId) || credentials.waAccountId <= 0) {
    return finish({ status: job.messageId ? "accepted" : "not_configured", delay: 300, lastError: "gateway_not_configured" });
  }
  const binding = createHash("sha256").update(JSON.stringify([credentials.gatewayUrl, credentials.waAccountId, credentials.token])).digest("hex");
  const gateway = createWasmsNext({ baseUrl: credentials.gatewayUrl, accountId: credentials.waAccountId, accessToken: credentials.token, fetchImpl });
  if (!job.messageId && job.gatewayBinding && job.gatewayBinding !== binding) {
    return finish({ status: "unknown", lastError: "gateway_configuration_changed" });
  }
  if (job.messageId) {
    try {
      const message = (await gateway.messageStatus(job.messageId))?.data;
      if (message?.reference !== job.reference || String(message.id) !== String(job.messageId)) return finish({ status: "unknown", lastError: "unmatched_delivery_status" });
      if (delivered(message)) return finish({ status: "delivered" });
      if (["failed", "canceled", "expired"].includes(message.status)) return finish({ status: "failed", lastError: "provider_message_failed" });
      if (!accepted(message)) return finish({ status: "unknown", lastError: "unrecognized_delivery_status" });
      return finish({ status: "accepted", delay: 300 });
    } catch (error) {
      return transient(error) ? finish({ status: "accepted", delay: retryDelay(error, 300), lastError: "status_unavailable" })
        : finish({ status: "unknown", lastError: "status_unavailable" });
    }
  }

  const phase = job.mediaPath ? "send" : "upload";
  const status = job.mediaPath ? "pending_delivery" : "pending_upload";
  try {
    const canRetry = await jobs.checkpoint(job, phase, binding);
    if (!canRetry) return finish({ status: "unknown", lastError: "idempotency_window_closed" });
    if (phase === "upload") {
      const response = await gateway.uploadQuotation(job.pdf, quotationFilename, `${job.enquiryId}:quotation-upload`);
      if (response.mime_type !== "application/pdf" || typeof response.media_path !== "string" || !response.media_path || response.media_path.length > 2048) {
        return finish({ status, delay: 60, lastError: "upload_unconfirmed" });
      }
      return finish({ status: "uploaded", mediaPath: response.media_path, delay: 0 });
    }
    const caption = quotationCaption(job);
    const testLabel = "DEVELOPMENT TEST · sample pricing\n\n";
    const messageCaption = job.demo ? testLabel + Array.from(caption).slice(0, 4096 - testLabel.length).join("") : caption;
    const message = (await gateway.sendQuotation({ reference: job.reference, phone: job.whatsappNumber,
      mediaPath: job.mediaPath, caption: messageCaption }, `${job.enquiryId}:quotation-send`))?.data;
    if (message?.reference !== job.reference || !Number.isSafeInteger(message.id) || message.id <= 0 || !accepted(message)) {
      return finish({ status, delay: 60, lastError: "send_unconfirmed" });
    }
    return finish({ status: delivered(message) ? "delivered" : "accepted", messageId: message.id, delay: delivered(message) ? null : 120 });
  } catch (error) {
    return transient(error) || error.status === 409
      ? finish({ status, delay: retryDelay(error), lastError: `${phase}_unconfirmed` })
      : finish({ status: phase === "send" && job.sendStartedAt ? "unknown" : "failed", lastError: `${phase}_refused` });
  }
}

export async function runCustomerQuotations(dependencies, enquiryId) {
  const deadline = Date.now() + 20_000;
  let processed = 0;
  while (processed < 8 && Date.now() < deadline) {
    const job = await dependencies.jobs.claim(enquiryId);
    if (!job || !await processQuotation(job, dependencies)) break;
    processed += 1;
  }
  return { processed };
}
