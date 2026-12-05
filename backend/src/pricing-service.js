import { randomUUID } from "node:crypto";
import { z } from "zod";
import { database, transaction } from "./db.js";
import { audit } from "./admin-audit.js";
import { requireManagedOrigin, validateRecipeCoverage, validateSellingUnit } from "./admin-management.js";
import { databaseConfigured } from "./config.js";
import { httpError } from "./repository.js";
import { deriveWorkRate, isoDate, publishWorkRate } from "./engine/publication.js";

const purpose = value => value === "MATERIAL_CONTRIBUTION" ? "material_work_contribution" : value.toLowerCase();
const effective = `rr.active AND rr.status = 'PUBLISHED' AND rr."effectiveFrom" <= $2::date
  AND (rr."effectiveTo" IS NULL OR rr."effectiveTo" > $2::date)`;
const sourceBindings = `JOIN interior_calculator."Rate" r ON r.id=rr."rateId"
  LEFT JOIN interior_calculator."Offer" o ON o.id=r."offerId"
  LEFT JOIN interior_calculator."MaterialVariant" v ON v.id=r."materialId"
  LEFT JOIN interior_calculator."Material" m ON m.id=v."materialId"`;
const sourceActive = `(r."materialId" IS NULL OR (v.active AND m.active)) AND (r."offerId" IS NULL OR o.active)`;
const recipeDefinition = z.object({ currency: z.string().length(3), unit: z.string(),
  markup_fraction: z.union([z.string(), z.number()]).optional(), profit_margin: z.union([z.string(), z.number()]).optional() });

function sourceRecord(row) {
  return {
    id: row.rateId, revision: row.revision, resource_id: row.resourceId, purpose: purpose(row.purpose),
    origin: row.origin === "DEMO" ? "demo" : row.origin === "CLIENT" ? "client" : "research",
    active: row.active, approval: { reviewed_by: row.approvedBy, evidence: row.approvalEvidence,
      date: row.approvedOn, status: "approved" },
    amount: row.amount, currency: row.currency, unit: row.unit, tax_basis: row.taxBasis,
    effective_from: row.effectiveFrom, effective_to: row.effectiveTo, work_id: row.workId,
    offer_id: row.offerId, variant_id: row.variantCode, formula_id: row.formulaId,
  };
}

async function manualBinding(tx, id, unit, cfg) {
  const { rows: [row] } = await tx.query('SELECT r.strategy,r.purpose,r."offerId",r."materialId",o."formulaId",' +
    ' o.active AS "offerActive",v."purchaseUnit",v.active AND m.active AS "variantActive",coalesce(o.origin,m.origin,first.origin,\'CLIENT\') AS origin, first.unit AS "firstUnit"' +
    ' FROM interior_calculator."Rate" r LEFT JOIN interior_calculator."Offer" o ON o.id=r."offerId"' +
    ' LEFT JOIN interior_calculator."MaterialVariant" v ON v.id=r."materialId"' +
    ' LEFT JOIN interior_calculator."Material" m ON m.id=v."materialId" LEFT JOIN LATERAL (SELECT rr.origin,rr.unit FROM interior_calculator."RateRevision" rr WHERE rr."rateId"=r.id ORDER BY rr.revision LIMIT 1) first ON true WHERE r.id=$1 FOR UPDATE OF r', [id]);
  requireManagedOrigin(row?.origin, cfg);
  if (row.strategy === "APPROVED_WORK_RATE" && row.offerActive) validateSellingUnit(row.formulaId, unit);
  else if (["LABOUR", "INSTALLATION"].includes(row.purpose) && !row.offerId && !row.materialId) {
    if (row.firstUnit && row.firstUnit !== unit) throw new RangeError("A component cost must keep its original unit");
  } else if (row.purpose !== "MATERIAL_PURCHASE" || row.offerId || !row.variantActive || row.purchaseUnit !== unit) {
    throw new RangeError("Draft requires an active selling offer or the material variant's exact purchase unit");
  }
  return row;
}

