import { D, convert, decimal, money, units } from "./measurement.js";

export function isoDate(value, label) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000-")) {
    throw new RangeError(`Invalid ${label}: expected YYYY-MM-DD`);
  }
  const date = new Date(value + "T00:00:00Z");
  if (!Number.isFinite(+date) || date.toISOString().slice(0, 10) !== value) {
    throw new RangeError(`Invalid ${label}: expected YYYY-MM-DD`);
  }
  return value;
}

export function validApproval(approval, on) {
  if (approval?.status !== "approved" || !approval.reviewed_by || !approval.evidence) {
    throw new RangeError("Recorded rate approval is required");
  }
  if (isoDate(approval.date, "approval date") > on) throw new RangeError("Rate approval is later than the priced date");
}

export function eligibleRate(rate, on, allowDemo = false) {
  if (!["client", "approved_derived"].includes(rate.origin) && !(allowDemo && rate.origin === "demo")) {
    throw new RangeError("Rate is outside the approved rate book");
  }
  if (rate.active !== true) throw new RangeError("Rate is inactive");
  validApproval(rate.approval, on);
  const start = isoDate(rate.effective_from, "effective_from");
  const end = rate.effective_to == null ? null : isoDate(rate.effective_to, "effective_to");
  if (end && start >= end) throw new RangeError("Invalid effective date range");
  if (on < start || (end && on >= end)) throw new RangeError("Rate is outside its effective period");
  if (rate.amount != null) decimal(rate.amount, "rate");
  return rate;
}

export const revisionKey = ref => JSON.stringify([ref.id, ref.revision]);

export function rateIndex(records) {
  const result = new Map();
  for (const record of records) {
    if (!record.id || !Number.isInteger(record.revision) || record.revision < 1) {
      throw new RangeError("Rate requires an ID and positive integer revision");
    }
    const key = revisionKey(record);
    if (result.has(key)) throw new RangeError("Duplicate rate revision");
    result.set(key, record);
  }
  return result;
}

export function deriveWorkRate(recipe, rates, asOf, { allowDemo = false } = {}) {
  const on = isoDate(asOf, "calculation date");
  const index = rateIndex(rates);
  if (!recipe.terms?.length || !Object.hasOwn(units, recipe.unit)) {
    throw new RangeError("A work-rate recipe requires terms and a valid selling unit");
  }
  if (!recipe.includes?.length || new Set(recipe.includes).size !== recipe.includes.length) {
    throw new RangeError("A work-rate recipe requires explicit charge inclusions");
  }
  let total = new D(0);
  const dependencies = [];
  const costLines = [];
  const used = new Set();
  const allowed = ["material_purchase", "material_work_contribution", "labour", "installation", "accessory", "configured_cost"];
  for (const term of recipe.terms) {
    const resource = term.resource_id;
    if (!resource || used.has(resource)) throw new RangeError("Duplicate cost role in component recipe");
    used.add(resource);
    const rate = index.get(revisionKey(term.rate_ref));
    if (!rate || rate.resource_id !== resource || rate.purpose !== term.purpose || !allowed.includes(rate.purpose)) {
      throw new RangeError("Missing or mismatched source cost for " + resource);
    }
    eligibleRate(rate, on, allowDemo);
    if (rate.purpose === "material_work_contribution" &&
        ["work_id", "offer_id", "variant_id", "formula_id"].some(field => rate[field] !== recipe[field])) {
      throw new RangeError("Material work contribution is outside the selected offer and formula");
    }
    if (rate.currency !== recipe.currency || rate.tax_basis !== "exclusive") {
      throw new RangeError("Component rates must be tax-exclusive and in the selling currency");
    }
    const amount = convert(term.quantity_per_work_unit, rate.unit).mul(decimal(rate.amount, "component price"));
    total = total.plus(amount);
    dependencies.push({ id: rate.id, revision: rate.revision, amount: String(rate.amount), unit: rate.unit, resource_id: resource });
    costLines.push({ resource_id: resource, extended_cost: amount.toFixed() });
  }
  const cost = total;
  if (recipe.markup_fraction != null && recipe.profit_margin != null) {
    throw new RangeError("Markup and margin cannot both be applied to a rate");
  }
  if (recipe.markup_fraction != null) total = total.mul(decimal(recipe.markup_fraction, "markup").plus(1));
  if (recipe.profit_margin != null) {
    const margin = decimal(recipe.profit_margin, "margin");
    if (margin.gte(1)) throw new RangeError("Profit margin must be below one");
    total = total.div(new D(1).minus(margin));
  }
  const rate = Object.fromEntries(["work_id", "offer_id", "variant_id", "formula_id", "unit", "currency", "includes"]
    .map(field => [field, structuredClone(recipe[field])]));
  if (!total.eq(cost)) {
    if (rate.includes.includes("markup")) throw new RangeError("Markup or margin is already included in component costs");
    rate.includes.push("markup");
  }
  Object.assign(rate, { id: recipe.id, amount: money(total), tax_basis: "exclusive", strategy: "COMPONENT_RATE",
    purpose: "finished_work", active: false, origin: "component_draft", dependencies });
  return { status: "draft", priced_on: asOf, rate, recipe: structuredClone(recipe),
    unrounded_cost_per_work_unit: cost.toFixed(), cost_lines: costLines };
}

export function staleDependencies(draft, active) {
  return draft.rate.dependencies.some(ref => !Object.hasOwn(active, ref.id) || active[ref.id] !== ref.revision);
}

export function publishWorkRate(draft, {
  revision, policy, approval, active_revisions, effective_from, existing_revisions = [], published_on,
}) {
  if (draft.status !== "draft" || !policy?.id || !policy.authorized_reviewers?.length) {
    throw new RangeError("An explicit publication policy is required");
  }
  if (staleDependencies(draft, active_revisions)) throw new RangeError("Component draft is stale");
  const date = isoDate(published_on ?? draft.priced_on, "publication date");
  validApproval(approval, date);
  if (!policy.authorized_reviewers.includes(approval.reviewed_by)) throw new RangeError("Reviewer is outside the publication policy");
  if (isoDate(effective_from, "effective_from") < date) throw new RangeError("Publication cannot make a new rate effective retroactively");
  if (!Number.isInteger(revision) || revision <= Math.max(0, ...existing_revisions)) {
    throw new RangeError("Supply a new increasing immutable rate revision");
  }
  return { ...structuredClone(draft.rate), revision, active: true, origin: "approved_derived",
    effective_from, effective_to: null, approval: structuredClone(approval), policy_id: policy.id, published_on: date };
}
