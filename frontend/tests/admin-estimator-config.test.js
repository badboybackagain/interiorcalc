import assert from "node:assert/strict";
import test from "node:test";
import { estimatorPublication, replaceEstimatorItem } from "../src/components/admin-estimator-model.js";

const configuration = {
  origin: "DEMO",
  properties: { villa: { name: "Villa", sector: "residential", areas: ["family-lounge"], measurements: { kitchen: { quantity: 1 } } } },
  scopes: { "full-home": { name: "Full home", sector: "residential", pick: "all" } },
  packages: { essential: { name: "Essential", description: "Core finishes", offers: { kitchen: { demo: "demo.kitchen", client: null } }, inclusions: ["Core fit-out"] } },
  locations: { pune: { name: "Pune", description: "Reference city", multiplier: "1.00" } },
};

test("publishes a location edit against the loaded revision without changing other estimator settings", () => {
  const draft = replaceEstimatorItem(configuration, "locations", "pune", { multiplier: "1.15" });
  const request = estimatorPublication({ revision: 7, configuration }, draft, "locations", "  Review labour costs  ");
  assert.deepEqual(request, {
    expectedRevision: 7,
    evidence: "Review labour costs",
    configuration: { ...configuration, locations: { pune: { ...configuration.locations.pune, multiplier: "1.15" } } },
  });
  assert.equal(configuration.locations.pune.multiplier, "1.00");
});

test("leaves fixed property identifiers and measurement definitions intact", () => {
  const draft = replaceEstimatorItem(configuration, "properties", "villa", { name: "Villa interiors", assumptions: ["  Three bedrooms ", ""] });
  const result = estimatorPublication({ revision: 0, configuration }, draft, "properties", "Aligned wording");
  assert.deepEqual(result.configuration.properties, {
    villa: { ...configuration.properties.villa, name: "Villa interiors", assumptions: ["Three bedrooms"] },
  });
  assert.throws(() => replaceEstimatorItem(configuration, "properties", "new-property", { name: "New property" }), /Unknown estimator record/);
});

test("rejects a blank publication note and unsupported location factor", () => {
  const draft = replaceEstimatorItem(configuration, "locations", "pune", { multiplier: "0.10" });
  assert.throws(() => estimatorPublication({ revision: 0, configuration }, draft, "locations", " "), /reason for publishing/);
  assert.throws(() => estimatorPublication({ revision: 0, configuration }, draft, "locations", "Review"), /0.25 and 3/);
});

test("package offers preserve the difference between inherited, unavailable and explicit client pricing", () => {
  const offers = { kitchen: { demo: "demo.kitchen", client: null }, painting: {}, tv: { client: "  bhk.tv " } };
  const draft = replaceEstimatorItem(configuration, "packages", "essential", { offers, inclusions: ["  Core fit-out", ""] });
  const result = estimatorPublication({ revision: 2, configuration }, draft, "packages", "Review mappings");
  assert.deepEqual(result.configuration.packages.essential.offers, { kitchen: { demo: "demo.kitchen", client: null }, tv: { client: "bhk.tv" } });
  assert.deepEqual(result.configuration.packages.essential.inclusions, ["Core fit-out"]);
});

test("publishing scope inclusions trims entries and preserves an explicitly cleared list", () => {
  for (const [entries, expected] of [[[" Pantry ", ""], ["Pantry"]], [[], []]]) {
    const draft = replaceEstimatorItem(configuration, "scopes", "full-home", { inclusions: entries });
    const result = estimatorPublication({ revision: 2, configuration }, draft, "scopes", "Update scope copy");
    assert.deepEqual(result.configuration.scopes["full-home"], { ...configuration.scopes["full-home"], inclusions: expected });
    assert.equal(result.configuration.packages, configuration.packages);
  }
});

test("a property checklist cannot publish a selected room without an item", () => {
  const draft = replaceEstimatorItem(configuration, "properties", "villa", { roomOptions: [{ id: "hall", name: "Hall", items: [] }] });
  assert.throws(() => estimatorPublication({ revision: 2, configuration }, draft, "properties", "Update room choices"), /Add an item to Hall/);
});
