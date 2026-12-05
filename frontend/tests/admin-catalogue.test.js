import test from "node:test";
import assert from "node:assert/strict";
import { catalogueValues, cataloguePayload } from "../src/lib/admin-catalogue.js";

test("catalogue edits include only changed fields and preserve a bound variant's specifications", () => {
  const existing = { id: "variant.example", materialId: "material.original", name: "Original", grade: "A", purchaseUnit: "sheet",
    active: true, specifications: { material: "Plywood", thickness: 18 } };
  const values = catalogueValues("variants", existing);
  assert.deepEqual(cataloguePayload("variants", { ...values, name: " Updated ", materialId: "other",
    specifications: '{"thickness":18,"material":"Plywood"}' }, existing), { name: "Updated" });
});

test("catalogue creates encode nullable links, lists and activation as expected by Express", () => {
  assert.deepEqual(cataloguePayload("materials", {
    ...catalogueValues("materials"), id: "plywood.a", name: "Plywood", categoryId: "boards", brandId: "",
    aliases: " Board,\n Ply ", active: false,
  }), { id: "plywood.a", name: "Plywood", categoryId: "boards", brandId: null, origin: "CLIENT",
    active: false, aliases: ["Board", "Ply"] });
});

test("catalogue rejects broken JSON metadata and keeps offer binding fields read-only after creation", () => {
  assert.throws(() => cataloguePayload("roles", { ...catalogueValues("roles"), id: "role.a", name: "Frame", contract: "[]" }), /Contract must be a JSON object/);
  const existing = { id: "offer.a", name: "Original", active: true, workId: "wardrobe", origin: "CLIENT" };
  assert.deepEqual(cataloguePayload("offers", { ...catalogueValues("offers", existing), active: false, workId: "desk" }, existing), { active: false });
});
