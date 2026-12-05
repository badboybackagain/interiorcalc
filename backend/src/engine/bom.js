import { Formula, decimal } from "./measurement.js";
import design from "../../research-reference/fixtures/wardrobe-design.json" with { type: "json" };
import compatibility from "../../research-reference/contracts/compatibility-rules.json" with { type: "json" };
import profiles from "../../research-reference/contracts/construction-profiles.json" with { type: "json" };

const sum = ns => ns.reduce((total, value) => total + value, 0);

function number(value, name, positive = false) {
  if (!Number.isFinite(value) || value < 0 || (positive && value === 0)) throw new RangeError("Invalid " + name);
  return value;
}

function integer(value, name, minimum = 0) {
  if (!Number.isInteger(value) || value < minimum) throw new RangeError("Invalid " + name);
  return value;
}

export function wardrobe(x) {
  const [width, height, depth, carcass, back, shutter, partition] = [
    "width_mm", "height_mm", "box_depth_mm", "carcass_mm", "back_mm", "shutter_mm", "partition_mm",
  ].map(field => number(x[field], field, true));
  const doors = integer(x.doors, "doors", 1);
  const [sideReveal, endReveal, meetingGap] = ["side_reveal_mm", "end_reveal_mm", "meeting_gap_mm"]
    .map(field => number(x[field], field));
  const innerWidth = width - 2 * carcass;
  const innerHeight = height - 2 * carcass;
  if (Math.min(innerWidth, innerHeight) <= 0) throw new RangeError("No positive carcass cavity");
  const bays = x.bay_widths_mm.map(value => number(value, "bay width", true));
  const dividers = bays.length - 1;
  if (!bays.length || Math.abs(sum(bays) + dividers * partition - innerWidth) > 1e-6) {
    throw new RangeError("Bay widths plus partition thicknesses must equal the clear width");
  }
  const partitionDepth = dividers ? number(x.partition_depth_mm, "partition depth", true) : 0;
  if (partitionDepth > depth) throw new RangeError("Partition depth exceeds box depth");
  const leafHeight = height - 2 * endReveal;
  const leafWidth = (width - 2 * sideReveal - (doors - 1) * meetingGap) / doors;
  if (Math.min(leafHeight, leafWidth) <= 0) throw new RangeError("Shutter dimensions must be positive");

  const hinges = x.hinges_per_leaf;
  if (hinges != null && (!Array.isArray(hinges) || hinges.length !== doors ||
      hinges.some(value => !Number.isInteger(value) || value < 1))) {
    throw new RangeError("Specify one positive integer hinge count per leaf");
  }
  const pulls = x.handles_per_leaf == null ? null : doors * integer(x.handles_per_leaf, "handles per leaf");
  const bom = {};
  const add = (id, qty, unit, note) => { bom[id] = note ? { qty, unit, note } : { qty, unit }; };
  const panel = (id, qty, h, w, thickness, material, note) => {
    add(id, qty, "each", note);
    Object.assign(bom[id], { dimensions_mm: [h, w], thickness_mm: thickness, material_id: material,
      net_area_m2: qty * h * w / 1_000_000 });
  };

  panel("side", 2, height, depth, carcass, "plywood.carcass");
  panel("top_bottom", 2, innerWidth, depth, carcass, "plywood.carcass");
  panel("back", 1, width, height, back, "plywood.back");
  if (dividers) panel("partition", dividers, innerHeight, partitionDepth, partition, "plywood.partition");
  else add("partition", 0, "each");
  x.shelves.forEach((shelf, index) => {
    const bay = integer(shelf.bay, "shelf bay index");
    if (bay >= bays.length) throw new RangeError("Shelf references a missing bay");
    const count = integer(shelf.qty, "shelf count", 1);
    const shelfDepth = number(shelf.depth_mm, "shelf depth", true);
    const shelfWidth = bays[bay] - number(shelf.total_clearance_mm, "shelf clearance");
    if (shelfWidth <= 0 || shelfDepth > depth) throw new RangeError("Shelf does not fit the carcass");
    if (dividers && shelfDepth > partitionDepth) throw new RangeError("Shelf depth exceeds supporting partition depth");
    panel("shelf_" + (index + 1), count, shelfWidth, shelfDepth, carcass, "plywood.carcass");
  });
  panel("shutter", doors, leafHeight, leafWidth, shutter, "plywood.shutter",
    "Finished target dimensions. Approve substrate cuts after edge-band and fabrication allowance.");
  const face = doors * leafHeight * leafWidth / 1_000_000;
  add("decorative_hpl", face, "m2", "Net geometry, one face per leaf");
  add("balancing_hpl", face, "m2", "Net geometry, one reverse face per leaf");
  add("shutter_edge", doors * 2 * (leafHeight + leafWidth) / 1000, "m", "Net perimeter");
  const hingeTotal = hinges == null ? null : sum(hinges);
  add("hinge", hingeTotal, "each", "Input supplied for arithmetic; verify exact hinge against finished door");
  add("plate", hingeTotal, "each", "For hinge family requiring separate plates");
  add("handle", pulls, "each");

  const accessories = new Set();
  for (const row of design.bom_template) {
    if (row.status === "designer_input_required") add(row.id, null, row.unit, row.pending);
    if (row.status === "selectable") accessories.add(row.id);
  }
  const chosen = x.optional_accessories ?? {};
  if (Object.keys(chosen).some(key => !accessories.has(key))) throw new RangeError("Unknown optional accessory");
  for (const key of [...accessories].sort()) {
    add(key, integer(chosen[key] ?? 0, "accessory quantity"), "each",
      "Selected allowance count; confirm fitting dimensions and component recipe");
  }

  const area = {};
  for (const line of Object.values(bom)) {
    if (line.material_id) {
      const group = line.material_id + "@" + line.thickness_mm + "mm";
      area[group] = (area[group] ?? 0) + line.net_area_m2;
    }
  }
  const labour = (x.approved_labour ?? []).map(stage => ({
    operation: stage.operation,
    person_hours: number(stage.qty, "operation quantity") * number(stage.hours_per_unit, "person-hours per operation unit"),
  }));
  if ("approved_labour" in x) {
    add("labour", sum(labour.map(stage => stage.person_hours)), "person-hour", "Calculated from supplied shop and installation norms");
  }

  const stock = {};
  if ("approved_stock_plan" in x) {
    const plan = x.approved_stock_plan;
    const roles = Object.keys(area);
    if (Object.keys(plan).length !== roles.length || roles.some(role => !Object.hasOwn(plan, role))) {
      throw new RangeError("Cover every net plywood stock role in the approved plan");
    }
    for (const [role, sheet] of Object.entries(plan)) {
      const sheets = integer(sheet.sheets, "sheet count", 1);
      const length = number(sheet.length_mm, "sheet length", true);
      const width = number(sheet.width_mm, "sheet width", true);
      const reusable = number(sheet.reusable_offcut_m2, "reusable offcut area");
      const purchased = sheets * length * width / 1_000_000;
      const remainder = purchased - area[role];
      if (remainder - reusable < -1e-9) throw new RangeError("Sheet area does not cover parts plus reusable offcuts: " + role);
      stock[role] = { sheets, purchased_m2: purchased, unallocated_m2: Math.max(0, remainder),
        reusable_offcut_m2: reusable, wastage_m2: Math.max(0, remainder - reusable) };
    }
    add("plywood_order", sum(Object.values(stock).map(item => item.sheets)), "sheet", "From the supplied shop nesting plan");
    add("wastage", sum(Object.values(stock).map(item => item.wastage_m2)), "m2",
      "Plywood area outside net parts and credited reusable offcuts");
  }
  const front = width * height / 1_000_000;
  return { front_m2: front, front_ft2: front / 0.09290304, box_plus_back_depth_mm: depth + back,
    board_net_m2_by_role: area, stock_plan_by_role: stock, labour_operations: labour, bom };
}

