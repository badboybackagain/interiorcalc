import { database, query, transaction } from "./db.js";
import { databaseConfigured } from "./config.js";
import { httpError } from "./repository.js";
import { audit } from "./admin-audit.js";
import { resources } from "./admin-schemas.js";
import { Formula, units } from "./engine/measurement.js";

const dimensions = { [Formula.FRONT]: "area", [Formula.SURFACE]: "area", [Formula.WALL]: "area",
  [Formula.LENGTH]: "length", [Formula.UNIT]: "piece", [Formula.FIXED]: "package" };
const qualified = table => 'interior_calculator."' + table + '"';
const columns = keys => keys.map(key => '"' + key + '"').join(",");
const missing = message => httpError(404, message);

export function requireManagedOrigin(origin, cfg) {
  if (origin !== "CLIENT" && !(origin === "DEMO" && cfg.allowDemo)) throw missing("Managed record not available");
}

export function validateSellingUnit(formula, unit) {
  if (!Object.hasOwn(dimensions, formula) || units[unit]?.[0] !== dimensions[formula]) {
    throw new RangeError("Selling unit does not match the measurement formula");
  }
}

export function validateRecipeCoverage(offer, terms, coverage) {
  if (!offer.required?.length ||
      (offer.purpose !== "ACCESSORY" && !terms.some(term => ["LABOUR", "INSTALLATION"].includes(term.purpose)))) {
    throw new RangeError("Installed work requires a labour or installation dependency");
  }
  // Earlier research fixtures use one bundled component and validated source costs.
  if (!coverage && offer.required.length === 1) return;
  if (offer.hasMaterial && !terms.some(term => ["MATERIAL_PURCHASE", "MATERIAL_CONTRIBUTION"].includes(term.purpose))) {
    throw new RangeError("A material or finish selection requires a material cost dependency");
  }
  const covered = new Set();
  for (const term of terms) {
    const components = coverage?.[term.resourceId];
    if (!Array.isArray(components) || !components.length || components.some(component => !offer.includes.includes(component))) {
      throw new RangeError("Recipe terms must specify eligible charge components");
    }
    for (const component of components) covered.add(component);
  }
  if (offer.includes.some(component => !covered.has(component))) throw new RangeError("Recipe is missing an included charge component");
}

async function variant(tx, id) {
  const { rows: [row] } = await tx.query(`SELECT v.id, v."purchaseUnit", m.origin, v.active AND m.active AS active
    FROM interior_calculator."MaterialVariant" v JOIN interior_calculator."Material" m ON m.id = v."materialId" WHERE v.id = $1`, [id]);
  if (!row) throw missing("Material variant not found");
  return row;
}

