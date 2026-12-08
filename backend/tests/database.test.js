import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import request from "supertest";
import { createDatabase, transaction } from "../src/db.js";
import { adminManagement } from "../src/admin-management.js";
import { createApp } from "../src/app.js";
import { postgresRepository, httpError } from "../src/repository.js";
import { pricingService } from "../src/pricing-service.js";
import { insertSeedRows, seed } from "../scripts/seed.js";
import { catalogueCases, cataloguePricingPlan, seedCataloguePricing, verifyCataloguePricing } from "../scripts/catalogue-pricing.js";
import { estimate } from "../src/engine/quote.js";
import { calculateInteriorEstimate } from "../src/interior-estimator.js";
import { resolveEstimatorLayout } from "../src/estimator-config.js";
import { enquiryRepository } from "../src/enquiry-repository.js";
import { createLeadWebhook } from "../src/lead-webhook.js";
import { enquirySubmissionHash, parseEnquirySubmission } from "../src/enquiries.js";
import { whatsappOtpRepository } from "../src/whatsapp-otp-repository.js";
import { createWhatsAppOtp } from "../src/whatsapp-otp.js";
import { issueEstimatorSession } from "../src/estimator-session.js";
import { quotationRepository } from "../src/quotation-repository.js";
import { runCustomerQuotations } from "../src/quotation-delivery.js";
import bhkTemplates from "../src/data/bhk-templates.json" with { type: "json" };

const url = process.env.INTERIOR_TEST_DATABASE_URL;
const target = url ? new URL(url) : null;
if (target && (target.hostname !== "127.0.0.1" || !/^\/interior_phase4_test(?:_\d+)?$/.test(target.pathname) ||
    target.port !== "55437" || target.searchParams.get("schema") !== "interior_calculator")) {
  throw new Error("Database tests require a new disposable localhost database on the documented test port");
}

const date = value => new Date(value + "T00:00:00Z");
const actor = "8999bc55-805a-422b-9816-a53e645f4ad3";
const owner = "94509410-48c0-453a-9bee-b87c1a4d1d40";
const valid = new Set([actor, owner, "a0042ad9-b196-4ae3-8e86-d9d31361b62a"]);
const logger = { info() {}, error(error) { console.error(error); } };
const adminIdentity = async () => actor;
const q = (value, unit) => ({ value, unit });
const inputs = { width: q(8, "ft"), height: q(7, "ft"), quantity: 1 };
const painting = { width: q(10, "ft"), height: q(8, "ft"), quantity: 1,
  openings: [{ width: q(3, "ft"), height: q(7, "ft") }] };
const line = (id, assetId, offerId, inputs) => ({ id, assetId, offerId, inputs });
const enquiryInput = {
  selection: { propertyTypeId: "1-bhk", scopeId: "specific-rooms", roomIds: ["kitchen"], packageId: "essential", locationId: "pune" },
  contact: { name: "Enquiry test fixture", whatsappNumber: "+12025550123", locality: "Example", consent: true },
};
const otpEncryptionKey = Buffer.alloc(32, 9).toString("base64");
const otpCookie = "ic_otp_session=" + issueEstimatorSession(otpEncryptionKey);
const testOtp = getDb => ({
  sessionHash: token => createHash("sha256").update(token || "").digest("hex"),
  async start({ body, idempotencyKey, sessionToken }) {
    const input = parseEnquirySubmission(body);
    const sessionHash = this.sessionHash(sessionToken);
    const requestHash = enquirySubmissionHash(input);
    const phoneHash = createHash("sha256").update(input.contact.whatsappNumber).digest("hex");
    const id = randomUUID();
    await getDb().query(`INSERT INTO interior_calculator."WhatsAppOtpSession"
      (id,"idempotencyKey","sessionHash","phoneHash","requestHash",status,"expiresAt","nextResendAt")
      VALUES ($1,$2,$3,$4,$5,'pending',now()+interval '5 minutes',now()) ON CONFLICT ("idempotencyKey") DO NOTHING`,
      [id, idempotencyKey, sessionHash, phoneHash, requestHash]);
    const { rows: [row] } = await getDb().query(`SELECT id,"requestHash" FROM interior_calculator."WhatsAppOtpSession"
      WHERE "sessionHash"=$1 AND "idempotencyKey"=$2`, [sessionHash, idempotencyKey]);
    if (row.requestHash !== requestHash) throw httpError(409, "Verification details changed; request a new code");
    return { verificationId: row.id, status: "pending", expiresAt: new Date(Date.now() + 300000).toISOString(), nextResendAt: null };
  },
  async check({ id, sessionToken }) {
    const { rowCount } = await getDb().query(`UPDATE interior_calculator."WhatsAppOtpSession" SET status='approved',"verifiedAt"=now()
      WHERE id=$1 AND "sessionHash"=$2 AND status='pending'`, [id, this.sessionHash(sessionToken)]);
    if (!rowCount) {
      const { rows: [row] } = await getDb().query('SELECT status FROM interior_calculator."WhatsAppOtpSession" WHERE id=$1 AND "sessionHash"=$2',
        [id, this.sessionHash(sessionToken)]);
      if (row?.status !== "consumed" && row?.status !== "approved") throw httpError(409, "Verification session unavailable");
    }
    return { verificationId: id, status: "approved" };
  },
  async assertSubmission({ idempotencyKey, requestHash, sessionHash, phone }) {
    const phoneHash = createHash("sha256").update(phone).digest("hex");
    const { rows: [row] } = await getDb().query(`SELECT status,"requestHash","phoneHash" FROM interior_calculator."WhatsAppOtpSession"
      WHERE "idempotencyKey"=$1 AND "sessionHash"=$2`, [idempotencyKey, sessionHash]);
    if (!row || !["approved","consumed"].includes(row.status) || row.requestHash !== requestHash || row.phoneHash !== phoneHash) {
      throw httpError(403, "Verify this WhatsApp number before requesting the estimate");
    }
    return { idempotencyKey, requestHash, sessionHash, phoneHash };
  },
  async consume({ idempotencyKey, sessionHash }) {
    await getDb().query(`UPDATE interior_calculator."WhatsAppOtpSession" SET status='consumed',"consumedAt"=now()
      WHERE "idempotencyKey"=$1 AND "sessionHash"=$2 AND status='approved'`, [idempotencyKey, sessionHash]);
  },
});
const sendEnquiry = (app, key, body = enquiryInput) => request(app).post("/api/v1/enquiries")
  .set("Cookie", otpCookie).set("Idempotency-Key", key).send(body);
const submit = async (app, key, body = enquiryInput) => {
  const otp = await request(app).post("/api/v1/otp/start").set("Cookie", otpCookie).set("Idempotency-Key", key).send(body);
  if (otp.status !== 202) return otp;
  await request(app).post(`/api/v1/otp/${otp.body.data.verificationId}/check`).set("Cookie", otpCookie).send({ code: "123456" }).expect(200);
  return sendEnquiry(app, key, body);
};

const totals = async db => (await db.query(
  'SELECT (SELECT count(*)::int FROM interior_calculator."Work") work,' +
  ' (SELECT count(*)::int FROM interior_calculator."WorkConfiguration") configs,' +
  ' (SELECT count(*)::int FROM interior_calculator."MaterialRole") roles,' +
  ' (SELECT count(*)::int FROM interior_calculator."ConstructionProfile") profiles,' +
  ' (SELECT count(*)::int FROM interior_calculator."Material") materials,' +
  ' (SELECT count(*)::int FROM interior_calculator."RateRevision") revisions'
)).rows.map(Object.values)[0];

const addRevision = (db, row) => db.query(
  'INSERT INTO interior_calculator."RateRevision" (id,"rateId",revision,amount,currency,unit,origin,status,includes,"approvedBy","approvalEvidence","approvedOn","effectiveFrom")' +
  ' VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)',
  [row.id, row.rateId, row.revision, row.amount, row.currency, row.unit, row.origin, row.status,
    row.includes, row.approvedBy, row.approvalEvidence, row.approvedOn, row.effectiveFrom],
);
const closeRevision = (db, id, end) => db.query(
  'UPDATE interior_calculator."RateRevision" SET "effectiveTo" = $2 WHERE id = $1', [id, end],
);

