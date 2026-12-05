import { z } from "zod";
import { audit } from "./admin-audit.js";

export const publicContactKey = "public-estimator-contact";
const emptyContact = { whatsappNumber: "", consultationUrl: "" };
const compactPhone = value => value.replace(/[\s().-]/g, "");
const whatsappNumber = z.string().trim().max(32)
  .refine(value => !value || /^\+[1-9]\d{7,14}$/.test(compactPhone(value)), "Enter a WhatsApp number with its country code, starting with +.")
  .transform(compactPhone);
const consultationUrl = z.string().trim().max(2048).refine(value => {
  if (!value) return true;
  const url = URL.parse(value);
  return /^https:\/\//i.test(value) && url?.protocol === "https:" && Boolean(url.hostname) && !url.username && !url.password;
}, "Enter an HTTPS booking link without embedded credentials.");
const contactSchema = z.strictObject({ whatsappNumber, consultationUrl });

function contactSettings(value) {
  const parsed = contactSchema.safeParse(value);
  return parsed.success ? parsed.data : emptyContact;
}

export function publicContactLinks(value) {
  const contact = contactSettings(value);
  return {
    whatsappUrl: contact.whatsappNumber ? `https://wa.me/${contact.whatsappNumber.slice(1)}` : null,
    consultationUrl: contact.consultationUrl || null,
  };
}

export async function readPublicContact(management) {
  const { rows: [row] } = await management.read('SELECT value FROM interior_calculator."AppSetting" WHERE key=$1', [publicContactKey]);
  return contactSettings(row?.value);
}

export async function savePublicContact(management, input, actor) {
  const value = contactSchema.parse(input);
  return management.change(async tx => {
    await tx.query('INSERT INTO interior_calculator."AppSetting" (key,value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value', [publicContactKey, value]);
    await audit(tx, actor, "PUBLIC_CONTACT_UPDATED", publicContactKey, {
      whatsappConfigured: Boolean(value.whatsappNumber), consultationConfigured: Boolean(value.consultationUrl),
    });
    return value;
  });
}
