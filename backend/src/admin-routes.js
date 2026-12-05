import { Router } from "express";
import { z } from "zod";
import { audit } from "./admin-audit.js";
import { bhkOverrideSchema, bhkPreviewSchema, bhkSettingsKey, emptyQuery, resolveBhkTemplate } from "./bhk-estimates.js";
import { enquiryStatus, notificationStatus } from "./enquiries.js";
import { saveEstimatorSchema } from "./estimator-config.js";
import { calculateInteriorEstimate, readEstimatorConfiguration, updateEstimatorConfiguration } from "./interior-estimator.js";
import { httpError } from "./repository.js";
import { createWasmsNext } from "./wasmsnext.js";
import { registrationSchema } from "./validators.js";
import {
  identifier, notes, pagination, publication, rateBinding, rateDraft, recipeInput, resources, retireRevision, roleBinding,
} from "./admin-schemas.js";

const saveTemplate = z.strictObject({ overrides: bhkOverrideSchema, evidence: notes });
const templateId = id => bhkPreviewSchema.parse({ propertyTypeId: id }).propertyTypeId;
const enquiryFilter = pagination.extend({ status: enquiryStatus.optional(), deliveryStatus: notificationStatus.optional() });
const enquiryUpdate = z.strictObject({ status: enquiryStatus });
const knownResource = key => {
  if (!Object.hasOwn(resources, key)) throw httpError(404, "Catalogue resource not found");
  return key;
};
const actor = res => res.locals.superAdmin;
const send = (res, data, status = 200) => res.status(status).json({ data });

export function adminRoutes({ authorize, management, pricing, repo, date, cfg, protectPreview, pricingOptions, enquiries, whatsappSettings }) {
  const router = Router();
  router.use(async (req, res, next) => {
    res.locals.superAdmin = await authorize(req);
    res.set("Cache-Control", "no-store");
    next();
  });
  router.get("/session", (_req, res) => send(res, { authorized: true }));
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
  router.get("/enquiries", async (req, res) => send(res, await enquiries.list(enquiryFilter.parse(req.query))));
  router.get("/enquiries/:id", async (req, res) => send(res, await enquiries.detail(z.uuid().parse(req.params.id))));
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