export function pricingService(cfg, getDb = database, existingTransaction) {
  function transact(work) {
    if (!databaseConfigured(cfg.databaseUrl)) throw httpError(503, "Database configuration is required");
    return existingTransaction ? work(existingTransaction) : transaction(getDb(), work, "serializable");
  }
  return {
    affected(rateId, today) {
      return transact(async tx => {
        const origins = cfg.allowDemo ? ["CLIENT", "DEMO"] : ["CLIENT"];
        const { rows: [source] } = await tx.query(`SELECT rr.id, rr.revision FROM interior_calculator."RateRevision" rr
          WHERE rr."rateId" = $1 AND ${effective} AND rr.origin = ANY($3::interior_calculator."Origin"[])`, [rateId, today, origins]);
        const { rows: affected } = await tx.query(`SELECT rr.id, rr.status, r."offerId", r.strategy,
            bool_or(d."sourceId" IS DISTINCT FROM $3::text) AS "needsReview"
          FROM interior_calculator."RateRevision" rr JOIN interior_calculator."Rate" r ON r.id = rr."rateId"
          JOIN interior_calculator."RateDependency" d ON d."derivedId" = rr.id
          JOIN interior_calculator."RateRevision" s ON s.id = d."sourceId"
          WHERE s."rateId" = $1 AND rr.origin = ANY($2::interior_calculator."Origin"[]) AND rr.status IN ('DRAFT','PUBLISHED')
          GROUP BY rr.id, rr.status, r."offerId", r.strategy ORDER BY rr.id`, [rateId, origins, source?.id ?? null]);
        const { rows: recipes } = await tx.query(`SELECT pr.id FROM interior_calculator."PricingRecipe" pr
          JOIN interior_calculator."Offer" o ON o.id = pr."offerId"
          WHERE o.origin = ANY($2::interior_calculator."Origin"[]) AND EXISTS (
            SELECT 1 FROM interior_calculator."PricingRecipeTerm" t WHERE t."recipeId" = pr.id AND t."rateCode" = $1)
          ORDER BY pr.id`, [rateId, origins]);
        return { sourceRevision: source?.revision ?? null, recipeIds: recipes.map(row => row.id), affected };
      });
    },
    draft(recipeId, actorId, today) {
      return transact(async tx => {
        const { rows: [offer] } = await tx.query(`SELECT o.id, o."workId", o."variantCode", o."formulaId",
            o.includes, o.required, o.purpose, o.origin, o.active, r.id AS target, pr.definition,
            (o."materialId" IS NOT NULL OR o."finishId" IS NOT NULL) AS "hasMaterial"
          FROM interior_calculator."PricingRecipe" pr JOIN interior_calculator."Offer" o ON o.id = pr."offerId"
          JOIN interior_calculator."Rate" r ON r."offerId" = o.id AND r.strategy = 'COMPONENT_RATE'
          WHERE pr.id = $1`, [recipeId]);
        if (!offer?.active || offer.origin === "RESEARCH" || (offer.origin === "DEMO" && !cfg.allowDemo)) {
          throw httpError(404, "Published selling option is unavailable");
        }
        const { rows: terms } = await tx.query(`SELECT "resourceId", "rateCode", purpose, quantity::text, unit
          FROM interior_calculator."PricingRecipeTerm" WHERE "recipeId" = $1 ORDER BY "resourceId"`, [recipeId]);
        validateRecipeCoverage(offer, terms, offer.definition.coverage);
        const { rows } = await tx.query(`SELECT rr.id, rr."rateId", rr.revision, rr.origin, rr.active, rr."approvedBy",
            rr."approvalEvidence", to_char(rr."approvedOn", 'YYYY-MM-DD') AS "approvedOn", rr.amount::text, rr.currency, rr.unit, rr."taxBasis",
            to_char(rr."effectiveFrom", 'YYYY-MM-DD') AS "effectiveFrom", to_char(rr."effectiveTo", 'YYYY-MM-DD') AS "effectiveTo", r."resourceId", r.purpose, r."offerId",
            o."workId", o."variantCode", o."formulaId"
          FROM interior_calculator."RateRevision" rr ${sourceBindings}
          WHERE rr."rateId" = ANY($1::text[]) AND ${effective} AND rr.origin = $3 AND ${sourceActive}`, [terms.map(term => term.rateCode), today, offer.origin]);
        const source = new Map(rows.map(row => [row.rateId, row]));
        const recipe = { ...recipeDefinition.parse(offer.definition), id: offer.target, offer_id: offer.id,
          variant_id: offer.variantCode, work_id: offer.workId, formula_id: offer.formulaId, includes: offer.includes,
          terms: terms.map(term => {
            const ref = source.get(term.rateCode);
            if (!ref) throw new RangeError("Missing eligible source rate for " + term.resourceId);
            return { resource_id: term.resourceId, purpose: purpose(term.purpose),
              rate_ref: { id: ref.rateId, revision: ref.revision }, quantity_per_work_unit: { value: term.quantity, unit: term.unit } };
          }),
        };
        const draft = deriveWorkRate(recipe, rows.map(sourceRecord), today, { allowDemo: cfg.allowDemo });
        const id = randomUUID();
        const { rows: [row] } = await tx.query(`INSERT INTO interior_calculator."RateRevision"
            (id,"rateId",revision,amount,unit,currency,status,origin,active,"effectiveFrom",includes,provenance)
          SELECT $1,$2,COALESCE(max(revision),0)+1,$3,$4,$5,'DRAFT',$6,false,$7,$8,$9
          FROM interior_calculator."RateRevision" WHERE "rateId" = $2 RETURNING id,revision,status`,
          [id, offer.target, draft.rate.amount, draft.rate.unit, draft.rate.currency, offer.origin, today, draft.rate.includes, { recipeId, draft }]);
        await tx.query(`INSERT INTO interior_calculator."RateDependency" ("derivedId","sourceId") SELECT $1,unnest($2::text[])`,
          [id, rows.map(item => item.id)]);
        await audit(tx, actorId, "RATE_DRAFT_CREATED", id, { recipeId });
        return row;
      });
    },
    manualDraft(rateId, body, actorId, today) {
      return transact(async tx => {
        const binding = await manualBinding(tx, rateId, body.unit, cfg);
        const { rows: [row] } = await tx.query('INSERT INTO interior_calculator."RateRevision"' +
          ' (id,"rateId",revision,amount,unit,currency,status,origin,active,"effectiveFrom",includes,provenance)' +
          ' SELECT $1,$2,COALESCE(max(revision),0)+1,$3,$4,\'INR\',\'DRAFT\',$5,false,$6,$7,$8' +
          ' FROM interior_calculator."RateRevision" WHERE "rateId"=$2 RETURNING id,revision,status',
          [randomUUID(), rateId, body.amount, body.unit, binding.origin, today, [],
            { method: "manual", draftedBy: actorId }]);
        await audit(tx, actorId, "RATE_DRAFT_CREATED", row.id, { rateId });
        return row;
      });
    },
    retire(revisionId, evidence, actorId, today) {
      return transact(async tx => {
        const { rows: [stored] } = await tx.query(`SELECT origin,status,active,
          to_char("effectiveFrom", 'YYYY-MM-DD') AS "effectiveFrom",to_char("effectiveTo", 'YYYY-MM-DD') AS "effectiveTo"
          FROM interior_calculator."RateRevision" WHERE id=$1 FOR UPDATE`, [revisionId]);
        requireManagedOrigin(stored?.origin, cfg);
        if (stored.status !== "PUBLISHED" || !stored.active || (stored.effectiveTo && stored.effectiveTo <= today)) {
          throw httpError(409, "Only a current or scheduled published revision can be retired");
        }
        const keepHistory = stored.effectiveFrom < today;
        const { rows: [row] } = await tx.query(`UPDATE interior_calculator."RateRevision"
          SET status=CASE WHEN $2 THEN status ELSE 'RETIRED' END,active=$2,
            "effectiveTo"=CASE WHEN $2 THEN $3::date ELSE "effectiveTo" END
          WHERE id=$1 RETURNING id,revision,status,to_char("effectiveTo", 'YYYY-MM-DD') AS "effectiveTo"`,
          [revisionId, keepHistory, today]);
        await audit(tx, actorId, "RATE_RETIRED", revisionId, { evidence, date: today });
        return row;
      });
    },
    publish(draftId, { effectiveFrom, evidence }, actorId, today) {
      return transact(async tx => {
        const start = isoDate(effectiveFrom, "effective_from");
        const { rows: [stored] } = await tx.query(`SELECT rr.status, rr.origin, rr."rateId", rr.revision, rr.provenance, rr.unit, rr.includes, r.strategy, o.active AS "offerActive", o.origin AS "offerOrigin"
          FROM interior_calculator."RateRevision" rr JOIN interior_calculator."Rate" r ON r.id = rr."rateId"
          LEFT JOIN interior_calculator."Offer" o ON o.id=r."offerId" WHERE rr.id = $1 FOR UPDATE OF rr`, [draftId]);
        requireManagedOrigin(stored?.origin, cfg);
        if (stored.status !== "DRAFT") throw httpError(404, "Pricing draft not found");
        if (start < today) throw new RangeError("Price publication cannot start before approval");
        const { rows: [latest] } = await tx.query('SELECT max(revision) AS revision' +
          ' FROM interior_calculator."RateRevision" WHERE "rateId"=$1 AND status <> \'DRAFT\'', [stored.rateId]);
        if (stored.revision <= (latest.revision ?? 0)) throw httpError(409, "A later price revision is already published");
        let includes = stored.includes;
        if (stored.strategy === "COMPONENT_RATE") {
          if (!stored.offerActive || stored.offerOrigin !== stored.origin) throw new RangeError("Component offer is inactive or ineligible");
          const draft = stored.provenance?.draft;
          if (!draft) throw new RangeError("Draft is missing recipe provenance");
          const { rows: sources } = await tx.query(`SELECT rr."rateId",rr.revision FROM interior_calculator."RateRevision" rr ${sourceBindings}
            WHERE rr."rateId"=ANY($1::text[]) AND ${effective} AND rr.origin=$3 AND ${sourceActive}`,
            [draft.rate.dependencies.map(dep => dep.id), start, stored.origin]);
          publishWorkRate(draft, {
            revision: stored.revision, existing_revisions: [latest.revision ?? 0],
            policy: { id: "single-super-admin", authorized_reviewers: [actorId] },
            active_revisions: Object.fromEntries(sources.map(row => [row.rateId, row.revision])),
            approval: { reviewed_by: actorId, date: today, evidence, status: "approved" },
            effective_from: start, published_on: today,
          });
        } else {
          if (stored.provenance?.method !== "manual") throw new RangeError("Draft is missing manual pricing provenance");
          const binding = await manualBinding(tx, stored.rateId, stored.unit, cfg);
          if (binding.origin !== stored.origin) throw new RangeError("Rate origin and draft differ");
          if (binding.offerId) {
            const { rows: [offer] } = await tx.query('SELECT includes FROM interior_calculator."Offer" WHERE id=$1', [binding.offerId]);
            includes = offer.includes;
          }
        }
        const { rows: current } = await tx.query(`SELECT rr.id,to_char(rr."effectiveFrom", 'YYYY-MM-DD') AS "effectiveFrom" FROM interior_calculator."RateRevision" rr
          WHERE rr."rateId" = $1 AND ${effective} FOR UPDATE`, [stored.rateId, start]);
        if (current.some(row => row.effectiveFrom >= start)) throw new RangeError("Publication overlaps an existing revision");
        await tx.query(`UPDATE interior_calculator."RateRevision" SET "effectiveTo" = $1 WHERE id = ANY($2::text[])`, [start, current.map(row => row.id)]);
        const { rows: [row] } = await tx.query(`UPDATE interior_calculator."RateRevision"
          SET status = 'PUBLISHED', active = true, "effectiveFrom" = $2, "approvedOn" = $3, "approvedBy" = $4,
            "approvalEvidence" = $5, provenance = $6, includes = $7 WHERE id = $1 RETURNING id,revision,status`,
          [draftId, start, today, actorId, evidence, { ...stored.provenance, policyId: "single-super-admin" }, includes]);
        await audit(tx, actorId, "RATE_PUBLISHED", draftId, { effectiveFrom: start, policyId: "single-super-admin" });
        return { ...row, effectiveFrom: start };
      });
    },
  };
}



