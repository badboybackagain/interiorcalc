import { audit } from "./admin-audit.js";
import { matchesEstimateOffer, priceTemplate } from "./bhk-estimates.js";
import { configuredService, estimatorKey, estimatorScopeSelection, estimatorSelection, estimatorSettingKeys, estimatorSettings,
  resolveEstimatorLayout, validateConfiguration } from "./estimator-config.js";
import { calculateFixedEstimate, fixedPriceCoverage, fixedPriceSettings, fixedPricesKey, publicRoomOptions } from "./fixed-estimator-prices.js";
import { D, money } from "./engine/measurement.js";
import { httpError } from "./repository.js";
import { publicContactKey, publicContactLinks } from "./public-contact.js";
import { publicReferencePrices, referencePricesKey } from "./reference-prices.js";
import { starterPropertyRooms } from "./starter-property-rooms.js";

const labels = values => Object.entries(values).map(([id, { name, description }]) => ({ id, name, description }));
const settingsSql = 'SELECT value FROM interior_calculator."AppSetting" WHERE key=$1';
const pricingKeys = [...estimatorSettingKeys, fixedPricesKey];

export async function publicEstimatorOptions(repo) {
  const settings = await repo.settings([...pricingKeys, publicContactKey, referencePricesKey]);
  const { configuration } = estimatorSettings(settings[estimatorKey]);
  const fixed = fixedPriceSettings(settings[fixedPricesKey]);
  return {
    estimateLocked: true,
    contactLinks: publicContactLinks(settings[publicContactKey]),
    referencePrices: publicReferencePrices(settings[referencePricesKey]),
    properties: Object.entries(configuration.properties).map(([id, property]) => {
      const itemLayout = publicRoomOptions(configuration, fixed, id);
      const custom = fixed.active ? itemLayout : null;
      const { rooms } = custom ?? resolveEstimatorLayout(configuration, id, { validateInputs: !fixed.active });
      return { id, name: property.name, sector: property.sector, assumptions: fixed.active ? [] : property.assumptions ?? [],
        ...(itemLayout && { itemPreview: itemLayout.rooms.map(room => ({ name: room.name,
          items: itemLayout.items.filter(item => item.roomId === room.id).map(item => item.name) })) }),
        ...(fixed.active && { priceCoverage: fixedPriceCoverage(configuration, fixed, id) }),
        ...(custom && { items: custom.items, pricedItems: custom.pricedItems }),
        rooms: rooms.filter(room => room.id !== "whole-property").map(({ id, name, coverageGap }) =>
          ({ id, name, ...(fixed.active ? {} : { coverageGap }) })),
        scopes: Object.entries(configuration.scopes).filter(([, rule]) => rule.sector === property.sector)
          .map(([id, rule]) => ({ id, name: rule.name, inclusions: rule.inclusions, requiresRoomSelection: rule.pick === "specific" })),
      };
    }),
    packages: labels(configuration.packages).map(tier => ({ ...tier, inclusions: configuration.packages[tier.id].inclusions })),
    locations: fixed.active ? labels(configuration.locations).map(({ id, name }) => ({ id, name })) : labels(configuration.locations),
  };
}

