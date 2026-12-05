import { z } from "zod";
import { audit } from "./admin-audit.js";
import { identifier, notes } from "./admin-schemas.js";
import { D, money } from "./engine/measurement.js";
import { estimatorKey, estimatorScopeSelection, estimatorSelection, estimatorSettings, resolveEstimatorLayout } from "./estimator-config.js";
import { httpError } from "./repository.js";

export const fixedPricesKey = "estimator:fixed-prices:v1";
const { propertyTypeId, packageId, locationId } = estimatorSelection.shape;
const expectedRevision = z.number().int().nonnegative().max(2_147_483_646);
const amount = z.string().trim().regex(/^\d{1,10}(?:\.\d{1,2})?$/);
const groupPrices = z.record(identifier, amount);
const matrix = z.record(z.string().regex(/^[a-z0-9-]+\/[a-z0-9-]+\/[a-z0-9-]+$/), groupPrices);
const storedSchema = z.strictObject({ revision: z.number().int().positive(), active: z.boolean(), prices: matrix });
export const saveFixedPricesInput = z.strictObject({ propertyTypeId, packageId, locationId, expectedRevision, prices: groupPrices, evidence: notes });
export const activateFixedPricesInput = z.strictObject({ expectedRevision, evidence: notes, confirmed: z.literal(true) });
const sql = 'SELECT key,value FROM interior_calculator."AppSetting" WHERE key=ANY($1::text[])';
const keys = [estimatorKey, fixedPricesKey];

export const fixedPriceKey = ({ propertyTypeId, packageId, locationId }) => `${propertyTypeId}/${packageId}/${locationId}`;

export function fixedPriceSettings(value) {
  if (value === undefined) return { revision: 0, active: false, prices: {} };
  const parsed = storedSchema.safeParse(value);
  if (!parsed.success) throw httpError(503, "Fixed quotation prices are unavailable");
  return parsed.data;
}

const additionalWork = {
  "work-area": "Workstations and data cabling",
  "sales-floor": "Retail display fixtures",
  checkout: "Checkout cabinetry",
};

function fixedLayout(configuration, propertyTypeId) {
  const layout = resolveEstimatorLayout(configuration, propertyTypeId, { validateInputs: false });
  const requiredWork = layout.rooms.filter(room => room.coverageGap).map(room => ({
    id: room.id + ":additional-work", roomId: room.id,
    service: { name: additionalWork[room.id] ?? `${room.name} additional work` },
  }));
  return { ...layout, scopes: [...layout.scopes, ...requiredWork] };
}

export function validFixedPriceLines(configuration, propertyTypeId, packageId) {
  const { scopes, rooms } = fixedLayout(configuration, propertyTypeId);
  return scopes.filter(scope => !scope.packages || scope.packages.includes(packageId)).map(scope => ({
    id: scope.id, roomId: scope.roomId, room: rooms.find(room => room.id === scope.roomId).name, name: scope.service.name,
  }));
}

export function calculateFixedEstimate(configuration, book, selection) {
  const { propertyTypeId, scopeId, packageId, locationId } = selection;
  const layout = fixedLayout(configuration, propertyTypeId);
  const scopes = estimatorScopeSelection(configuration, selection, layout);
  if (!scopes.length) throw new RangeError("No services are configured for this selection");
  const prices = book.prices[fixedPriceKey(selection)] ?? {};
  const missing = scopes.filter(scope => !Object.hasOwn(prices, scope.id))
    .map(scope => ({ lineId: scope.id, reason: "missing_fixed_price" }));
  const scopesByRoom = Map.groupBy(scopes, scope => scope.roomId);
  const rooms = layout.rooms.filter(room => scopesByRoom.has(room.id)).map(({ id, name }) => {
    const services = scopesByRoom.get(id).map(scope => ({
      name: scope.service.name, amount: Object.hasOwn(prices, scope.id) ? money(prices[scope.id]) : null,
    }));
    const subtotal = services.every(service => service.amount !== null)
      ? money(services.reduce((sum, service) => sum.plus(service.amount), new D(0))) : null;
    return { id, name, services, subtotal };
  });
  const total = missing.length ? null : money(rooms.reduce((sum, room) => sum.plus(room.subtotal), new D(0)));
  const tier = configuration.packages[packageId];
  return {
    status: total == null ? "incomplete" : "calculated", currency: "INR", demo: false, pricingMode: "fixed",
    requirements: { property: { id: propertyTypeId, name: layout.property.name }, scope: { id: scopeId, name: configuration.scopes[scopeId].name },
      package: { id: packageId, name: tier.name, inclusions: tier.inclusions }, location: { id: locationId, name: configuration.locations[locationId].name },
      roomIds: rooms.filter(room => room.id !== "whole-property").map(room => room.id) },
    assumptions: ["This estimate covers the listed rooms and services at their saved prices. Confirm the final scope with your designer."],
    rooms, missing, subtotal: total, tax: null, total, minimum: total, maximum: total,
  };
}

