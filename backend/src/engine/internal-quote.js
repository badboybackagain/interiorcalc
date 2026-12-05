import { D, convert, decimal, measure, money } from "./measurement.js";
import { buildBom, procurementQuantity, resolveProfile } from "./bom.js";
import { eligibleRate, isoDate, rateIndex, revisionKey, validApproval } from "./publication.js";

const purposes = {
  WORK_RATE: new Set(["finished_work", "accessory", "installation", "service"]),
  BOM_BASED: new Set(["material_purchase", "labour", "installation", "accessory", "service"]),
};
const percentKeys = ["overhead_fraction", "markup_fraction", "discount_fraction", "tax_fraction"];
const charge = (scope, component) => JSON.stringify([scope, component]);

export function priceResolved(request, { profile_catalogue, profit_margin, line_quantum = "0.01" } = {}) {
  if (!request.lines?.length) throw new RangeError("An empty quotation cannot be priced");
  const { mode } = request;
  if (!Object.hasOwn(purposes, mode)) throw new RangeError("Unknown pricing mode");
  const adjustments = Object.fromEntries(percentKeys.map(key => [key, decimal(request.adjustments?.[key], key)]));
  if (adjustments.discount_fraction.gt(1)) throw new RangeError("discount_fraction cannot exceed one");
  const rates = rateIndex(request.rates);
  const currency = request.currency ?? "INR";
  let bom;
  if (mode === "BOM_BASED") {
    bom = buildBom(resolveProfile(request.work_id, request.profile_id, { catalogue: profile_catalogue ?? undefined }),
      request.fabrication_inputs);
    if (!request.required_charge_components?.length) throw new RangeError("Specify the required internal pricing scope for a BOM estimate");
  }
  const seen = new Set();
  const charged = new Set();
  const chargedComponents = new Set();
  const missing = [];
  let subtotal = new D(0);
  const places = new D(line_quantum).decimalPlaces();
  const lines = request.lines.map(line => {
    const scope = line.scope_id;
    if (seen.has(line.id) || !scope) throw new RangeError("Each line requires a unique ID and physical scope");
    seen.add(line.id);
    const ref = line.rate_ref ?? null;
    const rate = ref ? rates.get(revisionKey(ref)) : null;
    const purpose = rate?.purpose ?? null;
    if (rate) {
      if (!purposes[mode].has(purpose)) throw new RangeError(`Rate ${rate.id} is outside ${mode} pricing mode`);
      if (mode === "WORK_RATE" && rate.formula_id !== line.formula_id) {
        throw new RangeError("Rate measurement basis does not match the formula");
      }
      if (!line.variant_id || rate.variant_id !== line.variant_id) throw new RangeError("Rate variant does not match selected variant");
      if (rate.tax_basis !== "exclusive" || rate.currency !== currency) {
        throw new RangeError("Only matching-currency tax-exclusive rates are supported");
      }
      if (!rate.includes?.length || new Set(rate.includes).size !== rate.includes.length) {
        throw new RangeError("Rate requires distinct explicit charge components");
      }
      for (const component of rate.includes) {
        const key = charge(scope, component);
        if (charged.has(key)) throw new RangeError(`Duplicate charge in ${scope}: ${component}`);
        charged.add(key);
        chargedComponents.add(component);
      }
    }
    const quantity = mode === "WORK_RATE" ? measure(line.formula_id, line.inputs) : procurementQuantity(line, bom, purpose);
    if (rate?.amount == null) missing.push({ line_id: line.id, reason: "missing_rate" });
    if (!quantity) missing.push({ line_id: line.id, reason: "missing_quantity" });
    const amount = rate?.amount != null && quantity ? money(convert(quantity, rate.unit).mul(decimal(rate.amount, "rate")), places) : null;
    if (amount != null) subtotal = subtotal.plus(amount);
    return { line_id: line.id, quantity, rate_ref: ref, amount };
  });

  for (const item of request.required_charge_components ?? []) {
    if (!charged.has(charge(item.scope_id, item.component))) missing.push({ ...item, reason: "uncovered_required_component" });
  }
  for (const key of ["overhead", "markup"]) {
    if (!adjustments[key + "_fraction"].isZero() && chargedComponents.has(key)) {
      throw new RangeError(`Duplicate charge: ${key} already included in a line rate`);
    }
  }
  const result = { status: missing.length ? "incomplete" : "calculated", mode, currency, lines, missing,
    known_subtotal: money(subtotal), total: null, adjustments: null };
  if (bom) result.bom = bom;
  if (missing.length) return result;
  const overhead = money(subtotal.mul(adjustments.overhead_fraction));
  const cost = subtotal.plus(overhead);
  const margin = profit_margin == null ? null : decimal(profit_margin, "profit margin");
  if (margin != null && (margin.gte(1) || !adjustments.markup_fraction.isZero() || (!margin.isZero() && chargedComponents.has("markup")))) {
    throw new RangeError("Markup and profit margin are mutually exclusive; margin must be below one");
  }
  const profit = margin == null ? cost.mul(adjustments.markup_fraction) : cost.div(new D(1).minus(margin)).minus(cost);
  const markup = money(profit);
  const base = cost.plus(markup);
  const discount = money(base.mul(adjustments.discount_fraction));
  const tax = money(base.minus(discount).mul(adjustments.tax_fraction));
  if (margin != null) result.profit_basis = "profit_margin";
  return { ...result, total: money(base.minus(discount).plus(tax)), adjustments: { overhead, markup, discount, tax } };
}

