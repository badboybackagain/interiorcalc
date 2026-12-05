import { convert, decimal, tagged, units } from "./measurement.js";

export function packQuantity(net, size) {
  const required = convert(net, size.unit);
  const capacity = decimal(size.value, "pack size", true);
  const packs = required.div(capacity).ceil();
  return { packs: packs.toNumber(), gross: tagged(packs.mul(capacity), size.unit) };
}

export function coveragePurchase(area, areaPerPack, packSize, { pack_unit, waste_fraction }) {
  if (!Object.hasOwn(units, pack_unit)) throw new RangeError("Unknown product unit");
  const netArea = convert(area, "m2");
  const coverage = decimal(convert(areaPerPack, "m2"), "area per pack", true);
  const size = decimal(packSize, "pack size", true);
  const netPacks = netArea.div(coverage);
  const packs = netPacks.mul(decimal(waste_fraction, "waste fraction").plus(1)).ceil();
  return { net: tagged(netPacks.mul(size), pack_unit), gross: tagged(packs.mul(size), pack_unit), packs: packs.toNumber(),
    basis: "area allowance; reconcile with layout if coverage depends on cuts" };
}

export function paintPurchase(area, areaPerPack, packSize, options) {
  const { pack_unit, coats, coverage_coats } = options;
  if (units[pack_unit]?.[0] !== "volume") throw new RangeError("Paint pack contents require a volume unit");
  if ([coats, coverage_coats].some(count => !Number.isInteger(count) || count < 1)) {
    throw new RangeError("Specify positive whole coat counts");
  }
  if (coverage_coats !== 1 && coverage_coats !== coats) throw new RangeError("Multi-coat coverage must match the requested coating specification");
  const numerator = convert(area, "m2").mul(coverage_coats === 1 ? coats : 1);
  return coveragePurchase(tagged(numerator, "m2"), areaPerPack, packSize, options);
}

const metres = (value, field, positive = true) => decimal(convert(value, "m"), field, positive);

export function wallpaperPurchase({ wall_width, wall_height, roll_width, roll_length, repeat, trim, match }) {
  if (!["straight", "random"].includes(match)) throw new RangeError("This match requires a manufacturer-specific strip layout");
  let drop = metres(wall_height, "wall height").plus(metres(trim, "trim", false));
  const pattern = metres(repeat, "repeat", match === "straight");
  if (match === "straight") drop = drop.div(pattern).ceil().mul(pattern);
  const drops = metres(wall_width, "wall width").div(metres(roll_width, "roll width")).ceil();
  const perRoll = metres(roll_length, "roll length").div(drop).floor();
  if (perRoll.isZero()) throw new RangeError("A full drop does not fit on the selected roll");
  return { drops: drops.toNumber(), drop_length_m: drop.toFixed(), rolls: drops.div(perRoll).ceil().toNumber() };
}

export function netRun(segments, deductions) {
  if (!Array.isArray(segments) || !segments.length || !Array.isArray(deductions)) {
    throw new RangeError("Provide measured segments and explicit approved deductions");
  }
  const length = segments.map(item => metres(item, "run segment"))
    .reduce((sum, value) => sum.plus(value));
  const result = deductions.reduce((sum, item) => sum.minus(metres(item, "deduction")), length);
  if (!result.gt(0)) throw new RangeError("Net measured run must be positive");
  return tagged(result, "m");
}