describe.skipIf(!url)("Isolated PostgreSQL integration", () => {
  let db;
  let app;
  let project;
  let counts;
  const cfg = { superAdminUserId: actor, databaseUrl: url, allowDemo: true, allowedOrigins: [], localApi: true, whatsappSettingsEncryptionKey: otpEncryptionKey };
  const now = () => date("2026-12-02");
  beforeAll(async () => {
    db = createDatabase(url);
    db.options.options = "-c DateStyle=SQL,DMY";
    await db.query(readFileSync(new URL("../sql/stage-5a5e-whatsapp-otp.sql", import.meta.url), "utf8"));
    await db.query(readFileSync(new URL("../sql/stage-5a5f-customer-quotation.sql", import.meta.url), "utf8"));
    await seed(db);
    counts = await totals(db);
    await seed(db);
    await db.query('INSERT INTO interior_calculator."Admin" ("userId", role) VALUES ($1,$2)', [actor, "DESIGNER"]);
    await db.query('INSERT INTO interior_calculator."Admin" ("userId", role) VALUES ($1,$2)', [owner, "OWNER"]);
    await db.query('INSERT INTO interior_calculator."AppSetting" (key,value) VALUES ($1,$2)', ['component-publication-policy', { id: "test-review", authorized_reviewers: [actor] }]);
    const getDb = () => db;
    app = createApp({ cfg, now, logger, repo: postgresRepository(cfg, getDb), pricing: pricingService(cfg, getDb),
      management: adminManagement(cfg, getDb), enquiries: enquiryRepository(cfg, getDb), quotations: quotationRepository(getDb),
      identity: async (req, required) => {
        const id = req.get("authorization")?.replace(/^Bearer /, "");
        if (valid.has(id)) return id;
        if (required) throw httpError(401, "Authentication is required");
        return null;
      }, otp: testOtp(getDb) });
    project = (await request(app).get("/api/v1/projects/demo.project.apartment").set("Authorization", "Bearer " + actor).expect(200)).body.data;
  }, 60000);
  afterAll(async () => db?.end());

  test("verified enquiries enqueue one private quotation and retain frozen branding", async () => {
    const key = randomUUID();
    await sendEnquiry(app, key).expect(403);
    const { body: { data } } = await submit(app, key).then(response => {
      expect(response.status).toBe(201);
      return response;
    });
    await sendEnquiry(app, key).expect(200);
    const path = `/api/v1/enquiries/${data.enquiryId}/quotation`;
    await request(app).get(path).set("Cookie", otpCookie).expect(200).expect(({ body }) => {
      expect(body.data).toMatchObject({ status: "pending_generation", ready: false });
    });
    const jobs = quotationRepository(() => db);
    const fakeGateway = vi.fn();
    expect(await jobs.claim(randomUUID())).toBeUndefined();
    await runCustomerQuotations({ jobs, settings: { credentials: fakeGateway }, loadBranding: async () => ({ deliveryEnabled: false }) }, data.enquiryId);
    expect(fakeGateway).not.toHaveBeenCalled();
    await request(app).get(path + "/pdf").set("Cookie", otpCookie).expect(404);
    const pdf = await request(app).get(`/api/v1/admin/enquiries/${data.enquiryId}/quotation/pdf`)
      .set("Authorization", "Bearer " + actor).expect(200).expect("Content-Type", /application\/pdf/);
    expect(Number(pdf.headers["content-length"])).toBeGreaterThan(1000);
    const stranger = "ic_otp_session=" + issueEstimatorSession(otpEncryptionKey);
    await request(app).get(path).set("Cookie", stranger).expect(404);
    const { rows } = await db.query('SELECT branding, status FROM interior_calculator."CustomerQuotation" WHERE "enquiryId"=$1', [data.enquiryId]);
    expect(rows).toEqual([{ branding: expect.objectContaining({ companyName: "InteriorCalculator" }), status: "not_configured" }]);
    expect(await jobs.queueLocalTest(data.enquiryId, "+12025550124", actor)).toBeUndefined();
    expect(await jobs.queueLocalTest(data.enquiryId, enquiryInput.contact.whatsappNumber, actor)).toEqual({ status: "pending_upload" });
    expect(await jobs.queueLocalTest(data.enquiryId, enquiryInput.contact.whatsappNumber, actor)).toBeUndefined();
  });

  test("the Super Admin previews and saves PDF revisions without changing the original or scheduling delivery", async () => {
    const { body: { data } } = await submit(app, randomUUID()).then(response => {
      expect(response.status).toBe(201);
      return response;
    });
    const id = data.enquiryId;
    await runCustomerQuotations({ jobs: quotationRepository(() => db),
      settings: { credentials: vi.fn() }, loadBranding: async () => ({ deliveryEnabled: false }) });
    const base = `/api/v1/admin/enquiries/${id}/quotation-editor`;
    const get = route => request(app).get(base + route).set("Authorization", "Bearer " + actor);
    const snapshot = () => db.query(`SELECT q.pdf,q.status,q."deliveryEnabled",q."nextAttemptAt",e.snapshot FROM interior_calculator."CustomerQuotation" q
      JOIN interior_calculator."Enquiry" e ON e.id=q."enquiryId" WHERE e.id=$1`, [id]).then(result => result.rows[0]);
    const before = await snapshot();
    await request(app).get(base).expect(401);
    await request(app).get(base + "/pdf?revision=0").set("Authorization", "Bearer " + owner).expect(403);
    const original = (await get("/pdf?revision=0").expect(200)).body.data;
    const { revision, document } = (await get("").expect(200)).body.data;
    expect(revision).toBe(0);
    expect(document.template).toBe("standard");
    const edit = { revision, document: { ...document, title: "Revised quotation" } };
    const put = payload => request(app).put(base).set("Authorization", "Bearer " + actor).send(payload);
    await put({ ...edit, document: { ...edit.document, rooms: [] } }).expect(400);
    await put({ ...edit, document: { ...edit.document, total: "1.00" } }).expect(400);
    const preview = await request(app).post(base + "/preview").set("Authorization", "Bearer " + actor).send(edit).expect(200);
    expect(Buffer.from(preview.body.data.pdf, "base64").toString("latin1").match(/\/Type \/Page\b/g)).toHaveLength(1);
    await get("/pdf?revision=1").expect(404);
    const saves = await Promise.all([put(edit), put(edit)]);
    expect(saves.map(response => response.status).sort()).toEqual([201, 409]);
    await put({ revision: 1, document: { ...edit.document, title: "Second revision", template: "standard" } }).expect(201);
    expect((await get("").expect(200)).body.data).toMatchObject({ revision: 2, document: { title: "Second revision", template: "standard" } });
    const first = (await get("/pdf?revision=1").expect(200)).body.data;
    expect(first.reference).toMatch(/-R1$/);
    expect(first.pdf).not.toBe(original.pdf);
    expect((await get("/pdf?revision=0").expect(200)).body.data).toEqual(original);
    expect(await snapshot()).toEqual(before);
  });

  test("new verified local sample enquiries send the captured PDF without requeuing earlier enquiries", async () => {
    const verify = async () => (await submit(app, randomUUID()).then(response => {
      expect(response.status).toBe(201);
      return response;
    })).body.data.enquiryId;
    const settings = "/api/v1/admin/quotation/settings";
    const authorization = "Bearer " + actor;
    const { body: { data: { hasLogo, ...before } } } = await request(app).get(settings).set("Authorization", authorization).expect(200);
    const earlier = await verify();
    const pdfTitle = "Next customer design proposal";
    const pdfIntroduction = "We prepared this design budget for your selections.";
    const write = record => request(app).put(settings).set("Authorization", authorization).send(record).expect(200);
    try {
      await write({ ...before, template: "standard", pdfTitle, pdfIntroduction, deliveryEnabled: true });
      await sendEnquiry(app, randomUUID()).expect(403);
      const next = await verify();
      await write({ ...before, deliveryEnabled: true });
      const fetchImpl = vi.fn(async target => target.endsWith("/whatsapp/media")
        ? Response.json({ media_path: "files/development-test.pdf", mime_type: "application/pdf" }, { status: 201 })
        : Response.json({ data: { id: 17, reference: `${before.prefix}-${next}`, status: "delivered", delivered_at: new Date().toISOString() } }));
      await runCustomerQuotations({
        jobs: quotationRepository(() => db),
        settings: { credentials: async () => ({ gatewayUrl: "https://wasmsnext.nirosha.org", token: "fixture", waAccountId: 16 }) },
        loadBranding: async () => ({ deliveryEnabled: true }), allowLocalDemoTest: true, fetchImpl,
      });
      const read = async id => (await db.query('SELECT branding,pdf,status,"deliveryEnabled" FROM interior_calculator."CustomerQuotation" WHERE "enquiryId"=$1', [id])).rows[0];
      const fresh = await read(next);
      const original = await read(earlier);
      expect(fresh.branding).toMatchObject({ template: "standard", pdfTitle, pdfIntroduction, localDemoAuto: true });
      expect(fresh.pdf.toString("latin1")).toContain(pdfTitle);
      expect(fresh.pdf.toString("latin1").match(/\/Type \/Page\b/g)).toHaveLength(1);
      expect(original.branding).toMatchObject({ template: before.template, pdfTitle: before.pdfTitle });
      expect(original.pdf.toString("latin1")).not.toContain(pdfTitle);
      expect(original.deliveryEnabled).toBe(false);
      expect(fresh).toMatchObject({ deliveryEnabled: true, status: "delivered" });
      expect(fetchImpl).toHaveBeenCalledTimes(2);
      expect(JSON.parse(fetchImpl.mock.calls[1][1].body)).toMatchObject({
        to: enquiryInput.contact.whatsappNumber, body: expect.stringMatching(/^DEVELOPMENT TEST/),
        media_path: "files/development-test.pdf",
      });
    } finally {
      await write(before);
    }
  });

  test("rolls back writes, preserves numeric precision and releases the connection", async () => {
    await expect(transaction(db, async tx => {
      await tx.query('INSERT INTO interior_calculator."AppSetting" (key,value) VALUES ($1,$2)', ["rollback-test", { value: 1 }]);
      const { rows: [row] } = await tx.query("SELECT $1::numeric(20,6) AS amount", ["12345678901234.123456"]);
      expect(row.amount).toBe("12345678901234.123456");
      throw new Error("abort fixture transaction");
    })).rejects.toThrow("abort fixture transaction");
    const result = await db.query('SELECT key FROM interior_calculator."AppSetting" WHERE key = $1', ["rollback-test"]);
    expect(result.rowCount).toBe(0);
    expect(db.idleCount).toBe(db.totalCount);
    expect(db.waitingCount).toBe(0);
  });

  test("seeds the complete research catalogue idempotently", async () => {
    expect(counts.slice(1, 6)).toEqual([90, 50, 9, 19, 32]);
    expect(counts[0]).toBeGreaterThanOrEqual(72);
    expect(await totals(db)).toEqual(counts);
    const properties = await request(app).get("/api/v1/projects").set("Authorization", "Bearer " + actor).expect(200);
    expect(properties.body.data).toHaveLength(2);
  });

  test("prices distinct wardrobe variants, net painting, electrical, and a package through Express", async () => {
    const assets = project.assets;
    const [wardA, wardB] = assets.filter(asset => asset.offerIds.includes("demo.wardrobe-mr"));
    const asset = offer => assets.find(asset => asset.offerIds.includes(offer)).id;
    const lines = [line("a", wardA.id, "demo.wardrobe-mr", inputs),
      line("b", wardB.id, "demo.wardrobe-bwr", inputs), line("c", asset("demo.wall-paint"), "demo.wall-paint", painting),
      line("d", asset("demo.electrical"), "demo.electrical", { quantity: 3 }),
      line("e", asset("demo.cleaning"), "demo.cleaning", { quantity: 1 })];
    const { body } = await request(app).post("/api/v1/quotations/preview").set("Authorization", "Bearer " + actor).send({ projectId: project.id, lines }).expect(200);
    expect(body.data.lines.map(item => item.amount)).toEqual(["100800.00", "112000.00", "2242.00", "2625.00", "12000.00"]);
    expect(body.data.total).toBe("229667.00");
    expect(body.data.demo).toBe(true);
    await request(app).post("/api/v1/quotations/preview").set("Authorization", "Bearer " + actor).send({ projectId: project.id,
      lines: [lines[0], { ...lines[1], assetId: wardA.id }] }).expect(422);
    const incomplete = await request(app).post("/api/v1/quotations/preview").set("Authorization", "Bearer " + actor).send({ projectId: project.id,
      lines: [{ ...lines[0], inputs: { quantity: 1 } }] }).expect(200);
    expect(incomplete.body.data).toMatchObject({ status: "incomplete", total: null });
  });

  test("rejects overlapping revisions and publishes a fresh dependency-based selling revision", async () => {
    const route = "/api/v1/admin/recipes/demo.paint-recipe-v1/drafts";
    const sendDraft = () => request(app).post(route).set("Authorization", "Bearer " + actor).send({}).expect(201);
    const stale = (await sendDraft()).body.data.id;
    const { rows: [source] } = await db.query('SELECT id,"rateId",revision,amount,currency,unit,origin,status,includes,"approvedBy","approvalEvidence",to_char("approvedOn",$2) AS "approvedOn",to_char("effectiveFrom",$2) AS "effectiveFrom" FROM interior_calculator."RateRevision" WHERE id = $1', ["demo.purchase.emulsion.1", "YYYY-MM-DD"]);
    const { id: _id, ...fields } = source;
    const revisedSource = { ...fields, id: "demo.purchase.emulsion.2", revision: 2,
      amount: "390", effectiveFrom: date("2026-12-01") };
    await expect(addRevision(db, revisedSource)).rejects.toMatchObject({ code: "23P01" });
    await transaction(db, async tx => { await closeRevision(tx, source.id, revisedSource.effectiveFrom); await addRevision(tx, revisedSource); });
    const preview = () => request(app).post("/api/v1/calculations/preview").set("Authorization", "Bearer " + actor).send({ offerId: "demo.wall-paint", inputs: painting }).expect(200);
    expect((await preview()).body.data.total).toBe("2242.00");
    const publish = id => request(app).post("/api/v1/admin/rates/" + id + "/publish")
      .set("Authorization", "Bearer " + actor).send({ effectiveFrom: "2026-12-02", evidence: "Approved test pricing" });
    const affected = await request(app).get("/api/v1/admin/rates/demo.purchase.emulsion/affected")
      .set("Authorization", "Bearer " + actor).expect(200);
    expect(affected.body.data.affected).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: stale, status: "DRAFT", needsReview: true }),
    ]));
    await publish(stale).expect(422);
    const fresh = (await sendDraft()).body.data.id;
    await publish(fresh).expect(200);
    expect((await preview()).body.data.total).toBe("2419.00");
  });

  test("finalizes only owned quotations and replays frozen rates after a revision", async () => {
    await transaction(db, async tx => {
      await tx.query('INSERT INTO interior_calculator."Offer" (id,"workId","variantCode",name,"formulaId",strategy,purpose,origin,required,includes) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$9)',
        ["test-client-offer", "wardrobe.hinged", "standard", "Client wardrobe", "work.front_area.v1", "APPROVED_WORK_RATE", "FINISHED_WORK", "CLIENT", ["install"]]);
      await tx.query('INSERT INTO interior_calculator."Rate" (id,"offerId",purpose,strategy) VALUES ($1,$2,$3,$4)',
        ["test-client-rate", "test-client-offer", "FINISHED_WORK", "APPROVED_WORK_RATE"]);
      await tx.query('INSERT INTO interior_calculator."Project" (id,"ownerId","propertyTypeId",origin,currency,commercial) VALUES ($1,$2,$3,$4,$5,$6)',
        ["test-client-project", owner, "demo.apartment", "CLIENT", "INR", { discount: "0.10", tax: "0.20" }]);
      await tx.query('INSERT INTO interior_calculator."ProjectRoom" (id,"projectId","roomTypeId",name) VALUES ($1,$2,$3,$4)',
        ["test-client-room", "test-client-project", "demo.bedroom", "Bedroom"]);
      await tx.query('INSERT INTO interior_calculator."WorkAsset" (id,"roomId",label,"scopeKey") VALUES ($1,$2,$3,$4)',
        ["test-client-asset", "test-client-room", "Wardrobe", "wardrobe-left"]);
      await tx.query('INSERT INTO interior_calculator."AssetOffer" ("assetId","offerId") VALUES ($1,$2)', ["test-client-asset", "test-client-offer"]);
    });
    const initial = { id: "test-client-rate.1", rateId: "test-client-rate", revision: 1, amount: "100",
      currency: "INR", unit: "ft2", origin: "CLIENT", status: "PUBLISHED", includes: ["install"],
      approvedBy: actor, approvalEvidence: "test", approvedOn: date("2026-01-01"), effectiveFrom: date("2026-01-01") };
    await addRevision(db, initial);
    const body = { projectId: "test-client-project", lines: [line("a", "test-client-asset", "test-client-offer", inputs)] };
    const auth = "Bearer " + actor;
    const forbidden = "Bearer a0042ad9-b196-4ae3-8e86-d9d31361b62a";
    const asset = await request(app).post("/api/v1/admin/projects/test-client-project/rooms/test-client-room/assets")
      .set("Authorization", auth).send({ label: "Wardrobe two", scopeKey: "wardrobe-right", offerIds: ["test-client-offer"] }).expect(201);
    const { rows: recorded } = await db.query('SELECT "actorId",action FROM interior_calculator."AuditEvent" WHERE "targetId"=$1', [asset.body.data.id]);
    expect(recorded).toEqual([{ actorId: actor, action: "WORK_ASSET_REGISTERED" }]);
    await request(app).post("/api/v1/quotations").set("Authorization", forbidden).send(body).expect(403);
    await request(app).post("/api/v1/quotations").set("Authorization", "Bearer " + actor).send(body).expect(404);
    await db.query('UPDATE interior_calculator."Project" SET "ownerId"=$2 WHERE id=$1', [body.projectId, actor]);
    const saved = await request(app).post("/api/v1/quotations").set("Authorization", auth).send(body).expect(201);
    expect(saved.body.data.estimate.total).toBe("6048.00");
    const id = saved.body.data.id;
    await expect(db.query('UPDATE interior_calculator."QuotationSnapshot" SET frozen = $2 WHERE "quoteId" = $1', [id, { result: {} }])).rejects.toMatchObject({ code: "P0001", message: expect.stringMatching(/immutable/i) });
    await transaction(db, async tx => { await closeRevision(tx, initial.id, now()); await addRevision(tx, { ...initial, id: "test-client-rate.2", revision: 2, amount: "120", effectiveFrom: now() }); });
    const latest = await request(app).post("/api/v1/quotations/preview").set("Authorization", auth).send(body).expect(200);
    expect(latest.body.data.total).toBe("7257.60");
    await request(app).get("/api/v1/quotations/" + id).set("Authorization", forbidden).expect(404);
    const history = await request(app).get("/api/v1/quotations/" + id).set("Authorization", auth).expect(200);
    expect(history.body.data.total).toBe("6048.00");
  });
  test("dry-runs, inserts and verifies exact catalogue pricing without overwriting a reserved offer", async () => {
    const countsBefore = await totals(db);
    const stageOptions = { allowDemo: true };
    const plan = cataloguePricingPlan();
    expect(await seedCataloguePricing(db, stageOptions)).toMatchObject({ additions: 92, alreadySeeded: 0 });
    expect(await totals(db)).toEqual(countsBefore);
    await expect(async () => seedCataloguePricing(db, { apply: true })).rejects.toThrow(/development/i);
    const reserved = plan[0].offer.id;
    await db.query('INSERT INTO interior_calculator."Offer" (id,"workId","variantCode",name,"formulaId",strategy,purpose,origin,required,includes) ' +
      'SELECT $1,"workId","variantCode",name,"formulaId",strategy,purpose,origin,required,includes FROM interior_calculator."Offer" WHERE id = $2',
      [reserved, "demo.wardrobe-mr"]);
    try {
      await expect(seedCataloguePricing(db, { ...stageOptions, apply: true })).rejects.toThrow(/reserved/i);
      expect(await totals(db)).toEqual(countsBefore);
    } finally {
      await db.query('DELETE FROM interior_calculator."Offer" WHERE id = $1', [reserved]);
    }
    const { offer, rate, revision } = plan[0];
    await transaction(db, async tx => {
      await insertSeedRows(tx, "Offer", [offer], false);
      await insertSeedRows(tx, "Rate", [rate], false);
      await insertSeedRows(tx, "RateRevision", [{ ...revision, status: "DRAFT", approvedBy: null, approvalEvidence: null }], false);
    });
    try {
      await expect(seedCataloguePricing(db, stageOptions)).rejects.toThrow(/reserved/i);
    } finally {
      await transaction(db, async tx => {
        await tx.query('DELETE FROM interior_calculator."RateRevision" WHERE id = $1', [revision.id]);
        await tx.query('DELETE FROM interior_calculator."Rate" WHERE id = $1', [rate.id]);
        await tx.query('DELETE FROM interior_calculator."Offer" WHERE id = $1', [offer.id]);
      });
    }
    expect(await seedCataloguePricing(db, { ...stageOptions, apply: true })).toMatchObject({ additions: 92 });
    const totalsAfter = await totals(db);
    expect(totalsAfter.slice(0, -1)).toEqual(countsBefore.slice(0, -1));
    expect(totalsAfter.at(-1) - countsBefore.at(-1)).toBe(92);
    expect(await seedCataloguePricing(db, { ...stageOptions, apply: true })).toMatchObject({ additions: 0, alreadySeeded: 92 });
    expect(await totals(db)).toEqual(totalsAfter);
    const rows = await verifyCataloguePricing(db, cfg, "2026-12-03");
    expect(rows).toHaveLength(90);
    expect(rows.every(row => row.selected && row.missingExpected.length === 0 && Number(row.selected.total) > 0)).toBe(true);
    expect(rows.reduce((n, row) => n + row.offers.length, 0)).toBe(98);
    for (const [id, offer] of [["mb_wardrobe", "demo.wardrobe-mr"], ["lv_tvbelow", "demo.tv"], ["ot_cleaning", "demo.cleaning"]]) {
      expect(rows.find(row => row.id === id).selected.id).toBe(offer);
    }
  }, 35000);

  test("new catalogue pricing obeys approval, date, availability and production gates", async () => {
    const row = cataloguePricingPlan()[0];
    const fixture = catalogueCases().find(item => item.source_row_id === row.offer.configurationId);
    const line = { id: "test", assetId: "preview", offerId: row.offer.id, inputs: fixture.measurement_inputs };
    const repo = postgresRepository(cfg, () => db);
    const day = "2026-12-03";
    const forDay = async date => estimate([line], await repo.previewData(row.offer.id, date), { date, allowDemo: true });
    expect((await forDay(day)).status).toBe("calculated");
    expect((await forDay("2026-12-02")).total).toBeNull();
    expect((await forDay("2026-12-02")).missing).toEqual(expect.arrayContaining([expect.objectContaining({ reason: "missing_selling_rate" })]));
    const data = await repo.previewData(row.offer.id, day);
    expect(estimate([line], { ...data, rates: data.rates.map(rate => ({ ...rate, approvedBy: null })) },
      { date: day, allowDemo: true }).total).toBeNull();
    try {
      await db.query('UPDATE interior_calculator."RateRevision" SET active = false WHERE id = $1', [row.revision.id]);
      expect((await forDay(day)).total).toBeNull();
      await db.query('UPDATE interior_calculator."RateRevision" SET active = true, "effectiveTo" = $2 WHERE id = $1',
        [row.revision.id, "2026-12-04"]);
      expect((await forDay("2026-12-04")).total).toBeNull();
    } finally {
      await db.query('UPDATE interior_calculator."RateRevision" SET active = true, "effectiveTo" = NULL WHERE id = $1', [row.revision.id]);
    }
    const production = { ...cfg, allowDemo: false, localApi: false, firewallConfigured: true };
    const publicApp = createApp({ cfg: production, now: () => date(day), logger, repo: postgresRepository(production, () => db), identity: async () => actor });
    await request(publicApp).post("/api/v1/calculations/preview")
      .send({ offerId: row.offer.id, inputs: fixture.measurement_inputs }).expect(404);
  });
  test("prices all four BHK templates with exact room subtotals and no persisted project or quotation", async () => {
    const bhkApp = createApp({ cfg, now: () => date("2026-12-03"), logger, identity: adminIdentity, repo: postgresRepository(cfg, () => db) });
    const inventory = () => db.query('SELECT (SELECT count(*) FROM interior_calculator."Project") AS projects, (SELECT count(*) FROM interior_calculator."Quotation") AS quotations');
    const before = await inventory();
    const expected = ["260794.00", "330094.00", "399394.00", "468694.00"];
    for (let bedrooms = 1; bedrooms <= 4; bedrooms++) {
      const result = await request(bhkApp).post("/api/v1/estimates/preview")
        .send({ propertyTypeId: bedrooms + "-bhk" }).expect(200);
      const quote = result.body.data;
      expect(quote).toMatchObject({ status: "calculated", bedroomCount: bedrooms, roomCount: bedrooms + 2,
        total: expected[bedrooms - 1], tax: null, missing: [] });
      expect(quote.rooms.map(room => room.subtotal)).toEqual(["66994.00", "93600.00", "88200.00",
        ...Array(bedrooms - 1).fill("69300.00")]);
      expect(quote.wholeProperty.subtotal).toBe("12000.00");
      expect(quote.wholeProperty.services[0].quantity).toEqual({ value: "1", unit: "package" });
      expect(new Set(quote.rooms.flatMap(room => room.services.map(service => service.quantity.unit))))
        .toEqual(new Set(["ft2", "ft", "each"]));
      expect(result.text).not.toMatch(/"discount"|"approvalEvidence"|"provenance"|"rateRevisionId"|"snapshot"|"taxBasis"|recipe|markup|labour/i);
    }
    const template = bhkTemplates.properties["1-bhk"];
    try {
      template.tax = "0.18";
      const taxed = await request(bhkApp).post("/api/v1/estimates/preview").send({ propertyTypeId: "1-bhk" }).expect(200);
      expect(taxed.body.data).toMatchObject({ knownSubtotal: "260794.00", tax: "46942.92", total: "307736.92" });
    } finally {
      delete template.tax;
    }
    expect((await inventory()).rows).toEqual(before.rows);
  });

  test("BHK estimates refresh after publication and remain incomplete when a required rate ends", async () => {
    let day = "2026-12-03";
    const bhkApp = createApp({ cfg, now: () => date(day), logger, identity: adminIdentity, repo: postgresRepository(cfg, () => db) });
    const preview = () => request(bhkApp).post("/api/v1/estimates/preview").send({ propertyTypeId: "1-bhk" }).expect(200);
    expect((await preview()).body.data.total).toBe("260794.00");
    await transaction(db, async tx => {
      await closeRevision(tx, "demo.selling.kitchen.1", "2026-12-04");
      await addRevision(tx, { id: "demo.selling.kitchen.2", rateId: "demo.selling.kitchen", revision: 2, amount: "7300.00",
        unit: "ft", currency: "INR", status: "PUBLISHED", origin: "DEMO", includes: ["base_cabinetry"],
        approvedBy: actor, approvalEvidence: "Synthetic test approval", approvedOn: "2026-12-04", effectiveFrom: "2026-12-04" });
    });
    day = "2026-12-04";
    expect((await preview()).body.data.total).toBe("262094.00");
    await closeRevision(db, "demo.selling.kitchen.2", "2026-12-05");
    day = "2026-12-05";
    const result = (await preview()).body.data;
    expect(result).toMatchObject({ status: "incomplete", total: null, tax: null });
    expect(result.missing).toContainEqual({ lineId: "kitchen:base-cabinet-run", reason: "missing_selling_rate" });

    const hosted = { ...cfg, allowDemo: false, localApi: false, firewallConfigured: true };
    const hostedApp = createApp({ cfg: hosted, now: () => date("2026-12-03"), logger, identity: adminIdentity, repo: postgresRepository(hosted, () => db) });
    const blocked = await request(hostedApp).post("/api/v1/estimates/preview").send({ propertyTypeId: "1-bhk" }).expect(200);
    expect(blocked.body.data).toMatchObject({ status: "incomplete", total: null, knownSubtotal: "0.00" });
  });
  test("hosted BHK previews can price explicitly configured client offers without enabling demo", async () => {
    const published = [
      ["demo.tv", "bhk.tv"], ["demo.catalogue.lv_falseceiling.standard", "bhk.ceiling"],
      ["demo.wall-paint", "bhk.painting"], ["demo.electrical", "bhk.electrical"], ["demo.kitchen", "bhk.kitchen"],
      ["demo.wardrobe-mr", "bhk.primary-wardrobe"], ["demo.cleaning", "bhk.cleaning"],
    ];
    const day = "2026-12-03";
    const original = postgresRepository(cfg, () => db);
    await transaction(db, async tx => {
      for (const [sample, client] of published) {
        const { rates: [rate] } = await original.previewData(sample, day);
        const clientRate = "test.selling." + client;
        await tx.query('INSERT INTO interior_calculator."Offer" (id,"workId","configurationId","variantCode",name,"formulaId",strategy,purpose,origin,required,includes)' +
          ' SELECT $1,"workId","configurationId",$1,name,"formulaId",\'APPROVED_WORK_RATE\',purpose,\'CLIENT\',required,includes' +
          ' FROM interior_calculator."Offer" WHERE id = $2', [client, sample]);
        await tx.query('INSERT INTO interior_calculator."Rate" (id,"offerId",purpose,strategy)' +
          ' SELECT $1,id,purpose,strategy FROM interior_calculator."Offer" WHERE id = $2', [clientRate, client]);
        await addRevision(tx, { id: clientRate + ".1", rateId: clientRate, revision: 1, amount: rate.amount,
          unit: rate.unit, origin: "CLIENT", currency: "INR", status: "PUBLISHED", includes: rate.includes,
          approvedBy: actor, approvalEvidence: "Disposable client fixture", approvedOn: day, effectiveFrom: day });
      }
    });
    const production = { ...cfg, allowDemo: false, localApi: false, firewallConfigured: true };
    const bhkApp = createApp({ cfg: production, now: () => date(day), logger, identity: adminIdentity, repo: postgresRepository(production, () => db) });
    const response = await request(bhkApp).post("/api/v1/estimates/preview").send({ propertyTypeId: "1-bhk" }).expect(200);
    expect(response.body.data).toMatchObject({ status: "calculated", total: "260794.00", demo: false });
  });
  test("Super Admin manages catalogue, purchase and selling prices, recipes and audit history", async () => {
    const auth = "Bearer " + actor;
    const post = async (path, body, status = 201) =>
      (await request(app).post("/api/v1/admin" + path).set("Authorization", auth).send(body).expect(status)).body.data;
    const get = async path =>
      (await request(app).get("/api/v1/admin" + path).set("Authorization", auth).expect(200)).body.data;
    const put = async (path, body) =>
      (await request(app).put("/api/v1/admin" + path).set("Authorization", auth).send(body).expect(200)).body.data;
    await post("/catalogue/material-categories", { id: "test.admin.category", name: "Managed category" });
    await post("/catalogue/brands", { id: "test.admin.brand", name: "Managed brand" });
    await post("/catalogue/materials", { id: "test.admin.material", name: "Managed material", origin: "CLIENT",
      categoryId: "test.admin.category", brandId: "test.admin.brand", aliases: ["Fixture"] });
    await post("/catalogue/variants", { id: "test.admin.variant", materialId: "test.admin.material", name: "Count SKU",
      purchaseUnit: "each", specifications: { size: "fixture" } });
    await post("/catalogue/roles", { id: "test.admin.role", name: "Managed role", contract: { application: "fixture" } });
    const binding = await put("/material-roles/test.admin.role/variants/test.admin.variant", { compatible: true, evidence: "Test review" });
    expect(binding).toMatchObject({ approvedBy: actor, evidence: { compatible: true, evidence: "Test review" } });
    expect(await get("/material-roles/test.admin.role/variants")).toHaveLength(1);
    const updated = await request(app).patch("/api/v1/admin/catalogue/brands/test.admin.brand").set("Authorization", auth)
      .send({ name: "Updated brand" }).expect(200);
    expect(updated.body.data.name).toBe("Updated brand");

    await post("/catalogue/work-categories", { id: "test.admin.work-category", name: "Managed work" });
    await post("/catalogue/services", { id: "test.admin.work", name: "Managed service", categoryId: "test.admin.work-category" });
    const offer = { id: "test.admin.offer", workId: "test.admin.work", formulaId: "work.per_unit.v1", variantCode: "count",
      materialId: "test.admin.variant", name: "Installed item", origin: "CLIENT", strategy: "APPROVED_WORK_RATE",
      purpose: "FINISHED_WORK", required: ["test-install"], includes: ["test-install"] };
    await post("/catalogue/offers", offer);
    await post("/catalogue/offers", { ...offer, id: "test.admin.accessory", variantCode: "accessory",
      purpose: "ACCESSORY", required: ["test-install", "test-addon"], includes: ["test-addon"] });
    await post("/rates", { kind: "material-purchase", id: "test.admin.purchase", variantId: "test.admin.variant" });
    await post("/rates", { kind: "selling", id: "test.admin.selling", offerId: offer.id });

    await post("/rates/test.admin.purchase/revisions", { amount: "30.10", unit: "ft2" }, 422);
    const raw = await post("/rates/test.admin.purchase/revisions", { amount: "30.10", unit: "each" });
    const sell = await post("/rates/test.admin.selling/revisions", { amount: "99.25", unit: "each" });
    expect(raw.status).toBe("DRAFT");
    const review = { effectiveFrom: "2026-12-02", evidence: "Approved fixture" };
    for (const draft of [raw, sell]) expect((await post("/rates/" + draft.id + "/publish", review, 200)).status).toBe("PUBLISHED");
    const overlapping = await post("/rates/test.admin.selling/revisions", { amount: "110.00", unit: "each" });
    await post("/rates/" + overlapping.id + "/publish", review, 422);
    expect(await get("/rates/test.admin.selling/revisions")).toEqual([
      expect.objectContaining({ status: "DRAFT", id: overlapping.id }),
      expect.objectContaining({ status: "PUBLISHED", amount: "99.250000", approvedBy: actor }),
    ]);

    const component = { ...offer, id: "test.admin.component", strategy: "COMPONENT_RATE", variantCode: "recipe-count" };
    await post("/catalogue/offers", component);
    await post("/rates", { kind: "selling", id: "test.admin.derived", offerId: component.id });
    const materialTerm = { rateId: "test.admin.purchase", quantity: "2", unit: "each", components: ["test-install"] };
    const recipeInput = { id: "test.admin.recipe", offerId: component.id, unit: "each" };
    await post("/recipes", { ...recipeInput, terms: [materialTerm] }, 422);
    await post("/rates", { kind: "component-cost", id: "test.admin.labour", resourceId: "test.admin.installer", purpose: "LABOUR" });
    const labour = await post("/rates/test.admin.labour/revisions", { amount: "25.00", unit: "person-hour" });
    await post("/rates/" + labour.id + "/publish", review, 200);
    const labourTerm = { rateId: "test.admin.labour", quantity: "1", unit: "person-hour", components: ["test-install"] };
    await post("/recipes", { ...recipeInput, terms: [labourTerm] }, 422);
    const recipe = await post("/recipes", { ...recipeInput, terms: [materialTerm, labourTerm] });
    expect(recipe.revision).toBe(1);
    const draft = await post("/recipes/test.admin.recipe/drafts", {});
    const setActive = (resource, id, active) => request(app).patch("/api/v1/admin/catalogue/" + resource + "/" + id)
      .set("Authorization", auth).send({ active }).expect(200);
    await setActive("offers", component.id, false);
    await post("/rates/" + draft.id + "/publish", review, 422);
    await setActive("offers", component.id, true);
    await setActive("variants", "test.admin.variant", false);
    await post("/recipes/test.admin.recipe/drafts", {}, 422);
    await post("/rates/" + draft.id + "/publish", review, 422);
    await setActive("variants", "test.admin.variant", true);
    await post("/rates/" + draft.id + "/publish", review, 200);
    const quote = await request(app).post("/api/v1/calculations/preview").set("Authorization", auth)
      .send({ offerId: component.id, inputs: { quantity: 1 } }).expect(200);
    expect(quote.body.data.total).toBe("85.20");
    expect((await get("/rates/test.admin.purchase/affected")).affected).toContainEqual(
      expect.objectContaining({ id: draft.id, status: "PUBLISHED", needsReview: false }));
    expect((await get("/audit?limit=100")).filter(row => row.actorId === actor).map(row => row.action))
      .toEqual(expect.arrayContaining(["CATALOGUE_CREATED", "RATE_PUBLISHED", "COMPONENT_RECIPE_CREATED", "MATERIAL_COMPATIBILITY_REVIEWED"]));
    expect((await post("/rates/" + sell.id + "/retire", { evidence: "Superseded sample" }, 200)).status).toBe("RETIRED");
    const nextDayApp = createApp({ cfg, now: () => date("2026-12-03"), logger, identity: async () => actor,
      repo: postgresRepository(cfg, () => db), pricing: pricingService(cfg, () => db) });
    const retireDerived = () => request(nextDayApp).post("/api/v1/admin/rates/" + draft.id + "/retire").send({ evidence: "Budget review" });
    await db.query('UPDATE interior_calculator."RateRevision" SET active=false WHERE id=$1', [draft.id]);
    await retireDerived().expect(409);
    await db.query('UPDATE interior_calculator."RateRevision" SET active=true WHERE id=$1', [draft.id]);
    const retired = await retireDerived().expect(200);
    expect(retired.body.data).toMatchObject({ status: "PUBLISHED", effectiveTo: "2026-12-03" });
    await retireDerived().expect(409);
    const originalRates = postgresRepository(cfg, () => db);
    expect((await originalRates.previewData(component.id, "2026-12-02")).rates).toHaveLength(1);
    expect((await originalRates.previewData(component.id, "2026-12-03")).rates).toHaveLength(0);

    const [historical] = await get("/quotations");
    expect((await get("/quotations/" + historical.id)).frozen).toBeTruthy();
    await request(app).get("/api/v1/admin/quotations/" + historical.id).set("Authorization", "Bearer " + owner).expect(403);
  });

  test("covers the nine-property, scope, package and location pricing matrix with held commercial gaps", async () => {
    const repo = postgresRepository(cfg, () => db);
    const options = { allowDemo: true, date: "2026-12-03" };
    const baseline = await request(app).get("/api/v1/estimates/options").expect(200);
    const { properties, packages, locations } = baseline.body.data;
    let combinations = 0;
    for (const property of properties) {
      for (const scope of property.scopes) {
        const roomSelection = scope.requiresRoomSelection ? { roomIds: [property.rooms[0].id] } : {};
        for (const tier of packages) for (const location of locations) {
          const { result } = await calculateInteriorEstimate({
            propertyTypeId: property.id, scopeId: scope.id, packageId: tier.id, locationId: location.id, ...roomSelection,
          }, repo, options);
          const expectedGap = property.sector === "commercial" &&
            (!scope.requiresRoomSelection || Boolean(property.rooms[0].coverageGap));
          expect(result.status, [property.id, scope.id, tier.id, location.id].join("/")).toBe(expectedGap ? "incomplete" : "calculated");
          if (expectedGap) expect(result).toMatchObject({ total: null, minimum: null, maximum: null });
          else expect(Number(result.maximum)).toBeGreaterThan(Number(result.minimum));
          combinations++;
        }
      }
    }
    expect(combinations).toBe(225);
    for (const property of properties.filter(item => item.sector === "commercial")) {
      for (const room of property.rooms) {
        const { result } = await calculateInteriorEstimate({
          propertyTypeId: property.id, scopeId: "specific-areas", packageId: "essential", locationId: "pune", roomIds: [room.id],
        }, repo, options);
        expect(result.status, property.id + "/" + room.id).toBe(room.coverageGap ? "incomplete" : "calculated");
      }
    }

    const select = { propertyTypeId: "2-bhk", scopeId: "specific-rooms", packageId: "essential",
      locationId: "pune", roomIds: ["primary", "bedroom-2"] };
    const priced = async update => (await calculateInteriorEstimate({ ...select, ...update }, repo, options)).result;
    const essential = await priced({});
    const premium = await priced({ packageId: "premium" });
    const luxury = await priced({ packageId: "luxury" });
    const mumbai = await priced({ locationId: "mumbai" });
    expect(essential.rooms.map(room => room.id)).toEqual(select.roomIds);
    expect(premium.rooms[0].services[0].material).toBe("BWR plywood");
    expect(luxury.rooms[0].services[0].finish).toBe("Gloss acrylic");
    expect(Number(premium.total)).toBeGreaterThan(Number(essential.total));
    expect(Number(luxury.total)).toBeGreaterThan(Number(premium.total));
    expect(Number(mumbai.total)).toBeCloseTo(Number(essential.total) * 1.08, 2);
    expect(Number(essential.minimum)).toBeCloseTo(Number(essential.total) * 0.90, 2);
    expect(Number(essential.maximum)).toBeCloseTo(Number(essential.total) * 1.10, 2);
    const production = await calculateInteriorEstimate(select, postgresRepository({ ...cfg, allowDemo: false }, () => db), { ...options, allowDemo: false });
    expect(production.result).toMatchObject({ status: "incomplete", total: null, minimum: null, maximum: null, missing: [{ reason: "synthetic_configuration" }] });
    expect(production.snapshot.quote).toBeNull();
  }, 45000);

  test("managed WhatsApp approval persists and unlocks an enquiry once on disposable PostgreSQL", async () => {
    const key = randomUUID();
    const phone = { ...enquiryInput.contact, whatsappNumber: "+12025550170" };
    const payload = { ...enquiryInput, contact: phone };
    const expiry = new Date(Date.now() + 300000).toISOString();
    const fetchImpl = vi.fn(async (url, options) => {
      if (url.endsWith("/resend")) return Response.json({ reference: "managed-fixture", status: "pending", channel: "wa",
        expires_at: expiry, next_resend_at: null, sends_remaining: 0 }, { status: 202 });
      if (url.endsWith("/check")) return Response.json({ reference: "managed-fixture",
        status: JSON.parse(options.body).code === "234567" ? "approved" : "pending" });
      return Response.json({ reference: "managed-fixture", status: "pending", mode: "send", channel: "wa", expires_at: expiry }, { status: 202 });
    });
    const settings = { credentials: async () => ({ token: "fixture-token" }) };
    const otp = createWhatsAppOtp({ settings, fetchImpl, encryptionKey: Buffer.alloc(32, 9).toString("base64"),
      repository: whatsappOtpRepository(cfg, () => db) });
    const verifiedApp = createApp({ cfg, logger, now, otp, repo: postgresRepository(cfg, () => db), enquiries: enquiryRepository(cfg, () => db) });
    const browser = request.agent(verifiedApp);
    const start = () => browser.post("/api/v1/otp/start").set("Idempotency-Key", key).send(payload);
    const submit = (body = payload) => browser.post("/api/v1/enquiries").set("Idempotency-Key", key).send(body);
    await browser.post("/api/v1/otp/session").expect(204);
    const { body: { data: pending } } = await start().expect(202);
    expect((await start().expect(202)).body.data.verificationId).toBe(pending.verificationId);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const path = "/api/v1/otp/" + pending.verificationId;
    await request(verifiedApp).post(path + "/check").send({ code: "234567" }).expect(403);
    await browser.post(path + "/resend").set("Idempotency-Key", randomUUID()).send({ website: "filled" }).expect(400);
    expect((await browser.post(path + "/resend").set("Idempotency-Key", randomUUID()).send({}).expect(200)).body.data.sendsRemaining).toBe(0);
    expect((await browser.post(path + "/check").send({ code: "123456" }).expect(200)).body.data.status).toBe("pending");
    await submit().expect(403);
    await browser.post(path + "/check").send({ code: "234567" }).expect(200);
    await submit({ ...payload, contact: { ...phone, whatsappNumber: "+12025550171" } }).expect(403);
    const results = await Promise.all([submit(), submit()]);
    expect(results.map(result => result.status).sort()).toEqual([200, 201]);
    expect(results[0].body.data).toEqual(results[1].body.data);
    expect(results[0].body.data).toMatchObject({ estimate: { minimum: "84240.00", maximum: "102960.00" },
      notificationStatus: "not_configured" });
    const { rows: [state] } = await db.query('SELECT status,attempts,resends FROM interior_calculator."WhatsAppOtpSession" WHERE id=$1', [pending.verificationId]);
    expect(state).toEqual({ status: "consumed", attempts: 0, resends: 0 });
  });

  test("OTP start reservations reuse the same session without writing legacy phone or IP quotas", async () => {
    const phone = "c".repeat(64);
    const sharedIp = "d".repeat(64);
    const reserve = idempotencyKey => whatsappOtpRepository(cfg, () => db).reserve({
      id: randomUUID(), idempotencyKey, sessionHash: "a".repeat(64), requestHash: "b".repeat(64), phoneHash: phone, ipHash: sharedIp,
    });
    for (let i = 0; i < 11; i++) await reserve(randomUUID());
    const key = randomUUID();
    const first = await reserve(key);
    expect((await reserve(key)).id).toBe(first.id);
    const { rowCount } = await db.query('SELECT 1 FROM interior_calculator."WhatsAppOtpRateLimit" WHERE "keyHash"=ANY($1::text[])', [[phone, sharedIp]]);
    expect(rowCount).toBe(0);
  });

  test("concurrent lead submissions deduplicate, replay the frozen estimate and protect contact details", async () => {
    const key = randomUUID();
    const concurrent = await Promise.all(Array.from({ length: 4 }, () => submit(app, key)));
    expect(concurrent.map(res => res.status).sort()).toEqual([200, 200, 200, 201]);
    const data = concurrent[0].body.data;
    expect(data).toMatchObject({ notificationStatus: "not_configured",
      estimate: { demo: true, minimum: "84240.00", maximum: "102960.00" } });
    expect(concurrent.every(res => res.body.data.enquiryId === data.enquiryId)).toBe(true);
    expect((await submit(app, key, { ...enquiryInput, contact: { ...enquiryInput.contact, name: "Different contact fixture" } })).status).toBe(409);
    const protectedPath = "/api/v1/admin/enquiries/" + data.enquiryId;
    const auth = "Bearer " + actor;
    await request(app).get(protectedPath).expect(401);
    await request(app).get(protectedPath).set("Authorization", "Bearer " + owner).expect(403);
    const detail = await request(app).get(protectedPath).set("Authorization", auth).expect(200);
    expect(detail.body.data).toMatchObject({ whatsappNumber: "+12025550123", contactConsent: true,
      notification: { status: "not_configured", attempts: 0, nextAttemptAt: null },
      snapshot: { configurationRevision: 0, quote: { lines: [{ rateRevisionId: "demo.selling.kitchen.1" }] } } });
    expect(data).not.toHaveProperty("snapshot");
    await request(app).patch(protectedPath).set("Authorization", auth).send({ status: "contacted" }).expect(200);
    const list = await request(app).get("/api/v1/admin/enquiries?status=contacted&deliveryStatus=not_configured")
      .set("Authorization", auth).expect(200);
    expect(list.body.data).toEqual([expect.objectContaining({ id: data.enquiryId, status: "contacted" })]);
    expect(list.body.data[0]).not.toHaveProperty("whatsappNumber");
    const { rows: auditRows } = await db.query('SELECT action,detail FROM interior_calculator."AuditEvent" WHERE "targetId"=$1', [data.enquiryId]);
    expect(auditRows).toEqual([{ action: "ENQUIRY_STATUS_UPDATED", detail: { previousStatus: "new", status: "contacted" } }]);
    await expect(db.query('UPDATE interior_calculator."Enquiry" SET snapshot=snapshot || \'{"tampered":true}\'::jsonb WHERE id=$1',
      [data.enquiryId])).rejects.toMatchObject({ code: "P0001" });
    const enquiries = enquiryRepository(cfg, () => db);
    const replay = createApp({ cfg, logger, enquiries, otp: testOtp(() => db),
      repo: { estimatePricing: vi.fn(() => { throw new Error("Replay must not reprice"); }) } });
    expect((await sendEnquiry(replay, key).expect(200)).body.data).toEqual(data);
    const production = createApp({ cfg: { ...cfg, allowDemo: false }, logger, enquiries, otp: testOtp(() => db), repo: {} });
    const demoRetry = await sendEnquiry(production, key).expect(422);
    expect(demoRetry.body).not.toHaveProperty("data");
  });

  test("unavailable commercial estimates and a failed delivery-row insert leave no enquiry", async () => {
    const key = randomUUID();
    const storage = enquiryRepository(cfg, () => db);
    const failed = await submit(app, key, { ...enquiryInput,
      selection: { ...enquiryInput.selection, propertyTypeId: "office", scopeId: "full-space", roomIds: undefined } });
    expect(failed.status).toBe(422);
    expect(failed.body).not.toHaveProperty("data");
    expect(await storage.findSubmission(key)).toBeUndefined();
    const snapshot = (await calculateInteriorEstimate(enquiryInput.selection, postgresRepository(cfg, () => db),
      { allowDemo: true, date: "2026-12-03" })).snapshot;
    await expect(storage.save({ id: randomUUID(), key, requestHash: "a".repeat(64), snapshot,
      contact: enquiryInput.contact, consentVersion: "estimator-contact-v1", source: "fixture", notificationStatus: "accepted" }))
      .rejects.toMatchObject({ code: "23514" });
    const { rows: [counts] } = await db.query('SELECT count(*)::int AS leads FROM interior_calculator."Enquiry" WHERE "idempotencyKey"=$1', [key]);
    expect(counts.leads).toBe(0);
  });

  test("lead RLS isolates non-policy roles and permits explicitly scoped runtime storage", async () => {
    const suffix = randomUUID().replaceAll("-", "").slice(0, 12);
    const runtime = "enquiry_fixture_" + suffix;
    const untrusted = "enquiry_other_" + suffix;
    const permissions = readFileSync(new URL("../sql/stage-5a5b-enquiry-runtime-role.sql", import.meta.url), "utf8");
    const rollback = new Error("Roll back temporary roles and test enquiry");
    await expect(transaction(db, async tx => {
      const fixture = randomUUID();
      await tx.query(`INSERT INTO interior_calculator."Enquiry"
        (id,"idempotencyKey","requestHash","customerName","whatsappNumber","contactConsent","consentVersion",source,demo,snapshot)
        VALUES ($1,$2,$3,'RLS fixture','+12025550123',true,'test','fixture',true,$4)`,
        [fixture, randomUUID(), "b".repeat(64), { result: { status: "calculated", minimum: "100.00", maximum: "150.00" } }]);
      await tx.query('CREATE ROLE "' + runtime + '" NOLOGIN NOINHERIT NOBYPASSRLS');
      await tx.query('CREATE ROLE "' + untrusted + '" NOLOGIN NOINHERIT NOBYPASSRLS');
      await tx.query('GRANT USAGE ON SCHEMA interior_calculator TO "' + untrusted + '"');
      await tx.query('GRANT SELECT ON interior_calculator."Enquiry" TO "' + untrusted + '"');
      await tx.query('SET LOCAL ROLE "' + untrusted + '"');
      const denied = await tx.query('SELECT id FROM interior_calculator."Enquiry" WHERE id=$1', [fixture]);
      expect(denied.rowCount).toBe(0);
      await tx.query("RESET ROLE");

      await tx.query(permissions.replaceAll('"interior_calculator_runtime"', '"' + runtime + '"'));
      await tx.query('SET LOCAL ROLE "' + runtime + '"');
      const id = randomUUID();
      const insert = await tx.query(`INSERT INTO interior_calculator."Enquiry"
        (id,"idempotencyKey","requestHash","customerName","whatsappNumber","contactConsent","consentVersion",source,demo,snapshot)
        SELECT $1,$2,"requestHash","customerName","whatsappNumber","contactConsent","consentVersion",source,demo,snapshot
        FROM interior_calculator."Enquiry" WHERE id=$3`, [id, randomUUID(), fixture]);
      expect(insert.rowCount).toBe(1);
      await tx.query('INSERT INTO interior_calculator."EnquiryDelivery" ("enquiryId",status) VALUES ($1,\'not_configured\')', [id]);
      await tx.query('UPDATE interior_calculator."Enquiry" SET status=\'contacted\' WHERE id=$1', [id]);
      const { rows: [policy] } = await tx.query(`SELECT e.status,d.status AS delivery,
        has_table_privilege(current_user,'interior_calculator."Enquiry"','DELETE') AS "mayDelete"
        FROM interior_calculator."Enquiry" e JOIN interior_calculator."EnquiryDelivery" d ON d."enquiryId"=e.id WHERE e.id=$1`, [id]);
      expect(policy).toEqual({ status: "contacted", delivery: "not_configured", mayDelete: false });
      throw rollback;
    })).rejects.toBe(rollback);
  });

  test("persists validated estimator revisions and atomically audits them in AppSetting", async () => {
    const auth = "Bearer " + actor;
    const path = "/api/v1/admin/estimator/configuration";
    const original = (await request(app).get(path).set("Authorization", auth).expect(200)).body.data;
    expect(original.revision).toBe(0);
    await request(app).get(path).expect(401);
    const submit = (configuration, revision = original.revision) => request(app).put(path).set("Authorization", auth)
      .send({ configuration, expectedRevision: revision, evidence: "Isolated settings fixture" });

    const conflicting = structuredClone(original.configuration);
    conflicting.packages.essential.offers["primary-wardrobe"] = { demo: "demo.kitchen" };
    await submit(conflicting).expect(422);
    const invalid = structuredClone(original.configuration);
    invalid.properties["1-bhk"].measurements = { "kitchen:base-cabinet-run": { quantity: 1 } };
    await submit(invalid).expect(422);
    const edited = structuredClone(original.configuration);
    edited.locations.pune.multiplier = "1.05";
    edited.range = { lowerFactor: "0.80", upperFactor: "1.20" };
    edited.properties["1-bhk"].tax = "0.18";
    edited.scopes["specific-rooms"].inclusions = ["Choose your rooms"];
    edited.packages.essential.inclusions = ["Core fit-out"];
    await submit(edited).expect(200);
    await submit(edited).expect(409);
    const saved = (await request(app).get(path).set("Authorization", auth).expect(200)).body.data;
    expect(saved.revision).toBe(1);
    expect(saved.configuration.range).toEqual(edited.range);
    const { body: { data: options } } = await request(app).get("/api/v1/estimates/options").expect(200);
    expect(options.properties.find(property => property.id === "1-bhk").scopes.find(scope => scope.id === "specific-rooms").inclusions)
      .toEqual(["Choose your rooms"]);
    expect(options.packages.find(tier => tier.id === "essential").inclusions).toEqual(["Core fit-out"]);
    const { rows: events } = await db.query('SELECT detail FROM interior_calculator."AuditEvent" WHERE action=$1', ["ESTIMATOR_CONFIGURATION_PUBLISHED"]);
    expect(events).toEqual([{ detail: { revision: saved.revision, configuration: saved.configuration, evidence: "Isolated settings fixture" } }]);
    expect(saved.starterRooms["1-bhk"][0].name).toBe("Hall");
    const estimate = await request(app).post("/api/v1/admin/estimator/preview").set("Authorization", auth).send({
      propertyTypeId: "1-bhk", scopeId: "specific-rooms", packageId: "essential", locationId: "pune", roomIds: ["kitchen"],
    }).expect(200);
    expect(estimate.body.data).toMatchObject({ subtotal: "98280.00", tax: "17690.40", total: "115970.40",
      minimum: "92776.32", maximum: "139164.48" });
  });

  test("Super Admin template overrides are audited, validated and reflected in the protected legacy preview", async () => {
    const live = createApp({ cfg, now: () => date("2026-12-03"), logger, repo: postgresRepository(cfg, () => db),
      management: adminManagement(cfg, () => db), identity: async () => actor });
    const path = "/api/v1/admin/templates/1-bhk";
    const before = await request(live).get(path).expect(200);
    expect(before.body.data.rooms).toEqual(["living", "kitchen", "primary"]);
    const update = async (overrides, status) => request(live).put(path).send({ overrides, evidence: "Fixture approval" }).expect(status);
    await update({ rooms: ["living", "kitchen", "whole-property"] }, 422);
    await update({ measurements: { "kitchen:base-cabinet-run": { quantity: 1 } } }, 422);
    await update({ clientOffers: { "kitchen:base-cabinet-run": "bhk.ceiling" } }, 422);
    await update({ measurements: { "kitchen:base-cabinet-run": { length: { value: "14", unit: "ft" }, quantity: 1 } }, tax: "0.18" }, 200);
    const quote = await request(live).post("/api/v1/estimates/preview").send({ propertyTypeId: "1-bhk" }).expect(200);
    expect(quote.body.data).toMatchObject({ knownSubtotal: "267994.00", tax: "48238.92", total: "316232.92" });
    const { rows } = await db.query('SELECT action, "actorId" FROM interior_calculator."AuditEvent" WHERE "targetId"=$1', ["1-bhk"]);
    expect(rows).toEqual([{ action: "BHK_TEMPLATE_UPDATED", actorId: actor }]);
  });

  test("production can publish and price an explicitly approved client configuration while ignoring dormant demo bindings", async () => {
    const auth = "Bearer " + actor;
    const cfgHosted = { ...cfg, allowDemo: false, localApi: false, firewallConfigured: true };
    const hostedApp = createApp({ cfg: cfgHosted, now: () => date("2026-12-03"), logger, identity: adminIdentity,
      repo: postgresRepository(cfgHosted, () => db), management: adminManagement(cfgHosted, () => db) });
    const path = "/api/v1/admin/estimator/configuration";
    const prior = (await request(hostedApp).get(path).set("Authorization", auth).expect(200)).body.data;
    const configuration = prior.configuration;
    const keys = new Set();
    for (const [id, property] of Object.entries(configuration.properties)) {
      const { scopes } = resolveEstimatorLayout(configuration, id);
      property.measurements = Object.fromEntries(scopes.map(scope => [scope.id, scope.service.inputs]));
      for (const scope of scopes) keys.add(scope.serviceKey);
    }
    configuration.origin = "CLIENT";
    for (const tier of Object.values(configuration.packages)) {
      for (const key of keys) tier.offers[key] = { ...tier.offers[key], client: key === "kitchen" ? "bhk.kitchen" : null };
    }
    await request(hostedApp).put(path).set("Authorization", auth)
      .send({ expectedRevision: prior.revision, configuration, evidence: "Isolated approved client fixture" }).expect(200);
    const preview = roomIds => request(hostedApp).post("/api/v1/admin/estimator/preview").set("Authorization", auth)
      .send({ propertyTypeId: "1-bhk", scopeId: "specific-rooms", packageId: "luxury", locationId: "pune", roomIds });
    expect((await preview(["kitchen"]).expect(200)).body.data).toMatchObject({ status: "calculated", demo: false, total: "115970.40" });
    expect((await preview(["primary"]).expect(200)).body.data).toMatchObject({
      status: "incomplete", demo: false, total: null, missing: [{ lineId: "primary:wardrobe-wall", reason: "missing_offer_mapping" }],
    });
  });

  test("the guided price book publishes a real scoped selling rate for just one finish package", async () => {
    const live = createApp({ cfg, now: () => date("2026-12-04"), logger, identity: async req => {
      if (req.get("authorization") === "Bearer " + actor) return actor;
      throw httpError(401, "Authentication is required");
    },
      repo: postgresRepository(cfg, () => db), management: adminManagement(cfg, () => db) });
    const path = "/api/v1/admin/estimator/price-book";
    const admin = "Bearer " + actor;
    await request(live).get(path).expect(401);
    const book = (await request(live).get(path).set("Authorization", admin).expect(200)).body.data;
    expect(book.properties).toHaveLength(9);
    expect(book.packages.map(tier => tier.id)).toEqual(["essential", "premium", "luxury"]);
    expect(book.locations.map(location => location.id)).toEqual(["pune", "mumbai", "elsewhere-india"]);
    const change = { expectedRevision: book.revision, propertyTypeId: "1-bhk", packageId: "luxury", serviceKey: "kitchen",
      amount: "10000", unit: "rft", effectiveFrom: "2026-12-04", evidence: "Approved isolated client rate" };
    const publish = data => request(live).post(path).set("Authorization", admin).send(data);
    await publish({ ...change, unit: "ft2" }).expect(422);
    const { body: { data: published } } = await publish(change).expect(200);
    await publish(change).expect(409);
    await publish({ ...change, expectedRevision: published.revision, amount: "11000", effectiveFrom: "2026-12-05" }).expect(200);
    const { body: { data: updated } } = await request(live).get(path).set("Authorization", admin).expect(200);
    expect(updated.rates.find(rate => rate.packageId === "luxury" && rate.serviceKey === "kitchen")).toMatchObject({
      rate: { amount: "10000.000000", scheduled: false }, scheduledRate: { amount: "11000.000000", scheduled: true },
    });
    const preview = packageId => request(live).post("/api/v1/admin/estimator/preview").set("Authorization", admin).send({
      propertyTypeId: "1-bhk", scopeId: "specific-rooms", packageId, locationId: "pune", roomIds: ["kitchen"],
    }).expect(200);
    expect((await preview("luxury")).body.data).toMatchObject({ demo: false, status: "calculated", subtotal: "136500.00" });
    expect((await preview("essential")).body.data).toMatchObject({ demo: false, status: "calculated", subtotal: "98280.00" });
  });

  test("mock webhook processing persists retries, fences claims, and never picks up earlier disabled leads", async () => {
    const serviceCfg = { ...cfg, deployment: true, localApi: false, allowDemo: false,
      firewallConfigured: true, enquiryFirewallConfigured: true,
      leadWebhook: { enabled: true, url: "https://enquiry.example.test/fixture" }, deliveryWorkerSecret: "isolated-worker-credential-123456" };
    const enquiries = enquiryRepository(serviceCfg, () => db);
    const serviceRepo = postgresRepository(serviceCfg, () => db);
    const fetch = vi.fn().mockResolvedValueOnce(new Response(null, { status: 503 })).mockResolvedValueOnce(new Response(null, { status: 202 }));
    const base = { cfg: serviceCfg, logger, identity: adminIdentity, now: () => date("2026-12-03"), enquiries,
      repo: serviceRepo, otp: testOtp(() => db) };
    const disabled = createApp({ ...base, webhook: createLeadWebhook({ ...serviceCfg, deployment: false }, { fetch }) });
    const historicalResponse = await submit(disabled, randomUUID());
    expect(historicalResponse.status).toBe(201);
    const historical = historicalResponse.body.data;
    expect(historical.notificationStatus).toBe("not_configured");
    const queued = createApp({ ...base, webhook: createLeadWebhook(serviceCfg, { fetch }) });
    const leadKey = randomUUID();
    const leadResponse = await submit(queued, leadKey);
    expect(leadResponse.status).toBe(201);
    const lead = leadResponse.body.data;
    expect(lead.notificationStatus).toBe("pending");
    expect(fetch).not.toHaveBeenCalled();
    const path = "/api/v1/internal/enquiry-deliveries/run";
    const worker = () => request(queued).post(path).set("Authorization", "Bearer " + serviceCfg.deliveryWorkerSecret);
    await request(queued).post(path).expect(401);
    const concurrent = await Promise.all([worker().expect(200), worker().expect(200)]);
    expect(concurrent.reduce((sum, response) => sum + response.body.data.retryScheduled, 0)).toBe(1);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect((await enquiries.detail(lead.enquiryId)).notification).toMatchObject({ status: "failed", attempts: 1, lastHttpStatus: 503 });
    expect((await worker().expect(200)).body.data.processed).toBe(0);
    await db.query('UPDATE interior_calculator."EnquiryDelivery" SET "nextAttemptAt"=now()-interval \'1 second\' WHERE "enquiryId"=$1', [lead.enquiryId]);
    expect((await worker().expect(200)).body.data.accepted).toBe(1);
    expect((await enquiries.detail(lead.enquiryId)).notification).toMatchObject({ status: "accepted", attempts: 2, lastHttpStatus: 202, nextAttemptAt: null });
    expect((await sendEnquiry(queued, leadKey).expect(200)).body.data.estimate).toEqual(lead.estimate);
    expect(fetch.mock.calls.map(([, options]) => options.headers["Idempotency-Key"])).toEqual([lead.enquiryId, lead.enquiryId]);
    expect((await enquiries.detail(historical.enquiryId)).notification).toMatchObject({ status: "not_configured", attempts: 0 });

    const nextResponse = await submit(queued, randomUUID());
    expect(nextResponse.status).toBe(201);
    const res = nextResponse.body.data;
    const before = await enquiries.claimDelivery(5);
    expect(before.id).toBe(res.enquiryId);
    const expire = () => db.query('UPDATE interior_calculator."EnquiryDelivery" SET "leaseExpiresAt"=now()-interval \'1 second\' WHERE "enquiryId"=$1', [res.enquiryId]);
    await expire();
    const reclaimed = await enquiries.claimDelivery(5);
    expect(reclaimed).toMatchObject({ id: res.enquiryId, attempts: 2 });
    expect(reclaimed.claimId).not.toBe(before.claimId);
    expect(await enquiries.finishDelivery(before, { accepted: true, httpStatus: 202 })).toBe(false);
    await db.query('UPDATE interior_calculator."EnquiryDelivery" SET attempts=5 WHERE "enquiryId"=$1', [res.enquiryId]);
    await expire();
    expect(await enquiries.claimDelivery(5)).toBeUndefined();
    expect((await enquiries.detail(res.enquiryId)).notification).toMatchObject({ status: "failed", attempts: 5,
      lastError: "attempts_exhausted", nextAttemptAt: null });

    const unverifiedKey = randomUUID();
    await enquiries.save({ id: randomUUID(), key: unverifiedKey, requestHash: "a".repeat(64),
      contact: { name: "Unverified isolated fixture", whatsappNumber: "+919876501234", locality: null, consent: true },
      consentVersion: "estimator-contact-v1", source: "isolated-test-fixture", snapshot: (await enquiries.detail(lead.enquiryId)).snapshot,
      notificationStatus: "pending" });
    expect(await enquiries.claimDelivery(5)).toBeUndefined();
  });

  test("client price book activation follows explicit measurement review and preserves saved enquiries", async () => {
    const live = createApp({ cfg, now: () => date("2026-12-04"), logger, identity: adminIdentity,
      repo: postgresRepository(cfg, () => db), management: adminManagement(cfg, () => db) });
    const base = "/api/v1/admin/estimator";
    const storedEnquiries = () => db.query('SELECT id,snapshot FROM interior_calculator."Enquiry" ORDER BY id').then(result => result.rows);
    const frozen = await storedEnquiries();
    const { body: { data: prior } } = await request(live).get(base + "/configuration").expect(200);
    const configuration = structuredClone(prior.configuration);
    configuration.origin = "DEMO";
    delete configuration.properties["1-bhk"].measurements["kitchen:base-cabinet-run"];
    await request(live).put(base + "/configuration")
      .send({ configuration, expectedRevision: prior.revision, evidence: "Use the isolated development fixture" }).expect(200);
    const { body: { data: book } } = await request(live).get(base + "/price-book").expect(200);
    expect(book.origin).toBe("DEMO");
    const input = { expectedRevision: book.revision, propertyTypeId: "1-bhk", packageId: "premium", serviceKey: "kitchen",
      amount: "12500", unit: "rft", effectiveFrom: "2026-12-04", evidence: "Approved isolated client rate" };
    const { body: { data: staged } } = await request(live).post(base + "/price-book").send(input).expect(200);
    expect(staged.origin).toBe("DEMO");
    const preview = (path = "/preview") => request(live).post(base + path).send({
      propertyTypeId: "1-bhk", scopeId: "specific-rooms", packageId: "premium", locationId: "pune", roomIds: ["kitchen"],
    }).expect(200);
    expect((await preview()).body.data.demo).toBe(true);
    const activate = expectedRevision => request(live).put(base + "/price-book/activate")
      .send({ expectedRevision, reviewed: true, assumptions: "Indicative fixture", evidence: "Approved isolated client rates and measurements" });
    await activate(staged.revision).expect(422);
    const { body: { data: measured } } = await request(live).put(base + "/price-book/measurements").send({
      expectedRevision: staged.revision, propertyTypeId: "1-bhk", evidence: "Approved kitchen length",
      measurements: { "kitchen:base-cabinet-run": { length: { value: "14", unit: "ft" }, quantity: 1 } },
    }).expect(200);
    expect((await preview("/price-book/preview")).body.data).toMatchObject({ demo: false, status: "calculated", subtotal: "183750.00" });
    expect((await preview()).body.data.demo).toBe(true);
    await activate(measured.revision).expect(200);
    expect((await preview()).body.data).toMatchObject({ demo: false, status: "calculated", subtotal: "183750.00" });
    expect(await storedEnquiries()).toEqual(frozen);
  });

  test("fixed admin prices activate independently and freeze exact item prices in verified enquiries", async () => {
    const auth = "Bearer " + actor;
    const base = "/api/v1/admin/estimator/fixed-prices";
    const key = randomUUID();
    const pick = { propertyTypeId: "1-bhk", packageId: "essential", locationId: "pune" };
    const kitchenItem = "option:suggested-kitchen-cabinets";
    const input = { ...enquiryInput, selection: { ...pick, scopeId: "specific-rooms", roomIds: ["suggested-kitchen"], items: [{ id: kitchenItem, quantity: 1 }] } };
    await request(app).get(base).expect(401);
    const initial = (await request(app).get(base).set("Authorization", auth).expect(200)).body.data;
    expect(initial.properties).toHaveLength(9);
    expect(initial.packages).toHaveLength(3);
    const save = (revision, prices) => request(app).put(base).set("Authorization", auth).send({
      ...pick, expectedRevision: revision, prices, evidence: "Isolated approved fixed price",
    });
    const activate = revision => request(app).put(base + "/activate").set("Authorization", auth)
      .send({ expectedRevision: revision, confirmed: true, evidence: "Isolated fixture activation" });
    await activate(initial.revision).expect(422);
    await save(initial.revision, { "kitchen:unrecognized": "100" }).expect(422);
    expect(initial.properties.find(row => row.id === "1-bhk").lines.essential).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: kitchenItem, name: "Kitchen cabinets" }),
    ]));
    const staged = (await save(initial.revision, { [kitchenItem]: "189000.50" }).expect(200)).body.data;
    await save(initial.revision, { [kitchenItem]: "200000.00" }).expect(409);
    const preview = (await request(app).post(base + "/preview").set("Authorization", auth).send(input.selection).expect(200)).body.data;
    expect(preview).toMatchObject({ pricingMode: "fixed", total: "189000.50", minimum: "189000.50", maximum: "189000.50", tax: null });
    const active = (await activate(staged.revision).expect(200)).body.data;
    const options = (await request(app).get("/api/v1/estimates/options").expect(200)).body.data;
    expect(options.properties.find(row => row.id === "1-bhk").priceCoverage.pune.essential["specific-rooms"]).toEqual(["suggested-kitchen"]);
    expect(JSON.stringify(options)).not.toContain("189000");
    const guide = (await request(app).get("/api/v1/estimates/guide").expect(200)).body.data;
    expect(JSON.stringify(guide)).not.toContain("189000");
    await sendEnquiry(app, key, input).expect(403);
    const saved = await submit(app, key, input);
    expect(saved.status).toBe(201);
    expect(saved.body.data.estimate).toMatchObject({ pricingMode: "fixed", minimum: "189000.50",
      rooms: [{ id: "suggested-kitchen", subtotal: "189000.50", services: [{ amount: "189000.50" }] }] });
    await save(active.revision, { [kitchenItem]: "200000.00" }).expect(200);
    expect((await sendEnquiry(app, key, input).expect(200)).body.data).toEqual(saved.body.data);

    const configPath = "/api/v1/admin/estimator/configuration";
    const { body: { data: current } } = await request(app).get(configPath).set("Authorization", auth).expect(200);
    const configuration = structuredClone(current.configuration);
    configuration.properties["1-bhk"].roomOptions = [
      { id: "hall", name: "Hall", items: [{ id: "tv", name: "TV unit", maxQuantity: 1 }] },
      { id: "bedroom", name: "Bedroom", items: [{ id: "wardrobe", name: "Wardrobe", maxQuantity: 3, kitchenWardrobes: true }] },
    ];
    await request(app).put(configPath).set("Authorization", auth).send({
      expectedRevision: current.revision, evidence: "Isolated room item fixture", configuration,
    }).expect(200);
    const itemBook = (await save(active.revision + 1, { "option:wardrobe": "19000.55", "option:tv": "14000.00" }).expect(200)).body.data;
    const { body: { data: itemOptions } } = await request(app).get("/api/v1/estimates/options").expect(200);
    const custom = itemOptions.properties.find(property => property.id === "1-bhk");
    expect(custom.rooms.map(room => room.name)).toEqual(["Hall", "Bedroom"]);
    expect(custom.pricedItems.pune.essential).toEqual(["option:tv", "option:wardrobe"]);
    expect(JSON.stringify(itemOptions)).not.toContain("19000.55");
    const itemInput = { ...enquiryInput, selection: { ...pick, scopeId: "full-home", items: [{ id: "option:wardrobe", quantity: 2 }] } };
    const itemKey = randomUUID();
    const itemQuote = await submit(app, itemKey, itemInput);
    expect(itemQuote.status).toBe(201);
    expect(itemQuote.body.data.estimate).toMatchObject({ minimum: "38001.10", rooms: [
      { name: "Bedroom", subtotal: "38001.10", services: [{ name: "Wardrobe", quantity: 2, amount: "38001.10" }] },
    ] });
    await save(itemBook.revision, { "option:wardrobe": "24000.00" }).expect(200);
    expect((await sendEnquiry(app, itemKey, itemInput).expect(200)).body.data).toEqual(itemQuote.body.data);
    expect((await sendEnquiry(app, key, input).expect(200)).body.data).toEqual(saved.body.data);
  });
});












