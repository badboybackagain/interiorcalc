import { describe, expect, test } from "vitest";
import { measure, convert } from "../src/engine/measurement.js";
import { estimate } from "../src/engine/quote.js";

const q = (value, unit) => ({ value, unit });
const offer = { id: "wardrobe-standard", workCode: "wardrobe", variantCode: "commercial", formula: "work.front_area.v1",
  strategy: "APPROVED_WORK_RATE", purpose: "FINISHED_WORK", includes: ["fabrication"], required: ["fabrication"], active: true };
const rate = { id: "rev1", revision: 1, offerId: offer.id, amount: "1800", unit: "ft2", currency: "INR", taxBasis: "exclusive",
  status: "PUBLISHED", active: true, origin: "DEMO", approvedBy: "tester", approvedOn: "2026-01-01", approvalEvidence: "fixture",
  effectiveFrom: "2026-01-01", effectiveTo: null, includes: ["fabrication"], purpose: "FINISHED_WORK", strategy: offer.strategy };
const inputs = { width: q(8, "ft"), height: q(7, "ft"), quantity: 1 };
const line = { id: "1", assetId: "asset", offerId: offer.id, inputs };
const data = { currency: "INR", propertyTypeId: "apartment", rooms: [{ id: "room", name: "Bedroom" }],
  assets: [{ id: "asset", roomId: "room", canonicalId: "builtin", offers: [offer.id] }], offers: [offer], rates: [rate] };
const options = { date: "2026-12-02", allowDemo: true };

describe("measurement and selling rates", () => {
  test("converts chargeable front area exactly", () => {
    expect(convert(measure(offer.formula, inputs), "ft2").toFixed()).toBe("56");
  });
  test("rejects incompatible units", () => {
    expect(() => convert(q(2, "ft2"), "ft")).toThrow(/incompatible/i);
  });
  test("returns a transparent estimate and blocks synthetic rates in production", () => {
    const result = estimate([line], data, options);
    expect(result.lines[0]).toMatchObject({ quantity: q("56", "ft2"), rate: "1800.00", amount: "100800.00" });
    expect(result.total).toBe("100800.00");
    expect(estimate([line], data, { ...options, allowDemo: false }).total).toBeNull();
  });
  test("rejects duplicate charges on a trusted physical scope", () => {
    expect(() => estimate([line, { ...line, id: "2" }], data, options)).toThrow(/duplicate/i);
  });
  test("rejects empty quotes and uses an exclusive end date", () => {
    expect(() => estimate([], data, options)).toThrow(/empty/i);
    expect(estimate([line], { ...data, rates: [{ ...rate, effectiveTo: options.date }] }, options).total).toBeNull();
  });
});
