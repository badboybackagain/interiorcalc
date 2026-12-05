import { Router } from "express";
import { z } from "zod";
import { audit } from "./admin-audit.js";
import { bhkOverrideSchema, bhkPreviewSchema, bhkSettingsKey, emptyQuery, resolveBhkTemplate } from "./bhk-estimates.js";
import { enquiryStatus, notificationStatus } from "./enquiries.js";
import { saveEstimatorSchema } from "./estimator-config.js";
import { activatePriceBook, priceBookActivationInput, priceBookMeasurementsInput, publishSellingPrice, readPriceBook,
  reviewPriceBookMeasurements, sellingPriceInput } from "./estimator-price-book.js";
import { activateFixedPricesInput, readFixedPriceBook, saveFixedPricesInput, updateFixedPriceBook } from "./fixed-estimator-prices.js";
import { calculateInteriorEstimate, readEstimatorConfiguration, updateEstimatorConfiguration } from "./interior-estimator.js";
import { httpError } from "./repository.js";
import { createWasmsNext } from "./wasmsnext.js";
import { readPublicContact, savePublicContact } from "./public-contact.js";
import { publishReferencePrices, readReferencePrices } from "./reference-prices.js";
import { loadQuotationSettings, quotationSettingsSchema, quotationTemplate, saveQuotationBranding, saveQuotationLogo } from "./quotation-settings.js";
import { previewQuotation, quotationFileQuery, readQuotationEditor, readQuotationFile, saveQuotationRevision } from "./quotation-editor.js";
import { quotationDocument } from "./customer-quotation.js";
import { sampleQuotation } from "./quotation-sample.js";
import { readWebsiteSettings, saveWebsiteContent, saveWebsiteImage, websiteImages } from "./website-settings.js";
import { registrationSchema } from "./validators.js";
import {
  identifier, notes, pagination, publication, rateBinding, rateDraft, recipeInput, resources, retireRevision, roleBinding,
} from "./admin-schemas.js";

const saveTemplate = z.strictObject({ overrides: bhkOverrideSchema, evidence: notes });
const templateId = id => bhkPreviewSchema.parse({ propertyTypeId: id }).propertyTypeId;
const enquiryFilter = pagination.extend({ status: enquiryStatus.optional(), deliveryStatus: notificationStatus.optional() });
const enquiryUpdate = z.strictObject({ status: enquiryStatus });
const quotationTestInput = z.strictObject({ phone: z.string().regex(/^\+[1-9]\d{7,14}$/), authorized: z.literal(true) });
const knownResource = key => {
  if (!Object.hasOwn(resources, key)) throw httpError(404, "Catalogue resource not found");
  return key;
};
const actor = res => res.locals.superAdmin;
const send = (res, data, status = 200) => res.status(status).json({ data });

