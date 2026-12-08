import express from "express";
import { waitUntil } from "@vercel/functions";
import cors from "cors";
import helmet from "helmet";
import { randomUUID } from "node:crypto";
import { z, ZodError } from "zod";
import { adminManagement } from "./admin-management.js";
import { adminRoutes } from "./admin-routes.js";
import { pricingService } from "./pricing-service.js";
import { config } from "./config.js";
import { createWhatsAppSettings } from "./whatsapp-settings.js";
import { createWhatsAppOtp } from "./whatsapp-otp.js";
import { whatsappOtpRepository } from "./whatsapp-otp-repository.js";
import { bhkPreviewSchema, emptyQuery, previewBhk, propertyTypes } from "./bhk-estimates.js";
import { authentication } from "./auth.js";
import { contactNotice, submitEnquiry } from "./enquiries.js";
import { enquiryRepository } from "./enquiry-repository.js";
import { quotationFilename } from "./customer-quotation.js";
import { publicEstimatorGuide, publicEstimatorOptions } from "./interior-estimator.js";
import { websiteImage, websiteImages, websiteSettingKeys, websiteView } from "./website-settings.js";
import { createLeadWebhook, runEnquiryDeliveries, verifyDeliveryWorker } from "./lead-webhook.js";
import { httpError, postgresRepository } from "./repository.js";
import { calculateQuote, estimate } from "./engine/quote.js";
import { measurementFields } from "./engine/measurement.js";
import { listSchema, previewSchema, quoteSchema } from "./validators.js";
import { estimatorSessionAge, issueEstimatorSession, readEstimatorSession, rejectFilledTrap } from "./estimator-session.js";
import { quotationRepository } from "./quotation-repository.js";
import { runCustomerQuotations } from "./quotation-delivery.js";
import { loadQuotationSettings } from "./quotation-settings.js";

const send = (res, data, status = 200) => res.status(status).json({ data });
const existing = data => {
  if (!data) throw httpError(404, "Record not found");
  return data;
};
const publicOffer = offer => ({
  id: offer.id, workId: offer.workCode, name: offer.name, material: offer.material, finish: offer.finish,
  formula: offer.formula, fields: measurementFields[offer.formula] ?? [], accessory: offer.purpose === "ACCESSORY",
});
const otpCookie = "ic_otp_session";
function cookieValue(req, name) {
  const entry = (req.get("cookie") ?? "").split(";").map(part => part.trim()).find(part => part.startsWith(name + "="));
  const value = entry?.slice(name.length + 1);
  return value;
}
function otpCookieHeader(value, secure) {
  return `${otpCookie}=${encodeURIComponent(value)}; HttpOnly; SameSite=Lax; Path=/api/v1; Max-Age=${estimatorSessionAge}${secure ? "; Secure" : ""}`;
}