export function fixedPriceCoverage(configuration, book, propertyTypeId) {
  const layout = fixedLayout(configuration, propertyTypeId);
  const scopes = Object.entries(configuration.scopes).filter(([, rule]) => rule.sector === layout.property.sector);
  return Object.fromEntries(Object.keys(configuration.locations).map(locationId => [locationId,
    Object.fromEntries(Object.keys(configuration.packages).map(packageId => {
      const group = book.prices[fixedPriceKey({ propertyTypeId, packageId, locationId })] ?? {};
      const available = selected => selected.length > 0 && selected.every(line => Object.hasOwn(group, line.id));
      return [packageId, Object.fromEntries(scopes.map(([scopeId, rule]) => {
        const select = roomIds => estimatorScopeSelection(configuration, { scopeId, packageId, roomIds }, layout);
        return [scopeId, rule.pick === "specific" ? layout.rooms.filter(room =>
          room.id !== "whole-property" && available(select([room.id]))).map(room => room.id) : available(select())];
      }))];
    }))]));
}

function readState(rows) {
  const settings = Object.fromEntries(rows.map(row => [row.key, row.value]));
  return { config: estimatorSettings(settings[estimatorKey]), book: fixedPriceSettings(settings[fixedPricesKey]) };
}

export async function readFixedPriceBook(management) {
  const { config: { configuration }, book } = readState((await management.read(sql, [keys])).rows);
  const labels = values => Object.entries(values).map(([id, option]) => ({ id, name: option.name }));
  return { ...book, packages: labels(configuration.packages), locations: labels(configuration.locations),
    properties: labels(configuration.properties).map(property => {
      const { property: { sector }, rooms } = fixedLayout(configuration, property.id);
      return { ...property, rooms: rooms.map(({ id, name }) => ({ id, name })),
        scopes: labels(Object.fromEntries(Object.entries(configuration.scopes).filter(([, rule]) => rule.sector === sector)))
          .map(scope => ({ ...scope, specific: configuration.scopes[scope.id].pick === "specific" })),
        lines: Object.fromEntries(Object.keys(configuration.packages).map(tier =>
          [tier, validFixedPriceLines(configuration, property.id, tier)])),
      };
    }),
  };
}

export function updateFixedPriceBook(management, input, actor, activate = false) {
  return management.change(async tx => {
    const { config: { configuration }, book } = readState((await tx.query(sql + " FOR UPDATE", [keys])).rows);
    if (book.revision !== input.expectedRevision) throw httpError(409, "Prices changed. Reload the price book before saving.");
    if (activate) {
      const hasQuotation = Object.keys(configuration.properties).some(propertyTypeId =>
        Object.values(fixedPriceCoverage(configuration, book, propertyTypeId)).some(location =>
          Object.values(location).some(tier => Object.values(tier).some(value => value === true || value?.length > 0))));
      if (!hasQuotation) throw new RangeError("Price all items in at least one customer selection before activating");
    } else {
      const key = fixedPriceKey(input);
      const allowed = new Set(validFixedPriceLines(configuration, input.propertyTypeId, input.packageId).map(line => line.id));
      if (Object.keys(input.prices).some(id => !allowed.has(id))) throw new RangeError("A price does not match an available room or service");
      book.prices[key] = Object.fromEntries(Object.entries(input.prices).map(([id, value]) => [id, money(value)]));
      if (!Object.keys(book.prices[key]).length) delete book.prices[key];
    }
    const next = { ...book, revision: book.revision + 1, active: activate || book.active };
    await tx.query('INSERT INTO interior_calculator."AppSetting" (key,value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value',
      [fixedPricesKey, next]);
    await audit(tx, actor, activate ? "ESTIMATOR_FIXED_PRICES_ACTIVATED" : "ESTIMATOR_FIXED_PRICES_PUBLISHED", fixedPricesKey, {
      revision: next.revision, evidence: input.evidence,
      ...(activate ? {} : { selection: fixedPriceKey(input), prices: next.prices[fixedPriceKey(input)] ?? {} }),
    });
    return { revision: next.revision, active: next.active };
  });
}