export async function publicEstimatorGuide(repo, options) {
  let guide;
  let fixedGuide;
  const { offers, rates } = await repo.estimatePricing(pricingKeys, options.date, settings => {
    const { configuration } = estimatorSettings(settings[estimatorKey]);
    const fixed = fixedPriceSettings(settings[fixedPricesKey]);
    if (fixed.active) {
      fixedGuide = { demo: false, pricingMode: "fixed", properties: [] };
      return { rooms: [], scopes: [], tax: null };
    }
    const blocked = configuration.origin === "DEMO" && !options.allowDemo;
    const scenarios = [];
    for (const [propertyTypeId, property] of Object.entries(configuration.properties)) {
      const scopeId = property.sector === "commercial" ? "full-space" : "full-home";
      for (const [packageId, tier] of Object.entries(configuration.packages)) {
        for (const [locationId, location] of Object.entries(configuration.locations)) {
          const layout = selectedTemplate(configuration, { propertyTypeId, scopeId, packageId, locationId });
          scenarios.push({ propertyTypeId, propertyName: property.name, packageId, locationId, layout, location });
        }
      }
    }
    guide = { demo: configuration.origin === "DEMO", blocked, range: configuration.range, scenarios };
    return { rooms: [], scopes: blocked ? [] : scenarios.flatMap(scenario => scenario.layout.scopes), tax: null };
  });
  if (fixedGuide) return fixedGuide;

  const properties = new Map();
  for (const scenario of guide.scenarios) {
    const { propertyTypeId, propertyName, packageId, locationId, layout, location } = scenario;
    const quote = guide.blocked ? null : priceTemplate(propertyTypeId, { ...layout, tax: null }, offers, rates, options, guide.demo ? "DEMO" : "CLIENT");
    const excluded = new Set(layout.scopes.filter(scope => scope.unmapped).map(scope => scope.id));
    const missing = (quote?.result.missing ?? []).filter(line => !excluded.has(line.lineId));
    if (!guide.blocked) {
      for (const scope of layout.scopes) if (scope.unmapped) missing.push({ lineId: scope.id });
      for (const room of layout.rooms) if (room.coverageGap) missing.push({ roomId: room.id });
    }
    const complete = !guide.blocked && missing.length === 0 && quote?.result.status === "calculated";
    let entry = properties.get(propertyTypeId);
    if (!entry) {
      entry = { id: propertyTypeId, name: propertyName, locations: {} };
      properties.set(propertyTypeId, entry);
    }
    entry.locations[locationId] ??= {};
    if (!complete) {
      entry.locations[locationId][packageId] = { status: "unavailable", minimum: null, maximum: null, rooms: [] };
      continue;
    }

    const pricedRooms = quote.result.rooms.map(room => ({ ...room, subtotal: money(new D(room.subtotal).mul(location.multiplier)) }));
    const subtotal = pricedRooms.reduce((sum, room) => sum.plus(room.subtotal), new D(0));
    const tax = layout.tax == null ? new D(0) : subtotal.mul(layout.tax);
    const total = subtotal.plus(tax);
    entry.locations[locationId][packageId] = {
      status: "calculated",
      minimum: total.mul(guide.range.lowerFactor).toDecimalPlaces(2, D.ROUND_FLOOR).toFixed(2),
      maximum: total.mul(guide.range.upperFactor).toDecimalPlaces(2, D.ROUND_CEIL).toFixed(2),
      rooms: pricedRooms.map(room => ({ id: room.id, name: room.name,
        minimum: new D(room.subtotal).mul(layout.tax == null ? "1" : new D(1).plus(layout.tax))
          .mul(guide.range.lowerFactor).toDecimalPlaces(2, D.ROUND_FLOOR).toFixed(2),
        maximum: new D(room.subtotal).mul(layout.tax == null ? "1" : new D(1).plus(layout.tax))
          .mul(guide.range.upperFactor).toDecimalPlaces(2, D.ROUND_CEIL).toFixed(2) })),
    };
  }
  return { demo: guide.demo, properties: [...properties.values()] };
}

export function mappedOffer(tier, scope, origin) {
  const key = origin === "DEMO" ? "demo" : "client";
  const binding = tier.offers[scope.serviceKey];
  if (binding && Object.hasOwn(binding, key)) return binding[key];
  return (origin === "DEMO" ? scope.service.offerId : scope.service.clientOfferId) ?? null;
}

function selectedTemplate(configuration, selection) {
  const { propertyTypeId, packageId } = selection;
  const layout = resolveEstimatorLayout(configuration, propertyTypeId);
  const tier = configuration.packages[packageId];
  const scopes = estimatorScopeSelection(configuration, selection, layout).map(scope => {
    const binding = mappedOffer(tier, scope, configuration.origin);
    return { ...scope, offerId: binding ?? "!unpriced:" + scope.id, unmapped: !binding };
  });
  if (!scopes.length) throw new RangeError("No services are configured for this selection");
  const roomSet = new Set(scopes.map(scope => scope.roomId));
  return { ...layout, scopes, rooms: layout.rooms.filter(room => roomSet.has(room.id)) };
}

