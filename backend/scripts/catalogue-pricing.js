import { pathToFileURL } from "node:url";
import catalogue from "../research-reference/catalogue/full-work-catalogue.json" with { type: "json" };
import fixtures from "../research-reference/fixtures/catalogue-integration-results.json" with { type: "json" };
import demo from "./demo-data.json" with { type: "json" };
import prices from "./catalogue-demo-rates.json" with { type: "json" };
import { config } from "../src/config.js";
import { createDatabase, database, query, transaction } from "../src/db.js";
import { convert, D, decimal, measure } from "../src/engine/measurement.js";
import { estimate } from "../src/engine/quote.js";
import { postgresRepository } from "../src/repository.js";
import { assertDevelopmentTarget, insertSeedRows } from "./seed.js";

const strategy = "APPROVED_WORK_RATE";
const origin = "DEMO";
const retained = new Map([["mb_wardrobe", "demo.wardrobe-mr"], ["lv_tvbelow", "demo.tv"], ["ot_cleaning", "demo.cleaning"]]);
const archive = new Map(catalogue.items.flatMap(item => item.variants.map(variant => [variant.source_row_id, variant])));
const syntheticMaterials = new Set(demo.materials.map(row => row.id));
const idOf = id => id ? "demo." + id : null;

export function catalogueCases() {
  if (fixtures.cases.length !== 90 || new Set(fixtures.cases.map(row => row.source_row_id)).size !== archive.size ||
      fixtures.cases.some(row => archive.get(row.source_row_id)?.canonical_id !== row.canonical_work_id)) {
    throw new Error("Archived configuration IDs do not match the calculation fixtures");
  }
  return fixtures.cases;
}

function baseMaterials(row) {
  const spec = row.published_default_specification;
  if (spec.startsWith("BWP marine plywood")) return ["marine", "standard-laminate"];
  if (spec.startsWith("Branded MR plywood")) return ["commercial", "standard-laminate"];
  if (row.work_category === "Ceiling") return ["gypsum", null];
  if (row.source_row_id === "va_glassshelf") return ["glass", null];
  if (row.source_row_id === "lv_wallpaper") return ["wallpaper", null];
  if (/Soft-Close Drawers|Drawer \(Soft-Close\)/.test(row.original_work_name)) return ["channel", null];
  return [null, null];
}

export function cataloguePricingPlan() {
  return catalogueCases().flatMap(sample => {
    const configuration = sample.source_row_id;
    if (retained.has(configuration)) return [];
    const row = archive.get(configuration);
    const [material, finish] = baseMaterials(row);
    const choices = [{ key: "standard", material, finish, spec: row.published_default_specification,
      amount: prices.byConfiguration[configuration] ?? prices.byCategory[row.work_category] },
    ...(prices.alternatives[configuration] ?? [])];
    const units = convert(measure(sample.formula_id, sample.measurement_inputs), sample.rate_unit);
    if (!units.gt(0) || sample.formula_id !== row.reference_offer?.formula_id ||
        sample.rate_unit !== row.reference_offer?.unit) throw new Error("Invalid archived pricing basis: " + configuration);
    const primary = demo.offers.find(offer => offer.work === sample.canonical_work_id && !offer.purpose);
    const includes = [primary?.component ?? "installed:" + sample.canonical_work_id];
    return choices.map(choice => {
      const id = "demo.catalogue." + configuration + "." + choice.key;
      const rateId = "demo.selling.catalogue." + configuration + "." + choice.key;
      const purpose = sample.rate_unit === "package" ? "SERVICE" : "FINISHED_WORK";
      for (const selection of [choice.material, choice.finish]) {
        if (selection && !syntheticMaterials.has(selection)) throw new Error("Unknown synthetic variant: " + selection);
      }
      return {
        offer: { id, workId: sample.canonical_work_id, configurationId: configuration,
          formulaId: sample.formula_id, variantCode: id, name: row.original_work_name, materialId: idOf(choice.material),
          finishId: idOf(choice.finish), purpose, origin, strategy, includes, required: includes,
          publicInclusions: [row.original_work_name] },
        rate: { id: rateId, offerId: id, purpose, strategy },
        revision: { id: rateId + ".1", rateId, revision: 1, amount: decimal(choice.amount, "Synthetic selling amount", true).toFixed(2),
          unit: sample.rate_unit, currency: "INR", origin, status: "PUBLISHED",
          effectiveFrom: prices.effectiveFrom, approvedOn: prices.effectiveFrom, approvedBy: "demo-seed",
          approvalEvidence: "Phase 5A.2 synthetic catalogue selling-price schedule", includes,
          provenance: { phase: "5A.2", synthetic: true, specification: choice.spec,
            archivedSpecification: row.published_default_specification, sourceEvidence: row.source_evidence, configuration } },
      };
    });
  });
}

