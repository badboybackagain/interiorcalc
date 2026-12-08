import request from "supertest";
import { expect, test, vi } from "vitest";
import { createApp } from "../src/app.js";
import { config } from "../src/config.js";
import { httpError } from "../src/repository.js";

const id = "e8140735-4d7b-4d29-840b-c77ee8311545";
const actor = "a1ea92be-3837-4a02-9eb8-d242f64cb312";
const cfg = { localApi: true, allowedOrigins: [], whatsappSettingsEncryptionKey: Buffer.alloc(32, 6).toString("base64"), superAdminUserId: actor };
const logger = { info() {}, error() {} };
const fakePdf = Buffer.from("%PDF-1.4 test");

test("hosted OTP accepts the deployed origin and still requires the enquiry firewall", async () => {
  const origin = "https://quote.example.com";
  const env = { VERCEL: "1", VERCEL_ENV: "production", VERCEL_PROJECT_PRODUCTION_URL: "quote.example.com",
    FRONTEND_URL: "https://secondary.example.com/", WHATSAPP_SETTINGS_ENCRYPTION_KEY: cfg.whatsappSettingsEncryptionKey };
  const otp = { start: vi.fn() };
  const build = overrides => createApp({ cfg: config({ ...env, ...overrides }), logger, otp });
  const session = (app, from) => request(app).post("/api/v1/otp/session").set("Origin", from).send({ website: "" });
  const enabled = build({ ENQUIRY_FIREWALL_CONFIGURED: "true" });
  const allowed = await session(enabled, origin).expect(204).expect("Access-Control-Allow-Origin", origin);
  expect(allowed.headers["set-cookie"][0]).toContain("Secure");
  await session(enabled, "https://secondary.example.com").expect(204);
  await session(enabled, "https://quote.example.com.unrelated.test").expect(403);
  await session(build({}), origin).expect(503);
  const preview = build({ VERCEL_ENV: "preview", VERCEL_URL: "quote-pr.vercel.app", ENQUIRY_FIREWALL_CONFIGURED: "true" });
  await session(preview, "https://quote-pr.vercel.app").expect(204);
  await session(preview, origin).expect(403);
  expect(otp.start).not.toHaveBeenCalled();
});

test("local quotation tests require the designated admin and explicit recipient consent", async () => {
  const queueLocalTest = vi.fn(async () => ({ status: "pending_upload" }));
  const identity = async req => {
    if (req.get("Authorization") === "Bearer admin-fixture") return actor;
    throw httpError(401, "Authentication is required");
  };
  const whatsappSettings = { credentials: async () => ({ token: "mock-only", waAccountId: 1 }) };
  const args = { logger, identity, whatsappSettings, quotations: { queueLocalTest } };
  const app = createApp({ ...args, cfg });
  const publicApp = createApp({ ...args, cfg: { ...cfg, localApi: false, deployment: true } });
  const path = `/api/v1/admin/enquiries/${id}/quotation-test`;
  const input = { authorized: true, phone: "+12025550123" };
  const post = (application, body) => request(application).post(path).set("Authorization", "Bearer admin-fixture").send(body);
  await request(app).post(path).send(input).expect(401);
  await post(publicApp, input).expect(404);
  await post(app, { ...input, authorized: false }).expect(400);
  expect(queueLocalTest).not.toHaveBeenCalled();
  await post(app, input).expect(202);
  expect(queueLocalTest).toHaveBeenCalledOnce();
  expect(queueLocalTest).toHaveBeenCalledWith(id, input.phone, actor);
});

test("OTP needs a server-issued cookie and the honeypot rejects requests before dispatch", async () => {
  const otp = { start: vi.fn(async () => ({ status: "pending" })), resend: vi.fn(async () => ({ status: "pending" })) };
  const app = createApp({ cfg, logger, otp });
  const path = "/api/v1/otp";
  await request(app).post(path + "/start").set("Cookie", "ic_otp_session=" + "a".repeat(43)).send({}).expect(403);
  const browser = request.agent(app);
  const session = await browser.post(path + "/session").send({ website: "" }).expect(204);
  expect(session.headers["set-cookie"][0]).toContain("HttpOnly");
  await browser.post(path + "/start").send({ website: "filled" }).expect(400);
  await browser.post(path + `/${id}/resend`).send({ website: "filled" }).expect(400);
  expect(otp.start).not.toHaveBeenCalled();
  expect(otp.resend).not.toHaveBeenCalled();
  await browser.post(path + "/start").send({ website: "", contact: {} }).expect(202);
  expect(otp.start.mock.calls[0][0].body).toEqual({ contact: {} });
});

