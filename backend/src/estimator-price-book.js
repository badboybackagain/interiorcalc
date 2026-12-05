import { createHash } from "node:crypto";
import { z } from "zod";
import { audit } from "./admin-audit.js";
import { validateSellingUnit } from "./admin-management.js";
import { identifier, notes, publication, rateDraft } from "./admin-schemas.js";
import { matchesEstimateOffer } from "./bhk-estimates.js";
import { D, measure, units } from "./engine/measurement.js";
import { estimatorKey, estimatorSelection, estimatorSettings, resolveEstimatorLayout } from "./estimator-config.js";
import { mappedOffer, readEstimatorConfiguration, updateEstimatorConfiguration } from "./interior-estimator.js";
import { pricingService } from "./pricing-service.js";
import { httpError } from "./repository.js";
import { inputs } from "./validators.js";

const settingsSql = 'SELECT value FROM interior_calculator."AppSetting" WHERE key=$1';
const revision = z.number().int().nonnegative().max(2_147_483_646);
const { propertyTypeId, packageId } = estimatorSelection.shape;
export const sellingPriceInput = z.strictObject({
  ...rateDraft.shape, ...publication.shape, propertyTypeId, packageId, serviceKey: identifier, expectedRevision: revision,
});
export const priceBookMeasurementsInput = z.strictObject({
  propertyTypeId, expectedRevision: revision, evidence: notes, measurements: z.record(identifier, inputs),
});
export const priceBookActivationInput = z.strictObject({
  expectedRevision: revision, evidence: notes, reviewed: z.literal(true), assumptions: z.string().trim().min(1).max(300),
});

function scopedOfferId(packageId, serviceKey) {
  return "estimator.client." + packageId + "." + createHash("sha256").update(serviceKey).digest("hex").slice(0, 24);
}

function requireRevision(current, expected) {
  if (current.revision !== expected) throw httpError(409, "Pricing configuration changed. Reload the price book.");
}

const includedInPackage = (scope, id) => !scope.packages || scope.packages.includes(id);