async function verifySeedPrerequisites(tx, plan) {
  const { rows: invalid } = await tx.query(
    'SELECT e.id FROM jsonb_to_recordset($1::jsonb) AS e(id text,"configurationId" text,"workId" text,' +
    ' "formulaId" text,"materialId" text,"finishId" text)' +
    ' LEFT JOIN interior_calculator."WorkConfiguration" wc ON wc.id = e."configurationId"' +
    ' LEFT JOIN interior_calculator."Work" w ON w.id = e."workId"' +
    ' LEFT JOIN interior_calculator."Formula" f ON f.id = e."formulaId"' +
    ' LEFT JOIN interior_calculator."MaterialVariant" v ON v.id = e."materialId"' +
    ' LEFT JOIN interior_calculator."Material" m ON m.id = v."materialId"' +
    ' LEFT JOIN interior_calculator."MaterialVariant" fv ON fv.id = e."finishId"' +
    ' LEFT JOIN interior_calculator."Material" fm ON fm.id = fv."materialId"' +
    ' WHERE wc."workId" IS DISTINCT FROM e."workId" OR w.active IS NOT TRUE OR f.id IS NULL' +
    ' OR (e."materialId" IS NOT NULL AND (v."materialId" IS DISTINCT FROM e."materialId" OR v.active IS NOT TRUE OR m.active IS NOT TRUE OR m.origin IS DISTINCT FROM \'DEMO\'))' +
    ' OR (e."finishId" IS NOT NULL AND (fv."materialId" IS DISTINCT FROM e."finishId" OR fv.active IS NOT TRUE OR fm.active IS NOT TRUE OR fm.origin IS DISTINCT FROM \'DEMO\'))',
    [JSON.stringify(plan.map(item => item.offer))],
  );
  if (invalid.length) throw new Error("A synthetic catalogue offer has missing or inactive prerequisites");
  const cases = new Map(catalogueCases().map(row => [row.source_row_id, row]));
  const baseline = [...retained].map(([configuration, id]) => ({
    id, configuration, work: cases.get(configuration).canonical_work_id,
    formula: cases.get(configuration).formula_id, unit: cases.get(configuration).rate_unit,
  }));
  const { rows: preserved } = await tx.query(
    'SELECT DISTINCT e.id FROM jsonb_to_recordset($1::jsonb) AS e(id text,configuration text,work text,formula text,unit text)' +
    ' JOIN interior_calculator."Offer" o ON o.id = e.id AND o."configurationId" = e.configuration' +
    ' JOIN interior_calculator."Work" w ON w.id = o."workId" AND w.active' +
    ' JOIN interior_calculator."Rate" r ON r."offerId" = o.id AND r.strategy = o.strategy AND r.purpose = o.purpose' +
    ' JOIN interior_calculator."RateRevision" rr ON rr."rateId" = r.id' +
    ' LEFT JOIN interior_calculator."MaterialVariant" m ON m.id = o."materialId"' +
    ' LEFT JOIN interior_calculator."Material" mm ON mm.id = m."materialId"' +
    ' LEFT JOIN interior_calculator."MaterialVariant" f ON f.id = o."finishId"' +
    ' LEFT JOIN interior_calculator."Material" fm ON fm.id = f."materialId"' +
    " WHERE o.active AND o.origin = 'DEMO' AND o.strategy = 'APPROVED_WORK_RATE' AND o.purpose IN ('FINISHED_WORK','SERVICE')" +
    ' AND (o."materialId" IS NULL OR (m.active AND mm.active AND mm.origin IN (\'CLIENT\',\'DEMO\')))' +
    ' AND (o."finishId" IS NULL OR (f.active AND fm.active AND fm.origin IN (\'CLIENT\',\'DEMO\')))' +
    ' AND o."workId" = e.work AND o."formulaId" = e.formula AND rr.unit = e.unit' +
    ' AND rr.active AND rr.origin = \'DEMO\' AND rr.status = \'PUBLISHED\' AND rr.currency = \'INR\' AND rr."taxBasis" = \'exclusive\'' +
    ' AND rr."approvedBy" <> \'\' AND rr."approvalEvidence" <> \'\' AND rr."approvedOn" <= CURRENT_DATE' +
    ' AND rr."effectiveFrom" <= CURRENT_DATE AND (rr."effectiveTo" IS NULL OR rr."effectiveTo" > CURRENT_DATE)' +
    ' AND rr.includes @> o.required AND o.includes @> rr.includes AND rr.amount > 0',
    [JSON.stringify(baseline)],
  );
  if (preserved.length !== retained.size) throw new Error("An existing Phase 4 sample price is missing or ineligible");
}