export async function calculateInteriorEstimate(rawSelection, repo, options) {
  const selection = estimatorSelection.parse(rawSelection);
  let selected;
  let fixedEstimate;
  const { template, offers, rates } = await repo.estimatePricing(pricingKeys, options.date, settings => {
    const { configuration: active, revision } = estimatorSettings(settings[estimatorKey]);
    const fixed = fixedPriceSettings(settings[fixedPricesKey]);
    if (options.previewFixedPrices || (fixed.active && !options.previewClientRates)) {
      const result = calculateFixedEstimate(active, fixed, selection, { requireItems: !options.previewFixedPrices });
      fixedEstimate = { result, snapshot: { configurationRevision: revision, fixedPriceRevision: fixed.revision,
        date: options.date, selection, pricingPolicy: { mode: "fixed" }, quote: null, result } };
      return { rooms: [], scopes: [], tax: null };
    }
    if (selection.items) throw new RangeError("Room item selection requires active fixed prices");
    const configuration = options.previewClientRates ? { ...active, origin: "CLIENT" } : active;
    const layout = selectedTemplate(configuration, selection);
    const syntheticBlocked = configuration.origin === "DEMO" && !options.allowDemo;
    selected = { configuration, revision, layout, syntheticBlocked };
    // Location is applied to tax-exclusive rooms before calculating tax on the adjusted subtotal.
    return { rooms: layout.rooms, scopes: syntheticBlocked ? [] : layout.scopes, tax: null };
  });
  if (fixedEstimate) return fixedEstimate;
  const { configuration, revision, layout, syntheticBlocked } = selected;
  const { propertyTypeId, scopeId, packageId, locationId } = selection;
  const location = configuration.locations[locationId];
  const tier = configuration.packages[packageId];
  const quote = syntheticBlocked ? null : priceTemplate(propertyTypeId, template, offers, rates, options, configuration.origin);
  const excluded = new Set(layout.scopes.filter(scope => scope.unmapped).map(scope => scope.id));
  const missing = (quote?.result.missing ?? []).filter(line => !excluded.has(line.lineId))
    .map(({ lineId, reason }) => ({ lineId, reason }));
  for (const scope of layout.scopes) if (scope.unmapped && !syntheticBlocked) missing.push({ lineId: scope.id, reason: "missing_offer_mapping" });
  for (const room of layout.rooms) if (room.coverageGap) missing.push({ roomId: room.id, reason: "scope_not_covered", detail: room.coverageGap });
  if (syntheticBlocked) missing.push({ reason: "synthetic_configuration" });

  const priced = new Map(quote?.result.rooms.map(room => [room.id, room]));
  const services = Map.groupBy(quote?.result.lines ?? [], line => line.roomId);
  const rooms = layout.rooms.map(room => {
    const subtotal = room.coverageGap ? null : priced.get(room.id)?.subtotal;
    return { id: room.id, name: room.name, subtotal: subtotal == null ? null : money(new D(subtotal).mul(location.multiplier)),
      services: (services.get(room.id) ?? []).map(({ name, material, finish, includedServices }) => ({
        name, material: material?.name ?? null, finish: finish?.name ?? null, includedServices,
      })),
    };
  });
  const complete = missing.length === 0 && quote?.result.status === "calculated";
  const subtotal = complete ? rooms.reduce((sum, room) => sum.plus(room.subtotal), new D(0)) : null;
  const tax = complete && layout.tax != null ? money(subtotal.mul(layout.tax)) : null;
  const total = subtotal?.plus(tax ?? "0");
  const bound = (factor, rounding) => total?.mul(factor).toDecimalPlaces(2, rounding).toFixed(2) ?? null;
  const result = {
    status: complete ? "calculated" : "incomplete", currency: "INR", demo: configuration.origin === "DEMO",
    requirements: { property: { id: propertyTypeId, name: layout.property.name }, scope: { id: scopeId, name: configuration.scopes[scopeId].name },
      package: { id: packageId, name: tier.name, inclusions: tier.inclusions }, location: { id: locationId, name: location.name },
      roomIds: rooms.filter(room => room.id !== "whole-property").map(room => room.id) },
    assumptions: [...configuration.assumptions, ...(layout.property.assumptions ?? []),
      ...(layout.tax == null ? ["No approved tax is configured. The estimate excludes tax."] : [])],
    rooms, subtotal: subtotal?.toFixed(2) ?? null, tax, total: total?.toFixed(2) ?? null,
    minimum: bound(configuration.range.lowerFactor, D.ROUND_FLOOR), maximum: bound(configuration.range.upperFactor, D.ROUND_CEIL), missing,
  };
  const snapshot = { configurationRevision: revision, date: options.date, selection,
    pricingPolicy: { locationMultiplier: location.multiplier, range: configuration.range, tax: layout.tax ?? null },
    quote: quote?.snapshot ?? null, result };
  return { result, snapshot };
}