export async function readPriceBook(management, repo, today) {
  return management.change(async tx => {
    const { rows: [stored] } = await tx.query(settingsSql, [estimatorKey]);
    const { configuration, revision } = estimatorSettings(stored?.value);
    const references = new Map();
    const properties = Object.keys(configuration.properties).map(id => {
      const { property, rooms, scopes } = resolveEstimatorLayout(configuration, id);
      const rules = Object.entries(configuration.scopes).filter(([, rule]) => rule.sector === property.sector);
      return {
        id, name: property.name, rooms,
        scopes: rules.map(([id, { name, pick }]) => ({ id, name, pick })),
        lines: scopes.map(scope => {
          const { value, unit } = measure(scope.service.formula, scope.service.inputs);
          const packageIds = Object.keys(configuration.packages).filter(id => includedInPackage(scope, id));
          for (const packageId of packageIds) {
            const tier = configuration.packages[packageId];
            references.set(packageId + "/" + scope.serviceKey, {
              packageId, serviceKey: scope.serviceKey, service: scope.service, offerId: mappedOffer(tier, scope, "CLIENT"),
            });
          }
          return { id: scope.id, roomId: scope.roomId, serviceKey: scope.serviceKey, name: scope.service.name,
            packageIds, scopeIds: rules.filter(([, rule]) => rule.pick === "all" || (scope.roomId !== "whole-property" &&
              (rule.pick === "specific" || rule.workCodes.includes(scope.service.workCode)))).map(([id]) => id),
            quantity: value.toString(), unit, inputs: scope.service.inputs, requiresMeasurementReview: scope.requiresMeasurementReview,
            measurementReviewed: Object.hasOwn(property.measurements ?? {}, scope.id) };
        }),
      };
    });
    const ids = [...new Set([...references.values()].map(row => row.offerId).filter(Boolean))];
    const offers = new Map((ids.length ? await repo.estimatorOffers(tx, ids) : []).map(offer => [offer.id, offer]));
    const { rows } = await tx.query(`SELECT DISTINCT ON (r."offerId",rr."effectiveFrom" > $2::date)
      r."offerId",rr.amount::text,rr.unit,rr."effectiveFrom" > $2::date AS scheduled,
      to_char(rr."effectiveFrom",'YYYY-MM-DD') AS "effectiveFrom"
      FROM interior_calculator."Rate" r JOIN interior_calculator."RateRevision" rr ON rr."rateId"=r.id
      WHERE r."offerId"=ANY($1::text[]) AND rr.origin='CLIENT' AND rr.status='PUBLISHED' AND rr.active
        AND rr.currency='INR' AND rr."taxBasis"='exclusive' AND rr."approvedOn" <= $2::date
        AND (r.strategy IS DISTINCT FROM 'COMPONENT_RATE' OR EXISTS (
          SELECT 1 FROM interior_calculator."RateDependency" d WHERE d."derivedId"=rr.id))
        AND (rr."effectiveTo" IS NULL OR rr."effectiveTo" > $2::date)
      ORDER BY r."offerId",rr."effectiveFrom" > $2::date,rr."effectiveFrom" DESC`, [ids, today]);
    const effective = new Map(rows.filter(row => !row.scheduled).map(row => [row.offerId, row]));
    const scheduled = new Map(rows.filter(row => row.scheduled).map(row => [row.offerId, row]));
    const rates = [...references.values()].map(({ packageId, serviceKey, offerId, service }) => {
      const offer = offers.get(offerId);
      const eligible = matchesEstimateOffer(offer, service, "CLIENT");
      const rate = eligible ? effective.get(offerId) : null;
      const upcoming = eligible ? scheduled.get(offerId) : null;
      const expose = row => row && units[row.unit]?.[0] === service.dimension
        ? { amount: row.amount, unit: row.unit, effectiveFrom: row.effectiveFrom, scheduled: row.scheduled } : null;
      return { packageId, serviceKey,
        units: Object.entries(units).filter(([, [kind]]) => kind === service.dimension).map(([unit]) => unit),
        rate: expose(rate), scheduledRate: expose(upcoming),
        dedicated: eligible && offerId === scopedOfferId(packageId, serviceKey),
      };
    });
    return { revision, origin: configuration.origin, today, properties, rates, range: configuration.range,
      packages: Object.entries(configuration.packages).map(([id, { name }]) => ({ id, name })),
      locations: Object.entries(configuration.locations).map(([id, { name, multiplier }]) => ({ id, name, multiplier })) };
  });
}

