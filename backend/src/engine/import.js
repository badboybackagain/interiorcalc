import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import schema from "../../research-reference/contracts/material-import-schema.json" with { type: "json" };
import { decimal, units } from "./measurement.js";
import { isoDate } from "./publication.js";

const ajv = new Ajv2020({ strict: false });
addFormats(ajv);
const check = ajv.compile(schema.row_schema);
const outerUnits = new Set(["package", "sheet", "roll", "bag", "carton"]);

export function validateImport(rows) {
  if (!Array.isArray(rows) || !rows.length) throw new RangeError("Import schema expects a non-empty array of material rate rows");
  const seen = new Set();
  return rows.map(row => {
    if (!check(row)) {
      const error = check.errors[0];
      throw new RangeError(`Material import schema at ${error.instancePath || "row"}: ${error.message}`);
    }
    const key = JSON.stringify([row.material_id, row.rate_revision]);
    if (seen.has(key)) throw new RangeError("Duplicate material rate revision");
    seen.add(key);
    const start = isoDate(row.effective_from, "effective_from");
    if (row.effective_to && isoDate(row.effective_to, "effective_to") <= start) {
      throw new RangeError("Invalid material effective date range");
    }
    if (!outerUnits.has(row.purchase_unit) && units[row.purchase_unit][0] !== units[row.pack_size.unit][0]) {
      throw new RangeError("Purchase unit and pack contents require an explicit compatible basis");
    }
    decimal(row.pack_size.value, "pack size", true);
    decimal(row.rate, "import rate");
    for (const field of [row.thickness, ...Object.values(row.dimensions ?? {})]) {
      if (field != null) decimal(field.value, "material dimension", true);
    }
    return { status: "staged_pending_mapping_and_approval", source_row: structuredClone(row) };
  });
}

export function dryRun(rows, existing = []) {
  const byId = Map.groupBy(existing, row => row.material_id);
  return validateImport(rows).map(item => {
    const row = item.source_row;
    const matches = byId.get(row.material_id) ?? [];
    const exact = matches.filter(entry => entry.rate_revision === row.rate_revision);
    const targets = new Set(matches.map(entry => entry.canonical_id ?? entry.material_id));
    const action = targets.size > 1 || exact.length > 1 ? "ambiguous" : exact.length ? "duplicate_revision"
      : matches.length ? "new_revision" : "new_material";
    return { ...item, action };
  });
}