function withStarterRooms(value) {
  const starterRooms = Object.fromEntries(Object.entries(value.configuration.properties)
    .map(([id, property]) => [id, starterPropertyRooms(id, property)]));
  return { ...value, starterRooms };
}

export async function readEstimatorConfiguration(management) {
  const { rows: [row] } = await management.read(settingsSql, [estimatorKey]);
  return withStarterRooms(estimatorSettings(row?.value));
}

export function updateEstimatorConfiguration(management, repo, cfg, { expectedRevision, evidence, configuration }, actor) {
  validateConfiguration(configuration);
  if (configuration.origin === "DEMO" && !cfg.allowDemo) throw new RangeError("Synthetic estimator settings require development mode");
  return management.change(async tx => {
    const { rows: [row] } = await tx.query(settingsSql + " FOR UPDATE", [estimatorKey]);
    const current = estimatorSettings(row?.value);
    if (current.revision !== expectedRevision) throw httpError(409, "Estimator configuration changed. Reload and retry.");
    const bindings = [];
    for (const tier of Object.values(configuration.packages)) {
      for (const [serviceKey, mapping] of Object.entries(tier.offers)) {
        const service = configuredService(configuration, serviceKey);
        if (configuration.origin === "DEMO" && mapping.demo) bindings.push([mapping.demo, service, "DEMO"]);
        if (mapping.client) bindings.push([mapping.client, service, "CLIENT"]);
      }
    }
    for (const key of Object.keys(configuration.services)) {
      const service = configuredService(configuration, key);
      if (configuration.origin === "DEMO" && service.offerId) bindings.push([service.offerId, service, "DEMO"]);
      if (service.clientOfferId) bindings.push([service.clientOfferId, service, "CLIENT"]);
    }
    if (configuration.origin === "CLIENT") {
      for (const propertyId of Object.keys(configuration.properties)) {
        const { scopes } = resolveEstimatorLayout(configuration, propertyId);
        for (const [tierId, tier] of Object.entries(configuration.packages)) {
          for (const scope of scopes) {
            if (scope.packages && !scope.packages.includes(tierId)) continue;
            const offer = mappedOffer(tier, scope, "CLIENT");
            if (offer) bindings.push([offer, scope.service, "CLIENT"]);
          }
        }
      }
    }
    const offers = bindings.length ? await repo.estimatorOffers(tx, [...new Set(bindings.map(([id]) => id))]) : [];
    const byId = new Map(offers.map(offer => [offer.id, offer]));
    for (const [id, service, origin] of bindings) {
      if (!matchesEstimateOffer(byId.get(id), service, origin)) throw new RangeError("Incompatible configured offer: " + id);
    }
    const value = { revision: current.revision + 1, configuration };
    await tx.query('INSERT INTO interior_calculator."AppSetting" (key,value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value',
      [estimatorKey, value]);
    await audit(tx, actor, "ESTIMATOR_CONFIGURATION_PUBLISHED", estimatorKey, { ...value, evidence });
    return withStarterRooms(value);
  });
}
