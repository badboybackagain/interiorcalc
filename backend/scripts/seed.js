import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { database, query, transaction } from "../src/db.js";
import { parseDatabaseUrl } from "../src/database-url.js";
import { config, databaseConfigured } from "../src/config.js";

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const ref = path => read("../research-reference/" + path + ".json");
const catalogue = ref("catalogue/full-work-catalogue");
const coverage = ref("catalogue/work-coverage-matrix");
const formulas = ref("contracts/calculation-families");
const roles = ref("contracts/material-role-mapping");
const profiles = ref("contracts/construction-profiles");
const demo = read("demo-data.json");
const origin = "DEMO";
const date = "2026-01-01";
const id = key => "demo." + key;
const slug = name => name.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const demoProperties = [["apartment", "Apartment"], ["villa", "Villa"]];
const demoRooms = [["bedroom", "Bedroom"], ["bedroom-2", "Second bedroom"], ["kitchen", "Kitchen"],
  ["living", "Living room"], ["services", "Whole property"]];
const scopes = [
  ["bedroom", "bedroom", "Wardrobe wall A"], ["bedroom", "bedroom", "Wardrobe wall B"],
  ["bedroom-2", "bedroom", "Wardrobe wall A"], ["bedroom", "walls", "Paint zone A"],
  ["living", "walls", "Paint zone A"], ["kitchen", "kitchen", "Base cabinet run"],
  ["living", "living", "TV wall storage"], ["living", "ceiling", "Ceiling"],
  ["living", "electrical", "Electrical points"], ["living", "flooring", "Floor"],
  ["services", "services", "Cleaning package"],
];

export async function insertSeedRows(tx, table, data, skipConflicts = true) {
  // Identifiers come only from static seed definitions.
  const groups = Map.groupBy(data, row => JSON.stringify(Object.keys(row).filter(key => row[key] !== undefined)));
  for (const [key, rows] of groups) {
    const columns = JSON.parse(key);
    const values = rows.flatMap(row => columns.map(column => row[column]));
    const tuples = rows.map((_, index) => "(" + columns.map((_, column) => "$" + (index * columns.length + column + 1)).join(",") + ")");
    const names = columns.map(column => '"' + column + '"').join(",");
    await tx.query('INSERT INTO interior_calculator."' + table + '" (' + names + ') VALUES ' +
      tuples.join(",") + (skipConflicts ? " ON CONFLICT DO NOTHING" : ""), values);
  }
}

