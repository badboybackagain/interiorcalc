import request from "supertest";
import { expect, test, vi } from "vitest";
import { createApp } from "../src/app.js";
import defaults from "../src/data/estimator-defaults.json" with { type: "json" };
import { estimatorKey, validateConfiguration } from "../src/estimator-config.js";
import { httpError } from "../src/repository.js";
import { publicContactKey } from "../src/public-contact.js";
import { referencePricesKey } from "../src/reference-prices.js";

const actor = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const cfg = { superAdminUserId: actor, allowDemo: true, localApi: true, allowedOrigins: [] };
const logger = { info() {}, error() {} };
const identity = async req => {
  if (req.get("authorization") === "Bearer admin-test") return actor;
  throw httpError(401, "Authentication is required");
};
const selected = { propertyTypeId: "1-bhk", scopeId: "kitchen-wardrobes", packageId: "essential", locationId: "pune" };

test("public reference prices use only admin-published amounts, independent of calculated estimates", async () => {
  let stored;
  const query = vi.fn(async (sql, [key, value]) => {
    if (sql.startsWith("SELECT")) return { rows: stored ? [{ value: stored }] : [] };
    if (key === referencePricesKey) stored = value;
    return { rows: [] };
  });
  const estimatePricing = vi.fn();
  const app = createApp({ cfg, logger, identity, repo: { settings: async () => ({ [referencePricesKey]: stored }), estimatePricing },
    management: { read: async () => ({ rows: stored ? [{ key: referencePricesKey, value: stored }] : [] }), change: run => run({ query }) } });
  const api = request(app);
  const path = "/api/v1/admin/estimator/reference-prices";
  const options = "/api/v1/estimates/options";
  const put = body => api.put(path).set("Authorization", "Bearer admin-test").send(body);
  const row = { propertyTypeId: "2-bhk", locationId: "mumbai", packageId: "premium", minimum: "325000", maximum: "411000.5" };

  await api.get(path).expect(401);
  await api.put(path).send({ expectedRevision: 0, ranges: [row] }).expect(401);
  const initial = await api.get(path).set("Authorization", "Bearer admin-test").expect(200);
  expect(initial.body.data).toMatchObject({ revision: 0, ranges: [] });
  expect(initial.body.data.properties).toHaveLength(9);
  expect((await api.get(options).expect(200)).body.data.referencePrices).toEqual([]);
  for (const ranges of [[row, row], [{ ...row, minimum: "500000" }], [{ ...row, minimum: "invalid" }], [{ ...row, locationId: "unknown" }]]) {
    await put({ expectedRevision: 0, ranges }).expect(400);
  }
  expect(query).not.toHaveBeenCalled();
  await put({ expectedRevision: 0, ranges: [row] }).expect(200);
  const published = await api.get(options).expect(200).expect("Cache-Control", "no-store");
  expect(published.body.data.referencePrices).toEqual([{ ...row, minimum: "325000.00", maximum: "411000.50" }]);
  await put({ expectedRevision: 0, ranges: [] }).expect(409);
  await put({ expectedRevision: 1, ranges: [] }).expect(200);
  expect((await api.get(options).expect(200)).body.data.referencePrices).toEqual([]);
  expect(estimatePricing).not.toHaveBeenCalled();
});