async function pendingRows(tx, plan) {
  const identities = plan.map(({ offer, rate, revision }) => ({
    offer: offer.id, rate: rate.id, revision: revision.id, provenance: revision.provenance,
  }));
  const { rows } = await tx.query(
    'SELECT e.offer AS expected, o.id AS offer, o.origin, o."workId", o."configurationId", o."formulaId", o."variantCode", o."materialId", o."finishId",' +
    ' o.purpose, o.strategy, o.includes, o.required, r.id AS rate, r."offerId", r.purpose AS "ratePurpose",' +
    ' r.strategy AS "rateStrategy", rr.id AS revision, rr.origin AS "revisionOrigin", rr."rateId",' +
    ' rr.revision AS "revisionNumber", rr.status, rr.amount::text, rr.unit, rr.currency, rr."taxBasis",' +
    ' rr.includes AS "revisionIncludes", rr."approvedBy", rr."approvalEvidence",' +
    ' to_char(rr."approvedOn", \'YYYY-MM-DD\') AS "approvedOn", to_char(rr."effectiveFrom", \'YYYY-MM-DD\') AS "effectiveFrom",' +
    ' rr.provenance = e.provenance AS "provenanceMatches"' +
    ' FROM jsonb_to_recordset($1::jsonb) AS e(offer text,rate text,revision text,provenance jsonb)' +
    ' LEFT JOIN interior_calculator."Offer" o ON o.id = e.offer' +
    ' LEFT JOIN interior_calculator."Rate" r ON r.id = e.rate' +
    ' LEFT JOIN interior_calculator."RateRevision" rr ON rr.id = e.revision',
    [JSON.stringify(identities)],
  );
  const existing = new Map(rows.map(row => [row.expected, row]));
  return plan.filter(({ offer, rate, revision }) => {
    const row = existing.get(offer.id);
    if (!row.offer && !row.rate && !row.revision) return true;
    const keys = ["origin", "workId", "configurationId", "formulaId", "variantCode", "materialId", "finishId", "purpose", "strategy"];
    if (keys.some(key => row[key] !== offer[key]) || row.rate !== rate.id || row.offerId !== offer.id ||
        row.ratePurpose !== rate.purpose || row.rateStrategy !== rate.strategy ||
        row.revision !== revision.id || row.rateId !== rate.id || row.revisionNumber !== 1 ||
        row.revisionOrigin !== origin || row.unit !== revision.unit || row.currency !== revision.currency ||
        row.taxBasis !== "exclusive" || !row.provenanceMatches || !["PUBLISHED", "RETIRED"].includes(row.status) ||
        row.approvedBy !== revision.approvedBy || row.approvalEvidence !== revision.approvalEvidence ||
        row.approvedOn !== revision.approvedOn || row.effectiveFrom !== revision.effectiveFrom ||
        !new D(row.amount).eq(revision.amount) ||
        JSON.stringify(row.revisionIncludes) !== JSON.stringify(revision.includes) ||
        JSON.stringify(row.includes) !== JSON.stringify(offer.includes) || JSON.stringify(row.required) !== JSON.stringify(offer.required)) {
      throw new Error("A reserved synthetic catalogue binding differs: " + offer.id);
    }
    return false;
  });
}

