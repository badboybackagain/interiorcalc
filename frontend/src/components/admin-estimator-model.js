const sections = new Set(["properties", "scopes", "packages", "locations"]);
const decimal = /^\d(?:\.\d{1,6})?$/;
const identifier = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,119}$/;

export const propertyPublicationKey = "interior-calculator:property-publication";

function knownSection(section) {
  if (!sections.has(section)) throw new Error("Unknown estimator section.");
}

export function replaceEstimatorItem(configuration, section, id, patch) {
  knownSection(section);
  const records = configuration[section];
  if (!Object.hasOwn(records, id)) throw new Error("Unknown estimator record.");
  const next = Object.fromEntries(Object.entries({ ...records[id], ...patch }).filter(([, value]) => value !== undefined));
  return { ...configuration, [section]: { ...records, [id]: next } };
}

function cleanLines(raw, field) {
  const lines = raw.map(value => value.trim()).filter(Boolean);
  if (lines.length > 12 || lines.some(value => value.length > 300)) {
    throw new Error(field + " allows 12 lines, with at most 300 characters per line.");
  }
  return lines;
}

function validatedRecord(item, section) {
  const name = item.name.trim();
  if (!name) throw new Error("Enter a name for each record.");
  const normalized = { ...item, name };
  if (section === "properties") {
    const emptyRoom = item.roomOptions?.find(room => !room.items.length);
    if (emptyRoom) throw new Error(`Add an item to ${emptyRoom.name.trim() || "the unnamed room"}, or remove the room.`);
  }
  if (section === "properties" && item.assumptions) normalized.assumptions = cleanLines(item.assumptions, name + " assumptions");
  if ((section === "scopes" || section === "packages") && item.inclusions) {
    normalized.inclusions = cleanLines(item.inclusions, name + " inclusions");
  }
  if (section === "properties" && typeof item.tax === "string" && (!decimal.test(item.tax) || Number(item.tax) > 1)) {
    throw new Error("Enter " + name + " tax as a fraction between 0 and 1 with up to six decimal places.");
  }
  if (section === "scopes" && item.pick === "work") {
    normalized.workCodes = item.workCodes.map(code => code.trim()).filter(Boolean);
    const codes = normalized.workCodes;
    if (codes.length > 24 || new Set(codes).size !== codes.length || codes.some(code => !identifier.test(code)) ||
        !codes.some(code => code.startsWith("kitchen.")) || !codes.some(code => code.startsWith("wardrobe.")) ||
        codes.some(code => !code.startsWith("kitchen.") && !code.startsWith("wardrobe."))) {
      throw new Error("Kitchen and wardrobes must include unique kitchen and wardrobe work codes only.");
    }
  }
  if (section === "packages" || section === "locations") {
    normalized.description = item.description.trim();
    if (!normalized.description) throw new Error("Enter a description for " + name + ".");
  }
  if (section === "packages") {
    normalized.offers = Object.fromEntries(Object.entries(item.offers).map(([service, mapping]) => {
      const next = Object.fromEntries(Object.entries(mapping).map(([origin, offer]) => {
        if (offer === null) return [origin, null];
        const id = offer.trim();
        if (!identifier.test(id)) throw new Error("Enter a valid " + origin.toLowerCase() + " offer ID for " + service + ".");
        return [origin, id];
      }));
      return [service, next];
    }).filter(([, mapping]) => Object.keys(mapping).length > 0));
  }
  if (section === "locations" && (!decimal.test(item.multiplier) || Number(item.multiplier) < .25 || Number(item.multiplier) > 3)) {
    throw new Error("The multiplier for " + name + " must be between 0.25 and 3, with up to six decimal places.");
  }
  return normalized;
}

export function estimatorPublication(saved, draft, section, reason) {
  knownSection(section);
  const evidence = reason.trim();
  if (!evidence) throw new Error("Enter a reason for publishing this revision.");
  const items = saved.configuration[section];
  const edited = Object.fromEntries(Object.keys(items).map(id => [id, validatedRecord(draft[section][id], section)]));
  return { expectedRevision: saved.revision, evidence, configuration: { ...saved.configuration, [section]: edited } };
}
