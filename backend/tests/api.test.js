import request from "supertest";
import { describe, expect, test } from "vitest";
import { createApp } from "../src/app.js";
import { config } from "../src/config.js";
import { httpError } from "../src/repository.js";

const q = (value, unit) => ({ value, unit });
const designer = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const cfg = { superAdminUserId: designer, allowDemo: true, allowedOrigins: ["http://localhost:3000"], localApi: true };
const options = { logger: { info() {}, error() {} }, now: () => new Date("2026-12-02T00:00:00Z") };
const inputs = { width: q(8, "ft"), height: q(7, "ft"), quantity: 1 };
const offer = { id: "offer-a", origin: "DEMO", active: true, name: "Wardrobe", workCode: "wardrobe",
  formula: "work.front_area.v1", strategy: "APPROVED_WORK_RATE", purpose: "FINISHED_WORK",
  required: ["build"], includes: ["build"], publicInclusions: ["Delivery"], material: { name: "Commercial plywood" },
  confidentialRecipe: { rawCost: "375" } };
const rates = [{ id: "private-rev", offerId: offer.id, origin: "DEMO", active: true, status: "PUBLISHED",
  approvedBy: "tester", approvalEvidence: "private review note", approvedOn: "2026-01-01", effectiveFrom: "2026-01-01",
  unit: "ft2", includes: ["build", "markup"], amount: "1800", taxBasis: "exclusive",
  currency: "INR", strategy: "APPROVED_WORK_RATE", purpose: "FINISHED_WORK" }];
const data = { rooms: [{ id: "preview", name: "Bedroom" }], assets: [{ id: "preview", roomId: "preview",
  canonicalId: "private-scope", offers: [offer.id] }], offers: [offer], rates, currency: "INR" };
const app = createApp({ ...options, cfg, repo: {
  previewData: async () => data, work: async () => ({ id: "wardrobe" }), options: async () => [offer],
  admin: async id => id === "test-designer" ? { role: "DESIGNER" } : null,
}, identity: async (req, required) => { if (req.get("authorization") === "Bearer test-designer") return designer; if (required) throw httpError(401, "Authentication is required"); } });

describe("API trust boundary", () => {
  test("returns health from the Vercel app without a database connection", async () => {
    await request(app).get("/api/v1/health").expect(200, { data: { status: "ok" } });
  });
  test("returns only public selling fields", async () => {
    const response = await request(app).post("/api/v1/calculations/preview").set("Authorization", "Bearer test-designer").send({ offerId: offer.id, inputs }).expect(200);
    expect(response.body.data.total).toBe("100800.00");
    expect(response.body.data.lines[0].includedServices).toEqual(["Delivery"]);
    expect(response.text).not.toMatch(/rawCost|375|private-|approvalEvidence|markup|snapshot|recipe|scopeId/i);
    const materials = await request(app).get("/api/v1/work-types/wardrobe/options").expect(200);
    expect(materials.text).not.toMatch(/rawCost|375|includes|recipe/i);
  });
  test("prevents client-supplied prices and scope fields", async () => {
    await request(app).post("/api/v1/calculations/preview").set("Authorization", "Bearer test-designer").send({ offerId: offer.id, inputs, rate: 2 }).expect(400);
    await request(app).post("/api/v1/quotations/preview").set("Authorization", "Bearer test-designer").send({ projectId: "project",
      lines: [{ id: "1", assetId: "a", offerId: offer.id, inputs, scopeId: "forged" }] }).expect(400);
  });
  test("requires authentication before admin actions or saving", async () => {
    await request(app).get("/api/v1/admin/session").expect(401);
    await request(app).post("/api/v1/quotations").send({ projectId: "project",
      lines: [{ id: "1", assetId: "a", offerId: offer.id, inputs }] }).expect(401);
  });
  test("rejects untrusted origins and production demo configuration", async () => {
    await request(app).post("/api/v1/calculations/preview").set("Origin", "https://other.example").send({}).expect(403);
    expect(config({ NODE_ENV: "production", APP_ENV: "development", ALLOW_DEMO_PRICING: "true" }).allowDemo).toBe(false);
    expect(config({ APP_ENV: "development", VERCEL_ENV: "production", ALLOW_DEMO_PRICING: "true" }).allowDemo).toBe(false);
  });
});


