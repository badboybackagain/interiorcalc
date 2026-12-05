import { z } from "zod";
import definitions from "./data/bhk-templates.json" with { type: "json" };
import catalogue from "../research-reference/fixtures/catalogue-integration-results.json" with { type: "json" };
import { inputs } from "./validators.js";
import { identifier } from "./admin-schemas.js";
import { measure, measurementFields, MissingInput, units } from "./engine/measurement.js";
import { calculateQuote } from "./engine/quote.js";

const archived = new Map(catalogue.cases.map(row => [row.source_row_id, row]));
const services = new Map(Object.entries(definitions.services).map(([key, definition]) => {
  const row = archived.get(definition.archived);
  if (definition.archived && !row) throw new Error("An estimate template refers to an unknown catalogue configuration");
  const service = row ? { ...definition, configurationId: row.source_row_id, workCode: row.canonical_work_id,
    formula: row.formula_id, inputs: row.measurement_inputs } : { ...definition, configurationId: null };
  const { unit } = measure(service.formula, service.inputs);
  return [key, { ...service, dimension: units[unit][0] }];
}));
export const findBhkService = key => services.get(key);

export function validateMeasurements(formula, dimensions) {
  if (!Object.hasOwn(measurementFields, formula) ||
      Object.keys(dimensions).some(field => !measurementFields[formula].includes(field))) {
    throw new RangeError("Measurement fields do not match the template formula");
  }
  try {
    return units[measure(formula, dimensions).unit][0];
  } catch (error) {
    if (error instanceof MissingInput) throw new RangeError(error.message);
    throw error;
  }
}

export const propertyTypes = Object.entries(definitions.properties).map(([id, property]) => ({
  id, name: property.name, bedroomCount: property.rooms.filter(room => definitions.rooms[room].bedroom).length,
}));
export const bhkPreviewSchema = z.strictObject({ propertyTypeId: z.enum(propertyTypes.map(type => type.id)) });
export const emptyQuery = z.strictObject({});

export const bhkOverrideSchema = z.strictObject({
  rooms: z.array(identifier).min(3).max(6).optional(),
  measurements: z.record(identifier, inputs).optional(),
  clientOffers: z.record(identifier, identifier).optional(),
  tax: z.string().regex(/^(?:0(?:\.\d{1,6})?|1(?:\.0{1,6})?)$/).nullable().optional(),
});
export const bhkSettingsKey = id => "bhk-template:" + id;

export function resolveBhkTemplate(propertyTypeId, overrides = {}, { validateInputs = true } = {}) {
  const property = definitions.properties[propertyTypeId];
  const roomIds = overrides.rooms ?? property.rooms;
  const bedrooms = propertyTypes.find(type => type.id === propertyTypeId).bedroomCount;
  if (new Set(roomIds).size !== roomIds.length || roomIds.length !== bedrooms + 2 ||
      !roomIds.includes("living") || !roomIds.includes("kitchen") ||
      roomIds.filter(id => definitions.rooms[id]?.bedroom === true).length !== bedrooms) {
    throw new RangeError("Template must keep the selected bedroom count, living room and kitchen");
  }
  const rooms = [...roomIds, "whole-property"].map(id => ({ id, ...definitions.rooms[id] }));
  const scopes = rooms.flatMap(room => Object.entries(room.scopes).map(([scope, key]) => {
    const id = room.id + ":" + scope;
    const service = services.get(key);
    const dimensions = overrides.measurements?.[id] ?? service.inputs;
    if (validateInputs) validateMeasurements(service.formula, dimensions);
    return { id, scope, roomId: room.id, serviceKey: key, overridden: Object.hasOwn(overrides.measurements ?? {}, id),
      service: { ...service, inputs: dimensions, clientOfferId: overrides.clientOffers?.[id] ?? service.clientOfferId } };
  }));
  const scopeIds = new Set(scopes.map(scope => scope.id));
  if ([...Object.keys(overrides.measurements ?? {}), ...Object.keys(overrides.clientOffers ?? {})].some(id => !scopeIds.has(id))) {
    throw new RangeError("Template overrides refer to an unknown scope");
  }
  const tax = Object.hasOwn(overrides, "tax") ? overrides.tax : property.tax;
  return { rooms, roomIds, scopes, tax };
}

