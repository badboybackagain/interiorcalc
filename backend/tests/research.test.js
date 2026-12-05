import { describe, expect, test } from "vitest";
import baseline from "../research-reference/fixtures/validation-cases.json" with { type: "json" };
import catalogue from "../research-reference/fixtures/catalogue-integration-results.json" with { type: "json" };
import wardrobeCases from "../research-reference/fixtures/wardrobe-cases.json" with { type: "json" };
import calls from "../research-reference/fixtures/executable-cases.json" with { type: "json" };
import { D, convert, liftPowerFactor, measure, rectangularNetArea } from "../src/engine/measurement.js";
import { buildBom, checkCompatibility, resolveProfile, wardrobe } from "../src/engine/bom.js";
import { priceResolved, quoteInternal, replayInternal } from "../src/engine/internal-quote.js";
import { deriveWorkRate, publishWorkRate, staleDependencies } from "../src/engine/publication.js";
import { coveragePurchase, netRun, packQuantity, paintPurchase, wallpaperPurchase } from "../src/engine/trades.js";
import { validateImport } from "../src/engine/import.js";

const invoke = {
  estimate: ([request], options) => quoteInternal(request, options),
  _estimate_resolved: ([request], options) => priceResolved(request, options),
  measure: args => measure(...args),
  quantity_in: args => convert(...args).toFixed(),
  rectangular_net_area: args => rectangularNetArea(...args),
  lift_power_factor: args => liftPowerFactor(...args),
  resolve_profile: (args, options) => resolveProfile(...args, { catalogue: options.catalogue ?? undefined }),
  build_bom: (args, options) => buildBom(...args, options),
  check_compatibility: args => checkCompatibility(...args),
  replay: args => replayInternal(...args),
  derive_work_rate: args => deriveWorkRate(...args),
  publish_work_rate: (args, options) => publishWorkRate(...args, options),
  stale_dependencies: args => staleDependencies(...args),
  pack_quantity: args => packQuantity(...args),
  validate_import: args => validateImport(...args),
  coverage_purchase: (args, options) => coveragePurchase(...args, options),
  paint_purchase: (args, options) => paintPurchase(...args, options),
  wallpaper_purchase: (_args, options) => wallpaperPurchase(options),
  net_run: args => netRun(...args),
};

const run = entry => invoke[entry.call](structuredClone(entry.args), structuredClone(entry.options));
const byId = new Map(wardrobeCases.map(item => [item.id, item]));
function compare(actual, expected) {
  if (Array.isArray(expected)) {
    expect(actual).toHaveLength(expected.length);
    expected.forEach((value, index) => compare(actual[index], value));
  } else if (expected && typeof expected === "object") {
    for (const [key, value] of Object.entries(expected)) compare(actual[key], value);
  } else if (typeof expected === "number") {
    expect(Math.abs(actual - expected)).toBeLessThanOrEqual(Math.max(1e-10, Math.abs(expected) * 1e-10));
  } else expect(actual).toEqual(expected);
}

const operations = {
  wardrobe,
  cpwd_shutter(x) {
    const area = x.width_m * x.height_m;
    return { net_m2: area, board_m2: area * 1.05, edge_m: 2 * (x.width_m + x.height_m),
      carpenter_days: area * (0.4 / 2.2), beldar_days: area * (0.4 / 2.2) };
  },
  enteriors_quote(x) {
    const area = new D(x.width_ft).mul(x.height_ft);
    const subtotal = area.mul(x.rate_inr_per_ft2).plus(x.fittings_inr);
    const tax = subtotal.mul(x.gst_fraction);
    return { area_ft2: area.toNumber(), subtotal_inr: subtotal.toNumber(), gst_inr: tax.toNumber(),
      total_inr: subtotal.plus(tax).toNumber() };
  },
};