test("only Super Admin can change public contact links, and saved changes reach the calculator", async () => {
  let stored;
  const query = vi.fn(async (_sql, [key, value]) => { if (key === publicContactKey) stored = value; });
  const management = {
    read: async () => ({ rows: stored ? [{ value: stored }] : [] }),
    change: run => run({ query }),
  };
  const repo = { settings: async keys => keys.includes(publicContactKey) ? { [publicContactKey]: stored } : {} };
  const app = createApp({ cfg, logger, identity, management, repo });
  const api = request(app);
  const path = "/api/v1/admin/estimator/contact";
  const publicOptions = "/api/v1/estimates/options";
  const admin = call => call.set("Authorization", "Bearer admin-test");
  const form = { whatsappNumber: "+91 98765 43210", consultationUrl: "https://example.test/book" };

  await api.get(path).expect(401);
  await api.put(path).send(form).expect(401);
  await admin(api.put(path)).send({ ...form, consultationUrl: "javascript:alert(1)" }).expect(400);
  await admin(api.put(path)).send({ ...form, whatsappNumber: "98765 43210" }).expect(400);
  expect(query).not.toHaveBeenCalled();
  const initial = await api.get(publicOptions).expect(200);
  expect(initial.body.data.contactLinks).toEqual({ whatsappUrl: null, consultationUrl: null });

  await admin(api.put(path)).send(form).expect(200);
  expect((await admin(api.get(path)).expect(200)).body.data).toEqual({ ...form, whatsappNumber: "+919876543210" });
  const published = await api.get(publicOptions).expect(200).expect("Cache-Control", "no-store");
  expect(published.body.data.contactLinks).toEqual({ whatsappUrl: "https://wa.me/919876543210", consultationUrl: form.consultationUrl });
  expect(query.mock.calls.some(([, params]) => params[2] === "PUBLIC_CONTACT_UPDATED")).toBe(true);

  await admin(api.put(path)).send({ whatsappNumber: "", consultationUrl: "" }).expect(200);
  const cleared = await api.get(publicOptions).expect(200);
  expect(cleared.body.data.contactLinks).toEqual({ whatsappUrl: null, consultationUrl: null });
});

test("public options describe all nine properties, packages and locations without pricing or private configuration", async () => {
  const price = vi.fn();
  const app = createApp({ cfg, logger, identity, repo: { settings: async () => ({}), estimatePricing: price } });
  const { body: { data } } = await request(app).get("/api/v1/estimates/options").expect(200);
  expect(data.properties.map(property => property.name)).toEqual([
    "1 BHK", "2 BHK", "3 BHK", "4 BHK & Above", "Villa", "Bungalow", "Penthouse", "Office", "Retail",
  ]);
  expect(data.properties.find(item => item.id === "office").scopes.map(scope => scope.id)).toEqual(["full-space", "specific-areas"]);
  expect(data.properties.find(item => item.id === "villa").scopes.map(scope => scope.id))
    .toEqual(["full-home", "kitchen-wardrobes", "specific-rooms"]);
  expect(data.packages.map(item => item.name)).toEqual(["Essential", "Premium", "Luxury"]);
  expect(data.locations.map(item => item.name)).toEqual(["Pune", "Mumbai", "Elsewhere in India"]);
  expect(JSON.stringify(data)).not.toMatch(/"(?:rate|minimum|maximum|total|multiplier|amount|offers|inputs|configuration|tax|range)"\s*:/i);
  expect(price).not.toHaveBeenCalled();
});

test("scope options use default inclusions for legacy settings and respect edited and cleared lists", async () => {
  const configuration = structuredClone(defaults);
  delete configuration.scopes["full-home"].inclusions;
  const app = createApp({ cfg, logger, repo: { settings: async () => ({ [estimatorKey]: { revision: 1, configuration } }) } });
  const scope = async () => (await request(app).get("/api/v1/estimates/options").expect(200))
    .body.data.properties.find(property => property.id === "1-bhk").scopes.find(item => item.id === "full-home");
  expect((await scope()).inclusions).toEqual(defaults.scopes["full-home"].inclusions);
  for (const inclusions of [["Cabinet installation"], []]) {
    configuration.scopes["full-home"].inclusions = inclusions;
    expect((await scope()).inclusions).toEqual(inclusions);
  }
});

