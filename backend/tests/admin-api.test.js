import request from "supertest";
import { expect, test, vi } from "vitest";
import { createApp } from "../src/app.js";
import { httpError } from "../src/repository.js";

const designated = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const other = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const logger = { info() {}, error() {} };
const cfg = { allowDemo: true, localApi: true, allowedOrigins: [], superAdminUserId: designated };
const fakeIdentity = async req => {
  switch (req.get("authorization")) {
    case "Bearer designated": return designated;
    case "Bearer other": return other;
    default: throw httpError(401, "A valid bearer token is required");
  }
};

test("the single configured Supabase identity is the only privileged account", async () => {
  const roles = vi.fn(async () => ({ role: "OWNER" }));
  const app = createApp({ cfg, logger, repo: { admin: roles }, identity: fakeIdentity });
  const endpoint = "/api/v1/admin/session";
  await request(app).get(endpoint).expect(401);
  await request(app).get(endpoint).set("Authorization", "Bearer invalid").expect(401);
  await request(app).get(endpoint).set("Authorization", "Bearer other").expect(403);
  await request(app).get(endpoint).set("Authorization", "Bearer designated").expect(200, { data: { authorized: true } });
  expect(roles).not.toHaveBeenCalled();
  const unavailable = createApp({ cfg: { ...cfg, superAdminUserId: undefined }, logger, identity: fakeIdentity });
  await request(unavailable).get(endpoint).set("Authorization", "Bearer designated").expect(503);
  const missingAuth = createApp({ cfg, logger });
  await request(missingAuth).get(endpoint).set("Authorization", "Bearer designated").expect(503);
});

test("admin login returns a bearer token only for the designated Supabase user", async () => {
  const identity = Object.assign(fakeIdentity, { signInWithPassword: vi.fn(async email => ({
    userId: email === "owner@example.com" ? designated : other, accessToken: "admin-session-token", expiresAt: 1800000000,
  })) });
  const app = createApp({ cfg, logger, identity });
  await request(app).post("/api/v1/admin/login").send({ email: "other@example.com", password: "not-logged" }).expect(403);
  const accepted = await request(app).post("/api/v1/admin/login").send({ email: "owner@example.com", password: "not-logged" })
    .expect("Cache-Control", "no-store").expect(200);
  expect(accepted.body.data).toEqual({ accessToken: "admin-session-token", expiresAt: 1800000000 });
  expect(identity.signInWithPassword).toHaveBeenCalledTimes(2);
});

test("WhatsApp integration settings require the designated Super Admin and never return credentials", async () => {
  const settings = { publicConfig: vi.fn(async () => ({ configured: true, hasAccessToken: true, gatewayUrl: "https://wasmsnext.nirosha.org", waAccountId: 7 })),
    save: vi.fn(async () => ({ configured: true, hasAccessToken: true })) };
  const app = createApp({ cfg, logger, identity: fakeIdentity, whatsappSettings: settings });
  const endpoint = "/api/v1/admin/integrations/whatsapp";
  await request(app).get(endpoint).expect(401);
  await request(app).get(endpoint).set("Authorization", "Bearer other").expect(403);
  const response = await request(app).get(endpoint).set("Authorization", "Bearer designated").expect("Cache-Control", "no-store").expect(200);
  expect(response.body.data).toMatchObject({ configured: true, hasAccessToken: true });
  expect(JSON.stringify(response.body)).not.toContain("accessToken");
  await request(app).put(endpoint).set("Authorization", "Bearer designated").send({ accessToken: "replacement-secret" }).expect(200);
  expect(settings.save).toHaveBeenCalledWith({ accessToken: "replacement-secret" }, designated);
});

test("protected catalogue management validates payloads and uses the verified actor", async () => {
  const create = vi.fn(async (_resource, body) => body);
  const app = createApp({ cfg, logger, identity: fakeIdentity, management: { create } });
  const endpoint = "/api/v1/admin/catalogue/brands";
  await request(app).post(endpoint).set("Authorization", "Bearer other").send({ id: "brand", name: "Test" }).expect(403);
  await request(app).post(endpoint).set("Authorization", "Bearer designated").send({ id: "brand", name: "Test", role: "OWNER" }).expect(400);
  expect(create).not.toHaveBeenCalled();
  await request(app).post(endpoint).set("Authorization", "Bearer designated").send({ id: "brand", name: "Test" }).expect(201);
  expect(create).toHaveBeenCalledWith("brands", { id: "brand", name: "Test" }, designated);
});