export async function seed(db) {
  await transaction(db, async tx => {
    const insert = (table, data) => insertSeedRows(tx, table, data);
    const variants = catalogue.items.flatMap(item => item.variants.map(variant => ({ item, variant })));
    const workMap = new Map(catalogue.items.map(item => [item.id, {
      id: item.id, name: item.original_work_names[0], categoryId: slug(item.variants[0].work_category),
    }]));
    for (const trade of coverage.additional_trade_scope) {
      if (!workMap.has(trade.id)) workMap.set(trade.id, { id: trade.id, name: trade.name, categoryId: "trade" });
    }
    for (const profile of profiles.profiles) {
      if (!workMap.has(profile.work_id)) workMap.set(profile.work_id, {
        id: profile.work_id, name: profile.work_id, categoryId: "cabinet",
      });
    }
    await insert("PropertyType", demoProperties.map(([key, name]) => ({ id: id(key), name })));
    const roomTypes = new Map(variants.map(({ variant }) => [variant.room_id, variant.room_category]));
    for (const [key, name] of demoRooms) roomTypes.set(id(key), name);
    await insert("RoomType", [...roomTypes].map(([key, name]) => ({ id: key, name })));
    const categories = new Map(variants.map(({ variant }) => [slug(variant.work_category), variant.work_category]));
    categories.set("trade", "Trade");
    await insert("WorkCategory", [...categories].map(([key, name]) => ({ id: key, name })));
    await insert("Work", [...workMap.values()]);
    const definitions = [...formulas.formula_specs, ...coverage.material_formula_specs,
      { id: "bom.hinged_wardrobe.v1", family: "CABINET_BOM" }];
    await insert("Formula", definitions.map(definition => ({
      id: definition.id, family: definition.family || "TRADE_PROCUREMENT", revision: 1, definition,
    })));
    await insert("WorkConfiguration", variants.map(({ item, variant }) => ({
      id: variant.source_row_id, roomTypeId: variant.room_id, workId: item.id, family: variant.calculation_family, reference: variant,
    })));
    await insert("ConstructionProfile", profiles.profiles.map(profile => ({
      id: profile.id, workId: profile.work_id, formulaId: profile.formula_id,
    })));
    await insert("ConstructionProfileRevision", profiles.profiles.map(profile => ({
      profileId: profile.id, revision: 1, origin: "RESEARCH", definition: profile,
    })));
    await insert("MaterialRole", roles.roles.map(role => ({ id: role.role_id, name: role.description ?? role.label ?? role.role_id, contract: role })));
    await insert("MaterialCategory", Object.entries(demo.categoryNames).map(([key, name]) => ({ id: id(key), name })));
    await insert("Brand", [{ id: id("brand"), name: "Synthetic sample catalogue" }]);
    await insert("Material", demo.materials.map(m => ({
      id: id(m.id), name: m.name, categoryId: id(m.category), brandId: id("brand"), origin, provenance: { source: "synthetic fixture" },
    })));
    await insert("MaterialVariant", demo.materials.map(m => ({
      id: id(m.id), materialId: id(m.id), name: m.name, grade: m.grade, purchaseUnit: m.unit, specifications: m.spec ?? {},
    })));
    await insert("MaterialRoleBinding", ["commercial", "bwr", "marine"].map(key => ({
      roleId: "plywood.carcass", variantId: id(key), origin, evidence: { source: "synthetic fixture" },
    })));
    const seenWork = key => workMap.has(key);
    const selling = demo.offers;
    for (const offer of selling) if (!seenWork(offer.work)) throw new Error(`Unknown demo work: ${offer.work}`);
    const strategy = offer => offer.id === "wall-paint" ? "COMPONENT_RATE" : "APPROVED_WORK_RATE";
    await insert("Offer", selling.map(offer => {
      const formulaId = formulas.formula_specs.find(spec => spec.family === offer.family).id;
      return {
        id: id(offer.id), workId: offer.work, name: offer.name, variantCode: id(offer.id), formulaId, origin,
        configurationId: variants.find(({ item, variant }) => item.id === offer.work && variant.calculation_family === offer.family)?.variant.source_row_id,
        materialId: offer.material ? id(offer.material) : null, finishId: offer.finish ? id(offer.finish) : null,
        purpose: offer.purpose ?? "FINISHED_WORK", strategy: strategy(offer), includes: [offer.component], required: offer.purpose === "ACCESSORY" ? [offer.component, "wardrobe_supply_install"] : [offer.component], publicInclusions: [offer.name],
      };
    }));
    await insert("Rate", selling.map(offer => ({
      id: id("selling." + offer.id), offerId: id(offer.id), purpose: offer.purpose ?? "FINISHED_WORK", strategy: strategy(offer),
    })));
    await insert("Rate", demo.materials.map(m => ({
      id: id("purchase." + m.id), materialId: id(m.id), resourceId: id(m.id), purpose: "MATERIAL_PURCHASE",
    })));
    await insert("Rate", [{ id: id("labour.paint"), resourceId: id("labour.paint"), purpose: "LABOUR" }]);
    const revision = (rateId, unit, amount, includes = []) => ({
      id: rateId + ".1", rateId, revision: 1, amount, unit, currency: "INR", origin,
      status: "PUBLISHED", approvedBy: "demo-seed", approvedOn: date, approvalEvidence: "Synthetic development fixture",
      effectiveFrom: date, includes, provenance: { source: "synthetic fixture" },
    });
    await insert("RateRevision", demo.materials.map(m => revision(id("purchase." + m.id), m.unit, m.amount)));
    await insert("RateRevision", [revision(id("labour.paint"), "ft2", "21.50")]);
    await insert("PricingRecipe", [{ id: id("paint-recipe-v1"), offerId: id("wall-paint"), revision: 1,
      definition: { origin, currency: "INR", unit: "ft2", source: "Synthetic demonstration recipe" } }]);
    await insert("PricingRecipeTerm", [
      { recipeId: id("paint-recipe-v1"), resourceId: id("emulsion"), rateCode: id("purchase.emulsion"),
        purpose: "MATERIAL_PURCHASE", quantity: "0.05", unit: "l" },
      { recipeId: id("paint-recipe-v1"), resourceId: id("labour.paint"), rateCode: id("labour.paint"),
        purpose: "LABOUR", quantity: "1", unit: "ft2" },
    ]);
    await insert("RateRevision", selling.map(offer => revision(id("selling." + offer.id), offer.unit, offer.amount, [offer.component])));
    await insert("RateDependency", ["purchase.emulsion", "labour.paint"].map(source => ({
      derivedId: id("selling.wall-paint.1"), sourceId: id(source + ".1"),
    })));
    for (const [key] of demoProperties) {
      const projectId = id("project." + key);
      await insert("Project", [{ id: projectId, propertyTypeId: id(key), origin, currency: "INR", commercial: { discount: "0", tax: "0" } }]);
      const { rows: [existing] } = await tx.query('SELECT origin, "ownerId" FROM interior_calculator."Project" WHERE id = $1', [projectId]);
      if (existing.origin !== origin || existing.ownerId != null) throw new Error("Reserved demo project identity is occupied");
      const roomId = key => projectId + "." + key;
      await insert("ProjectRoom", demoRooms.map(([key, name]) => ({ id: roomId(key), name, projectId, roomTypeId: id(key) })));
      const assets = scopes.map(([room, group, label], index) => ({
        id: projectId + ".asset." + (index + 1), roomId: roomId(room), label, scopeKey: slug(label), group,
      }));
      await insert("WorkAsset", assets.map(({ group, ...asset }) => asset));
      await insert("AssetOffer", assets.flatMap(asset => selling.filter(offer => offer.group === asset.group)
        .map(offer => ({ assetId: asset.id, offerId: id(offer.id) }))));
    }
  }, "serializable");
}