test("the owner receives status only and PDF downloads require the designated administrator", async () => {
  let ownerHash;
  const get = vi.fn(async (_id, hash, admin) => admin || hash === ownerHash ? { ready: true, status: "accepted", reference: "EST-FIXTURE", pdf: fakePdf } : null);
  const identity = async req => {
    if (req.get("Authorization") === "Bearer admin-fixture") return actor;
    throw httpError(401, "Authentication is required");
  };
  const otp = { sessionHash: nonce => nonce };
  const app = createApp({ cfg, logger, identity, otp, quotations: { get } });
  const path = `/api/v1/enquiries/${id}/quotation`;
  await request(app).get(path).expect(403);
  await request(app).get(path + "/pdf").expect(404);
  const owner = request.agent(app);
  const issued = await owner.post("/api/v1/otp/session").expect(204);
  ownerHash = issued.headers["set-cookie"][0].split("=")[1].split(".")[0];
  const stranger = request.agent(app);
  await stranger.post("/api/v1/otp/session").expect(204);
  await stranger.get(path).expect(404);
  await owner.get(path).expect(200).expect(({ body }) => {
    expect(body.data).toEqual({ ready: true, status: "accepted", reference: "EST-FIXTURE" });
  });
  await owner.get(path + "/pdf?download=1").expect(404);
  const file = await request(app).get(`/api/v1/admin/enquiries/${id}/quotation/pdf?download=1`)
    .set("Authorization", "Bearer admin-fixture").expect(200).expect("Content-Type", /application\/pdf/)
    .expect("Content-Disposition", 'attachment; filename="3Delevate_quotation.pdf"').expect("Cache-Control", "private, no-store");
  expect(file.headers["content-length"]).toBe(String(fakePdf.length));
});

test("only the designated admin can read, update and preview document branding", async () => {
  const state = new Map();
  const management = {
    read: async (_sql, [keys]) => ({ rows: keys.filter(key => state.has(key)).map(key => ({ key, value: state.get(key) })) }),
    change: async work => work({ query: async (sql, [key, value]) => {
      if (sql.startsWith('INSERT INTO interior_calculator."AppSetting"')) state.set(key, value);
      return { rows: [] };
    } }),
  };
  const identity = async req => {
    if (!req.get("Authorization")) throw httpError(401, "Authentication is required");
    return req.get("Authorization") === "Bearer admin-fixture" ? actor : id;
  };
  const app = createApp({ cfg, logger, identity, management });
  const root = "/api/v1/admin/quotation";
  await request(app).get(root + "/settings").expect(401);
  await request(app).get(root + "/preview").set("Authorization", "Bearer different-user").expect(403);
  const authorized = req => req.set("Authorization", "Bearer admin-fixture");
  const { body } = await authorized(request(app).get(root + "/settings")).expect(200);
  const { hasLogo, ...branding } = body.data;
  expect(hasLogo).toBe(false);
  const preview = request(app).post(root + "/preview");
  await request(app).post(root + "/preview").send(branding).expect(401);
  await authorized(request(app).get(root + "/preview?template=detailed")).expect(400);
  await authorized(preview).send({ ...branding, pdfTitle: "Unsaved design quotation" }).expect(200)
    .expect(({ body: result }) => {
      const pdf = Buffer.from(result.data.pdf, "base64").toString("latin1");
      expect(pdf).toContain("Unsaved design quotation");
      expect(pdf.match(/\/Type \/Page\b/g)).toHaveLength(1);
    });
  expect(state.size).toBe(0);
  await authorized(request(app).put(root + "/settings")).send({ ...branding, companyName: "Quotation Test Studio", website: "https://example.com", email: "studio@example.com" }).expect(200);
  await authorized(request(app).get(root + "/settings")).expect(200).expect(({ body: result }) => {
    expect(result.data.companyName).toBe("Quotation Test Studio");
    expect(result.data.pdfTitle).toBe("Your interior quotation");
  });
  await authorized(request(app).put(root + "/logo")).send({ png: "bad-data" }).expect(400);
  await authorized(request(app).get(root + "/preview")).expect(200).expect(({ body: result }) => {
    expect(Buffer.from(result.data.pdf, "base64").subarray(0, 5).toString()).toBe("%PDF-");
  });
  const [activeKey, saved] = state.entries().next().value;
  state.set(activeKey, { ...saved, template: "detailed" });
  await authorized(request(app).get(root + "/settings")).expect(200).expect(({ body: result }) => {
    expect(result.data).toMatchObject({ template: "standard", companyName: "Quotation Test Studio" });
  });
});
