import { expect, test } from "vitest";
import { estimatorSettings } from "../src/estimator-config.js";
import { calculateFixedEstimate, fixedPriceKey, publicRoomOptions, validFixedPriceLines } from "../src/fixed-estimator-prices.js";

const selection = { propertyTypeId: "1-bhk", scopeId: "specific-rooms", roomIds: ["kitchen", "primary"],
  packageId: "essential", locationId: "pune" };
const { configuration } = estimatorSettings();
const revision = 5;
const prices = {
  [fixedPriceKey(selection)]: { "kitchen:base-cabinet-run": "12500.25", "primary:wardrobe-wall": "10000.50", "whole-property:final-clean": "2000" },
  [fixedPriceKey({ ...selection, propertyTypeId: "2-bhk" })]: { "kitchen:base-cabinet-run": "45000" },
  [fixedPriceKey({ ...selection, packageId: "premium" })]: { "kitchen:base-cabinet-run": "26000" },
  [fixedPriceKey({ ...selection, locationId: "mumbai" })]: { "kitchen:base-cabinet-run": "22000" },
  [fixedPriceKey({ ...selection, propertyTypeId: "villa" })]: { "family-lounge:paint-wall": "4000" },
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
  expect(validFixedPriceLines(configuration, "villa", "luxury", { prices }).some(line => line.id === "family-lounge:floor")).toBe(true);
  expect(validFixedPriceLines(configuration, "villa", "essential", { prices }).some(line => line.id === "family-lounge:floor")).toBe(false);
});

test("new price books include editable starter items for every property and package without default amounts", () => {
  const book = { prices: {} };
  for (const property of Object.keys(configuration.properties)) {
    for (const tier of Object.keys(configuration.packages)) {
      expect(validFixedPriceLines(configuration, property, tier, book).length).toBeGreaterThan(0);
    }
  }
  const starter = validFixedPriceLines(configuration, "1-bhk", "essential", book);
  expect(publicRoomOptions(configuration, book, "1-bhk").rooms.map(room => room.name)).toEqual(["Hall", "Bedroom", "Kitchen", "Bathroom"]);
  expect(starter.filter(line => line.room === "Hall").map(line => line.name)).toEqual(["TV unit", "Seating", "Dining"]);
  expect(starter.filter(line => line.room === "Bedroom").map(line => line.name)).toEqual(["Bed", "Wardrobe", "Bedside table"]);
  const bedrooms = validFixedPriceLines(configuration, "2-bhk", "essential", book).filter(line => line.name === "Wardrobe");
  expect(bedrooms.map(line => line.room)).toEqual(["Bedroom 1", "Bedroom 2"]);
  expect(new Set(bedrooms.map(line => line.id)).size).toBe(2);
  expect(publicRoomOptions(configuration, book, "office").rooms.map(room => room.name)).toEqual(["Reception", "Open work area", "Meeting room"]);
  expect(publicRoomOptions(configuration, book, "retail").rooms.map(room => room.name)).toEqual(["Sales floor", "Checkout", "Stockroom"]);
  expect(publicRoomOptions(configuration, book, "1-bhk").pricedItems.pune.essential).toEqual([]);
  expect(publicRoomOptions(configuration, { prices }, "1-bhk")).toBeNull();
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

test("configured rooms price only chosen items at the saved unit price times their quantity", () => {
  const edited = structuredClone(configuration);
  edited.properties["1-bhk"].roomOptions = [
    { id: "hall", name: "Hall", items: [{ id: "tv", name: "TV unit", maxQuantity: 2 }] },
    { id: "bedroom", name: "Bedroom", items: [{ id: "wardrobe", name: "Wardrobe", maxQuantity: 3, kitchenWardrobes: true }] },
  ];
  const input = { ...selection, scopeId: "full-home", roomIds: undefined, items: [{ id: "option:wardrobe", quantity: 2 }] };
  const book = { prices: { [fixedPriceKey(input)]: { "option:wardrobe": "10000.55" } } };
  expect(calculateFixedEstimate(edited, book, input)).toMatchObject({ total: "20001.10", rooms: [
    { id: "bedroom", services: [{ name: "Wardrobe", quantity: 2, amount: "20001.10" }] },
  ] });
  expect(calculateFixedEstimate(edited, book, { ...input, items: [{ id: "option:tv", quantity: 1 }] }).status).toBe("incomplete");
  book.prices[fixedPriceKey(input)]["option:tv"] = "7250.00";
  expect(calculateFixedEstimate(edited, book, { ...input, items: [...input.items, { id: "option:tv", quantity: 1 }] }).total).toBe("27251.10");
  expect(calculateFixedEstimate(edited, book, input).total).toBe("20001.10");
  for (const items of [[{ id: "option:wardrobe", quantity: 4 }], [{ id: "option:missing", quantity: 1 }], [...input.items, ...input.items]]) {
    expect(() => calculateFixedEstimate(edited, book, { ...input, items })).toThrow();
  }
  expect(() => calculateFixedEstimate(edited, book, { ...input, scopeId: "specific-rooms", roomIds: ["hall"] })).toThrow();
  expect(calculateFixedEstimate(edited, book, { ...input, scopeId: "kitchen-wardrobes" }).total).toBe("20001.10");
});
