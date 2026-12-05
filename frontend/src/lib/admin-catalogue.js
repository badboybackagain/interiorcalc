const idPattern = /^[a-zA-Z0-9][a-zA-Z0-9._:-]*$/;

const identifier = (key, label, options = {}) => ({ key, label, kind: "id", ...options });
const words = (key, label, options = {}) => ({ key, label, kind: "text", ...options });
const object = (key, label, options = {}) => ({ key, label, kind: "object", ...options });
const list = (key, label, options = {}) => ({ key, label, kind: "list", ...options });
const choice = (key, label, options, extra = {}) => ({ key, label, kind: "choice", options, ...extra });
const active = { key: "active", label: "Active", kind: "toggle", defaultValue: true };
const origin = choice("origin", "Data source", ["CLIENT", "DEMO"], { defaultValue: "CLIENT", locked: true });
const category = reference => identifier("categoryId", "Category ID", { reference });
const name = words("name", "Name");
const units = ["mm", "cm", "m", "in", "ft", "rft", "rm", "mm2", "m2", "ft2", "each", "package", "sheet", "roll",
  "bag", "carton", "kg", "l", "us_gal", "person-hour", "person-day"];
const formulas = {
  "work.front_area.v1": "Front area",
  "work.surface_area.v1": "Surface area",
  "work.running_length.v1": "Running length",
  "work.per_unit.v1": "Per unit",
  "work.fixed_price.v1": "Fixed price",
  "work.net_wall_area.v1": "Net wall area",
};

export const catalogueDefinitions = {
  materials: {
    label: "Materials", single: "material", description: "Manage material names, categories, brands and active status.",
    fields: [name, category("material-categories"),
      identifier("brandId", "Brand ID", { reference: "brands", nullable: true }),
      list("aliases", "Aliases", { optional: true }), origin, active, object("provenance", "Provenance", { optional: true })],
    columns: [["categoryId", "Category"], ["brandId", "Brand"], ["origin", "Source"], ["active", "Status"]],
  },
  variants: {
    label: "Variants", single: "variant", description: "Manage grades, units and specifications. Create a new variant to change specifications already used by an offer or rate.",
    fields: [name, identifier("materialId", "Material ID", { reference: "materials", locked: true }),
      words("grade", "Grade", { nullable: true }), choice("purchaseUnit", "Purchase unit", units, { nullable: true }),
      object("specifications", "Specifications"), active],
    columns: [["materialId", "Material"], ["grade", "Grade"], ["purchaseUnit", "Unit"], ["active", "Status"]],
  },
  services: {
    label: "Services", single: "service", description: "Manage the work catalogue and choose which services are active.",
    fields: [name, category("work-categories"), active], columns: [["categoryId", "Service category"], ["active", "Status"]],
  },
  offers: {
    label: "Offers", single: "offer", description: "Bind a service to its measurement and selling strategy. Existing offers allow name and status changes.",
    fields: [name, identifier("workId", "Service ID", { reference: "services", locked: true }),
      identifier("configurationId", "Work configuration ID", { nullable: true, locked: true }),
      choice("formulaId", "Measurement formula", Object.keys(formulas), { labels: formulas, locked: true }),
      identifier("variantCode", "Offer variant code", { locked: true }),
      identifier("materialId", "Material variant ID", { reference: "variants", nullable: true, locked: true }),
      identifier("finishId", "Finish variant ID", { reference: "variants", nullable: true, locked: true }),
      choice("strategy", "Selling strategy", ["APPROVED_WORK_RATE", "COMPONENT_RATE"], { locked: true }),
      choice("purpose", "Purpose", ["FINISHED_WORK", "ACCESSORY", "INSTALLATION", "SERVICE"], { locked: true }),
      list("required", "Required charge components", { identifiers: true, locked: true }),
      list("includes", "Included charge components", { identifiers: true, locked: true }),
      list("publicInclusions", "Customer-facing inclusions", { optional: true, locked: true }), origin, active],
    columns: [["workId", "Service"], ["strategy", "Strategy"], ["origin", "Source"], ["active", "Status"]],
  },
  "material-categories": {
    label: "Material categories", single: "material category", description: "Organize materials into named categories.",
    fields: [name], columns: [],
  },
  brands: {
    label: "Brands", single: "brand", description: "Manage brands that can be linked to material records.",
    fields: [name], columns: [],
  },
  roles: {
    label: "Material roles", single: "material role", description: "Manage material role contracts and record compatible variants with review evidence.",
    fields: [name, object("contract", "Contract")], columns: [],
  },
  "work-categories": {
    label: "Service categories", single: "service category", description: "Organize the service catalogue into named categories.",
    fields: [name], columns: [],
  },
};

