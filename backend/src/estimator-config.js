import { z } from "zod";
import { identifier, notes } from "./admin-schemas.js";
import { bhkPreviewSchema, findBhkService, resolveBhkTemplate, validateMeasurements } from "./bhk-estimates.js";
import defaults from "./data/estimator-defaults.json" with { type: "json" };
import { D } from "./engine/measurement.js";
import { inputs } from "./validators.js";
import { httpError } from "./repository.js";

const propertyIds = z.enum(["1-bhk", "2-bhk", "3-bhk", "4-bhk-plus", "villa", "bungalow", "penthouse", "office", "retail"]);
const scopeIds = z.enum(["full-home", "kitchen-wardrobes", "specific-rooms", "full-space", "specific-areas"]);
const packageIds = z.enum(["essential", "premium", "luxury"]);
const locationIds = z.enum(["pune", "mumbai", "elsewhere-india"]);
const label = z.string().trim().min(1).max(300);
const labels = z.array(label).max(12);
const sector = z.enum(["residential", "commercial"]);
const decimal = z.string().regex(/^\d(?:\.\d{1,6})?$/);
const between = (low, high) => decimal.refine(value => new D(value).gte(low) && new D(value).lte(high), "Factor is out of range");
const noDuplicates = values => new Set(values).size === values.length;
const ids = z.array(identifier).max(24).refine(noDuplicates, "IDs must be unique");
const offerId = identifier.nullable();
const service = z.strictObject({
  name: label, workCode: identifier, configurationId: identifier.nullable(), formula: identifier,
  inputs, demoOfferId: offerId, clientOfferId: offerId,
});
const areaScope = z.strictObject({
  id: identifier, service: identifier, inputs: inputs.optional(),
  packages: z.array(packageIds).min(1).max(3).refine(noDuplicates).optional(),
});
const area = z.strictObject({ name: label, scopes: z.array(areaScope).min(1).max(10), coverageGap: label.optional() });
const roomItemId = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/);
const quantity = z.number().int().min(1).max(24);
const roomOption = z.strictObject({
  id: roomItemId, name: label, items: z.array(z.strictObject({
    id: roomItemId, name: label, maxQuantity: quantity, kitchenWardrobes: z.boolean().optional(),
  })).min(1).max(12),
});
const roomOptions = z.array(roomOption).max(24).refine(
  rooms => noDuplicates(rooms.map(room => room.id)) && noDuplicates(rooms.flatMap(room => room.items.map(item => item.id))),
  "Room and item IDs must be unique",
);
const property = z.strictObject({
  name: label, sector, baseBhk: bhkPreviewSchema.shape.propertyTypeId.optional(), areas: ids,
  assumptions: labels.optional(), measurements: z.record(identifier, inputs).optional(), tax: between("0", "1").nullable().optional(),
  roomOptions: roomOptions.optional(),
});
const mappings = z.strictObject({ demo: offerId.optional(), client: offerId.optional() });
export const estimatorSchema = z.strictObject({
  schemaVersion: z.literal(1), origin: z.enum(["CLIENT", "DEMO"]), assumptions: labels,
  properties: z.record(propertyIds, property),
  scopes: z.record(scopeIds, z.strictObject({
    name: label, sector, pick: z.enum(["all", "specific", "work"]), workCodes: ids.optional(), inclusions: labels.optional(),
  })).transform(scopes => Object.fromEntries(Object.entries(scopes).map(([id, scope]) => [
    id, { ...scope, inclusions: scope.inclusions ?? defaults.scopes[id].inclusions },
  ]))),
  packages: z.record(packageIds, z.strictObject({ name: label, description: label, inclusions: labels, offers: z.record(identifier, mappings) })),
  locations: z.record(locationIds, z.strictObject({ name: label, description: label, multiplier: between("0.25", "3") })),
  range: z.strictObject({ lowerFactor: between("0.25", "1"), upperFactor: between("1", "3") }),
  services: z.record(identifier, service), areas: z.record(identifier, area),
});
export const estimatorSelection = z.strictObject({ propertyTypeId: propertyIds, scopeId: scopeIds, packageId: packageIds,
  locationId: locationIds, roomIds: z.array(identifier).min(1).max(24).optional(),
  items: z.array(z.strictObject({ id: identifier, quantity })).min(1).max(288)
    .refine(items => noDuplicates(items.map(item => item.id)), "Choose each item only once").optional() });