test("public property preview shows configured items before fixed prices are activated without enabling item selection", async () => {
  const configuration = structuredClone(defaults);
  configuration.properties["1-bhk"].roomOptions = [{ id: "hall", name: "Hall", items: [
    { id: "shoe-cabinet", name: "Shoe cabinet", maxQuantity: 2 },
  ] }];
  const app = createApp({ cfg, logger, repo: { settings: async () => ({ [estimatorKey]: { revision: 1, configuration } }) } });
  const { body: { data } } = await request(app).get("/api/v1/estimates/options").expect(200);
  const apartment = data.properties.find(property => property.id === "1-bhk");
  expect(apartment.itemPreview).toEqual([{ name: "Hall", items: ["Shoe cabinet"] }]);
  expect(apartment).not.toHaveProperty("items");
  expect(apartment).not.toHaveProperty("pricedItems");
});

test("public pricing guide returns aggregate ranges only and leaves incomplete combinations unavailable", async () => {
  const settings = { [estimatorKey]: { revision: 1, configuration: defaults } };
  const estimatePricing = vi.fn(async (_keys, _date, select) => ({ template: select(settings), offers: [], rates: [] }));
  const app = createApp({ cfg, logger, identity, repo: { estimatePricing } });
  const { body: { data }, headers } = await request(app).get("/api/v1/estimates/guide").expect(200);
  expect(headers["cache-control"]).toBe("no-store");
  expect(data.demo).toBe(true);
  expect(data.properties.map(property => property.id)).toEqual(Object.keys(defaults.properties));
  expect(data.properties.find(property => property.id === "1-bhk").locations.pune.essential)
    .toMatchObject({ status: "unavailable", minimum: null, maximum: null, rooms: [] });
  expect(JSON.stringify(data)).not.toMatch(/"(?:rate|amount|offers|inputs|formula|configuration|tax|range|snapshot|recipe)"\s*:/i);
  expect(estimatePricing).toHaveBeenCalledTimes(1);
});

test("public guide does not evaluate synthetic pricing when development pricing is disabled", async () => {
  const settings = { [estimatorKey]: { revision: 1, configuration: defaults } };
  let selected;
  const estimatePricing = vi.fn(async (_keys, _date, select) => {
    selected = select(settings);
    return { template: selected, offers: [], rates: [] };
  });
  const app = createApp({ cfg: { ...cfg, allowDemo: false }, logger, identity, repo: { estimatePricing } });
  const { body: { data } } = await request(app).get("/api/v1/estimates/guide").expect(200);
  expect(data.demo).toBe(true);
  expect(selected.scopes).toEqual([]);
  expect(data.properties.flatMap(property => Object.values(property.locations).flatMap(Object.values))
    .every(estimate => estimate.status === "unavailable" && estimate.minimum === null && estimate.maximum === null)).toBe(true);
});

test("legacy and revised previews require Super Admin before input validation or selling-price lookup", async () => {
  const repo = { bhkPricing: vi.fn(), estimatePricing: vi.fn(), previewData: vi.fn(), quoteData: vi.fn() };
  const app = createApp({ cfg, logger, identity, repo });
  for (const path of ["/estimates/preview", "/admin/estimator/preview", "/calculations/preview", "/quotations/preview"]) {
    await request(app).post("/api/v1" + path).send(selected).expect(401);
  }
  for (const fn of Object.values(repo)) expect(fn).not.toHaveBeenCalled();
});

test("protected estimation validates selected IDs and rejects customer supplied price and contact fields", async () => {
  const estimatePricing = vi.fn(async (_keys, _date, select) => ({ template: select({}), offers: [], rates: [] }));
  const app = createApp({ cfg, logger, identity, repo: { estimatePricing } });
  const preview = body => request(app).post("/api/v1/admin/estimator/preview").set("Authorization", "Bearer admin-test").send(body);
  for (const key of ["discount", "amount", "contact", "tax", "measurements"]) await preview({ ...selected, [key]: 0 }).expect(400);
  expect(estimatePricing).not.toHaveBeenCalled();
  await preview({ ...selected, propertyTypeId: "office" }).expect(422);
  await preview({ ...selected, scopeId: "specific-rooms", roomIds: ["kitchen", "kitchen"] }).expect(422);
  await preview({ ...selected, scopeId: "specific-rooms", roomIds: ["reception"] }).expect(422);
  await preview({ ...selected, roomIds: ["kitchen"] }).expect(422);
  const { body: { data } } = await preview({ ...selected, scopeId: "specific-rooms", roomIds: ["kitchen"] }).expect(200);
  expect(data).toMatchObject({ status: "incomplete", minimum: null, maximum: null });
  expect(data.rooms.map(room => room.id)).toEqual(["kitchen"]);
});

