import { createHash } from "node:crypto";
import { z } from "zod";
import { audit } from "./admin-audit.js";

export const websiteContentKey = "public-website-content";
export const websiteImages = {
  favicon: { key: "public-website-favicon", action: "WEBSITE_FAVICON_UPDATED", versionField: "faviconVersion", size: 64, maxBytes: 20 * 1024 },
  logo: { key: "public-website-logo", action: "WEBSITE_LOGO_UPDATED", versionField: "logoVersion", size: 128, maxBytes: 30 * 1024 },
};
export const websiteSettingKeys = [websiteContentKey, ...Object.values(websiteImages).map(image => image.key)];
const text = (length, required = true) => z.string().trim().min(required ? 1 : 0).max(length);
const header = { eyebrow: text(48), title: text(110), description: text(450, false) };
const publicHttps = value => {
  if (!value) return true;
  const url = URL.parse(value);
  return /^https:\/\//i.test(value) && url?.protocol === "https:" && Boolean(url.hostname) && !url.username && !url.password;
};
const imageUrl = text(2048, false).refine(publicHttps, "Enter a public HTTPS image URL without embedded credentials.");
const findUs = z.strictObject({
  title: text(24),
  phone: text(32, false).refine(value => !value || /^\+[1-9]\d{7,14}$/.test(value.replace(/[ ()-]/g, "")), "Enter a phone number starting with + and the country code."),
  email: text(254, false).pipe(z.union([z.email(), z.literal("")])),
  address: text(350, false),
  mapUrl: text(2048, false).refine(publicHttps, "Enter a public HTTPS map link without embedded credentials."),
});
const contentSchema = z.strictObject({
  brand: z.strictObject({ name: text(48), tagline: text(55), pageTitle: text(95), pageDescription: text(240) }),
  hero: z.strictObject({ ...header, imageUrl, imageAlt: text(160) }),
  guide: z.strictObject({ ...header, note: text(240, false), steps: z.array(z.strictObject({ title: text(65), description: text(250) })).length(5) }),
  sections: z.strictObject({ services: z.strictObject(header), pricing: z.strictObject(header), packages: z.strictObject(header),
    rooms: z.strictObject(header), faq: z.strictObject(header) }),
  faq: z.array(z.strictObject({ question: text(150), answer: text(600) })).max(10),
  reviews: z.strictObject({ title: text(110), description: text(300, false), items: z.array(z.strictObject({
    name: text(60), project: text(90), quote: text(450), rating: z.number().int().min(1).max(5), sample: z.boolean(),
  })).max(8) }),
  footer: z.strictObject({ title: text(110), description: text(450, false), note: text(240, false), findUs: findUs.optional(), navigation: z.strictObject({
    cta: text(45), explore: text(45), estimate: text(45), services: text(45), pricing: text(45), faq: text(45),
    planning: text(45), guide: text(45), packages: text(45), scope: text(45),
  }).optional() }),
});

const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
function pngBytes(png, { size, maxBytes }) {
  if (typeof png !== "string" || png.length > Math.ceil(maxBytes / 3) * 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(png)) return null;
  const bytes = Buffer.from(png, "base64");
  if (bytes.length < 57 || bytes.length > maxBytes || bytes.toString("base64") !== png ||
      !bytes.subarray(0, 8).equals(pngSignature) || bytes.readUInt32BE(8) !== 13 || bytes.toString("ascii", 12, 16) !== "IHDR") return null;
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  if (width < 1 || height < 1 || width > size || height > size) return null;
  let hasImageData = false;
  for (let offset = 33; offset + 12 <= bytes.length;) {
    const length = bytes.readUInt32BE(offset);
    const next = offset + 12 + length;
    if (next > bytes.length) return null;
    const type = bytes.toString("ascii", offset + 4, offset + 8);
    if (type === "IDAT" && length > 0) hasImageData = true;
    if (type === "IEND") return hasImageData && length === 0 && next === bytes.length ? bytes : null;
    offset = next;
  }
  return null;
}

const pngSchema = image => z.strictObject({ png: z.string().nullable().refine(value => value === null || pngBytes(value, image) !== null,
  `Upload a valid PNG image up to ${image.size} × ${image.size} pixels.`) });
const versionOf = value => typeof value === "string" && /^[a-f0-9]{16}$/.test(value) ? value : null;

export function websiteView(settings) {
  const content = contentSchema.safeParse(settings[websiteContentKey]);
  return {
    content: content.success ? content.data : null,
    faviconVersion: versionOf(settings[websiteImages.favicon.key]?.version),
    logoVersion: versionOf(settings[websiteImages.logo.key]?.version),
  };
}

export function websiteImage(settings, image) {
  return pngBytes(settings[image.key]?.png, image);
}

export async function readWebsiteSettings(management) {
  const { rows } = await management.read('SELECT key,value FROM interior_calculator."AppSetting" WHERE key=ANY($1::text[])', [websiteSettingKeys]);
  return websiteView(Object.fromEntries(rows.map(({ key, value }) => [key, value])));
}

function writeSetting(management, key, value, actor, action, detail = {}) {
  return management.change(async tx => {
    await tx.query('INSERT INTO interior_calculator."AppSetting" (key,value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value', [key, value]);
    await audit(tx, actor, action, key, detail);
  });
}

export async function saveWebsiteContent(management, input, actor) {
  const content = contentSchema.parse(input);
  await writeSetting(management, websiteContentKey, content, actor, "WEBSITE_CONTENT_UPDATED");
  return { content };
}

export async function saveWebsiteImage(management, image, input, actor) {
  const { png } = pngSchema(image).parse(input);
  const version = png ? createHash("sha256").update(png).digest("hex").slice(0, 16) : null;
  await writeSetting(management, image.key, { png, version }, actor, image.action, { enabled: Boolean(png) });
  return { [image.versionField]: version };
}