export function matchesEstimateOffer(offer, service, origin) {
  return offer?.active === true && offer.origin === origin && offer.workCode === service.workCode &&
    offer.formula === service.formula && offer.configurationId === service.configurationId &&
    ["FINISHED_WORK", "SERVICE"].includes(offer.purpose) && ["APPROVED_WORK_RATE", "COMPONENT_RATE"].includes(offer.strategy);
}

export function priceTemplate(propertyTypeId, template, pricedOffers, rates, options, origin) {
  const { rooms, scopes, tax } = template;
  const chosen = new Map(scopes.map(({ offerId, service }) => [offerId, service]));
  const live = new Map(pricedOffers.map(offer => [offer.id, offer]));
  const eligible = new Set();
  const offers = [...chosen].map(([offerId, service]) => {
    const offer = live.get(offerId);
    if (matchesEstimateOffer(offer, service, origin)) {
      eligible.add(offer.id);
      return offer;
    }
    // Keep the required line visible when no compatible price can be resolved.
    return { id: offerId, name: service.name, workCode: service.workCode,
      formula: service.formula, active: true, strategy: "APPROVED_WORK_RATE", purpose: "FINISHED_WORK",
      includes: [service.workCode], required: [service.workCode] };
  });

  return calculateQuote(scopes.map(({ id, offerId, service }) => ({
    id, assetId: id, offerId, inputs: service.inputs,
  })), {
    propertyTypeId, currency: "INR", rooms, offers, tax,
    assets: scopes.map(({ id, roomId, scope, offerId }) => ({ id, roomId, canonicalId: scope, offers: [offerId] })),
    rates: rates.filter(rate => eligible.has(rate.offerId) && rate.origin === origin &&
      units[rate.unit]?.[0] === chosen.get(rate.offerId).dimension),
  }, options);
}

export async function previewBhk(propertyTypeId, repo, options) {
  const { template, offers, rates } = await repo.bhkPricing(propertyTypeId, options.date, overrides => {
    const resolved = resolveBhkTemplate(propertyTypeId, overrides);
    const scopes = resolved.scopes.map(scope => ({ ...scope, offerId: options.allowDemo ? scope.service.offerId : scope.service.clientOfferId }));
    return { ...resolved, scopes };
  });
  const { roomIds, scopes, tax } = template;
  const { result: output } = priceTemplate(propertyTypeId, template, offers, rates, options, options.allowDemo ? "DEMO" : "CLIENT");
  const servicesByRoom = Map.groupBy(output.lines.map(line => ({
    id: line.id, roomId: line.roomId, name: line.name, material: line.material?.name ?? null, finish: line.finish?.name ?? null,
    quantity: line.quantity, rate: line.rate, rateUnit: line.rateUnit, amount: line.amount, includedServices: line.includedServices,
  })), line => line.roomId);
  const breakdown = output.rooms.map(room => ({
    id: room.id, name: room.name, subtotal: room.subtotal, knownSubtotal: room.knownSubtotal, services: (servicesByRoom.get(room.id) ?? []).map(({ roomId, ...service }) => service),
  }));
  const propertyType = propertyTypes.find(type => type.id === propertyTypeId);
  return {
    propertyType, bedroomCount: propertyType.bedroomCount, roomCount: roomIds.length,
    currency: output.currency, status: output.status, demo: output.demo, assumptions: [...definitions.assumptions, ...(scopes.some(scope => scope.overridden) ? ["Some default measurements were updated by the Super Admin."] : []), ...(tax == null ? ["No approved tax is configured. The indicative total excludes tax."] : [])],
    rooms: breakdown.filter(room => room.id !== "whole-property"),
    wholeProperty: breakdown.find(room => room.id === "whole-property"),
    knownSubtotal: output.knownSubtotal, tax: tax == null ? null : output.tax, total: output.total,
    missing: output.missing.map(({ lineId, reason }) => ({ lineId, reason })),
  };
}