describe("Phase 1 research", () => {
  for (const item of wardrobeCases) test(item.id, () => {
    const inputs = item.base ? { ...byId.get(item.base).inputs, ...item.override } : item.inputs;
    const calculate = () => operations[item.operation ?? "wardrobe"](inputs);
    if (item.error) expect(calculate).toThrow(item.error);
    else compare(calculate(), item.expected);
  });
});

describe("Phase 2 research", () => {
  for (const item of baseline.phase2_cases) test(item.id, () => {
    const calculate = () => run(calls.phase2[item.id][0]);
    if (item.expected?.error) expect(calculate).toThrow(item.expected.error);
    else compare(calculate(), item.expected);
  });
});

const projectors = {
  approved_quote: result => result.total,
  active_new_revision: result => result.total,
  canonical_work_must_exist: result => result.total,
  incomplete_required_offer_scope: result => result.total,
  recalculate_work_rate: result => result.rate.amount,
  approved_new_revision: result => result.active,
  published_component_offer: result => result.total,
  bom_markup: result => result.total,
  bom_profit_margin: result => result.total,
  bom_missing_approved_cost_keeps_total_unknown: result => result.total,
  whole_pack_conversion: result => result.packs,
  pack_converts_millimetres: result => result.gross,
  material_import_fixture: result => result.length,
  paint_two_coat_coverage_whole_system: result => result.net,
  paint_system_validates_coat_basis: result => result.net,
  ceiling_paint_per_coat: result => result.packs,
  tile_carton_explicit_waste: result => result.packs,
  gypsum_board_area_allowance: result => result.packs,
};
const chained = {
  component_draft_rate() {
    const original = calls.phase3.material_update_marks_dependent_draft[0].args[0];
    const revised = calls.phase3.recalculate_work_rate[0].args[1][0];
    const ref = original.rate.dependencies[0];
    const draft = deriveWorkRate(original.recipe, [{ ...revised, revision: ref.revision, amount: ref.amount }], original.priced_on);
    return [draft.rate.amount, draft.status];
  },
  historical_replay_after_activation_change() {
    const original = run(calls.phase3.approved_quote[0]);
    run(calls.phase3.active_new_revision[0]);
    return replayInternal(original.snapshot).total;
  },
  electrical_point_count_and_pack() {
    const [measureCall, packCall] = calls.phase3.electrical_point_count_and_pack;
    return packQuantity(run(measureCall), packCall.args[1]).packs;
  },
};

describe("Phase 3 research", () => {
  for (const item of baseline.phase3_cases) test(item.id, () => {
    const calculate = () => {
      if (chained[item.id]) return chained[item.id]();
      const value = run(calls.phase3[item.id][0]);
      return projectors[item.id] ? projectors[item.id](value) : value;
    };
    if (item.expected?.error_contains) expect(calculate).toThrow(item.expected.error_contains);
    else compare(calculate(), item.expected);
  });
});

describe("Archived catalogue replay", () => {
  for (const row of catalogue.cases) test(row.source_row_id, () => {
    const ref = { id: row.source_row_id, revision: 1 };
    const rate = { ...ref, purpose: row.rate_unit === "package" ? "service" : "finished_work",
      amount: row.reference_rate, unit: row.rate_unit, variant_id: row.source_row_id, formula_id: row.formula_id,
      tax_basis: "exclusive", currency: "INR", includes: ["archived_line"] };
    const quote = priceResolved({ mode: "WORK_RATE", currency: "INR", rates: [rate],
      adjustments: { overhead_fraction: 0, markup_fraction: 0, discount_fraction: 0, tax_fraction: 0 },
      lines: [{ id: ref.id, variant_id: ref.id, scope_id: ref.id, rate_ref: ref,
        formula_id: row.formula_id, inputs: row.measurement_inputs }],
    }, { line_quantum: "1" });
    expect(quote.lines[0].quantity).toEqual(row.calculated_quantity);
    expect(quote.lines[0].amount).toBe(row.expected_amount);
  });
});
