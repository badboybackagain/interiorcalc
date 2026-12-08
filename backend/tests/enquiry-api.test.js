import request from "supertest";
import { expect, test, vi } from "vitest";
import { createApp } from "../src/app.js";
import { httpError } from "../src/repository.js";
import { issueEstimatorSession } from "../src/estimator-session.js";
import { fixedPricesKey } from "../src/fixed-estimator-prices.js";

const key = "c206dbe8-89f6-4fbe-8d50-11bf45cc181a";
const leadId = "e8140735-4d7b-4d29-840b-c77ee8311545";
const admin = "a1ea92be-3837-4a02-9eb8-d242f64cb312";
const logger = { info() {}, error() {} };
const cfg = { localApi: true, allowDemo: true, allowedOrigins: [], superAdminUserId: admin, whatsappSettingsEncryptionKey: Buffer.alloc(32, 7).toString("base64") };
const cookie = "ic_otp_session=" + issueEstimatorSession(cfg.whatsappSettingsEncryptionKey);
const selection = { propertyTypeId: "1-bhk", scopeId: "specific-rooms", packageId: "essential", locationId: "pune", roomIds: ["kitchen"] };
const body = { selection, contact: { name: "  Asha   Test ", whatsappNumber: "98765 01234", locality: "  Test locality ", consent: true } };
const offer = { id: "demo.kitchen", workCode: "kitchen.base", configurationId: null, formula: "work.running_length.v1",
  name: "Kitchen cabinet", origin: "DEMO", active: true, purpose: "FINISHED_WORK", strategy: "APPROVED_WORK_RATE",
  includes: ["cabinet"], required: ["cabinet"] };
const rate = { id: "test.selling.1", offerId: offer.id, origin: "DEMO", active: true, status: "PUBLISHED", approvedBy: "fixture",
  approvalEvidence: "Test", approvedOn: "2020-01-01", effectiveFrom: "2020-01-01", amount: "100", unit: "ft",
  currency: "INR", taxBasis: "exclusive", purpose: offer.purpose, strategy: offer.strategy, includes: ["cabinet"] };
const repo = { estimatePricing: async (_keys, _date, select) => ({ template: select({}), offers: [offer], rates: [rate] }) };
const otp = { sessionHash: () => "test-session", assertSubmission: vi.fn(async binding => ({ ...binding, phoneHash: "synthetic-phone-hash" })), consume: vi.fn(async () => true) };
const identity = async req => {
  if (req.get("authorization") === "Bearer admin-test") return admin;
  if (req.get("authorization") === "Bearer other-test") return "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  throw httpError(401, "Authentication is required");
};
const send = (app, data = body, idempotencyKey = key) => request(app).post("/api/v1/enquiries").set("Idempotency-Key", idempotencyKey)
  .set("Cookie", cookie).send(data);

test("validates consent, contact fields, request shape and random idempotency key before accessing lead data", async () => {
  const findSubmission = vi.fn();
  const app = createApp({ cfg, logger, identity, repo, enquiries: { findSubmission } });
  await request(app).post("/api/v1/enquiries").send(body).expect(400);
  await send(app, body, "predictable").expect(400);
  for (const contact of [{ ...body.contact, consent: false }, { ...body.contact, name: "123" },
    { ...body.contact, whatsappNumber: "1234567890" }, { ...body.contact, whatsappNumber: "+91 1234567890" },
    { ...body.contact, locality: "invalid\naddress" }, { ...body.contact, consent: "true" }]) {
    await send(app, { selection, contact }).expect(400);
  }
  await send(app, { ...body, price: 1 }).expect(400);
  await send(app, { ...body, selection: { ...selection, measurements: {} } }).expect(400);
  expect(findSubmission).not.toHaveBeenCalled();
});

test("reveals the stored contact-safe estimate and does not require any webhook setup", async () => {
  const enquiries = { findSubmission: vi.fn(async () => null),
    save: vi.fn(async entry => ({ created: true, row: { id: leadId, requestHash: entry.requestHash,
      notificationStatus: entry.notificationStatus, snapshot: entry.snapshot } })) };
  const app = createApp({ cfg, logger, identity, repo, enquiries, otp });
  const response = await send(app).expect("Cache-Control", "no-store").expect(201);
  expect(response.body.data).toMatchObject({ enquiryId: leadId, notificationStatus: "not_configured",
    estimate: { minimum: "1170.00", maximum: "1430.00", currency: "INR" } });
  expect(response.body.data).not.toHaveProperty("snapshot");
  expect(response.body.data).not.toHaveProperty("contact");
  expect(enquiries.save.mock.calls[0][0]).toMatchObject({ contact: { name: "Asha Test", whatsappNumber: "+919876501234",
    locality: "Test locality", consent: true }, notificationStatus: "not_configured",
    snapshot: { quote: { lines: [{ rateRevisionId: "test.selling.1" }] } } });
  expect(enquiries.save.mock.calls[0][0].verification).toMatchObject({ sessionHash: "test-session", requestHash: expect.any(String) });
});

