import { z } from "zod";
import { audit } from "./admin-audit.js";
import { quotationIntroduction, quotationTitle } from "./customer-quotation.js";
import { websiteImage, websiteImages } from "./website-settings.js";

export const quotationKey = "customer-quotation-settings:v1";
const logoKey = "customer-quotation-logo:v1";
const text = max => z.string().trim().max(max);
const settingSql = 'SELECT key,value FROM interior_calculator."AppSetting" WHERE key=ANY($1::text[])';
const logo = websiteImages.logo;
export const quotationTemplate = z.literal("standard");
export const quotationSettingsSchema = z.strictObject({
  companyName: text(100).pipe(z.string().min(1)), address: text(350), phone: text(36).refine(value => !value || /^\+?[0-9 ().-]{7,36}$/.test(value), "Enter a valid contact number."),
  email: text(254).pipe(z.union([z.literal(""), z.email()])), website: text(250).pipe(z.union([z.literal(""), z.url({ protocol: /^https?$/ })])),
  prefix: text(12).pipe(z.string().regex(/^[A-Z0-9-]{1,12}$/)), greeting: text(220), caption: text(900), closing: text(260),
  terms: z.array(text(400)).max(12), assumptions: z.array(text(400)).max(12), deliveryEnabled: z.boolean(),
  template: quotationTemplate.default("standard"),
  pdfTitle: text(100).min(1).default(quotationTitle),
  pdfIntroduction: text(900).default(quotationIntroduction),
});

export async function loadQuotationSettings(read, includeLogo = false) {
  const { rows } = await read(settingSql, [includeLogo ? [quotationKey, logoKey, logo.key] : [quotationKey, logoKey]]);
  const records = Object.fromEntries(rows.map(({ key, value }) => [key, value]));
  const configured = quotationSettingsSchema.safeParse(records[quotationKey] && { ...records[quotationKey], template: "standard" });
  const branding = configured.data ?? { companyName: "InteriorCalculator", address: "", phone: "", email: "", website: "", prefix: "EST",
    greeting: "Dear {name},", caption: "Thank you for considering {company}. Your personalized interior quotation is attached.",
    closing: "We look forward to bringing your space to life.", terms: [], assumptions: [], deliveryEnabled: false, template: "standard",
    pdfTitle: quotationTitle, pdfIntroduction: quotationIntroduction };
  const uploaded = websiteImage({ [logo.key]: records[logoKey] }, logo);
  const artwork = includeLogo && (uploaded ?? websiteImage(records, logo));
  return { ...branding, ...(includeLogo ? { logo: artwork ? artwork.toString("base64") : null } : { hasLogo: Boolean(uploaded) }) };
}

async function save(management, key, value, actor) {
  return management.change(async tx => {
    await tx.query('INSERT INTO interior_calculator."AppSetting" (key,value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value', [key, value]);
    await audit(tx, actor, "CUSTOMER_QUOTATION_SETTINGS_UPDATED", key);
  });
}

export async function saveQuotationBranding(management, input, actor) {
  await save(management, quotationKey, quotationSettingsSchema.parse(input), actor);
  return loadQuotationSettings(management.read);
}

export async function saveQuotationLogo(management, input, actor) {
  const value = z.strictObject({ png: z.string().nullable().refine(png => png === null || websiteImage({ [logo.key]: { png } }, logo), "Upload a PNG up to 128 × 128 pixels.") }).parse(input);
  await save(management, logoKey, value, actor);
  return { hasLogo: value.png != null };
}
