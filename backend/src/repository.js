import { randomUUID } from "node:crypto";
import { database, query, transaction } from "./db.js";
import { audit } from "./admin-audit.js";
import { databaseConfigured } from "./config.js";

export const httpError = (status, message) => Object.assign(new Error(message), { status });

const offers = `
  SELECT o.id, o."workId" AS "workCode", o."variantCode", o.name, o."formulaId" AS formula, o."configurationId",
    o.active, o.origin, o.strategy, o.purpose, o.required, o.includes, o."publicInclusions",
    CASE WHEN m.id IS NOT NULL THEN json_build_object('id', m.id, 'name', m.name) END AS material,
    CASE WHEN f.id IS NOT NULL THEN json_build_object('id', f.id, 'name', f.name) END AS finish
  FROM interior_calculator."Offer" o
  JOIN interior_calculator."Work" w ON w.id = o."workId"
  LEFT JOIN interior_calculator."MaterialVariant" m ON m.id = o."materialId"
  LEFT JOIN interior_calculator."Material" mm ON mm.id = m."materialId"
  LEFT JOIN interior_calculator."MaterialVariant" f ON f.id = o."finishId"
  LEFT JOIN interior_calculator."Material" fm ON fm.id = f."materialId"
  WHERE o.active AND w.active AND o.origin = ANY($1::interior_calculator."Origin"[])
    AND o.strategy IN ('APPROVED_WORK_RATE', 'COMPONENT_RATE')
    AND o.purpose IN ('FINISHED_WORK', 'ACCESSORY', 'INSTALLATION', 'SERVICE')
    AND (o."materialId" IS NULL OR (m.active AND mm.active AND mm.origin = ANY($1::interior_calculator."Origin"[])))
    AND (o."finishId" IS NULL OR (f.active AND fm.active AND fm.origin = ANY($1::interior_calculator."Origin"[])))
`;

const workColumns = `w.id, w.name, json_build_object('id', c.id, 'name', c.name) AS category,
  COALESCE((SELECT json_agg(json_build_object('id', wc.id, 'roomTypeId', wc."roomTypeId", 'family', wc.family)
    ORDER BY wc.id) FROM interior_calculator."WorkConfiguration" wc WHERE wc."workId" = w.id), '[]'::json) AS configurations`;
const workTables = 'FROM interior_calculator."Work" w JOIN interior_calculator."WorkCategory" c ON c.id = w."categoryId"';
const owned = `((p."ownerId" = $1::uuid AND p.origin = 'CLIENT') OR
  ($2::boolean AND p."ownerId" IS NULL AND p.origin = 'DEMO'))`;

