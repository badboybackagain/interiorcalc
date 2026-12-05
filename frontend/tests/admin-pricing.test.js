import assert from "node:assert/strict";
import test from "node:test";
import { buildRateBinding, revisionState, recipePayload } from "../src/lib/admin-pricing.js";

test("rate bindings send only the fields permitted for each binding kind", () => {
  const fields = { id: "selling.new", offerId: "offer-1", variantId: "variant-1", resourceId: "labour.unit", purpose: "LABOUR" };
  assert.deepEqual(buildRateBinding("selling", fields), { kind: "selling", id: "selling.new", offerId: "offer-1" });
  assert.deepEqual(buildRateBinding("material-purchase", fields), { kind: "material-purchase", id: "selling.new", variantId: "variant-1" });
  assert.deepEqual(buildRateBinding("component-cost", fields), { kind: "component-cost", id: "selling.new", resourceId: "labour.unit", purpose: "LABOUR" });
});

test("published history is distinguished from current and scheduled rates", () => {
  const published = { status: "PUBLISHED", active: true, effectiveFrom: "2026-11-01" };
  assert.equal(revisionState(published, "2026-12-04"), "Current");
  assert.equal(revisionState({ ...published, effectiveTo: "2026-12-04" }, "2026-12-04"), "Historical");
  assert.equal(revisionState({ ...published, effectiveFrom: "2026-12-05" }, "2026-12-04"), "Scheduled");
  assert.equal(revisionState({ ...published, status: "DRAFT", active: false }, "2026-12-04"), "Draft");
  assert.equal(revisionState({ ...published, status: "RETIRED", active: false }, "2026-12-04"), "Retired");
});

test("recipe payload keeps exact decimal strings and sends only the selected pricing method", () => {
  const form = { id: "recipe.a", offerId: "offer-a", unit: "ft2", adjustment: "margin", adjustmentValue: "0.125000" };
  const terms = [{ rateId: "component-1", unit: "ft2", quantity: "1.25000000", components: ["material"] }];
  assert.deepEqual(recipePayload(form, terms), {
    id: "recipe.a", offerId: "offer-a", unit: "ft2", profit_margin: "0.125000", terms,
  });
  assert.deepEqual(recipePayload({ ...form, adjustment: "" }, terms), { id: "recipe.a", offerId: "offer-a", unit: "ft2", terms });
});