export function seedCataloguePricing(pool, { apply = false, allowDemo = false } = {}) {
  if (!allowDemo) throw new Error("Synthetic catalogue seeding is restricted to demo-enabled development");
  const plan = cataloguePricingPlan();
  return transaction(pool, async tx => {
    if (!apply) await tx.query("SET TRANSACTION READ ONLY");
    await verifySeedPrerequisites(tx, plan);
    const pending = await pendingRows(tx, plan);
    if (apply && pending.length) {
      await insertSeedRows(tx, "Offer", pending.map(row => row.offer), false);
      await insertSeedRows(tx, "Rate", pending.map(row => row.rate), false);
      await insertSeedRows(tx, "RateRevision", pending.map(row => row.revision), false);
    }
    return { mode: apply ? "apply" : "dry-run", configurations: archive.size, additions: pending.length,
      alreadySeeded: plan.length - pending.length, retainedConfigurations: retained.size };
  }, apply ? "serializable" : "repeatable read");
}

export async function verifyCataloguePricing(pool, cfg, date) {
  const repo = postgresRepository(cfg, () => pool);
  const { rows: offers } = await query(pool, `SELECT id, "configurationId" FROM interior_calculator."Offer"
    WHERE origin = 'DEMO' AND "configurationId" IS NOT NULL ORDER BY id`);
  const grouped = Map.groupBy(offers, row => row.configurationId);
  const planned = Map.groupBy(cataloguePricingPlan(), row => row.offer.configurationId);
  const result = [];
  const cases = catalogueCases();
  // Two workers match the database pool cap without queuing all connections at once.
  async function run(offset) {
    for (let index = offset; index < cases.length; index += 2) {
      const sample = cases[index];
      const row = archive.get(sample.source_row_id);
      const choices = grouped.get(sample.source_row_id) ?? [];
      const preferred = retained.get(sample.source_row_id) ?? "demo.catalogue." + sample.source_row_id + ".standard";
      const checked = [];
      for (const choice of choices) {
        let data;
        try { data = await repo.previewData(choice.id, date); } catch (error) {
          if (error.status === 404) continue;
          throw error;
        }
        if (data.offers[0].workCode !== sample.canonical_work_id || data.offers[0].formula !== sample.formula_id) continue;
        const quote = estimate([{ id: "audit", assetId: "preview", offerId: choice.id, inputs: sample.measurement_inputs }],
          data, { date, allowDemo: cfg.allowDemo });
        if (quote.status === "calculated" && quote.demo && quote.lines[0].rateUnit === sample.rate_unit) {
          checked.push({ id: choice.id, unit: quote.lines[0].rateUnit, rate: quote.lines[0].rate,
            quantity: quote.lines[0].quantity.value, total: quote.total });
        }
      }
      const expected = (planned.get(sample.source_row_id) ?? []).map(row => row.offer.id);
      if (!expected.length) expected.push(preferred);
      const missingExpected = expected.filter(id => !checked.some(offer => offer.id === id));
      result[index] = { id: sample.source_row_id, workId: sample.canonical_work_id, name: row.original_work_name,
        room: row.room_category, formula: sample.formula_id, source: row.source_evidence.url,
        offers: checked, missingExpected, selected: checked.find(offer => offer.id === preferred) ?? checked[0] ?? null };
    }
  }
  await Promise.all([run(0), run(1)]);
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let pool;
  try {
    const [mode = "--dry-run", ...extra] = process.argv.slice(2);
    if (extra.length || !["--dry-run", "--apply", "--verify"].includes(mode)) throw new Error("Use --dry-run, --apply or --verify");
    assertDevelopmentTarget();
    const cfg = config();
    pool = mode === "--apply" ? database() : createDatabase(cfg.directUrl);
    if (mode === "--verify") {
      const date = new Date().toISOString().slice(0, 10);
      const rows = await verifyCataloguePricing(pool, cfg, date);
      console.log(JSON.stringify({ date, priced: rows.filter(row => row.selected).length, rows }));
      if (rows.some(row => !row.selected || row.missingExpected.length)) process.exitCode = 1;
    } else {
      console.log(JSON.stringify(await seedCataloguePricing(pool, { apply: mode === "--apply", allowDemo: cfg.allowDemo })));
    }
  } catch (error) {
    console.error("Catalogue pricing command failed:", error.code ?? error.message);
    process.exitCode = 1;
  } finally {
    await pool?.end();
  }
}