export function checkCompatibility(ruleId, inputs) {
  const rule = compatibility.typed_checks.find(item => item.id === ruleId);
  if (!rule) throw new RangeError("Unknown compatibility rule " + ruleId);
  for (const guard of rule.constraints) {
    const value = inputs[guard.field];
    if ("equals" in guard && value !== guard.equals) {
      throw new RangeError(guard.field + " must equal " + guard.equals + " for this hardware SKU");
    }
    if ("min" in guard || "max" in guard) {
      const numeric = decimal(value, guard.field, true);
      if (("min" in guard && numeric.lt(guard.min)) || ("max" in guard && numeric.gt(guard.max))) {
        throw new RangeError(guard.field + " falls outside documented limits for this hardware SKU");
      }
    }
  }
  return { compatible: true };
}

export function resolveProfile(workId, profileId, { catalogue = profiles } = {}) {
  const id = profileId ?? catalogue.approved_defaults[workId];
  const profile = catalogue.profiles.find(item => item.id === id && item.work_id === workId);
  if (!profile) throw new RangeError("No matching construction profile for " + workId);
  return profile;
}

export function buildBom(profile, inputs, { research_preview = false } = {}) {
  if (profile.formula_id !== Formula.HINGED) throw new RangeError("Construction profile has no executable BOM formula");
  const approval = profile.approval;
  if (!research_preview && (approval?.status !== "designer_approved" || !approval.reviewed_by || !approval.review_date)) {
    throw new RangeError("Construction profile requires designer approval");
  }
  const required = ["width_mm", "height_mm", "box_depth_mm", "carcass_mm", "back_mm", "shutter_mm", "partition_mm",
    "bay_widths_mm", "shelves", "doors", "side_reveal_mm", "end_reveal_mm", "meeting_gap_mm"];
  const missing = required.filter(key => inputs[key] == null);
  if (missing.length) throw new RangeError("Missing fabrication inputs: " + missing.sort().join(", "));
  for (const rule of profile.compatibility_checks ?? []) checkCompatibility(rule, inputs.compatibility_inputs?.[rule] ?? {});
  try {
    return wardrobe(inputs);
  } catch (error) {
    if (error instanceof TypeError) throw new RangeError("Missing fabrication data or invalid fabrication structure");
    throw error;
  }
}

export function procurementQuantity(line, result, purpose) {
  const { kind, key, gross_quantity: gross } = line.quantity_source ?? {};
  if (kind === "gross_stock") {
    if (purpose && purpose !== "material_purchase") throw new RangeError("Gross stock requires a material purchase rate");
    if (!Object.hasOwn(result.board_net_m2_by_role, key)) throw new RangeError("Unknown plywood stock role " + key);
    const purchase = result.stock_plan_by_role[key];
    return purchase ? { value: purchase.sheets, unit: "sheet" } : null;
  }
  if (!Object.hasOwn(result.bom, key)) throw new RangeError("Unknown BOM line " + key);
  const row = result.bom[key];
  if (kind === "approved_gross") {
    if (gross == null || row.qty == null) return null;
    if (purpose && purpose !== "material_purchase") throw new RangeError("Gross quantity basis requires a material purchase rate");
    return gross;
  }
  if (kind === "bom_line") {
    if (purpose === "material_purchase") throw new RangeError("Material purchases require gross quantity evidence");
    return row.qty == null ? null : { value: row.qty, unit: row.unit };
  }
  throw new RangeError("BOM lines require an explicit stock or resource quantity source");
}
