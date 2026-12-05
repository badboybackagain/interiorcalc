import { z } from "zod";
import { audit } from "./admin-audit.js";
import { estimatorKey, estimatorSelection, estimatorSettings } from "./estimator-config.js";
import { D, money } from "./engine/measurement.js";
import { httpError } from "./repository.js";

export const referencePricesKey = "public-reference-prices:v1";
const settingSql = 'SELECT value FROM interior_calculator."AppSetting" WHERE key=$1';
const { propertyTypeId, packageId, locationId } = estimatorSelection.shape;
const numericAmount = /^\d{1,10}(?:\.\d{1,2})?$/;
const amount = z.string().trim().regex(numericAmount, "Enter an INR amount with up to two decimal places.")
  .pipe(z.string().refine(value => new D(value).gt(0), "Price must be greater than zero."));
const range = z.strictObject({ propertyTypeId, packageId, locationId, minimum: amount, maximum: amount })
  .refine(row => !numericAmount.test(row.minimum) || !numericAmount.test(row.maximum) || new D(row.minimum).lte(row.maximum),
    { path: ["maximum"], message: "Maximum must be at least the minimum." });
const rows = z.array(range).max(propertyTypeId.options.length * packageId.options.length * locationId.options.length)
  .refine(values => new Set(values.map(row => `${row.propertyTypeId}/${row.locationId}/${row.packageId}`)).size === values.length,
    "Each property, location and package may only have one range.");
const revision = z.number().int().min(0).max(2_147_483_646);
const publication = z.strictObject({ expectedRevision: revision, ranges: rows });
const saved = z.strictObject({ revision: z.number().int().positive(), ranges: rows });

export const publicReferencePrices = value => saved.safeParse(value).data?.ranges ?? [];

export function referenceSettings(value) {
  if (value == null) return { revision: 0, ranges: [] };
  const parsed = saved.safeParse(value);
  if (!parsed.success) throw httpError(503, "Published reference prices could not be read.");
  return parsed.data;
}

export async function readReferencePrices(management) {
  const { rows } = await management.read('SELECT key,value FROM interior_calculator."AppSetting" WHERE key=ANY($1::text[])', [[estimatorKey, referencePricesKey]]);
  const settings = Object.fromEntries(rows.map(row => [row.key, row.value]));
  const { configuration } = estimatorSettings(settings[estimatorKey]);
  const options = values => Object.entries(values).map(([id, entry]) => ({ id, name: entry.name }));
  return {
    ...referenceSettings(settings[referencePricesKey]),
    properties: options(configuration.properties), packages: options(configuration.packages), locations: options(configuration.locations),
  };
}

export async function publishReferencePrices(management, input, actor) {
  const { expectedRevision, ranges } = publication.parse(input);
  return management.change(async tx => {
    const { rows: [record] } = await tx.query(settingSql + " FOR UPDATE", [referencePricesKey]);
    const current = referenceSettings(record?.value);
    if (current.revision !== expectedRevision) throw httpError(409, "Reference prices changed. Load the latest prices before publishing.");
    const value = { revision: current.revision + 1, ranges: ranges.map(row => ({ ...row, minimum: money(row.minimum), maximum: money(row.maximum) })) };
    await tx.query('INSERT INTO interior_calculator."AppSetting" (key,value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value', [referencePricesKey, value]);
    await audit(tx, actor, "REFERENCE_PRICES_PUBLISHED", referencePricesKey, { revision: value.revision, rangeCount: value.ranges.length });
    return value;
  });
}
