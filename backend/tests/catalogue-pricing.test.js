import { expect, test } from "vitest";
import catalogue from "../research-reference/catalogue/full-work-catalogue.json" with { type: "json" };
import { catalogueCases, cataloguePricingPlan } from "../scripts/catalogue-pricing.js";
import { convert, measure } from "../src/engine/measurement.js";

test("plans exact archived bindings with validated quantities and synthetic provenance", () => {
  const plan = cataloguePricingPlan();
  const cases = new Map(catalogueCases().map(row => [row.source_row_id, row]));
  const archived = new Map(catalogue.items.flatMap(item => item.variants.map(row => [row.source_row_id, row])));
  expect(cases.size).toBe(90);
  expect(new Set(plan.map(row => row.offer.configurationId)).size).toBe(87);
  expect(new Set(plan.map(row => row.offer.id)).size).toBe(plan.length);
  expect(plan.some(row => ["mb_wardrobe", "lv_tvbelow", "ot_cleaning"].includes(row.offer.configurationId))).toBe(false);
  for (const { offer, rate, revision } of plan) {
    const row = cases.get(offer.configurationId);
    expect(offer).toMatchObject({ workId: row.canonical_work_id, formulaId: row.formula_id, origin: "DEMO" });
    expect(rate).toMatchObject({ offerId: offer.id, strategy: "APPROVED_WORK_RATE" });
    expect(revision).toMatchObject({ origin: "DEMO", unit: row.rate_unit, provenance: {
      synthetic: true, sourceEvidence: archived.get(offer.configurationId).source_evidence,
    } });
    expect(convert(measure(row.formula_id, row.measurement_inputs), revision.unit).gt(0)).toBe(true);
  }
});

test("material choices follow specific scopes instead of assigning a material to every line", () => {
  const offers = cataloguePricingPlan().map(row => row.offer);
  const materials = id => offers.filter(offer => offer.configurationId === id).map(offer => offer.materialId);
  expect(materials("kt_base")).toEqual(["demo.marine"]);
  expect(materials("ot_debris")).toEqual([null]);
  expect(materials("lv_falseceiling")).toEqual(["demo.gypsum"]);
  expect(materials("va_glassshelf")).toEqual(["demo.glass"]);
  expect(materials("lv_tvpanel")).toEqual(expect.arrayContaining(["demo.commercial", "demo.mdf", "demo.hdhmr"]));
});