export function assertDevelopmentTarget() {
  const settings = config();
  if (!settings.allowDemo || !databaseConfigured(settings.databaseUrl) || !databaseConfigured(settings.directUrl)) {
    throw new Error("Demo seeding requires configured development database URLs");
  }
  for (const [url, port] of [[settings.databaseUrl, "6543"], [settings.directUrl, "5432"]]) {
    const target = parseDatabaseUrl(url);
    if (target.hostname !== "aws-1-ap-southeast-1.pooler.supabase.com" || target.port !== port ||
        target.username !== "postgres.pqgunbdjfcdldtcvojpw" || target.pathname !== "/postgres" ||
        target.searchParams.get("schema") !== "interior_calculator") {
      throw new Error("Unexpected database target. Demo seeding only supports the designated development project");
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let db;
  try {
    assertDevelopmentTarget();
    db = database();
    await seed(db);
    const { rows: [counts] } = await query(db, 'SELECT' +
      ' (SELECT count(*)::int FROM interior_calculator."Work") AS works,' +
      ' (SELECT count(*)::int FROM interior_calculator."WorkConfiguration") AS configurations,' +
      ' (SELECT count(*)::int FROM interior_calculator."MaterialRole") AS roles,' +
      ' (SELECT count(*)::int FROM interior_calculator."Material" WHERE origin = $1) AS "demoMaterials",' +
      ' (SELECT count(*)::int FROM interior_calculator."RateRevision" WHERE origin = $1) AS "demoRevisions"', [origin]);
    console.log("Seed complete", counts);
  } catch (error) {
    console.error("Seed blocked or failed", error.code ?? (db ? "DATABASE_ERROR" : error.message));
    process.exitCode = 1;
  } finally {
    await db?.end();
  }
}







