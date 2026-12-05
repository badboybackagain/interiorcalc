import request from "supertest";
import { expect, test, vi } from "vitest";
import { createApp } from "../src/app.js";
import { httpError } from "../src/repository.js";
import defaults from "../../frontend/src/lib/website-defaults.json" with { type: "json" };

const actor = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const website = "/api/v1/website";
const adminWebsite = "/api/v1/admin/website";
const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a7WQAAAAASUVORK5CYII=";

function fixture() {
  const settings = {};
  const sql = vi.fn(async (query, params) => {
    if (query.startsWith('INSERT INTO interior_calculator."AppSetting"')) settings[params[0]] = params[1];
  });
  const repo = { settings: async keys => Object.fromEntries(keys.filter(key => key in settings).map(key => [key, settings[key]])) };
  const app = createApp({
    cfg: { allowedOrigins: [], superAdminUserId: actor }, repo,
    logger: { info() {}, error() {} }, management: {
      change: run => run({ query: sql }),
      read: async (_statement, [keys]) => ({ rows: Object.entries(await repo.settings(keys)).map(([key, value]) => ({ key, value })) }),
    },
    identity: async req => {
      if (req.get("authorization") === "Bearer admin-test") return actor;
      if (req.get("authorization") === "Bearer non-admin") return "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
      throw httpError(401, "Authentication is required");
    },
  });
  return { api: request(app), sql };
}

test("Super Admin can publish public copy, with validation and no private fields", async () => {
  const { api, sql } = fixture();
  const content = { ...defaults,
    brand: { ...defaults.brand, name: "New Studio" },
    hero: { ...defaults.hero, title: "A test headline", imageUrl: "https://example.test/interiors.jpg" },
    footer: { ...defaults.footer, description: "Studio description for the footer.",
      navigation: { ...defaults.footer.navigation, cta: "Plan my project" },
      findUs: { title: "Visit our studio", phone: "+91 98765 43210", email: "hello@example.test", address: "Example studio\nPune", mapUrl: "https://example.test/map" },
    },
  };
  await api.get(adminWebsite + "/content").expect(401);
  await api.put(adminWebsite + "/content").set("Authorization", "Bearer non-admin").send(content).expect(403);
  const initial = await api.get(website + "/content").expect(200);
  expect(initial.body.data).toEqual({ content: null, faviconVersion: null, logoVersion: null });
  await api.put(adminWebsite + "/content").set("Authorization", "Bearer admin-test")
    .send({ ...content, hero: { ...content.hero, imageUrl: "javascript:alert(1)" } }).expect(400);
  for (const patch of [{ mapUrl: "javascript:alert(1)" }, { phone: "+91 98765 43210?bad" }, { email: "invalid-email" }]) {
    await api.put(adminWebsite + "/content").set("Authorization", "Bearer admin-test")
      .send({ ...content, footer: { ...content.footer, findUs: { ...content.footer.findUs, ...patch } } }).expect(400);
  }
  expect(sql).not.toHaveBeenCalled();

  await api.put(adminWebsite + "/content").set("Authorization", "Bearer admin-test").send(content).expect(200);
  const published = await api.get(website + "/content").expect(200).expect("Cache-Control", "no-store");
  expect(published.body.data).toEqual({ content, faviconVersion: null, logoVersion: null });
});

test("Super Admin can upload or remove the favicon, with PNG validation and versioning", async () => {
  const { api, sql } = fixture();
  const change = body => api.put(adminWebsite + "/favicon").set("Authorization", "Bearer admin-test").send(body);
  await api.get(website + "/favicon").expect(404);
  await api.put(adminWebsite + "/favicon").send({ png }).expect(401);
  await change({ png: Buffer.from("<svg></svg>").toString("base64") }).expect(400);
  const wide = Buffer.from(png, "base64");
  wide.writeUInt32BE(512, 16);
  await change({ png: wide.toString("base64") }).expect(400);
  expect(sql).not.toHaveBeenCalled();

  const saved = await change({ png }).expect(200);
  expect(saved.body.data.faviconVersion).toMatch(/^[a-f0-9]{16}$/);
  const publicSettings = await api.get(website + "/content").expect(200);
  expect(publicSettings.body.data).toEqual({ content: null, faviconVersion: saved.body.data.faviconVersion, logoVersion: null });
  const icon = await api.get(website + "/favicon").expect(200).expect("Content-Type", "image/png").expect("X-Content-Type-Options", "nosniff");
  expect(icon.body.toString("base64")).toBe(png);

  await change({ png: null }).expect(200);
  await api.get(website + "/favicon").expect(404);
});

test("a protected logo upload is available publicly and can be removed independently of the favicon", async () => {
  const { api } = fixture();
  const change = (asset, value) => api.put(`${adminWebsite}/${asset}`).set("Authorization", "Bearer admin-test").send({ png: value });
  await api.put(adminWebsite + "/logo").send({ png }).expect(401);
  await change("logo", "invalid").expect(400);
  const icon = await change("favicon", png).expect(200);
  const logo = await change("logo", png).expect(200);
  expect(logo.body.data.logoVersion).toMatch(/^[a-f0-9]{16}$/);
  const published = await api.get(website + "/content").expect(200);
  expect(published.body.data).toEqual({ content: null, logoVersion: logo.body.data.logoVersion, faviconVersion: icon.body.data.faviconVersion });
  const asset = await api.get(website + "/logo").expect(200).expect("Content-Type", "image/png");
  expect(asset.body.toString("base64")).toBe(png);
  await change("logo", null).expect(200);
  await api.get(website + "/logo").expect(404);
  await api.get(website + "/favicon").expect(200);
});
