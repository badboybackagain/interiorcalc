import request from "supertest";
import { expect, test, vi } from "vitest";
import { createApp } from "../src/app.js";

const cfg = { superAdminUserId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", allowDemo: true, localApi: true, allowedOrigins: [] };
const logger = { info() {}, error() {} };
const adminIdentity = async () => cfg.superAdminUserId;

test("the legacy four-type list remains public and its amount requires the Super Admin", async () => {
  const identity = vi.fn(adminIdentity);
  const bhkPricing = vi.fn(async (_id, _date, select) => ({ template: select(), offers: [], rates: [] }));
  const app = createApp({ cfg, logger, identity, repo: { bhkPricing } });
  const listed = await request(app).get("/api/v1/property-types").expect(200);
  expect(listed.body.data.map(item => item.id)).toEqual(["1-bhk", "2-bhk", "3-bhk", "4-bhk"]);
  expect(identity).not.toHaveBeenCalled();
  const res = await request(app).post("/api/v1/estimates/preview").send({ propertyTypeId: "1-bhk" }).expect(200);
  expect(res.body.data).toMatchObject({ status: "incomplete", total: null, bedroomCount: 1, roomCount: 3 });
  expect(res.body.data.missing.length).toBeGreaterThan(0);
  expect(bhkPricing).toHaveBeenCalledOnce();
  expect(identity).toHaveBeenCalledOnce();
});

test("rejects unsupported BHK selections and extra inputs before looking up prices", async () => {
  const bhkPricing = vi.fn();
  const app = createApp({ cfg, logger, identity: adminIdentity, repo: { bhkPricing } });
  for (const body of [{ propertyTypeId: "5-bhk" },
    { propertyTypeId: "1-bhk", price: 0 }, { propertyTypeId: "2-bhk", measurements: [] },
    { propertyTypeId: "3-bhk", discount: 1 }, { propertyTypeId: "4-bhk", projectId: "demo.project.apartment" }]) {
    await request(app).post("/api/v1/estimates/preview").send(body).expect(400);
  }
  await request(app).post("/api/v1/estimates/preview?discount=1").send({ propertyTypeId: "1-bhk" }).expect(400);
  expect(bhkPricing).not.toHaveBeenCalled();
});

test("legacy custom estimates and project routes require Super Admin authorization", async () => {
  const repo = { previewData: vi.fn(), quoteData: vi.fn(), projects: vi.fn(), saveQuote: vi.fn() };
  const app = createApp({ cfg, logger, repo, identity: async () => "someone-outside-the-admin-policy" });
  await request(app).get("/api/v1/projects").expect(403);
  await request(app).get("/api/v1/projects/demo.project.apartment").expect(403);
  for (const path of ["/calculations/preview", "/quotations/preview", "/quotations"]) {
    await request(app).post("/api/v1" + path).send({}).expect(403);
  }
  for (const fn of [repo.previewData, repo.quoteData, repo.projects, repo.saveQuote]) expect(fn).not.toHaveBeenCalled();
});

test("hosted legacy BHK previews retain the production abuse-protection gate", async () => {
  const bhkPricing = vi.fn();
  const app = createApp({ cfg: { ...cfg, localApi: false, firewallConfigured: false }, logger, identity: adminIdentity, repo: { bhkPricing } });
  await request(app).post("/api/v1/estimates/preview").send({ propertyTypeId: "1-bhk" }).expect(503);
  expect(bhkPricing).not.toHaveBeenCalled();
});

test.each([
  ["a rate in an incompatible unit", "FINISHED_WORK", "ft2"],
  ["an accessory", "ACCESSORY", "rft"],
])("%s cannot price a required BHK service", async (_case, purpose, unit) => {
  const id = "demo.kitchen";
  const offer = { id, workCode: "kitchen.base", configurationId: null, formula: "work.running_length.v1",
    name: "Kitchen cabinet", origin: "DEMO", active: true, purpose, strategy: "APPROVED_WORK_RATE",
    includes: ["cabinet"], required: ["cabinet"] };
  const rate = { offerId: id, origin: "DEMO", active: true, status: "PUBLISHED", approvedBy: "fixture",
    approvalEvidence: "Test", approvedOn: "2026-01-01", effectiveFrom: "2026-01-01", amount: "100",
    unit, currency: "INR", taxBasis: "exclusive", purpose: offer.purpose, strategy: offer.strategy, includes: ["cabinet"] };
  const repo = { bhkPricing: async (_id, _date, select) => ({ template: select(), offers: [offer], rates: [rate] }) };
  const app = createApp({ cfg, logger, identity: adminIdentity, repo });
  const { body: { data } } = await request(app).post("/api/v1/estimates/preview").send({ propertyTypeId: "1-bhk" }).expect(200);
  expect(data).toMatchObject({ status: "incomplete", total: null });
  expect(data.missing).toContainEqual({ lineId: "kitchen:base-cabinet-run", reason: "missing_selling_rate" });
  expect(data.rooms.find(room => room.id === "kitchen").services[0].amount).toBeNull();
});