export function adminManagement(cfg, getDb = database) {
  function db() {
    if (!databaseConfigured(cfg.databaseUrl)) throw httpError(503, "Database configuration is required");
    return getDb();
  }
  const read = (sql, params) => query(db(), sql, params);
  const change = work => transaction(db(), work, "serializable");
  return {
    async list(resource, { offset, limit }) {
      const spec = resources[resource];
      return (await read(`SELECT ${columns(spec.columns)} FROM ${qualified(spec.table)} ORDER BY id LIMIT $1 OFFSET $2`, [limit, offset])).rows;
    },
    create(resource, body, actor) {
      const spec = resources[resource];
      return change(async tx => {
        if (body.origin) requireManagedOrigin(body.origin, cfg);
        if (resource === "variants") {
          const { rows: [material] } = await tx.query('SELECT origin FROM interior_calculator."Material" WHERE id=$1', [body.materialId]);
          requireManagedOrigin(material?.origin, cfg);
        }
        if (resource === "offers") {
          if (!Object.hasOwn(dimensions, body.formulaId) ||
              new Set(body.includes).size !== body.includes.length || !body.includes.length || !body.required.length ||
              new Set(body.required).size !== body.required.length ||
              (body.purpose !== "ACCESSORY" && body.required.some(component => !body.includes.includes(component)))) {
            throw new RangeError("Offer requires a supported formula and explicit, consistent charge components");
          }
          if (body.configurationId) {
            const { rowCount } = await tx.query(`SELECT wc.id FROM interior_calculator."WorkConfiguration" wc
              JOIN interior_calculator."Formula" f ON f.id=$3 AND f.family=wc.family
              WHERE wc.id=$1 AND wc."workId"=$2`, [body.configurationId, body.workId, body.formulaId]);
            if (!rowCount) throw new RangeError("Offer does not match its catalogue configuration");
          }
          for (const id of [body.materialId, body.finishId].filter(Boolean)) {
            const record = await variant(tx, id);
            if (!record.active || (record.origin !== "CLIENT" && record.origin !== body.origin)) {
              throw new RangeError("Offer requires active variants from an eligible origin");
            }
          }
        }
        const keys = Object.keys(body);
        const { rows: [created] } = await tx.query(`INSERT INTO ${qualified(spec.table)} (${columns(keys)})
          VALUES (${keys.map((_, i) => "$" + (i + 1)).join(",")}) RETURNING ${columns(spec.columns)}`, Object.values(body));
        await audit(tx, actor, "CATALOGUE_CREATED", created.id, { resource, fields: keys });
        return created;
      });
    },
    update(resource, id, body, actor) {
      const spec = resources[resource];
      return change(async tx => {
        if (resource === "variants") {
          requireManagedOrigin((await variant(tx, id)).origin, cfg);
          if (["grade", "purchaseUnit", "specifications"].some(field => Object.hasOwn(body, field))) {
            const { rows: [row] } = await tx.query(`SELECT EXISTS (SELECT 1 FROM interior_calculator."Rate" WHERE "materialId"=$1)
              OR EXISTS (SELECT 1 FROM interior_calculator."Offer" WHERE "materialId"=$1 OR "finishId"=$1) AS bound`, [id]);
            if (row.bound) throw httpError(409, "Create a new variant to change specifications used by an offer or rate");
          }
        }
        if (resource === "materials" || resource === "offers") {
          const { rows: [record] } = await tx.query(`SELECT origin FROM ${qualified(spec.table)} WHERE id=$1 FOR UPDATE`, [id]);
          requireManagedOrigin(record?.origin, cfg);
        }
        const keys = Object.keys(body);
        const { rows: [updated] } = await tx.query(`UPDATE ${qualified(spec.table)}
          SET ${keys.map((key, index) => '"' + key + '"=$' + (index + 2)).join(",")}
          WHERE id=$1 RETURNING ${columns(spec.columns)}`, [id, ...Object.values(body)]);
        if (!updated) throw missing("Catalogue record not found");
        await audit(tx, actor, "CATALOGUE_UPDATED", id, { resource, changes: body });
        return updated;
      });
    },
    async roleBindings(id, { offset, limit }) {
      return (await read(`SELECT "roleId","variantId",origin,"approvedBy",evidence FROM interior_calculator."MaterialRoleBinding"
        WHERE "roleId"=$1 ORDER BY "variantId" LIMIT $2 OFFSET $3`, [id, limit, offset])).rows;
    },
    bindRole(roleId, variantId, body, actor) {
      return change(async tx => {
        const record = await variant(tx, variantId);
        requireManagedOrigin(record.origin, cfg);
        const { rows: [row] } = await tx.query(`INSERT INTO interior_calculator."MaterialRoleBinding" ("roleId","variantId",origin,"approvedBy",evidence)
          VALUES ($1,$2,$3,$4,$5) ON CONFLICT ("roleId","variantId") DO UPDATE
          SET "approvedBy"=EXCLUDED."approvedBy", evidence=EXCLUDED.evidence
          WHERE "MaterialRoleBinding".origin=EXCLUDED.origin RETURNING "roleId","variantId",origin,"approvedBy",evidence`,
          [roleId, variantId, record.origin, actor, body]);
        if (!row) throw httpError(409, "Existing role binding has a different origin");
        await audit(tx, actor, "MATERIAL_COMPATIBILITY_REVIEWED", variantId, { roleId, ...body });
        return row;
      });
    },
    async rates({ offset, limit }) {
      return (await read(`SELECT id,"offerId","materialId",purpose,strategy,"resourceId"
        FROM interior_calculator."Rate" ORDER BY id LIMIT $1 OFFSET $2`, [limit, offset])).rows;
    },
    createRate(body, actor) {
      return change(async tx => {
        let offerId = null, materialId = null, strategy = null, resourceId = null, purpose = "MATERIAL_PURCHASE";
        if (body.kind === "material-purchase") {
          const row = await variant(tx, body.variantId);
          requireManagedOrigin(row.origin, cfg);
          if (!row.active || !row.purchaseUnit) throw new RangeError("An active variant with a purchase unit is required");
          materialId = resourceId = row.id;
        } else if (body.kind === "component-cost") {
          ({ purpose, resourceId } = body);
        } else {
          const { rows: [offer] } = await tx.query('SELECT id,origin,active,strategy,purpose FROM interior_calculator."Offer" WHERE id=$1', [body.offerId]);
          requireManagedOrigin(offer?.origin, cfg);
          if (!offer.active || !["APPROVED_WORK_RATE", "COMPONENT_RATE"].includes(offer.strategy)) {
            throw new RangeError("An active selling offer is required");
          }
          ({ id: offerId, strategy, purpose } = offer);
        }
        const { rows: [row] } = await tx.query(`INSERT INTO interior_calculator."Rate" (id,"offerId","materialId",strategy,purpose,"resourceId")
          VALUES ($1,$2,$3,$4,$5,$6) RETURNING id,"offerId","materialId",purpose,strategy`,
          [body.id, offerId, materialId, strategy, purpose, resourceId]);
        await audit(tx, actor, "RATE_BINDING_CREATED", row.id, { offerId, materialId, purpose, resourceId });
        return row;
      });
    },
    async history(id, { offset, limit }) {
      return (await read(`SELECT id,revision,amount::text,unit,currency,status,origin,active,"approvedBy",to_char("approvedOn", 'YYYY-MM-DD') AS "approvedOn",
        "approvalEvidence",to_char("effectiveFrom", 'YYYY-MM-DD') AS "effectiveFrom",to_char("effectiveTo", 'YYYY-MM-DD') AS "effectiveTo" FROM interior_calculator."RateRevision" WHERE "rateId"=$1
        ORDER BY revision DESC LIMIT $2 OFFSET $3`, [id, limit, offset])).rows;
    },
    async recipes({ offset, limit }) {
      return (await read(`SELECT pr.id,pr."offerId",pr.revision,pr.definition,
        COALESCE((SELECT json_agg(json_build_object('resourceId',t."resourceId",'rateId',t."rateCode",
          'purpose',t.purpose,'quantity',t.quantity::text,'unit',t.unit) ORDER BY t."resourceId")
          FROM interior_calculator."PricingRecipeTerm" t WHERE t."recipeId"=pr.id),'[]'::json) AS terms
        FROM interior_calculator."PricingRecipe" pr ORDER BY pr.id LIMIT $1 OFFSET $2`, [limit, offset])).rows;
    },
    createRecipe(body, actor) {
      return change(async tx => {
        const { rows: [offer] } = await tx.query(`SELECT o.origin,o."formulaId",o.required,o.includes,o.purpose,
          (o."materialId" IS NOT NULL OR o."finishId" IS NOT NULL) AS "hasMaterial" FROM interior_calculator."Offer" o
          JOIN interior_calculator."Rate" r ON r."offerId"=o.id AND r.strategy='COMPONENT_RATE'
          WHERE o.id=$1 AND o.active AND o.strategy='COMPONENT_RATE'`, [body.offerId]);
        requireManagedOrigin(offer?.origin, cfg);
        validateSellingUnit(offer.formulaId, body.unit);
        const { rows: termRates } = await tx.query(`SELECT r.id,r.purpose,r."resourceId",
          coalesce(m.origin,o.origin,first.origin,'CLIENT') AS origin, v."purchaseUnit" FROM interior_calculator."Rate" r
          LEFT JOIN interior_calculator."MaterialVariant" v ON v.id=r."materialId"
          LEFT JOIN interior_calculator."Material" m ON m.id=v."materialId"
          LEFT JOIN interior_calculator."Offer" o ON o.id=r."offerId"
          LEFT JOIN LATERAL (SELECT rr.origin FROM interior_calculator."RateRevision" rr WHERE rr."rateId"=r.id ORDER BY rr.revision LIMIT 1) first ON true
          WHERE r.id=ANY($1::text[]) AND r.purpose IN ('MATERIAL_PURCHASE','LABOUR','INSTALLATION','MATERIAL_CONTRIBUTION','ACCESSORY')
            AND r.strategy IS DISTINCT FROM 'APPROVED_WORK_RATE' AND r.strategy IS DISTINCT FROM 'COMPONENT_RATE'
            AND (r."materialId" IS NULL OR (v.active AND m.active)) AND (r."offerId" IS NULL OR o.active)`,
          [body.terms.map(term => term.rateId)]);
        const rates = new Map(termRates.map(rate => [rate.id, rate]));
        const terms = body.terms.map(term => {
          const rate = rates.get(term.rateId);
          if (!rate?.resourceId || rate.origin !== offer.origin ||
              (rate.purchaseUnit && units[rate.purchaseUnit]?.[0] !== units[term.unit]?.[0])) throw new RangeError("Ineligible recipe source or unit");
          return { ...term, resourceId: rate.resourceId, purpose: rate.purpose };
        });
        if (new Set(terms.map(term => term.resourceId)).size !== terms.length) throw new RangeError("Recipe resources must be unique");
        const coverage = Object.fromEntries(terms.map(term => [term.resourceId, term.components]));
        validateRecipeCoverage(offer, terms, coverage);
        const { rows: [row] } = await tx.query(`INSERT INTO interior_calculator."PricingRecipe" (id,"offerId",revision,definition)
          SELECT $1,$2,COALESCE(max(revision),0)+1,$3 FROM interior_calculator."PricingRecipe" WHERE "offerId"=$2
          RETURNING id,"offerId",revision,definition`,
          [body.id, body.offerId, { currency: "INR", unit: body.unit, markup_fraction: body.markup_fraction, profit_margin: body.profit_margin, coverage }]);
        for (const term of terms) {
          await tx.query(`INSERT INTO interior_calculator."PricingRecipeTerm" ("recipeId","resourceId","rateCode",purpose,quantity,unit)
            VALUES ($1,$2,$3,$4,$5,$6)`, [row.id, term.resourceId, term.rateId, term.purpose, term.quantity, term.unit]);
        }
        await audit(tx, actor, "COMPONENT_RECIPE_CREATED", row.id, { offerId: row.offerId, revision: row.revision });
        return { ...row, terms };
      });
    },
    async quotes({ offset, limit }) {
      return (await read(`SELECT q.id,q."projectId",q."createdAt",s."engineVersion"
        FROM interior_calculator."Quotation" q LEFT JOIN interior_calculator."QuotationSnapshot" s ON s."quoteId"=q.id
        ORDER BY q."createdAt" DESC,q.id LIMIT $1 OFFSET $2`, [limit, offset])).rows;
    },
    async quote(id) {
      const { rows: [row] } = await read(`SELECT q.id,q."projectId",q."createdAt",s."engineVersion",s.frozen
        FROM interior_calculator."Quotation" q LEFT JOIN interior_calculator."QuotationSnapshot" s ON s."quoteId"=q.id WHERE q.id=$1`, [id]);
      if (!row) throw missing("Quotation not found");
      return row;
    },
    async auditEvents({ offset, limit }) {
      return (await read(`SELECT id,"actorId",action,"targetId",detail,"createdAt" FROM interior_calculator."AuditEvent"
        ORDER BY "createdAt" DESC,id LIMIT $1 OFFSET $2`, [limit, offset])).rows;
    },
    read, change,
  };
}