export function postgresRepository(cfg, getDb = database) {
  const origins = cfg.allowDemo ? ["CLIENT", "DEMO"] : ["CLIENT"];
  function db() {
    if (!databaseConfigured(cfg.databaseUrl)) throw httpError(503, "Database configuration is required");
    return getDb();
  }
  async function rates(tx, ids, date) {
    const result = await tx.query(`
      SELECT rr.id, rr.revision, rr.amount::text AS amount, rr.unit, rr.currency, rr."taxBasis", rr.status,
        rr.origin, rr.active, rr."approvedBy", to_char(rr."approvedOn", 'YYYY-MM-DD') AS "approvedOn", rr."approvalEvidence",
        to_char(rr."effectiveFrom", 'YYYY-MM-DD') AS "effectiveFrom", to_char(rr."effectiveTo", 'YYYY-MM-DD') AS "effectiveTo", rr.includes,
        r."offerId", r.purpose, r.strategy,
        (SELECT count(*)::int FROM interior_calculator."RateDependency" d WHERE d."derivedId" = rr.id) AS "dependencyCount"
      FROM interior_calculator."RateRevision" rr JOIN interior_calculator."Rate" r ON r.id = rr."rateId"
      WHERE rr.status = 'PUBLISHED' AND rr.active AND rr.origin = ANY($1::interior_calculator."Origin"[])
        AND rr."approvedOn" <= $3::date AND rr."effectiveFrom" <= $3::date
        AND (rr."effectiveTo" IS NULL OR rr."effectiveTo" > $3::date) AND r."offerId" = ANY($2::text[])
    `, [origins, ids, date]);
    return result.rows;
  }
  async function loadQuote(tx, projectId, userId, date, lineAssetIds) {
    if (!userId && !cfg.allowDemo) throw httpError(401, "Sign in to access a quotation project");
    const params = [userId, cfg.allowDemo, projectId];
    const { rows: [project] } = await tx.query(`SELECT p.id, p.origin, p."propertyTypeId", p.currency, p.commercial
      FROM interior_calculator."Project" p WHERE ${owned} AND p.id = $3`, params);
    if (!project) throw httpError(404, "Project not found");
    const { rows: rooms } = await tx.query(`SELECT id, name FROM interior_calculator."ProjectRoom"
      WHERE "projectId" = $1 ORDER BY id`, [projectId]);
    const { rows: assets } = await tx.query(`
      SELECT a.id, a."scopeKey" AS "canonicalId", a."roomId", a.label
      FROM interior_calculator."WorkAsset" a JOIN interior_calculator."ProjectRoom" r ON r.id = a."roomId"
      WHERE r."projectId" = $1 AND ($2::text[] IS NULL OR a.id = ANY($2::text[])) ORDER BY a.id`, [projectId, lineAssetIds ?? null]);
    const { rows: links } = await tx.query(`SELECT "assetId", "offerId" FROM interior_calculator."AssetOffer"
      WHERE "assetId" = ANY($1::text[]) ORDER BY "offerId"`, [assets.map(asset => asset.id)]);
    const { rows: visible } = await tx.query(offers + ' AND o.id = ANY($2::text[]) ORDER BY o.id',
      [origins, links.map(link => link.offerId)]);
    const ids = new Set(visible.map(offer => offer.id));
    const byAsset = Map.groupBy(links.filter(link => ids.has(link.offerId)), link => link.assetId);
    const data = { id: project.id, demo: project.origin === "DEMO", propertyTypeId: project.propertyTypeId,
      currency: project.currency, discount: project.commercial.discount, tax: project.commercial.tax, rooms,
      assets: assets.map(asset => ({ ...asset, offers: (byAsset.get(asset.id) ?? []).map(link => link.offerId) })), offers: visible };
    if (date) data.rates = await rates(tx, [...ids], date);
    return data;
  }

  const read = (sql, values) => query(db(), sql, values);
  const readSettings = async (connection, keys) => {
    const { rows } = await connection.query('SELECT key,value FROM interior_calculator."AppSetting" WHERE key=ANY($1::text[])', [keys]);
    return Object.fromEntries(rows.map(({ key, value }) => [key, value]));
  };
  const estimatorOffers = async (tx, ids) => (await tx.query(offers + " AND o.id = ANY($2::text[])", [origins, ids])).rows;
  const estimatePricing = (keys, date, select) => transaction(db(), async tx => {
    const template = select(await readSettings(tx, keys));
    const ids = template.scopes.filter(scope => !scope.unmapped).map(scope => scope.offerId);
    if (!ids.length) return { template, offers: [], rates: [] };
    const selected = await estimatorOffers(tx, ids);
    return { template, offers: selected, rates: await rates(tx, selected.map(offer => offer.id), date) };
  }, "repeatable read");
  return {
    ping: () => read("SELECT 1"),
    roomTypes: async () => (await read('SELECT id, name FROM interior_calculator."RoomType" WHERE active ORDER BY name')).rows,
    async catalogue({ search, category, room, page, limit }) {
      return (await read(`SELECT ${workColumns} ${workTables}
        WHERE w.active AND ($1::text IS NULL OR w.name ILIKE '%' || $1 || '%')
        AND ($2::text IS NULL OR w."categoryId" = $2)
        AND ($3::text IS NULL OR EXISTS (SELECT 1 FROM interior_calculator."WorkConfiguration" wc
          WHERE wc."workId" = w.id AND wc."roomTypeId" = $3))
        ORDER BY w.id LIMIT $4 OFFSET $5`, [search ?? null, category ?? null, room ?? null, limit, (page - 1) * limit])).rows;
    },
    work: async id => (await read(`SELECT ${workColumns} ${workTables} WHERE w.active AND w.id = $1`, [id])).rows[0],
    options: async workId => (await read(offers + ' AND o."workId" = $2 ORDER BY o.id', [origins, workId])).rows,
    async materials({ search, category, page, limit }, id) {
      return (await read(`SELECT m.id, m.name, json_build_object('id', c.id, 'name', c.name) AS category,
        COALESCE((SELECT json_agg(json_build_object('id', v.id, 'name', v.name, 'grade', v.grade) ORDER BY v.id)
          FROM interior_calculator."MaterialVariant" v WHERE v."materialId" = m.id AND v.active), '[]'::json) AS variants
        FROM interior_calculator."Material" m JOIN interior_calculator."MaterialCategory" c ON c.id = m."categoryId"
        WHERE m.active AND m.origin = ANY($1::interior_calculator."Origin"[])
          AND ($2::text IS NULL OR m.name ILIKE '%' || $2 || '%') AND ($3::text IS NULL OR m."categoryId" = $3)
          AND ($4::text IS NULL OR m.id = $4) ORDER BY m.id LIMIT $5 OFFSET $6`,
        [origins, search ?? null, category ?? null, id ?? null, limit, (page - 1) * limit])).rows;
    },
    settings: keys => readSettings({ query: read }, keys),
    estimatePricing, estimatorOffers,
    bhkPricing: (propertyTypeId, date, select) => {
      const key = "bhk-template:" + propertyTypeId;
      return estimatePricing([key], date, settings => select(settings[key]));
    },
    previewData: (offerId, date) => transaction(db(), async tx => {
      const { rows: [offer] } = await tx.query(offers + " AND o.id = $2", [origins, offerId]);
      if (!offer) throw httpError(404, "Selling option not found");
      return { currency: "INR", rooms: [{ id: "preview", name: "Preview" }],
        assets: [{ id: "preview", roomId: "preview", canonicalId: "preview", offers: [offerId] }],
        offers: [offer], rates: await rates(tx, [offerId], date) };
    }, "repeatable read"),
    async projects(userId) {
      if (!userId && !cfg.allowDemo) return [];
      return (await read(`SELECT p.id, p."propertyTypeId", t.name FROM interior_calculator."Project" p
        JOIN interior_calculator."PropertyType" t ON t.id = p."propertyTypeId"
        WHERE ${owned} ORDER BY p.id LIMIT 100`, [userId, cfg.allowDemo])).rows;
    },
    project: (id, userId) => transaction(db(), tx => loadQuote(tx, id, userId), "repeatable read"),
    quoteData: (id, userId, date, ids) => transaction(db(), tx => loadQuote(tx, id, userId, date, ids), "repeatable read"),
    registerAsset: (projectId, roomId, input, actorId) => transaction(db(), async tx => {
      const { rows: [room] } = await tx.query(`SELECT r."roomTypeId" FROM interior_calculator."ProjectRoom" r
        JOIN interior_calculator."Project" p ON p.id = r."projectId" WHERE r.id = $1 AND p.id = $2 AND p.origin = 'CLIENT'`, [roomId, projectId]);
      if (!room) throw httpError(404, "Project room not found");
      const unique = [...new Set(input.offerIds)];
      const eligible = await tx.query(offers + ` AND o.origin = 'CLIENT' AND o.id = ANY($2::text[])
        AND (o."configurationId" IS NULL OR EXISTS (SELECT 1 FROM interior_calculator."WorkConfiguration" wc
          WHERE wc.id = o."configurationId" AND wc."roomTypeId" = $3))`, [origins, unique, room.roomTypeId]);
      if (eligible.rowCount !== unique.length) throw httpError(422, "Offer is incompatible with this room");
      const id = randomUUID();
      await tx.query(`INSERT INTO interior_calculator."WorkAsset" (id, "roomId", label, "scopeKey") VALUES ($1,$2,$3,$4)`,
        [id, roomId, input.label, input.scopeKey.trim().toLowerCase()]);
      await tx.query(`INSERT INTO interior_calculator."AssetOffer" ("assetId", "offerId") SELECT $1, unnest($2::text[])`, [id, unique]);
      await audit(tx, actorId, "WORK_ASSET_REGISTERED", id, { projectId, roomId, offerIds: unique });
      return { id, label: input.label };
    }),
    saveQuote: (request, userId, date, calculation) => transaction(db(), async tx => {
      const project = await loadQuote(tx, request.projectId, userId, date, request.lines.map(line => line.assetId));
      if (project.demo) throw httpError(403, "Demo estimates cannot be finalized");
      const { result, snapshot } = calculation(request.lines, project);
      if (result.status !== "calculated") throw httpError(422, "Complete the estimate before finalizing");
      const id = randomUUID();
      await tx.query('INSERT INTO interior_calculator."Quotation" (id, "projectId") VALUES ($1,$2)', [id, project.id]);
      await tx.query(`INSERT INTO interior_calculator."QuotationLine" ("quoteId", "lineId", "rateRevisionId", detail)
        SELECT $1, line.id, line."rateRevisionId", data.item
        FROM jsonb_array_elements($2::jsonb) AS data(item)
        CROSS JOIN LATERAL jsonb_to_record(data.item) AS line(id text, "rateRevisionId" text)`, [id, JSON.stringify(snapshot.lines)]);
      await tx.query(`INSERT INTO interior_calculator."QuotationSnapshot" ("quoteId", "engineVersion", frozen)
        VALUES ($1,$2,$3)`, [id, snapshot.engineVersion, snapshot]);
      await tx.query(`INSERT INTO interior_calculator."QuotationStatusEvent" (id, "quoteId", status, "actorId")
        VALUES ($1,$2,'FINALIZED',$3)`, [randomUUID(), id, userId]);
      return { id, estimate: result };
    }, "serializable"),
    async replayQuote(id, userId) {
      const { rows: [record] } = await read(`SELECT qs.frozen FROM interior_calculator."QuotationSnapshot" qs
        JOIN interior_calculator."Quotation" q ON q.id = qs."quoteId"
        JOIN interior_calculator."Project" p ON p.id = q."projectId"
        WHERE qs."quoteId" = $1 AND p."ownerId" = $2`, [id, userId]);
      return record?.frozen.result ?? null;
    },
  };
}