test("legacy template edits do not change or invalidate a published revised estimator layout", async () => {
  const configuration = structuredClone(defaults);
  configuration.properties["1-bhk"].measurements = {
    "primary:wardrobe-wall": { width: { value: 9, unit: "ft" }, height: { value: 7, unit: "ft" }, quantity: 1 },
  };
  const settings = {
    [estimatorKey]: { revision: 1, configuration },
    "bhk-template:1-bhk": { rooms: ["living", "kitchen", "bedroom-2"] },
  };
  const estimatePricing = async (_keys, _date, select) => ({ template: select(settings), offers: [], rates: [] });
  const app = createApp({ cfg, logger, identity, repo: { estimatePricing, settings: async () => settings } });
  const options = await request(app).get("/api/v1/estimates/options").expect(200);
  expect(options.body.data.properties[0].rooms.map(room => room.id)).toEqual(["living", "kitchen", "primary"]);
  await request(app).post("/api/v1/admin/estimator/preview").set("Authorization", "Bearer admin-test")
    .send({ ...selected, scopeId: "specific-rooms", roomIds: ["primary"] }).expect(200);
});

test.each([["finish.paint_wall"], ["kitchen.base"]])("the kitchen and wardrobes bundle requires both categories (%j)", workCode => {
  const configuration = structuredClone(defaults);
  configuration.scopes["kitchen-wardrobes"].workCodes = [workCode];
  expect(() => validateConfiguration(configuration)).toThrow(/kitchen and wardrobe/i);
});

test("fixed public BHK types retain their compatible baseline layout", () => {
  const configuration = structuredClone(defaults);
  configuration.properties["1-bhk"].baseBhk = "4-bhk";
  expect(() => validateConfiguration(configuration)).toThrow(/BHK layout/i);
});

test("published scope inclusions and property room options remain compatible with the live estimator", async () => {
  const configuration = structuredClone(defaults);
  configuration.scopes["full-home"].inclusions = ["Configured rooms"];
  configuration.properties["1-bhk"].roomOptions = [{ id: "hall", name: "Hall", items: [
    { id: "shoe-cabinet", name: "Shoe cabinet", maxQuantity: 2, kitchenWardrobes: false },
  ] }];
  const settings = { [estimatorKey]: { revision: 3, configuration } };
  const repo = { settings: async () => settings,
    estimatePricing: async (_keys, _date, select) => ({ template: select(settings), offers: [], rates: [] }) };
  const management = { read: async () => ({ rows: [{ value: settings[estimatorKey] }] }) };
  const api = request(createApp({ cfg: { ...cfg, allowDemo: false, deployment: true }, logger, identity, repo, management }));
  const { body: { data: options } } = await api.get("/api/v1/estimates/options").expect(200);
  expect(options.properties).toHaveLength(9);
  const apartment = options.properties.find(property => property.id === "1-bhk");
  expect(apartment.itemPreview).toEqual([{ name: "Hall", items: ["Shoe cabinet"] }]);
  expect(apartment).not.toHaveProperty("items");
  const { body: { data: guide } } = await api.get("/api/v1/estimates/guide").expect(200);
  expect(guide.properties[0].locations.pune.essential.minimum).toBeNull();
  const { body: { data: admin } } = await api.get("/api/v1/admin/estimator/configuration")
    .set("Authorization", "Bearer admin-test").expect(200);
  expect(admin.configuration).toEqual(configuration);
});
