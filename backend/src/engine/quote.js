import { D, MissingInput, convert, decimal, measure, measurementFields, money, tagged } from "./measurement.js";

const strategies = new Set(["APPROVED_WORK_RATE", "COMPONENT_RATE"]);
const purposes = new Set(["FINISHED_WORK", "ACCESSORY", "INSTALLATION", "SERVICE"]);

export function approved(rate, { date, allowDemo }) {
  return (rate.origin === "CLIENT" || (rate.origin === "DEMO" && allowDemo)) &&
    rate.active === true && rate.status === "PUBLISHED" && rate.approvedBy && rate.approvalEvidence &&
    rate.approvedOn && rate.approvedOn <= date && rate.effectiveFrom <= date &&
    (rate.effectiveTo == null || date < rate.effectiveTo);
}

export function allowedOffer(offer, allowDemo) {
  return offer.active && strategies.has(offer.strategy) && purposes.has(offer.purpose) &&
    (offer.origin == null || offer.origin === "CLIENT" || (allowDemo && offer.origin === "DEMO"));
}

function sellingRate(offer, rates, currency, options) {
  const matches = rates.filter(rate => rate.offerId === offer.id && approved(rate, options));
  if (matches.length > 1) throw new RangeError("Overlapping effective selling rates");
  const rate = matches[0];
  if (!rate || rate.currency !== currency || rate.taxBasis !== "exclusive" ||
      rate.purpose !== offer.purpose || rate.strategy !== offer.strategy) return null;
  if (offer.strategy === "COMPONENT_RATE" && !rate.dependencyCount) return null;
  if (!rate.includes?.length || rate.includes.some(component => component !== "markup" && !offer.includes.includes(component)) ||
      new Set(rate.includes).size !== rate.includes.length) return null;
  return rate;
}

export function calculateQuote(lines, data, options) {
  if (!lines.length) throw new RangeError("An empty quotation cannot be priced");
  const assets = new Map(data.assets.map(asset => [asset.id, asset]));
  const offers = new Map(data.offers.map(offer => [offer.id, offer]));
  const rooms = new Map(data.rooms.map(room => [room.id, { id: room.id, name: room.name, subtotal: new D(0), complete: true }]));
  const scopes = new Map();
  const lineIds = new Set();
  const snapshotLines = [];
  const missing = [];
  const resultLines = [];

  for (const line of lines) {
    if (lineIds.has(line.id)) throw new RangeError("Duplicate quotation line ID");
    lineIds.add(line.id);
    const asset = assets.get(line.assetId);
    const offer = offers.get(line.offerId);
    const room = rooms.get(asset?.roomId);
    if (!offer || !allowedOffer(offer, options.allowDemo) || !room || !asset.offers.includes(offer.id)) {
      throw new RangeError("Selection is outside the authorized physical scope");
    }
    const fields = measurementFields[offer.formula];
    if (!fields || Object.keys(line.inputs).some(field => !fields.includes(field))) {
      throw new RangeError("Measurement inputs do not match the selected formula");
    }
    const scopeKey = JSON.stringify([asset.roomId, asset.canonicalId]);
    const scope = scopes.get(scopeKey) ?? { offers: new Set(), included: new Set(), charged: new Set(), required: new Map() };
    if (scope.offers.has(offer.id)) throw new RangeError("Duplicate charge for the same offer and physical scope");
    scope.offers.add(offer.id);
    scopes.set(scopeKey, scope);
    for (const item of offer.includes) {
      if (scope.included.has(item)) throw new RangeError("Duplicate included charge on the same physical scope");
      scope.included.add(item);
    }
    for (const item of offer.required) scope.required.set(item, { room, lineId: line.id });

    let quantity = null;
    try {
      quantity = measure(offer.formula, line.inputs);
    } catch (error) {
      if (!(error instanceof MissingInput)) throw error;
      missing.push({ lineId: line.id, reason: "missing_measurement", detail: error.message });
    }
    const rate = sellingRate(offer, data.rates, data.currency, options);
    if (!rate) missing.push({ lineId: line.id, reason: "missing_selling_rate" });
    const chargedQuantity = rate && quantity ? convert(quantity, rate.unit) : null;
    const amount = chargedQuantity == null ? null : money(chargedQuantity.mul(decimal(rate.amount, "selling rate")));
    if (amount != null) {
      room.subtotal = room.subtotal.plus(amount);
      for (const item of rate.includes) scope.charged.add(item);
    } else room.complete = false;

    const lineResult = {
      id: line.id, assetId: asset.id, roomId: room.id, offerId: offer.id, workId: offer.workCode,
      name: offer.name, material: offer.material ?? null, finish: offer.finish ?? null, formula: offer.formula,
      inputs: line.inputs, quantity: chargedQuantity == null ? quantity : tagged(chargedQuantity, rate.unit),
      rate: rate ? money(rate.amount, Math.max(2, new D(rate.amount).decimalPlaces())) : null,
      rateUnit: rate?.unit ?? null, amount, demo: rate?.origin === "DEMO", includedServices: rate ? (offer.publicInclusions ?? []) : [],
    };
    resultLines.push(lineResult);
    snapshotLines.push({ ...lineResult, rateRevisionId: rate?.id ?? null, strategy: offer.strategy,
      variantCode: offer.variantCode, canonicalAssetId: asset.canonicalId });
  }

  for (const scope of scopes.values()) {
    for (const [component, { room, lineId }] of scope.required) {
      if (scope.charged.has(component)) continue;
      room.complete = false;
      if (!missing.some(item => item.lineId === lineId && item.reason === "missing_required_price")) {
        missing.push({ lineId, reason: "missing_required_price" });
      }
    }
  }
  const known = [...rooms.values()].reduce((sum, room) => sum.plus(room.subtotal), new D(0));
  const complete = missing.length === 0;
  const discountFraction = decimal(data.discount ?? 0, "discount fraction");
  if (discountFraction.gt(1)) throw new RangeError("Discount fraction cannot exceed one");
  const discount = complete ? money(known.mul(discountFraction)) : null;
  const tax = complete ? money(known.minus(discount).mul(decimal(data.tax ?? 0, "tax fraction"))) : null;
  const result = {
    status: complete ? "calculated" : "incomplete", propertyTypeId: data.propertyTypeId, currency: data.currency,
    demo: data.demo === true || resultLines.some(line => line.demo), rooms: [...rooms.values()].map(room => ({
      id: room.id, name: room.name, knownSubtotal: money(room.subtotal), subtotal: room.complete ? money(room.subtotal) : null,
    })),
    lines: resultLines, missing, knownSubtotal: money(known), discount, tax,
    total: complete ? money(known.minus(discount).plus(tax)) : null,
  };
  return { result, snapshot: structuredClone({
    engineVersion: "4.0.0", date: options.date, result, lines: snapshotLines,
    commercial: { discount: discountFraction.toFixed(), tax: String(data.tax ?? 0) },
  }) };
}

export const estimate = (lines, data, options) => calculateQuote(lines, data, options).result;