export function publishSellingPrice(management, repo, cfg, input, actor, today) {
  return management.change(async tx => {
    const { rows: [stored] } = await tx.query(settingsSql + " FOR UPDATE", [estimatorKey]);
    const current = estimatorSettings(stored?.value);
    requireRevision(current, input.expectedRevision);
    const { configuration } = current;
    const tier = configuration.packages[input.packageId];
    const { scopes } = resolveEstimatorLayout(configuration, input.propertyTypeId);
    const scope = scopes.find(scope => scope.serviceKey === input.serviceKey && includedInPackage(scope, input.packageId));
    if (!scope) throw new RangeError("This service is unavailable for the selected property and package");
    if (!new D(input.amount).gt(0)) throw new RangeError("Enter a positive selling rate");
    validateSellingUnit(scope.service.formula, input.unit);
    const offerId = scopedOfferId(input.packageId, input.serviceKey);
    const rateId = offerId + ".rate";
    const currentOfferId = mappedOffer(tier, scope, "CLIENT");
    if (currentOfferId !== offerId && input.effectiveFrom !== today) {
      throw new RangeError("The first separate price for this package must take effect today");
    }
    const { service } = scope;
    const { rows: [contract] } = await tx.query(`SELECT o.purpose,o.required,o.includes FROM interior_calculator."Offer" o
      JOIN interior_calculator."Work" w ON w.id=o."workId"
      WHERE o."workId"=$1 AND o."formulaId"=$2 AND o."configurationId" IS NOT DISTINCT FROM $3::text
        AND o.active AND w.active AND o.origin IN ('CLIENT','DEMO') AND o.purpose IN ('FINISHED_WORK','SERVICE')
        AND o.strategy IN ('APPROVED_WORK_RATE','COMPONENT_RATE')
      ORDER BY (o.id=$4) DESC NULLS LAST,(o.id=$5) DESC NULLS LAST,o.id LIMIT 1`,
      [service.workCode, service.formula, service.configurationId, mappedOffer(tier, scope, "DEMO"), currentOfferId]);
    if (!contract?.required?.length || !contract.includes?.length ||
        contract.required.some(component => !contract.includes.includes(component))) {
      throw new RangeError("This service needs an approved selling offer contract before a rate can be entered");
    }
    await tx.query(`INSERT INTO interior_calculator."Offer"
      (id,"workId","configurationId","formulaId","variantCode",name,strategy,purpose,required,includes,origin)
      VALUES ($1,$2,$3,$4,$5,$6,'APPROVED_WORK_RATE',$7,$8,$9,'CLIENT') ON CONFLICT (id) DO NOTHING`,
      [offerId, service.workCode, service.configurationId, service.formula, input.packageId, service.name,
        contract.purpose, contract.required, contract.includes]);
    const [offer] = await repo.estimatorOffers(tx, [offerId]);
    if (!matchesEstimateOffer(offer, service, "CLIENT") || offer.strategy !== "APPROVED_WORK_RATE") {
      throw new RangeError("The client selling offer no longer matches the service");
    }
    await tx.query(`INSERT INTO interior_calculator."Rate" (id,"offerId",purpose,strategy)
      VALUES ($1,$2,$3,'APPROVED_WORK_RATE') ON CONFLICT (id) DO NOTHING`, [rateId, offerId, offer.purpose]);
    const joinedPricing = pricingService(cfg, undefined, tx);
    const draft = await joinedPricing.manualDraft(rateId, input, actor, today);
    const published = await joinedPricing.publish(draft.id, input, actor, today);
    const next = structuredClone(configuration);
    next.packages[input.packageId].offers[input.serviceKey] = { ...tier.offers[input.serviceKey], client: offerId };
    const value = { revision: current.revision + 1, configuration: next };
    await tx.query('INSERT INTO interior_calculator."AppSetting" (key,value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value',
      [estimatorKey, value]);
    await audit(tx, actor, "ESTIMATOR_SELLING_RATE_BOUND", offerId, { packageId: input.packageId, serviceKey: input.serviceKey,
      configurationRevision: value.revision, evidence: input.evidence });
    return { revision: value.revision, origin: configuration.origin, rate: published };
  });
}

export async function reviewPriceBookMeasurements(management, repo, cfg, data, actor) {
  const current = await readEstimatorConfiguration(management);
  requireRevision(current, data.expectedRevision);
  const configuration = structuredClone(current.configuration);
  const property = configuration.properties[data.propertyTypeId];
  property.measurements = { ...property.measurements, ...data.measurements };
  return updateEstimatorConfiguration(management, repo, cfg, { ...data, configuration }, actor);
}

export async function activatePriceBook(management, repo, cfg, data, actor, today) {
  const current = await readEstimatorConfiguration(management);
  requireRevision(current, data.expectedRevision);
  const book = await readPriceBook(management, repo, today);
  requireRevision(book, data.expectedRevision);
  if (!book.rates.some(row => row.rate)) {
    throw new RangeError("Publish at least one effective client rate before activating the price book");
  }
  const configuration = { ...current.configuration, origin: "CLIENT", assumptions: [data.assumptions] };
  return updateEstimatorConfiguration(management, repo, cfg, { ...data, configuration }, actor);
}