export function createApp({
  cfg = config(), repo = postgresRepository(cfg), identity = authentication(cfg),
  now = () => new Date(), logger = console, pricing = pricingService(cfg), management = adminManagement(cfg),
  enquiries = enquiryRepository(cfg), webhook = createLeadWebhook(cfg), otp: otpService, whatsappSettings: settingsService,
  quotations = quotationRepository(), deferQuotation = waitUntil,
} = {}) {
  const whatsappSettings = settingsService ?? createWhatsAppSettings({ management, encryptionKey: cfg.whatsappSettingsEncryptionKey });
  const otp = otpService ?? createWhatsAppOtp({ repository: whatsappOtpRepository(cfg), settings: whatsappSettings,
    encryptionKey: cfg.whatsappSettingsEncryptionKey });
  const quotationDependencies = { jobs: quotations, settings: whatsappSettings,
    loadBranding: () => loadQuotationSettings(management.read), allowLocalDemoTest: cfg.localApi && !cfg.deployment };
  const estimatorSession = req => readEstimatorSession(cookieValue(req, otpCookie), cfg.whatsappSettingsEncryptionKey);
  const requireEstimatorSession = req => {
    const session = estimatorSession(req);
    if (!session) throw httpError(403, "Open the estimator again to verify your WhatsApp number.");
    return session;
  };
  const app = express();
  const api = express.Router();
  app.disable("x-powered-by");
  if (cfg.trustProxyHops > 0) app.set("trust proxy", cfg.trustProxyHops);
  app.use((req, res, next) => {
    const id = randomUUID();
    const started = performance.now();
    res.set("X-Request-Id", id);
    res.on("finish", () => logger.info({ id, method: req.method, status: res.statusCode,
      durationMs: Math.round(performance.now() - started) }));
    next();
  });
  app.use(helmet());
  app.use(cors({ credentials: true, origin(origin, done) {
    if (origin && !cfg.allowedOrigins.includes(origin)) return done(httpError(403, "Origin is not allowed"));
    return done(null, origin || false);
  }, methods: ["GET", "POST", "PATCH", "PUT", "OPTIONS"], allowedHeaders: ["Content-Type", "Authorization", "Idempotency-Key"], exposedHeaders: ["Retry-After"] }));
  app.use(express.json({ limit: "48kb", strict: true }));
  app.use("/api/v1", api);
  const date = () => now().toISOString().slice(0, 10);
  const pricingOptions = () => ({ date: date(), allowDemo: cfg.allowDemo });
  const protectPreview = (_req, _res, next) => {
    if (!cfg.localApi && !cfg.firewallConfigured) return next(httpError(503, "Calculation preview is unavailable"));
    next();
  };
  const admin = async req => {
    const userId = await identity(req, true);
    const configured = z.uuid().safeParse(cfg.superAdminUserId);
    if (!configured.success) throw httpError(503, "Super Admin is not configured");
    if (userId.toLowerCase() !== configured.data.toLowerCase()) throw httpError(403, "Super Admin access is required");
    return userId;
  };
  const requireAdmin = async (req, res, next) => {
    res.set("Cache-Control", "no-store");
    await admin(req);
    next();
  };

  api.post("/admin/login", async (req, res) => {
    res.set("Cache-Control", "no-store");
    emptyQuery.parse(req.query);
    const credentials = z.strictObject({ email: z.string().email().max(254), password: z.string().min(1).max(1024) }).parse(req.body);
    if (typeof identity.signInWithPassword !== "function") throw httpError(503, "Authentication is unavailable");
    const configured = z.uuid().safeParse(cfg.superAdminUserId);
    if (!configured.success) throw httpError(503, "Super Admin is not configured");
    const session = await identity.signInWithPassword(credentials.email, credentials.password);
    if (session.userId.toLowerCase() !== configured.data.toLowerCase()) throw httpError(403, "Super Admin access is required");
    send(res, { accessToken: session.accessToken, expiresAt: session.expiresAt });
  });

  api.get("/health", (_req, res) => send(res, { status: "ok" }));
  api.get("/health/database", async (_req, res) => {
    await repo.ping();
    send(res, { status: "ok" });
  });
  api.get("/property-types", (_req, res) => send(res, propertyTypes));
  api.get("/website/content", async (req, res) => {
    emptyQuery.parse(req.query);
    res.set("Cache-Control", "no-store");
    send(res, websiteView(await repo.settings(websiteSettingKeys)));
  });
  for (const [name, image] of Object.entries(websiteImages)) {
    api.get(`/website/${name}`, async (req, res) => {
      emptyQuery.parse(req.query);
      const png = websiteImage(await repo.settings([image.key]), image);
      res.set("Cache-Control", "no-store");
      if (!png) return res.status(404).end();
      res.type("png").send(png);
    });
  }
  api.get("/estimates/options", async (req, res) => {
    emptyQuery.parse(req.query);
    res.set("Cache-Control", "no-store");
    send(res, { ...await publicEstimatorOptions(repo), contactConsent: contactNotice });
  });
  api.get("/estimates/guide", async (req, res) => {
    emptyQuery.parse(req.query);
    res.set("Cache-Control", "no-store");
    send(res, await publicEstimatorGuide(repo, pricingOptions()));
  });
  api.post("/enquiries", async (req, res) => {
    res.set("Cache-Control", "no-store");
    if (!cfg.localApi && !cfg.enquiryFirewallConfigured) throw httpError(503, "Enquiry submission is unavailable");
    emptyQuery.parse(req.query);
    const session = estimatorSession(req);
    const { data, created } = await submitEnquiry({ body: rejectFilledTrap(req.body, logger), submissionKey: req.get("Idempotency-Key"),
      sessionHash: session ? otp.sessionHash(session) : null }, { enquiries, repo, webhook, options: pricingOptions(), otp });
    if (created && cfg.deployment && !data.estimate.demo) {
      deferQuotation(runCustomerQuotations(quotationDependencies, data.enquiryId).catch(() => {
        logger.error({ id: res.get("X-Request-Id"), code: "customer_quotation_processing_failed" });
      }));
    }
    send(res, data, created ? 201 : 200);
  });
  api.get("/enquiries/:id/quotation", async (req, res) => {
    const sessionHash = otp.sessionHash(requireEstimatorSession(req));
    const id = z.uuid().parse(req.params.id);
    emptyQuery.parse(req.query);
    const quotation = await quotations.get(id, sessionHash);
    res.set("Cache-Control", "private, no-store");
    if (!quotation) throw httpError(404, "Quotation is unavailable");
    send(res, { reference: quotation.reference, ready: quotation.ready, status: quotation.status });
  });
  api.get("/enquiries/:id/quotation/pdf", (_req, res) => {
    res.set("Cache-Control", "private, no-store");
    throw httpError(404, "Quotation PDFs are delivered through WhatsApp");
  });
  api.get("/admin/enquiries/:id/quotation/pdf", requireAdmin, async (req, res) => {
    const id = z.uuid().parse(req.params.id);
    const mode = z.strictObject({ download: z.literal("1").optional() }).parse(req.query);
    const quotation = await quotations.get(id, null, true, true);
    res.set("Cache-Control", "private, no-store");
    if (!quotation?.ready) throw httpError(404, "Quotation PDF is unavailable");
    res.set("Content-Disposition", `${mode.download ? "attachment" : "inline"}; filename="${quotationFilename}"`);
    res.type("application/pdf").send(quotation.pdf);
  });
  api.use("/otp", (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (!cfg.localApi && !cfg.enquiryFirewallConfigured) throw httpError(503, "Enquiry submission is unavailable");
    next();
  });
  api.post("/otp/session", (req, res) => {
    emptyQuery.parse(req.query);
    rejectFilledTrap(req.body, logger);
    const session = issueEstimatorSession(cfg.whatsappSettingsEncryptionKey, estimatorSession(req) ?? undefined);
    res.set("Set-Cookie", otpCookieHeader(session, cfg.deployment || !cfg.localApi));
    res.status(204).end();
  });
  api.post("/otp/start", async (req, res) => {
    emptyQuery.parse(req.query);
    const body = rejectFilledTrap(req.body, logger);
    send(res, await otp.start({ body, idempotencyKey: req.get("Idempotency-Key"), sessionToken: requireEstimatorSession(req) }), 202);
  });
  api.get("/otp/:id", async (req, res) => {
    res.set("Cache-Control", "no-store");
    send(res, await otp.status({ id: req.params.id, sessionToken: requireEstimatorSession(req) }));
  });
  api.post("/otp/:id/check", async (req, res) => {
    res.set("Cache-Control", "no-store"); emptyQuery.parse(req.query);
    const body = rejectFilledTrap(req.body, logger);
    send(res, await otp.check({ id: req.params.id, code: body?.code, sessionToken: requireEstimatorSession(req) }));
  });
  api.post("/otp/:id/resend", async (req, res) => {
    res.set("Cache-Control", "no-store"); emptyQuery.parse(req.query);
    rejectFilledTrap(req.body, logger);
    send(res, await otp.resend({ id: req.params.id, sessionToken: requireEstimatorSession(req), idempotencyKey: req.get("Idempotency-Key") }));
  });
  api.post("/otp/:id/cancel", async (req, res) => {
    res.set("Cache-Control", "no-store"); emptyQuery.parse(req.query);
    send(res, await otp.cancel({ id: req.params.id, sessionToken: requireEstimatorSession(req) }));
  });
  api.post("/internal/enquiry-deliveries/run", async (req, res) => {
    res.set("Cache-Control", "no-store");
    verifyDeliveryWorker(req.get("authorization"), cfg.deliveryWorkerSecret);
    emptyQuery.parse(req.query);
    send(res, await runEnquiryDeliveries(enquiries, webhook));
  });
  const runQuotations = async (req, res) => {
    res.set("Cache-Control", "no-store");
    verifyDeliveryWorker(req.get("authorization"), req.method === "GET" ? cfg.cronSecret : cfg.quotationWorkerSecret);
    emptyQuery.parse(req.query);
    send(res, await runCustomerQuotations(quotationDependencies));
  };
  api.post("/internal/customer-quotations/run", runQuotations);
  api.get("/internal/customer-quotations/run", runQuotations);
  api.post("/estimates/preview", requireAdmin, protectPreview, async (req, res) => {
    emptyQuery.parse(req.query);
    const { propertyTypeId } = bhkPreviewSchema.parse(req.body);
    send(res, await previewBhk(propertyTypeId, repo, pricingOptions()));
  });
  api.get("/room-types", async (_req, res) => send(res, await repo.roomTypes()));
  api.get(["/catalogue", "/work-types"], async (req, res) => send(res, await repo.catalogue(listSchema.parse(req.query))));
  api.get("/work-types/:id/options", async (req, res) => {
    existing(await repo.work(req.params.id));
    send(res, (await repo.options(req.params.id)).map(publicOffer));
  });
  api.get("/work-types/:id", async (req, res) => send(res, existing(await repo.work(req.params.id))));
  api.get("/materials", async (req, res) => send(res, await repo.materials(listSchema.parse(req.query))));
  api.get("/materials/:id", async (req, res) => send(res, existing((await repo.materials(listSchema.parse({}), req.params.id))[0])));
  api.get("/projects", async (req, res) => send(res, await repo.projects(await admin(req))));
  api.get("/projects/:id", async (req, res) => {
    const project = await repo.project(req.params.id, await admin(req));
    send(res, { id: project.id, demo: project.demo, propertyTypeId: project.propertyTypeId, rooms: project.rooms,
      assets: project.assets.filter(asset => asset.offers.length).map(asset => ({
        id: asset.id, roomId: asset.roomId, label: asset.label, offerIds: asset.offers,
      })),
      offers: project.offers.map(publicOffer) });
  });
  api.post("/calculations/preview", protectPreview, async (req, res) => {
    await admin(req);
    const input = previewSchema.parse(req.body);
    const options = pricingOptions();
    const data = await repo.previewData(input.offerId, options.date);
    send(res, estimate([{ ...input, id: "preview", assetId: "preview" }], data, options));
  });
  api.post("/quotations/preview", protectPreview, async (req, res) => {
    const userId = await admin(req);
    const input = quoteSchema.parse(req.body);
    const options = pricingOptions();
    const data = await repo.quoteData(input.projectId, userId, options.date, input.lines.map(line => line.assetId));
    send(res, estimate(input.lines, data, options));
  });
  api.post("/quotations", protectPreview, async (req, res) => {
    const userId = await admin(req);
    const input = quoteSchema.parse(req.body);
    const options = pricingOptions();
    const result = await repo.saveQuote(input, userId, options.date,
      (lines, data) => calculateQuote(lines, data, { ...options, allowDemo: false }));
    send(res, result, 201);
  });
  api.get("/quotations/:id", async (req, res) => {
    const id = req.params.id;
    res.set("Cache-Control", "no-store");
    send(res, existing(await repo.replayQuote(id, await identity(req, true))));
  });
  api.use("/admin", adminRoutes({ authorize: admin, management, pricing, repo, date, cfg, protectPreview, pricingOptions, enquiries, whatsappSettings, quotations }));
  app.use((_req, _res, next) => next(httpError(404, "Resource not found")));
  app.use((error, _req, res, next) => {
    if (res.headersSent) return next(error);
    const knownStatuses = [400, 401, 403, 404, 409, 410, 413, 422, 429, 502, 503];
    const validation = error instanceof ZodError;
    const conflict = ["23505", "23P01", "40001", "40P01"].includes(error.code);
    const constraint = ["23503", "23514"].includes(error.code);
    const status = validation ? 400 : conflict ? 409 : constraint || error instanceof RangeError ? 422
      : knownStatuses.includes(error.status) ? error.status : 500;
    if (status === 500) logger.error({ id: res.get("X-Request-Id"), code: error.code || "INTERNAL_ERROR" });
    const message = validation ? "Invalid request" : conflict ? "The record conflicts with a current record. Reload and retry."
      : constraint ? "A referenced record or catalogue constraint is invalid." : status === 500 ? "Internal server error" : error.type === "entity.parse.failed" ? "Invalid JSON body" : error.message;
    if ([429, 503].includes(status) && error.retryAfter) res.set("Retry-After", error.retryAfter);
    const diagnostics = error.providerCode ? { diagnostics: { code: error.providerCode, ...(error.providerScope ? { scope: error.providerScope } : {}),
      ...(error.providerFields?.length ? { fields: error.providerFields } : {}) } } : {};
    res.status(status).json({ error: { message, ...diagnostics, ...(validation ? { issues: error.issues.map(issue => ({
      path: issue.path, message: issue.message,
    })) } : {}) } });
  });
  return app;
}

export default createApp();







