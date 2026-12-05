import Decimal from "decimal.js";

export const D = Decimal.clone({ precision: 28, rounding: Decimal.ROUND_HALF_UP });
export const money = (value, places = 2) => new D(value).toFixed(places);
export const Formula = {
  FRONT: "work.front_area.v1", SURFACE: "work.surface_area.v1",
  LENGTH: "work.running_length.v1", UNIT: "work.per_unit.v1",
  FIXED: "work.fixed_price.v1", WALL: "work.net_wall_area.v1",
  HINGED: "bom.hinged_wardrobe.v1", LIFT: "hardware.blum_hk_top.power_factor.v1",
};

export const units = Object.freeze({
  mm: ["length", "0.001"], cm: ["length", "0.01"], m: ["length", "1"], in: ["length", "0.0254"],
  ft: ["length", "0.3048"], rft: ["length", "0.3048"], rm: ["length", "1"],
  mm2: ["area", "0.000001"], m2: ["area", "1"], ft2: ["area", "0.09290304"],
  each: ["piece", "1"], package: ["package", "1"], sheet: ["sheet", "1"], roll: ["roll", "1"],
  bag: ["bag", "1"], carton: ["carton", "1"], kg: ["mass", "1"], l: ["volume", "1"],
  us_gal: ["volume", "3.785411784"], "person-hour": ["labour_time", "1"], "person-day": ["labour_day", "1"],
});

export class MissingInput extends Error {}

export function decimal(value, name, positive = false) {
  if (typeof value !== "number" && typeof value !== "string" && !Decimal.isDecimal(value)) {
    throw new RangeError(`${name} must be numeric`);
  }
  let result;
  try {
    result = new D(value);
  } catch {
    throw new RangeError(`${name} must be numeric`);
  }
  if (!result.isFinite() || result.lt(0) || (positive && result.isZero())) {
    throw new RangeError(`${name} must be finite and ${positive ? "positive" : "nonnegative"}`);
  }
  return result;
}

export function convert(quantity, target) {
  if (!Object.hasOwn(units, quantity?.unit ?? "") || !Object.hasOwn(units, target)) {
    throw new RangeError("Unknown or missing measurement unit");
  }
  const [dimension, factor] = units[quantity.unit];
  const [targetDimension, divisor] = units[target];
  if (dimension !== targetDimension) throw new RangeError(`Incompatible units: ${quantity.unit} and ${target}`);
  return decimal(quantity.value, "quantity").mul(factor).div(divisor);
}

export function tagged(n, unit) {
  return { value: n.toFixed(), unit };
}

function measured(inputs, field, unit) {
  if (inputs[field] == null) throw new MissingInput(`${field} requires a value and unit`);
  const value = decimal(inputs[field].value, field, true);
  return convert({ ...inputs[field], value }, unit);
}

function openingArea(openings, wallWidth, wallHeight) {
  if (!Array.isArray(openings)) throw new MissingInput("Provide openings explicitly, possibly as an empty list");
  const occupied = [];
  let area = new D(0);
  for (const opening of openings) {
    const width = measured(opening, "width", "m");
    const height = measured(opening, "height", "m");
    const positioned = openings.length > 1 || "x" in opening || "y" in opening;
    if (positioned && (opening.x == null || opening.y == null)) {
      throw new RangeError("Provide x and y positions for all openings when testing overlap");
    }
    const x = positioned ? convert(opening.x, "m") : new D(0);
    const y = positioned ? convert(opening.y, "m") : new D(0);
    const right = x.plus(width);
    const top = y.plus(height);
    if (right.gt(wallWidth) || top.gt(wallHeight)) throw new RangeError("Opening extends outside the wall bounds");
    if (occupied.some(rect => x.lt(rect.right) && rect.x.lt(right) && y.lt(rect.top) && rect.y.lt(top))) {
      throw new RangeError("Rectangular openings overlap");
    }
    occupied.push({ x, y, right, top });
    area = area.plus(width.mul(height));
  }
  return area;
}

export const measurementFields = Object.freeze({
  [Formula.FRONT]: ["width", "height", "quantity"],
  [Formula.SURFACE]: ["width", "height", "area", "quantity"],
  [Formula.LENGTH]: ["length", "quantity"],
  [Formula.UNIT]: ["quantity"],
  [Formula.FIXED]: ["quantity"],
  [Formula.WALL]: ["width", "height", "openings", "quantity"],
});

export function measure(formula, inputs) {
  if (inputs.quantity == null) throw new MissingInput("quantity is required");
  const count = decimal(inputs.quantity, "quantity", true);
  if (!count.isInteger()) throw new RangeError("quantity must be a whole number of identical units");
  if (formula === Formula.UNIT) return tagged(count, "each");
  if (formula === Formula.FIXED) return tagged(count, "package");
  if (formula === Formula.LENGTH) return tagged(measured(inputs, "length", "m").mul(count), "m");
  if (![Formula.FRONT, Formula.SURFACE, Formula.WALL].includes(formula)) {
    throw new RangeError(`No executable work formula ${formula}`);
  }
  if (formula === Formula.SURFACE && inputs.area != null) {
    if (inputs.width != null || inputs.height != null) throw new RangeError("Select one surface measurement method");
    return tagged(measured(inputs, "area", "m2").mul(count), "m2");
  }
  const width = measured(inputs, "width", "m");
  const height = measured(inputs, "height", "m");
  let area = width.mul(height);
  if (formula === Formula.WALL) {
    area = area.minus(openingArea(inputs.openings, width, height));
    if (area.lte(0)) throw new RangeError("Net wall area must be positive");
  }
  return tagged(area.mul(count), "m2");
}

export function rectangularNetArea(parts) {
  if (!Array.isArray(parts) || parts.length === 0) throw new RangeError("Provide approved rectangular part dimensions");
  return tagged(parts.reduce((sum, item) => sum.plus(measure(Formula.SURFACE, item).value), new D(0)), "m2");
}

export function liftPowerFactor(inputs) {
  const height = decimal(inputs.cabinet_height_mm, "cabinet height", true);
  const front = decimal(inputs.front_weight_without_handle_kg, "front weight", true);
  return height.mul(front.plus(decimal(inputs.handle_weight_kg, "handle weight").mul(2))).toFixed();
}

