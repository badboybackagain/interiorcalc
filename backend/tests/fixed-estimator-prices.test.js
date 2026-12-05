import { expect, test } from "vitest";
import { estimatorSettings } from "../src/estimator-config.js";
import { calculateFixedEstimate, fixedPriceKey, validFixedPriceLines } from "../src/fixed-estimator-prices.js";

const selection = { propertyTypeId: "1-bhk", scopeId: "specific-rooms", roomIds: ["kitchen", "primary"],
  packageId: "essential", locationId: "pune" };
const { configuration } = estimatorSettings();
const revision = 5;
const prices = {
  [fixedPriceKey(selection)]: { "kitchen:base-cabinet-run": "12500.25", "primary:wardrobe-wall": "10000.50", "whole-property:final-clean": "2000" },
  [fixedPriceKey({ ...selection, propertyTypeId: "2-bhk" })]: { "kitchen:base-cabinet-run": "45000" },
  [fixedPriceKey({ ...selection, packageId: "premium" })]: { "kitchen:base-cabinet-run": "26000" },
  [fixedPriceKey({ ...selection, locationId: "mumbai" })]: { "kitchen:base-cabinet-run": "22000" },
};
const estimate = (input, config = configuration) => calculateFixedEstimate(config, { revision, prices }, input);

test("uses exact fixed prices for only the requested rooms and ignores measurements, tax and range factors", () => {
  const edited = structuredClone(configuration);
  edited.properties["1-bhk"].tax = "0.18";
  edited.locations.pune.multiplier = "2.00";
  edited.properties["1-bhk"].measurements = { "kitchen:base-cabinet-run": { length: { value: "100", unit: "ft" } } };
  const result = estimate(selection, edited);
  expect(result).toMatchObject({ status: "calculated", demo: false, pricingMode: "fixed", total: "22500.75", tax: null,
    minimum: "22500.75", maximum: "22500.75" });
  expect(result.rooms.flatMap(room => room.services).map(service => service.amount)).toEqual(["12500.25", "10000.50"]);
});

test("prices are isolated by property, package and location, and missing subcategories block a quote", () => {
  const kitchen = { ...selection, roomIds: ["kitchen"] };
  expect(estimate({ ...kitchen, propertyTypeId: "2-bhk" }).total).toBe("45000.00");
  expect(estimate({ ...kitchen, packageId: "premium" }).total).toBe("26000.00");
  expect(estimate({ ...kitchen, locationId: "mumbai" }).total).toBe("22000.00");
  expect(estimate({ ...selection, packageId: "premium" })).toMatchObject({ status: "incomplete", total: null,
    missing: [{ lineId: "primary:wardrobe-wall", reason: "missing_fixed_price" }] });
  expect(estimate({ ...selection, scopeId: "kitchen-wardrobes", roomIds: undefined }).total).toBe("22500.75");
  expect(validFixedPriceLines(configuration, "villa", "luxury").some(line => line.id === "family-lounge:floor")).toBe(true);
  expect(validFixedPriceLines(configuration, "villa", "essential").some(line => line.id === "family-lounge:floor")).toBe(false);
});

test("a commercial area needs a separate fixed price for its previously uncovered work", () => {
  const input = { ...selection, propertyTypeId: "office", scopeId: "specific-areas", roomIds: ["work-area"] };
  const key = fixedPriceKey(input);
  const published = { [key]: { "work-area:paint-wall": "10000", "work-area:electrical": "0" } };
  const quote = () => calculateFixedEstimate(configuration, { revision, prices: published }, input);
  expect(quote().missing).toEqual([{ lineId: "work-area:additional-work", reason: "missing_fixed_price" }]);
  published[key]["work-area:additional-work"] = "65000";
  expect(quote()).toMatchObject({ total: "75000.00", rooms: [{ services: expect.arrayContaining([
    { name: "Workstations and data cabling", amount: "65000.00" },
  ]) }] });
});
