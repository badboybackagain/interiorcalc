import { z } from "zod";
import { dryRun } from "./import.js";
import { decimal, units } from "./measurement.js";
import { isoDate } from "./publication.js";

const name = z.string().trim().min(1).max(200);
const key = name.regex(/^[\w.-]+$/);
const unit = name.refine(value => Object.hasOwn(units, value), "Unknown unit");
const date = z.string().refine(value => {
  try { return isoDate(value, "effective date") === value; } catch { return false; }
}, "Provide a valid YYYY-MM-DD date");
const amount = z.union([z.number().finite(), z.string().regex(/^\d{1,14}(?:\.\d{1,6})?$/)])
  .refine(value => {
    try { return decimal(value, "amount").decimalPlaces() <= 6 && decimal(value, "amount").lt("100000000000000"); }
    catch { return false; }
  }, "Provide a nonnegative amount with up to six decimal places");
const origin = z.enum(["RESEARCH", "DEMO", "CLIENT"]);
const approval = z.enum(["DRAFT", "APPROVED", "REJECTED"]);

const metadata = {
  sourceId: key, origin, supplier: name.optional(), approval,
  provenance: z.strictObject({ document: name, locator: name, capturedOn: date }),
};
const material = z.strictObject({
  ...metadata, kind: z.literal("MATERIAL_PURCHASE"), canonicalMaterialId: key, materialName: name,
  aliases: z.array(name).default([]), roleIds: z.array(key).default([]), coverage: z.record(name, z.unknown()).optional(),
  row: z.record(name, z.unknown()),
});
const selling = z.strictObject({
  ...metadata, kind: z.literal("FINISHED_WORK"), offerId: key, workId: key, variantCode: key, formulaId: key,
  strategy: z.literal("APPROVED_WORK_RATE"), amount, unit, currency: z.string().regex(/^[A-Z]{3}$/),
  effectiveFrom: date, effectiveTo: date.nullable().optional(),
  revision: z.number().int().positive(), active: z.boolean(),
});

export function validateNormalizedBatch(input, index = { materials: [], selling: [] }) {
  const rows = z.array(z.discriminatedUnion("kind", [material, selling])).min(1).parse(input);
  const seen = new Set();
  const sourceSeen = new Set();
  const materialRows = rows.filter(row => row.kind === "MATERIAL_PURCHASE");
  const stage = materialRows.length ? dryRun(materialRows.map(row => row.row), index.materials) : [];
  const sales = Map.groupBy(index.selling, row => row.offerId);
  let materialIndex = 0;
  return rows.map(record => {
    const sourceKey = JSON.stringify([record.origin, record.sourceId]);
    if (sourceSeen.has(sourceKey)) throw new RangeError("Duplicate external source record");
    sourceSeen.add(sourceKey);
    if (record.kind === "MATERIAL_PURCHASE") {
      const result = stage[materialIndex++];
      const knownIds = new Set(index.materials.filter(row => row.material_id === record.row.material_id)
        .map(row => row.canonical_id ?? row.material_id));
      const action = knownIds.size && !knownIds.has(record.canonicalMaterialId) ? "ambiguous" : result.action;
      return { sourceId: record.sourceId, action, record };
    }
    if (record.effectiveTo && record.effectiveTo <= record.effectiveFrom) throw new RangeError("Invalid selling effective period");
    const id = JSON.stringify([record.offerId, record.revision]);
    if (seen.has(id)) throw new RangeError("Duplicate selling rate revision");
    seen.add(id);
    const matches = sales.get(record.offerId) ?? [];
    const incompatible = matches.some(row => ["workId", "variantCode", "formulaId"].some(key => row[key] !== record[key]));
    const action = incompatible ? "ambiguous" : matches.some(row => row.revision === record.revision) ? "duplicate_revision"
      : matches.length ? "new_revision" : "new_offer_rate";
    return { sourceId: record.sourceId, action, record };
  });
}