const strategies = new Set(["APPROVED_WORK_RATE", "COMPONENT_RATE", "BOM_COST_PLUS"]);
const requestFields = new Set(["project_id", "lines"]);
const lineFields = new Set(["id", "asset", "work_id", "offer_id", "variant_id", "strategy", "inputs"]);
const same = (left, right) => Array.isArray(right) ? JSON.stringify(left) === JSON.stringify(right) : left === right;

function resolveRate(index, ref, expected, date) {
  if (!ref) return null;
  if (!ref.id || !Number.isInteger(ref.revision) || ref.revision < 1) throw new RangeError("Invalid configured rate reference");
  const rate = index.get(revisionKey(ref));
  if (!rate) return null;
  for (const [key, value] of Object.entries(expected)) {
    if (!same(rate[key], value)) throw new RangeError("Rate does not match the configured " + key);
  }
  return eligibleRate(rate, date);
}

function useRate(resolved, rate) {
  if (!rate) return null;
  if (!resolved.rates.includes(rate)) resolved.rates.push(rate);
  return { id: rate.id, revision: rate.revision };
}

function inflateBom({ line, offer, asset, binding, scope, resolved, catalogue, index, date }) {
  if ("inputs" in line) throw new RangeError("BOM fabrication inputs are server controlled");
  const profile = resolveProfile(binding.work_id, offer.profile_id, { catalogue: catalogue.profile_catalogue });
  if (profile.formula_id !== binding.formula_id) throw new RangeError("BOM offer formula_id does not match the approved profile");
  const recipe = profile.pricing_recipe;
  const costs = recipe?.required_costs;
  if (recipe?.scope !== "complete" || !costs || !Object.keys(costs).length || !recipe.scope_approval) {
    throw new RangeError("An approved complete BOM cost recipe is required");
  }
  validApproval(recipe.scope_approval, date);
  if (!recipe.mandatory_components?.length || recipe.mandatory_components.some(component => !Object.hasOwn(costs, component))) {
    throw new RangeError("BOM recipe is missing mandatory cost definitions");
  }
  const configured = offer.resource_rate_refs ?? {};
  if (Object.keys(configured).some(key => !Object.hasOwn(costs, key))) throw new RangeError("BOM offer references an unrecognized cost component");
  Object.assign(resolved, { work_id: binding.work_id, profile_id: profile.id, fabrication_inputs: asset.fabrication_inputs });
  for (const [component, definition] of Object.entries(costs)) {
    const rate = resolveRate(index, configured[component], { ...binding, variant_id: definition.variant_id,
      purpose: definition.purpose, resource_id: component, includes: [component] }, date);
    const source = structuredClone(definition.quantity_source);
    if (source.kind === "approved_gross") source.gross_quantity = asset.approved_purchases?.[component];
    resolved.required_charge_components.push({ scope_id: scope, component });
    resolved.lines.push({ id: line.id + "/" + component, scope_id: scope, variant_id: definition.variant_id,
      rate_ref: useRate(resolved, rate), quantity_source: source });
  }
}