export const saveEstimatorSchema = z.strictObject({
  expectedRevision: z.number().int().nonnegative().max(2_147_483_646), evidence: notes, configuration: estimatorSchema,
});
const savedEstimatorSchema = z.strictObject({ revision: z.number().int().positive().max(2_147_483_647), configuration: estimatorSchema });
export const estimatorKey = "estimator:configuration:v1";
export const estimatorSettingKeys = [estimatorKey];
const scopeKinds = {
  "full-home": ["residential", "all"], "kitchen-wardrobes": ["residential", "work"], "specific-rooms": ["residential", "specific"],
  "full-space": ["commercial", "all"], "specific-areas": ["commercial", "specific"],
};
const fixedBhkLayouts = new Map([["1-bhk", "1-bhk"], ["2-bhk", "2-bhk"], ["3-bhk", "3-bhk"], ["4-bhk-plus", "4-bhk"]]);
const syntheticLegacyDefaults = new Set(["kitchen", "painting", "electrical"]);
const kitchenWork = /^kitchen\./;
const wardrobeWork = /^wardrobe\./;
const hasKitchenAndWardrobe = codes => [kitchenWork, wardrobeWork].every(kind => codes.some(code => kind.test(code)));

export function configuredService(configuration, key, { validateInputs = true } = {}) {
  if (!Object.hasOwn(configuration.services, key)) return findBhkService(key);
  const spec = configuration.services[key];
  return { ...spec, offerId: spec.demoOfferId, ...(validateInputs && { dimension: validateMeasurements(spec.formula, spec.inputs) }) };
}

export function resolveEstimatorLayout(configuration, propertyId, { validateInputs = true } = {}) {
  const property = configuration.properties[propertyId];
  const legacy = property.baseBhk && resolveBhkTemplate(property.baseBhk, {}, { validateInputs });
  const rooms = (legacy?.rooms ?? []).map(({ id, name }) => ({ id, name }));
  const scopes = [...(legacy?.scopes ?? [])];
  for (const roomId of property.areas) {
    const room = Object.hasOwn(configuration.areas, roomId) && configuration.areas[roomId];
    if (!room || rooms.some(({ id }) => id === roomId)) throw new RangeError("Invalid or duplicate property area: " + roomId);
    rooms.push({ id: roomId, name: room.name, coverageGap: room.coverageGap });
    for (const extra of room.scopes) {
      const service = configuredService(configuration, extra.service, { validateInputs });
      if (!service) throw new RangeError("Unknown area service: " + extra.service);
      scopes.push({ id: roomId + ":" + extra.id, roomId, scope: extra.id, serviceKey: extra.service, packages: extra.packages,
        service: { ...service, inputs: extra.inputs ?? service.inputs } });
    }
  }
  if (!validateInputs) return { property, rooms, scopes };
  const selected = new Set();
  const measured = scopes.map(scope => {
    if (selected.has(scope.id)) throw new RangeError("Duplicate scope: " + scope.id);
    selected.add(scope.id);
    const explicit = property.measurements?.[scope.id];
    const fromLegacy = legacy?.scopes.some(base => base.id === scope.id);
    const requiresMeasurementReview = syntheticLegacyDefaults.has(scope.serviceKey) &&
      Boolean(fromLegacy || scope.service.inputs === findBhkService(scope.serviceKey)?.inputs);
    if (configuration.origin === "CLIENT" && requiresMeasurementReview && !explicit) {
      throw new RangeError("Approved measurements are required for " + propertyId + "/" + scope.id);
    }
    const inputs = explicit ?? scope.service.inputs;
    return { ...scope, requiresMeasurementReview, service: { ...scope.service, inputs, dimension: validateMeasurements(scope.service.formula, inputs) } };
  });
  if (Object.keys(property.measurements ?? {}).some(key => !selected.has(key))) throw new RangeError("Unknown property measurement scope");
  const tax = Object.hasOwn(property, "tax") ? property.tax : legacy?.tax;
  return { property, rooms, scopes: measured, tax };
}