export function adminRoutes({ authorize, management, pricing, repo, date, cfg, protectPreview, pricingOptions, enquiries, whatsappSettings, quotations }) {
  const router = Router();
  router.use(async (req, res, next) => {
    res.locals.superAdmin = await authorize(req);
    res.set("Cache-Control", "no-store");
    next();
  });
  router.get("/session", (_req, res) => send(res, { authorized: true }));
  router.get("/quotation/settings", async (_req, res) => send(res, await loadQuotationSettings(management.read)));
  router.put("/quotation/settings", async (req, res) => send(res, await saveQuotationBranding(management, req.body, actor(res))));
  router.put("/quotation/logo", async (req, res) => send(res, await saveQuotationLogo(management, req.body, actor(res))));
  router.get("/quotation/preview", async (req, res) => {
    const { template } = z.strictObject({ template: quotationTemplate.optional() }).parse(req.query);
    const branding = await loadQuotationSettings(management.read, true);
    if (template) branding.template = template;
    const pdf = await quotationDocument(sampleQuotation({ branding }));
    send(res, { pdf: pdf.toString("base64") });
  });
  router.post("/quotation/preview", async (req, res) => {
    emptyQuery.parse(req.query);
    const draft = quotationSettingsSchema.parse(req.body);
    const { logo } = await loadQuotationSettings(management.read, true);
    const pdf = await quotationDocument(sampleQuotation({ branding: { ...draft, logo } }));
    send(res, { pdf: pdf.toString("base64") });
  });
  router.get("/estimator/reference-prices", async (req, res) => {
    emptyQuery.parse(req.query);
    send(res, await readReferencePrices(management));
  });
  router.put("/estimator/reference-prices", async (req, res) => {
    emptyQuery.parse(req.query);
    send(res, await publishReferencePrices(management, req.body, actor(res)));
  });
  router.get("/website/content", async (req, res) => {
    emptyQuery.parse(req.query);
    send(res, await readWebsiteSettings(management));
  });
  router.put("/website/content", async (req, res) => {
    emptyQuery.parse(req.query);
    send(res, await saveWebsiteContent(management, req.body, actor(res)));
  });
  for (const [name, image] of Object.entries(websiteImages)) {
    router.put(`/website/${name}`, async (req, res) => {
      emptyQuery.parse(req.query);
      send(res, await saveWebsiteImage(management, image, req.body, actor(res)));
    });
  }
  router.get("/estimator/contact", async (req, res) => {
    emptyQuery.parse(req.query);
    send(res, await readPublicContact(management));
  });
  router.put("/estimator/contact", async (req, res) => {
    emptyQuery.parse(req.query);
    send(res, await savePublicContact(management, req.body, actor(res)));
  });
  router.get("/integrations/whatsapp", async (req, res) => {
    emptyQuery.parse(req.query);
    send(res, await whatsappSettings.publicConfig());
  });
  router.put("/integrations/whatsapp", async (req, res) => send(res, await whatsappSettings.save(req.body, actor(res))));
  router.post("/integrations/whatsapp/test", async (req, res) => {
    const input = z.strictObject({ phone: z.string().regex(/^\+[1-9]\d{7,14}$/), message: z.string().trim().min(1).max(240) }).parse(req.body);
    const saved = await whatsappSettings.credentials();
    if (!saved) throw httpError(409, "WhatsApp integration is not configured");
    let response;
    try {
      const gateway = createWasmsNext({ baseUrl: saved.gatewayUrl, accessToken: saved.token, accountId: saved.waAccountId });
      response = await gateway.testMessage(input.phone, input.message);
      if (!["queued", "sending", "sent", "delivered", "read"].includes(response?.data?.status)) throw new Error("Message was not accepted");
    } catch {
      await whatsappSettings.recordTest(false, saved, actor(res));
      throw httpError(502, "WhatsApp gateway test failed; details were sanitized");
    }
    send(res, await whatsappSettings.recordTest(true, saved, actor(res)), 202);
  });
  router.get("/estimator/configuration", async (req, res) => {
    emptyQuery.parse(req.query);
    send(res, await readEstimatorConfiguration(management));
  });
  router.put("/estimator/configuration", async (req, res) => {
    const body = saveEstimatorSchema.parse(req.body);
    send(res, await updateEstimatorConfiguration(management, repo, cfg, body, actor(res)));
  });
  router.post("/estimator/preview", protectPreview, async (req, res) => {
    emptyQuery.parse(req.query);
    const { result } = await calculateInteriorEstimate(req.body, repo, pricingOptions());
    send(res, result);
  });
  router.get("/estimator/price-book", async (req, res) => {
    emptyQuery.parse(req.query);
    send(res, await readPriceBook(management, repo, date()));
  });
  router.post("/estimator/price-book", async (req, res) => {
    emptyQuery.parse(req.query);
    send(res, await publishSellingPrice(management, repo, cfg, sellingPriceInput.parse(req.body), actor(res), date()));
  });
  router.post("/estimator/price-book/preview", protectPreview, async (req, res) => {
    emptyQuery.parse(req.query);
    const { result } = await calculateInteriorEstimate(req.body, repo, { ...pricingOptions(), previewClientRates: true });
    send(res, result);
  });
  router.put("/estimator/price-book/measurements", async (req, res) => {
    emptyQuery.parse(req.query);
    send(res, await reviewPriceBookMeasurements(management, repo, cfg, priceBookMeasurementsInput.parse(req.body), actor(res)));
  });
  router.put("/estimator/price-book/activate", async (req, res) => {
    emptyQuery.parse(req.query);
    send(res, await activatePriceBook(management, repo, cfg, priceBookActivationInput.parse(req.body), actor(res), date()));
  });
  router.get("/estimator/fixed-prices", async (req, res) => {
    emptyQuery.parse(req.query);
    send(res, await readFixedPriceBook(management));
  });
  router.put("/estimator/fixed-prices", async (req, res) => {
    emptyQuery.parse(req.query);
    send(res, await updateFixedPriceBook(management, saveFixedPricesInput.parse(req.body), actor(res)));
  });
  router.post("/estimator/fixed-prices/preview", protectPreview, async (req, res) => {
    emptyQuery.parse(req.query);
    const { result } = await calculateInteriorEstimate(req.body, repo, { ...pricingOptions(), previewFixedPrices: true });
    send(res, result);
  });
  router.put("/estimator/fixed-prices/activate", async (req, res) => {
    emptyQuery.parse(req.query);
    send(res, await updateFixedPriceBook(management, activateFixedPricesInput.parse(req.body), actor(res), true));
  });
  router.get("/enquiries", async (req, res) => send(res, await enquiries.list(enquiryFilter.parse(req.query))));
  router.get("/enquiries/:id/quotation-editor", async (req, res) => {
    emptyQuery.parse(req.query);
    send(res, await readQuotationEditor(management, quotations, z.uuid().parse(req.params.id)));
  });
  router.post("/enquiries/:id/quotation-editor/preview", async (req, res) => {
    emptyQuery.parse(req.query);
    send(res, await previewQuotation(quotations, z.uuid().parse(req.params.id), req.body));
  });
  router.put("/enquiries/:id/quotation-editor", async (req, res) => {
    emptyQuery.parse(req.query);
    send(res, await saveQuotationRevision(management, quotations, z.uuid().parse(req.params.id), req.body, actor(res)), 201);
  });
  router.get("/enquiries/:id/quotation-editor/pdf", async (req, res) => {
    const { revision } = quotationFileQuery.parse(req.query);
    send(res, await readQuotationFile(management, quotations, z.uuid().parse(req.params.id), revision));
  });
  router.get("/enquiries/:id", async (req, res) => {
    const id = z.uuid().parse(req.params.id);
    const enquiry = await enquiries.detail(id);
    if (!cfg.localApi || cfg.deployment || !enquiry.demo) return send(res, enquiry);
    const quotation = await quotations.get(id, null, true);
    return send(res, { ...enquiry, quotationTest: quotation?.ready ? { status: quotation.status, requested: quotation.deliveryEnabled } : null });
  });
  router.post("/enquiries/:id/quotation-test", async (req, res) => {
    if (!cfg.localApi || cfg.deployment) throw httpError(404, "Record not found");
    emptyQuery.parse(req.query);
    const id = z.uuid().parse(req.params.id);
    const { phone } = quotationTestInput.parse(req.body);
    const saved = await whatsappSettings.credentials();
    if (!saved || !Number.isSafeInteger(saved.waAccountId) || saved.waAccountId <= 0) {
      throw httpError(409, "Configure the WhatsApp integration first");
    }
    const queued = await quotations.queueLocalTest(id, phone, actor(res));
    if (!queued) throw httpError(409, "This test requires a ready development PDF, its verified number, and no previous test request");
    send(res, queued, 202);
  });
  router.patch("/enquiries/:id", async (req, res) => send(res, await enquiries.setStatus(
    z.uuid().parse(req.params.id), enquiryUpdate.parse(req.body).status, actor(res))));

  router.get("/catalogue/:resource", async (req, res) =>
    send(res, await management.list(knownResource(req.params.resource), pagination.parse(req.query))));
  router.post("/catalogue/:resource", async (req, res) => {
    const key = knownResource(req.params.resource);
    send(res, await management.create(key, resources[key].create.parse(req.body), actor(res)), 201);
  });
  router.patch("/catalogue/:resource/:id", async (req, res) => {
    const key = knownResource(req.params.resource);
    send(res, await management.update(key, identifier.parse(req.params.id), resources[key].patch.parse(req.body), actor(res)));
  });

  router.get("/material-roles/:id/variants", async (req, res) => send(res, await management.roleBindings(
    identifier.parse(req.params.id), pagination.parse(req.query))));
  router.put("/material-roles/:id/variants/:variant", async (req, res) => send(res, await management.bindRole(
    identifier.parse(req.params.id), identifier.parse(req.params.variant), roleBinding.parse(req.body), actor(res))));

  router.get("/rates", async (req, res) => send(res, await management.rates(pagination.parse(req.query))));
  router.post("/rates", async (req, res) => send(res, await management.createRate(rateBinding.parse(req.body), actor(res)), 201));
  router.get("/rates/:id/revisions", async (req, res) => send(res, await management.history(
    identifier.parse(req.params.id), pagination.parse(req.query))));
  router.post("/rates/:id/revisions", async (req, res) => send(res, await pricing.manualDraft(
    identifier.parse(req.params.id), rateDraft.parse(req.body), actor(res), date()), 201));
  router.get("/rates/:id/affected", async (req, res) => send(res, await pricing.affected(identifier.parse(req.params.id), date())));
  router.post("/rates/:id/publish", async (req, res) => send(res, await pricing.publish(
    identifier.parse(req.params.id), publication.parse(req.body), actor(res), date())));
  router.post("/rates/:id/retire", async (req, res) => send(res, await pricing.retire(
    identifier.parse(req.params.id), retireRevision.parse(req.body).evidence, actor(res), date())));

  router.get("/recipes", async (req, res) => send(res, await management.recipes(pagination.parse(req.query))));
  router.post("/recipes", async (req, res) => send(res, await management.createRecipe(recipeInput.parse(req.body), actor(res)), 201));
  router.post("/recipes/:id/drafts", async (req, res) => send(res, await pricing.draft(identifier.parse(req.params.id), actor(res), date()), 201));

  router.get("/templates/:id", async (req, res) => {
    const id = templateId(req.params.id);
    const { rows: [row] } = await management.read('SELECT value FROM interior_calculator."AppSetting" WHERE key=$1', [bhkSettingsKey(id)]);
    const overrides = row?.value ?? {};
    const { roomIds, scopes, tax } = resolveBhkTemplate(id, overrides);
    send(res, { id, rooms: roomIds, scopes, tax: tax ?? null, overrides });
  });
  router.put("/templates/:id", async (req, res) => {
    const id = templateId(req.params.id);
    const { overrides, evidence } = saveTemplate.parse(req.body);
    const { scopes } = resolveBhkTemplate(id, overrides);
    await management.change(async tx => {
      const selected = scopes.filter(scope => Object.hasOwn(overrides.clientOffers ?? {}, scope.id));
      if (selected.length) {
        const { rows } = await tx.query(`SELECT id,"workId","configurationId","formulaId" FROM interior_calculator."Offer"
          WHERE id=ANY($1::text[]) AND active AND origin='CLIENT'
          AND strategy IN ('APPROVED_WORK_RATE','COMPONENT_RATE') AND purpose IN ('FINISHED_WORK','SERVICE')`,
          [selected.map(scope => scope.service.clientOfferId)]);
        const offers = new Map(rows.map(row => [row.id, row]));
        for (const { service } of selected) {
          const offer = offers.get(service.clientOfferId);
          if (!offer || offer.workId !== service.workCode || offer.configurationId !== service.configurationId || offer.formulaId !== service.formula) {
            throw new RangeError("Client offer does not match its template scope");
          }
        }
      }
      await tx.query('INSERT INTO interior_calculator."AppSetting" (key,value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value',
        [bhkSettingsKey(id), overrides]);
      await audit(tx, actor(res), "BHK_TEMPLATE_UPDATED", id, { overrides, evidence });
    });
    send(res, { id, overrides });
  });

  router.get("/quotations", async (req, res) => send(res, await management.quotes(pagination.parse(req.query))));
  router.get("/quotations/:id", async (req, res) => send(res, await management.quote(identifier.parse(req.params.id))));
  router.get("/audit", async (req, res) => send(res, await management.auditEvents(pagination.parse(req.query))));
  router.post("/projects/:id/rooms/:room/assets", async (req, res) =>
    send(res, await repo.registerAsset(req.params.id, req.params.room, registrationSchema.parse(req.body), actor(res)), 201));
  return router;
}