export function quoteInternal(request, { catalogue, as_of }) {
  if (Object.keys(request).some(key => !requestFields.has(key))) throw new RangeError("Rates, scope and pricing parameters are server controlled");
  if (!request.lines?.length) throw new RangeError("An empty quotation cannot be priced");
  const date = isoDate(as_of, "quote date");
  const project = request.project_id;
  if (typeof project !== "string" || !project) throw new RangeError("A server-authorised project is required");
  const adjustments = catalogue.adjustments;
  const margin = catalogue.profit_margin;
  if (margin != null && (decimal(margin, "profit margin").gte(1) || !decimal(adjustments?.markup_fraction, "markup").isZero())) {
    throw new RangeError("Markup and profit margin are mutually exclusive; margin must be below one");
  }
  const resolved = { mode: null, lines: [], rates: [], required_charge_components: [], currency: catalogue.currency, adjustments };
  const index = rateIndex(catalogue.rates);
  const selections = [];
  const ids = new Set();
  const offerScopes = new Set();
  for (const line of request.lines) {
    if (Object.keys(line).some(key => !lineFields.has(key))) throw new RangeError("Each line's scope and rate are server controlled");
    if (typeof line.id !== "string" || !line.id || ids.has(line.id)) throw new RangeError("Each line requires a unique ID");
    ids.add(line.id);
    const offer = Object.hasOwn(catalogue.offers, line.offer_id) ? catalogue.offers[line.offer_id] : null;
    const asset = Object.hasOwn(catalogue.assets, line.asset) ? catalogue.assets[line.asset] : null;
    if (!asset || asset.project_id !== project || !asset.canonical_id || !asset.offer_ids.includes(line.offer_id)) {
      throw new RangeError("Offer is outside the authorised physical scope");
    }
    if (!offer) throw new RangeError("Unknown offer_id");
    if (!catalogue.work_ids.includes(offer.work_id)) throw new RangeError("Offer work_id is outside the canonical catalogue");
    for (const field of ["work_id", "variant_id"]) {
      if (!line[field] || line[field] !== offer[field]) throw new RangeError("Selected " + field + " does not match the offer");
    }
    const strategy = offer.strategy;
    if (!strategies.has(strategy) || (line.strategy ?? strategy) !== strategy) {
      throw new RangeError("Exactly one configured pricing strategy is permitted per line");
    }
    const mode = strategy === "BOM_COST_PLUS" ? "BOM_BASED" : "WORK_RATE";
    if (resolved.mode && mode !== resolved.mode) throw new RangeError("Use one quotation mode per calculation");
    resolved.mode = mode;
    const scope = JSON.stringify([project, asset.canonical_id]);
    const signature = charge(scope, line.offer_id);
    if (offerScopes.has(signature)) throw new RangeError("Duplicate charge: same offer on the same physical scope");
    offerScopes.add(signature);
    const binding = { work_id: offer.work_id, offer_id: line.offer_id, formula_id: offer.formula_id, strategy };
    selections.push({ ...binding, variant_id: offer.variant_id, scope_id: scope, line_id: line.id });
    if (mode === "BOM_BASED") {
      if (request.lines.length !== 1) throw new RangeError("Price one complete BOM asset per calculation");
      if ("rate_ref" in offer) throw new RangeError("A BOM offer cannot also contain a finished selling rate");
      inflateBom({ line, offer, asset, binding, scope, resolved, catalogue, index, date });
      continue;
    }
    if ("resource_rate_refs" in offer) throw new RangeError("A work-rate offer cannot also apply a BOM resource strategy");
    const rate = resolveRate(index, offer.rate_ref, { ...binding, variant_id: offer.variant_id, purpose: offer.purpose }, date);
    if (rate && rate.origin !== (strategy === "COMPONENT_RATE" ? "approved_derived" : "client")) {
      throw new RangeError("Rate origin does not match pricing strategy");
    }
    if (rate && strategy === "COMPONENT_RATE" && (!rate.policy_id || !rate.dependencies?.length)) {
      throw new RangeError("Component selling rate requires publication evidence");
    }
    if (!offer.required_components?.length) throw new RangeError("Offer requires declared cost scope");
    for (const component of offer.required_components) resolved.required_charge_components.push({ scope_id: scope, component });
    resolved.lines.push({ id: line.id, scope_id: scope, variant_id: offer.variant_id, formula_id: offer.formula_id,
      inputs: line.inputs ?? {}, rate_ref: useRate(resolved, rate) });
  }
  const profiles = resolved.mode === "BOM_BASED" ? catalogue.profile_catalogue : null;
  const result = priceResolved(resolved, { profile_catalogue: profiles, profit_margin: margin });
  return { ...result, snapshot: structuredClone({ engine_version: "3.0.0", as_of, resolved, profile_catalogue: profiles,
    profit_margin: margin == null ? null : String(margin), selections, frozen_result: result }) };
}

export function replayInternal(snapshot) {
  if (snapshot.engine_version !== "3.0.0") throw new RangeError("Unsupported historical engine version");
  if (!snapshot.frozen_result || typeof snapshot.frozen_result !== "object") throw new RangeError("Historical snapshot has no frozen quotation result");
  return structuredClone(snapshot.frozen_result);
}
