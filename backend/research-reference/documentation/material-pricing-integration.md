# Material pricing integration

## Import and approval sequence

Export material specifications and immutable source price rows with stable IDs. Stage the export against `master/material-import-schema.json` using `scripts/material_pricing.py::validate_import`. Keep the original source row, stage status and mapping errors available to the administrator. The purchase rate is per `purchase_unit`, and `pack_size` describes the contents in a separate physical unit. For example, a rate per carton of four tiles uses `purchase_unit=carton` and pack contents of four each. A per-litre price and a four-litre pack retain both units. Keep the packaging choice and gross purchasable quantity explicit.

Resolve the staged material to its canonical material ID and work-specific role. Bind material variant, supplier SKU and exact rate revision. Mark it approved only with reviewer evidence. Manufacturer examples in the knowledge base are candidate facts. Rows with no selection remain unresolved. Source active status is separate from offer activation and quotation approval. Empty or invalid numeric prices report a staging error. Only an explicitly supplied zero is a valid zero rate.

A production importer will need to map the actual export columns, purchase units, pack conventions, price precision, effective periods and `rate_revision` semantics. The sample fixture is a contract check. Real records have yet to be supplied for this dry run.

## Rate categories

| Record | Scope | Consumer |
| --- | --- | --- |
| Raw material purchase | Supplier material and purchase unit | BOM procurement and approved material contribution recipes |
| Finished-work selling | Canonical work, offer, exact variant and measurement formula | Approved work-rate quotes |
| Material work contribution | A defined offer and quantity basis, including any scoped cost inclusions | Component rate draft |
| Accessory | Purchased or installed scope for one option | Explicit add-on or a declared included component |
| Labour | Approved operation and charging unit | BOM recipe or scoped component |
| Installation | Defined fitted operation and measured basis | Separately charged line or included component |

Each record has an immutable price revision and recorded approval. A manufacturer catalogue value, archived competitor rate or synthetic fixture has its own provenance and does not become a client rate. Offer resolution validates exact canonical work, offer, variation and formula before calculating. A rate unit cannot cross physical dimensions. `each`, `package`, `sheet`, `roll`, `bag` and `carton` retain distinct count dimensions. Explicit pack conversions bridge contents and outer packaging.

## Component drafts and publication

Each recipe term has an approved resource and rate revision, a tagged quantity per one selling unit and an explicit cost purpose. Multiply using the rate’s compatible unit, sum contributions, and apply any approved commercial profit basis. The generated draft carries the exact dependency revisions and the underlying prices. Direct material purchase rates support approved consumption coefficients. Material-work contributions can already express a charge per work unit, so the term records that basis explicitly. The designer verifies component overlap, approved coverage and all included or excluded costs.

Changing a source material rate marks dependent drafts stale. Recalculate a new draft and route it to an authorized reviewer. Publishing requires a configured policy, recorded approval, a fresh dependency set, a new revision and effective date. The default prototype behavior leaves existing published selling rates selected until an approved offer update. Historical quotes retain the original revision and frozen result. When implementing persistence, enforce approval and publisher permissions transactionally, reject duplicate revisions in storage, and retire or schedule old offers deliberately.

## Readiness

The schema, staging validator, quote guardrails and fixture-based revision workflow are ready for a dry run. Production enablement depends on validating the actual export, approving role/SKU mappings and sales rules, and implementing server-managed project/asset identities, authorization, immutable storage and approval workflows.

