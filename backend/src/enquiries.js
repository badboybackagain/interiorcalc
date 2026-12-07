import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { estimatorSelection } from "./estimator-config.js";
import { calculateInteriorEstimate } from "./interior-estimator.js";
import { httpError } from "./repository.js";

export const contactNotice = Object.freeze({
  version: "estimator-contact-v1",
  text: "I agree to be contacted on WhatsApp about my interior estimate. My contact information and estimate selections will be shared with the interior designer to respond to this enquiry.",
});

const plainText = max => z.string().max(max).refine(value => !/\p{Cc}/u.test(value), "Use plain text without control characters")
  .transform(value => value.normalize("NFC").trim().replace(/\s+/gu, " "));
const whatsapp = z.string().trim().min(8).max(32).transform((value, ctx) => {
  const normalized = value.replace(/[ ()-]/g, "");
  if (/^[6-9][0-9]{9}$/.test(normalized)) return "+91" + normalized;
  if (/^\+91[6-9][0-9]{9}$/.test(normalized) ||
      (!normalized.startsWith("+91") && /^\+[1-9][0-9]{7,14}$/.test(normalized))) return normalized;
  ctx.addIssue({ code: "custom", message: "Enter an Indian mobile number or an international number with its country code" });
  return z.NEVER;
});
const contact = z.strictObject({
  name: plainText(120).refine(value => /\p{L}/u.test(value), "Name must contain a letter"),
  whatsappNumber: whatsapp,
  locality: plainText(160).optional().transform(value => value || null),
  consent: z.literal(true),
});
const submission = z.strictObject({ selection: estimatorSelection, contact });
const idempotency = z.uuidv4().transform(key => key.toLowerCase());

export function parseEnquirySubmission(body) {
  const input = submission.parse(body);
  if (input.selection.roomIds) input.selection.roomIds.sort();
  if (input.selection.items) input.selection.items.sort((first, second) => first.id.localeCompare(second.id));
  return input;
}

export function enquirySubmissionHash(input) {
  return createHash("sha256").update(JSON.stringify(input)).digest("hex");
}

export const enquiryStatus = z.enum(["new", "contacted", "closed"]);
export const notificationStatus = z.enum(["not_configured", "pending", "processing", "accepted", "failed"]);

function unlocked(row, requestHash, allowDemo) {
  if (row.requestHash !== requestHash) throw httpError(409, "This submission key has already been used for different details");
  const { status, currency, demo, requirements, assumptions, rooms, minimum, maximum, pricingMode } = row.snapshot.result;
  if (demo && !allowDemo) throw httpError(422, "An estimate is unavailable for these selections");
  return { enquiryId: row.id, notificationStatus: row.notificationStatus,
    estimate: { status, currency, demo, requirements, assumptions, rooms, minimum, maximum, ...(pricingMode && { pricingMode }) } };
}

export async function submitEnquiry({ body, submissionKey, sessionHash }, { enquiries, repo, webhook, options, otp }) {
  const key = idempotency.parse(submissionKey);
  const input = parseEnquirySubmission(body);
  const requestHash = enquirySubmissionHash(input);
  if (!sessionHash || !otp) throw httpError(403, "Verify this WhatsApp number before requesting the estimate");
  const verification = { idempotencyKey: key, requestHash, sessionHash, phone: input.contact.whatsappNumber };
  const otpBinding = await otp.assertSubmission(verification);
  const existing = await enquiries.findSubmission(key);
  if (existing) return { data: unlocked(existing, requestHash, options.allowDemo), created: false };
  const { result, snapshot } = await calculateInteriorEstimate(input.selection, repo, options);
  if (result.status !== "calculated" || result.minimum == null || result.maximum == null) {
    throw httpError(422, "An estimate is unavailable for these selections");
  }
  const saved = await enquiries.save({
    id: randomUUID(), key, requestHash, contact: input.contact,
    consentVersion: contactNotice.version, source: "interior-estimator", snapshot,
    notificationStatus: webhook.configured && !result.demo ? "pending" : "not_configured",
    verification: otpBinding,
  });
  return { data: unlocked(saved.row, requestHash, options.allowDemo), created: saved.created };
}
