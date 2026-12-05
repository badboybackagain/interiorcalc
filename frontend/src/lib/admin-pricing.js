const bindingFields = {
  selling: ["offerId"],
  "material-purchase": ["variantId"],
  "component-cost": ["resourceId", "purpose"],
};

export function buildRateBinding(kind, fields) {
  return Object.fromEntries([
    ["kind", kind],
    ...["id", ...bindingFields[kind]].map(key => [key, fields[key].trim()]),
  ]);
}

export function revisionState(record, today) {
  if (record.status === "DRAFT") return "Draft";
  if (record.status === "RETIRED") return "Retired";
  if (!record.active || (record.effectiveTo && record.effectiveTo <= today)) return "Historical";
  return record.effectiveFrom > today ? "Scheduled" : "Current";
}

export function recipePayload(form, terms) {
  const { id, offerId, unit, adjustment, adjustmentValue } = form;
  const fields = { id: id.trim(), offerId: offerId.trim(), unit, terms };
  if (adjustment === "markup") fields.markup_fraction = adjustmentValue;
  if (adjustment === "margin") fields.profit_margin = adjustmentValue;
  return fields;
}