export function estimatorScopeSelection(configuration, selection, layout) {
  const { scopeId, packageId, roomIds } = selection;
  const rule = configuration.scopes[scopeId];
  if (rule.sector !== layout.property.sector) throw new RangeError("Scope does not apply to the selected property type");
  if (rule.pick === "specific") {
    const available = new Set(layout.rooms.filter(room => room.id !== "whole-property").map(room => room.id));
    if (!roomIds || new Set(roomIds).size !== roomIds.length || roomIds.some(id => !available.has(id))) {
      throw new RangeError("Select distinct rooms or areas available for this property");
    }
  } else if (roomIds) throw new RangeError("Room selection applies only to specific rooms or areas");
  return layout.scopes.filter(scope => {
    if (scope.packages && !scope.packages.includes(packageId)) return false;
    if (rule.pick === "specific") return roomIds.includes(scope.roomId);
    if (rule.pick === "work") return scope.roomId !== "whole-property" &&
      (scope.maxQuantity ? scope.kitchenWardrobes : rule.workCodes.includes(scope.service.workCode));
    return true;
  });
}

export function validateConfiguration(configuration) {
  for (const [id, rule] of Object.entries(configuration.scopes)) {
    const [expectedSector, expectedPick] = scopeKinds[id];
    if (rule.sector !== expectedSector || rule.pick !== expectedPick ||
        (rule.pick === "work" ? !rule.workCodes?.length : rule.workCodes != null)) {
      throw new RangeError("Invalid scope rule: " + id);
    }
  }
  const kitchenWardrobeCodes = configuration.scopes["kitchen-wardrobes"].workCodes;
  if (!hasKitchenAndWardrobe(kitchenWardrobeCodes) ||
      kitchenWardrobeCodes.some(code => !kitchenWork.test(code) && !wardrobeWork.test(code))) {
    throw new RangeError("The scope must contain kitchen and wardrobe work only");
  }
  for (const [key, spec] of Object.entries(configuration.services)) {
    if (findBhkService(key)) throw new RangeError("A custom service cannot replace a BHK service identifier");
    validateMeasurements(spec.formula, spec.inputs);
  }
  for (const tier of Object.values(configuration.packages)) {
    for (const serviceId of Object.keys(tier.offers)) {
      if (!configuredService(configuration, serviceId)) throw new RangeError("Unknown package service: " + serviceId);
    }
  }
  for (const [id, property] of Object.entries(configuration.properties)) {
    const commercial = id === "office" || id === "retail";
    if (commercial !== (property.sector === "commercial") || (commercial && property.baseBhk)) throw new RangeError("Property uses an incompatible sector or layout");
    if (fixedBhkLayouts.has(id) && property.baseBhk !== fixedBhkLayouts.get(id)) throw new RangeError("Property requires its designated BHK layout");
    const { rooms, scopes } = resolveEstimatorLayout(configuration, id);
    if (!rooms.some(room => room.id !== "whole-property")) throw new RangeError("Property requires selectable rooms or areas");
    for (const tier of Object.keys(configuration.packages)) {
      const included = scopes.filter(scope => !scope.packages || scope.packages.includes(tier));
      if (rooms.some(room => !included.some(scope => scope.roomId === room.id))) throw new RangeError("A package leaves an area without any configured services");
      const scopeWork = included.filter(scope => scope.roomId !== "whole-property")
        .map(scope => scope.service.workCode).filter(code => kitchenWardrobeCodes.includes(code));
      if (!commercial && !hasKitchenAndWardrobe(scopeWork)) {
        throw new RangeError("Each residential package requires both kitchen and wardrobe work");
      }
    }
  }
  return configuration;
}

export function estimatorSettings(stored) {
  if (stored === undefined) return { revision: 0, configuration: defaultEstimator };
  const parsed = savedEstimatorSchema.safeParse(stored);
  if (!parsed.success) throw httpError(503, "Estimator configuration is unavailable");
  return parsed.data;
}

const defaultEstimator = validateConfiguration(estimatorSchema.parse(defaults));