test("a failed save, an incomplete estimate and an unprotected hosted signup reveal no price", async () => {
  const save = vi.fn(async () => { throw new Error("Test database failure"); });
  const enquiries = { findSubmission: async () => null, save };
  const app = createApp({ cfg, logger, identity, repo, enquiries, otp });
  const failed = await send(app).expect("Cache-Control", "no-store").expect(500);
  expect(failed.body).toEqual({ error: { message: "Internal server error" } });
  const unavailable = await send(app, { ...body, selection: { ...selection, propertyTypeId: "retail", scopeId: "full-space", roomIds: undefined } })
    .expect(422);
  expect(unavailable.body.error.message).toMatch(/unavailable/i);
  expect(unavailable.body).not.toHaveProperty("data");
  const hosted = createApp({ cfg: { ...cfg, localApi: false, firewallConfigured: true }, logger, identity, repo, enquiries });
  await send(hosted).expect(503);
  expect(save).toHaveBeenCalledTimes(1);
});

test("a newly committed hosted enquiry starts only its own quotation without waiting for a scheduler", async () => {
  let stored;
  const enquiries = { findSubmission: async () => stored,
    save: async entry => ({ created: true, row: stored = { ...entry, id: leadId } }) };
  const claim = vi.fn(async () => null);
  const deferQuotation = vi.fn();
  const fixedSelection = { ...selection, roomIds: ["suggested-kitchen"], items: [{ id: "option:suggested-kitchen-cabinets", quantity: 1 }] };
  const pricing = { estimatePricing: async (_keys, _date, select) => ({ template: select({
    [fixedPricesKey]: { revision: 1, active: true, prices: { "1-bhk/essential/pune": { "option:suggested-kitchen-cabinets": "10000" } } },
  }), offers: [], rates: [] }) };
  const app = createApp({ cfg: { ...cfg, localApi: false, allowDemo: false, deployment: true, enquiryFirewallConfigured: true },
    logger, identity, repo: pricing, enquiries, otp, quotations: { claim }, deferQuotation });
  await send(app, { ...body, selection: fixedSelection }).expect(201);
  expect(deferQuotation).toHaveBeenCalledOnce();
  await deferQuotation.mock.calls[0][0];
  expect(claim).toHaveBeenCalledExactlyOnceWith(leadId);
  await send(app, { ...body, selection: fixedSelection }).expect(200);
  expect(deferQuotation).toHaveBeenCalledOnce();
});

test("enquiry management requires the designated Super Admin and has no public lookup", async () => {
  const detail = vi.fn(async () => ({ id: leadId, status: "new" }));
  const app = createApp({ cfg, logger, identity, enquiries: { detail } });
  await request(app).get("/api/v1/enquiries/" + leadId).expect(404);
  await request(app).get("/api/v1/admin/enquiries/" + leadId).expect(401);
  await request(app).get("/api/v1/admin/enquiries/" + leadId).set("Authorization", "Bearer other-test").expect(403);
  await request(app).get("/api/v1/admin/enquiries/" + leadId).set("Authorization", "Bearer admin-test")
    .expect("Cache-Control", "no-store").expect(200, { data: { id: leadId, status: "new" } });
  expect(detail).toHaveBeenCalledExactlyOnceWith(leadId);
});

test("a valid direct enquiry submission cannot bypass WhatsApp verification", async () => {
  const save = vi.fn();
  const enquiries = { findSubmission: vi.fn(async () => null), save };
  const app = createApp({ cfg, logger, identity, repo, enquiries });
  await request(app).post("/api/v1/enquiries").set("Idempotency-Key", key).send(body).expect(403);
  await send(app).expect(503);
  expect(save).not.toHaveBeenCalled();
});

test("OTP start returns only allowlisted provider validation diagnostics", async () => {
  const otpService = { start: vi.fn(async () => { throw Object.assign(httpError(422, "WASMSNext rejected the requested WhatsApp channel"), {
    providerCode: "validation_failed", providerFields: ["channels"],
  }); }) };
  const app = createApp({ cfg, logger, identity, repo, otp: otpService });
  const response = await request(app).post("/api/v1/otp/start").set("Idempotency-Key", key)
    .set("Cookie", cookie).send(body).expect(422);
  expect(response.body).toEqual({ error: { message: "WASMSNext rejected the requested WhatsApp channel",
    diagnostics: { code: "validation_failed", fields: ["channels"] } } });
  expect(JSON.stringify(response.body)).not.toContain("private");
});
