# Calculation engine specification

Phase 3 contract version 3.0.0. The prior specification is archived under `sources/phase2-master/`. Customer quotes use only measurements, choices and optional accessories. Cost and supplier records are managed by the designer and resolved from trusted data.

## New quotation boundary

Call `calculation_engine.estimate(request, catalogue=trusted_catalogue, as_of=server_date)`. Authorize the project and user before calling. The request may carry the project ID and selected lines. Each line carries its own ID, an asset selector, the canonical work ID, an offer ID, a variant ID, and customer measurement inputs as required. The strategy is resolved from the offer. If provided by the client it must agree with the offer. The server calculates the quote date and chooses the catalogue and applicable rate revision.

The trusted catalogue contains a canonical work ID registry, project asset aliases, offers, immutable rate revisions, currency, commercial policy and approved profiles when needed. Each asset entry names one canonical asset in an authorized project and declares permitted offers. Resolve all aliases to the same physical asset before quoting. The engine derives the scope key from the project ID and canonical asset ID. It rejects a second use of an offer on that scope and a second charge for the same cost component on that scope, even when the rate or line IDs differ. The integration must reconcile adjacent takeoffs, overlapping physical areas, and bundled components when creating asset IDs. The engine has no site geometry for independently registered assets.

A live rate must match the offer’s work ID, offer ID, selected material variant, measurement formula, strategy and purpose. It must use the quote’s currency and tax-exclusive basis, carry recorded approval, and be active on the server date. The interval includes its start date and excludes its optional end date. References or fixtures cannot enter the live quote rate book. An absent rate or quantity leaves the payable total unset. Empty requests are rejected.

## Measurement families

| Family | Quantity basis | Output |
| --- | --- | --- |
| FRONT_AREA | Width × height × identical unit count | m² |
| SURFACE_AREA | Approved measured area or rectangular dimensions × identical surface count | m² |
| RUNNING_LENGTH | Approved length × identical run count | m |
| PER_UNIT | Number of selected units | each |
| FIXED_PRICE | Number of selected complete packages | package |
| NET_WALL_AREA | Wall area minus approved openings, multiplied by identical wall count | m² |
| CABINET_BOM | Internal geometry and quantities under a named profile and revision | Unit-tagged resource quantities |
| SPECIALIZED | Individually defined work basis | Scope pending |

For rectangular wall openings, the engine checks width and height against the wall. Multiple openings require local x and y coordinates for each rectangle. A single opening can omit both coordinates. Positioned openings must fit inside the wall and have no positive-area intersections. Touching is allowed. Irregular shapes, overlapping geometry and trade-specific deductions require an approved takeoff before pricing. The quote input schema defines the rectangle fields and positional requirements. The engine validates geometry in converted units.

Deep Cleaning’s benchmark offer prices one source cleaning selection as one package. The raw displayed unit and amount stay available alongside that normalized offer. No global each-to-package conversion is defined. The offline catalogue audit calls the actual calculation kernel with the archived inputs. It rounds the exact extended reference amount directly to whole INR using half-up rounding. Live quotes use two decimal places.

## Cost strategies and completeness

- `APPROVED_WORK_RATE` resolves an exact client-approved tax-exclusive selling rate or scoped accessory/service amount for the offer.
- `COMPONENT_RATE` resolves an explicitly published selling revision. Draft recipes and incomplete contribution inputs are outside live pricing. Supplier cost changes trigger a stale dependency check and draft recalculation.
- `BOM_COST_PLUS` calculates one approved asset at a time. It reads fabrication inputs, procurement and every required component from server-owned data. The approved recipe declares its complete scope, mandatory components, applicable quantities and review evidence. Unpriced resources and missing procurement inputs leave the total unset. Selected exclusions and hardware applicability are part of recipe review.

A line has one strategy. A run combines work-rate offers or prices one complete internal BOM asset. Neither strategy adds the other's totals to a single scope. Preserve net area and gross purchase quantities separately. `gross_stock` comes from an approved nesting plan. `approved_gross` is a separate approved purchasing quantity keyed by component. Labour and related service quantities can come from approved BOM output. Trust the profile and recipe only after verifying the complete assembly and explicit exclusions.

Apply decimal arithmetic to quantities and prices. Round extended prices to the currency precision, add overhead, then apply either markup on cost or a target profit margin. After profit, apply approved discount and tax. For a cost of ₹100, 20% markup yields ₹120 and 20% margin yields ₹125 before discount and tax. Reject a second profit charge when the selling rate already includes it. Commercial values remain explicit and designer-owned.

## Snapshots and repeatability

Persist the result and its trusted snapshot as immutable records. The snapshot contains engine version, original date, selected scope and bindings, resolved quantities and rate records or references, exact profile catalogue when applicable, commercial inputs, and the frozen calculated result. Replay renders the frozen result so future rate or recipe edits cannot change a historical quote. A subsequent quote resolves currently eligible revisions. Implement storage uniqueness for rate ID/revision and quote snapshot identity in the future integration.

Run the full offline suite from the project workspace.

```powershell
& ./.venv/Scripts/python.exe -X utf8 scripts/run_phase3.py
```

See [material pricing integration](material-pricing-integration.md) for rate and import contracts, and the [Phase 3 report](../research-report-phase-3.md) for required fixtures and evidence.

