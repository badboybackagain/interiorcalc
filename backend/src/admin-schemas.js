import { z } from "zod";
import { units } from "./engine/measurement.js";

export const identifier = z.string().trim().min(1).max(120).regex(/^[a-zA-Z0-9][a-zA-Z0-9._:-]*$/);
const name = z.string().trim().min(1).max(160);
export const notes = z.string().trim().min(1).max(2000);
export const unit = z.string().refine(value => Object.hasOwn(units, value), "Unknown unit");
const origin = z.enum(["CLIENT", "DEMO"]);
const metadata = z.record(z.string().max(100), z.unknown());
const active = z.boolean().optional();
const list = z.array(identifier).max(30);
const publicLabels = z.array(name).max(30);
const amount = z.string().regex(/^\d{1,14}(?:\.\d{1,6})?$/);
const positiveQuantity = z.string().regex(/^\d{1,12}(?:\.\d{1,8})?$/).refine(value => /[1-9]/.test(value), "Quantity must be positive");
const percent = z.string().regex(/^(?:0(?:\.\d{1,6})?|1(?:\.0{1,6})?)$/);
const markup = z.string().regex(/^\d{1,4}(?:\.\d{1,6})?$/);

function resource(table, fields, editable = []) {
  const patch = Object.fromEntries(editable.map(key => [key, fields[key].optional()]));
  return { table, columns: ["id", ...Object.keys(fields)], create: z.strictObject({ id: identifier, ...fields }),
    patch: z.strictObject(patch).refine(value => Object.keys(value).length > 0, "Supply an editable field") };
}
export const resources = {
  "material-categories": resource("MaterialCategory", { name }, ["name"]),
  brands: resource("Brand", { name }, ["name"]),
  materials: resource("Material", { name, categoryId: identifier, brandId: identifier.nullable().optional(),
    aliases: z.array(name).max(30).optional(), active, origin, provenance: metadata.optional() },
    ["name", "categoryId", "brandId", "aliases", "active", "provenance"]),
  variants: resource("MaterialVariant", { materialId: identifier, name, grade: name.nullable().optional(),
    purchaseUnit: unit.nullable().optional(), specifications: metadata, active }, ["name", "grade", "purchaseUnit", "specifications", "active"]),
  roles: resource("MaterialRole", { name, contract: metadata }, ["name", "contract"]),
  "work-categories": resource("WorkCategory", { name }, ["name"]),
  services: resource("Work", { name, categoryId: identifier, active }, ["name", "categoryId", "active"]),
  offers: resource("Offer", { workId: identifier, configurationId: identifier.nullable().optional(), formulaId: identifier,
    variantCode: identifier, materialId: identifier.nullable().optional(), finishId: identifier.nullable().optional(),
    name, strategy: z.enum(["APPROVED_WORK_RATE", "COMPONENT_RATE"]),
    purpose: z.enum(["FINISHED_WORK", "ACCESSORY", "INSTALLATION", "SERVICE"]),
    required: list, includes: list, publicInclusions: publicLabels.optional(), active, origin }, ["name", "active"]),
};

export const pagination = z.strictObject({
  offset: z.coerce.number().int().min(0).max(100000).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export const roleBinding = z.strictObject({ compatible: z.boolean(), evidence: notes });
export const rateBinding = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("material-purchase"), id: identifier, variantId: identifier }),
  z.strictObject({ kind: z.literal("selling"), id: identifier, offerId: identifier }),
  z.strictObject({ kind: z.literal("component-cost"), id: identifier, resourceId: identifier, purpose: z.enum(["LABOUR", "INSTALLATION"]) }),
]);
export const rateDraft = z.strictObject({ amount, unit });
export const publication = z.strictObject({ effectiveFrom: z.string(), evidence: notes });
export const retireRevision = z.strictObject({ evidence: notes });
export const recipeInput = z.strictObject({
  id: identifier, offerId: identifier, unit,
  markup_fraction: markup.optional(), profit_margin: percent.refine(value => Number(value) < 1, "Margin must be below 1").optional(),
  terms: z.array(z.strictObject({ rateId: identifier, quantity: positiveQuantity, unit, components: list.min(1) })).min(1).max(40),
}).refine(value => !(value.markup_fraction && value.profit_margin), "Specify either markup or margin");