const identity = identifier("id", "Record ID", { locked: true });
export const catalogueFields = (resource, editing) => [identity, ...catalogueDefinitions[resource].fields]
  .filter(field => !editing || !field.locked);

function stringify(value) {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return "{" + Object.keys(value).sort().map(key => JSON.stringify(key) + ":" + stringify(value[key])).join(",") + "}";
  }
  if (Array.isArray(value)) return "[" + value.map(stringify).join(",") + "]";
  return JSON.stringify(value);
}

function fieldValue(field, value) {
  if (field.kind === "toggle") return value ?? field.defaultValue ?? false;
  if (value == null) return field.defaultValue ?? (field.kind === "object" && !field.optional ? "{}" : "");
  if (field.kind === "object") return JSON.stringify(value, null, 2);
  if (field.kind === "list") return value.join("\n");
  return String(value);
}

export function catalogueValues(resource, baseline) {
  return Object.fromEntries(catalogueFields(resource, false).map(field => [field.key, fieldValue(field, baseline?.[field.key])]));
}

function parseField(field, value) {
  if (field.kind === "toggle") return Boolean(value);
  const input = String(value ?? "").trim();
  if (!input && field.nullable) return null;
  if (!input && field.optional) return field.kind === "list" ? [] : undefined;
  if (!input) throw new Error(field.label + " is required.");
  if (field.kind === "id" && (input.length > 120 || !idPattern.test(input))) {
    throw new Error(field.label + " must use a valid ID without spaces.");
  }
  if (field.kind === "text" && input.length > 160) throw new Error(field.label + " must be 160 characters or fewer.");
  if (field.kind === "choice" && !field.options.includes(input)) throw new Error("Select a valid " + field.label.toLowerCase() + ".");
  if (field.kind === "object") {
    try {
      const data = JSON.parse(input);
      if (data && typeof data === "object" && !Array.isArray(data) && Object.keys(data).every(key => key.length <= 100)) return data;
    } catch {}
    throw new Error(field.label + " must be a JSON object.");
  }
  if (field.kind === "list") {
    const items = input.split(/[\r\n,]+/).map(item => item.trim()).filter(Boolean);
    if (items.length > 30 || (!field.optional && items.length === 0) ||
        items.some(item => field.identifiers ? item.length > 120 || !idPattern.test(item) : item.length > 160)) {
      throw new Error(field.label + " must contain up to 30 valid items.");
    }
    return items;
  }
  return input;
}

export function cataloguePayload(resource, values, baseline = null) {
  const result = {};
  const fields = catalogueFields(resource, Boolean(baseline));
  for (const field of fields) {
    const value = parseField(field, values[field.key]);
    const previous = baseline && (baseline[field.key] ?? (field.optional && field.kind === "list" ? [] : baseline[field.key]));
    if (value === undefined || (!baseline && field.optional && Array.isArray(value) && value.length === 0)) continue;
    if (!baseline || stringify(previous) !== stringify(value)) result[field.key] = value;
  }
  return result;
}

export function catalogueLabel(value) {
  const labels = { CLIENT: "Client", DEMO: "Development", RESEARCH: "Research",
    APPROVED_WORK_RATE: "Approved work rate", COMPONENT_RATE: "Component rate",
    FINISHED_WORK: "Finished work", ACCESSORY: "Accessory", INSTALLATION: "Installation", SERVICE: "Service" };
  return labels[value] ?? value;
}
