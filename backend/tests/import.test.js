import { expect, test } from "vitest";
import fixture from "../scripts/import-example.json" with { type: "json" };
import { validateNormalizedBatch } from "../src/engine/normalized-import.js";

test("validates normalized purchase and finished-work records without publishing them", () => {
  const records = validateNormalizedBatch(fixture);
  expect(records.map(row => row.action)).toEqual(["new_material", "new_offer_rate"]);
  expect(records[1].record.approval).toBe("DRAFT");
  expect(() => validateNormalizedBatch([])).toThrow();
  expect(() => validateNormalizedBatch([fixture[0], fixture[0]])).toThrow(/duplicate/i);
});

