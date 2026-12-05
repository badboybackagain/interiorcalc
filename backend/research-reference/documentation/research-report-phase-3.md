# InteriorCalculator Phase 3 audit and readiness report

Research date 2 December 2026. Phase 3 resolves the catalogue and pricing audit issues, adds a staging contract for material and price data, and supplies estimator formulas for the remaining priority trades. The original source snapshots and reference rates were retained. The Phase 2 master files updated for this phase have preserved copies under `sources/phase2-master/`.

## Catalogue integration

All 90 source rows ran through the calculation engine with the captured dimensions, quantities, units and reference rates. The result was **90 passed and 0 failed** across the existing 74 labels and 72 canonical work items. The benchmark multiplies the engine’s converted quantity and captured rate and rounds to the whole rupee directly, using half-up rounding. Live pricing uses two decimal places.

Deep Cleaning now has an explicit package offer. The source still records `each` and ₹12,000. The replay prices one package at ₹12,000. This correction applies to that offer and leaves all other units subject to dimension compatibility. Row-level calculations, expected values, quantities and failure fields are in `master/catalogue-integration-results.json`. [Archived quote builder source](https://enteriors.in/calculators/home-interior-quote/)

## Pricing and audit fixes

Production resolution rejects empty quotes, inactive or unapproved rates, rates outside their effective period, and rate revisions that fail the work, offer, material variant or formula binding. Project assets resolve to server-controlled physical scope IDs. Duplicated offers and charge components are detected on that scope. BOM requests use the approved profile’s mandatory cost plan. An omitted component rate or unknown purchasing quantity leaves the total unset.

Three pricing strategies were tested with isolated fixture rates. Direct client work rates and approved published component rates can be quoted by customer measurement. Component recipes keep exact material and service dependencies, and a source revision change invalidates stale drafts. Publication needs a policy, an authorized reviewer, documented approval and a new revision. BOM cost plus uses approved resources and supports either markup or profit margin. Saved quotes replay the original frozen result after later prices change.

## Priority work coverage

The work coverage matrix keeps the archived catalogue separate from additional research. The priority list has ten trade rows because gypsum and POP are distinct systems. Each row identifies its work calculation, material method where available, specific example and outstanding takeoff decisions.

| Work | Estimation basis and evidence |
| --- | --- |
| Wall painting | Net wall area with bounded, nonoverlapping rectangular openings. Archived Royale Luxury Emulsion data gives a separate one-coat and two-coat coverage range and labelled packs. [Asian Paints product sheet](https://www.asianpaints.com/content/dam/asianpaints/website/products/pis-files-2/royale-luxury-emulsion.pdf#page=1) |
| Ceiling painting | Exposed area and the chosen ceiling product’s coat and film-thickness coverage. N508 is a US-market comparison with coverage of approximately 400–450 ft² per US gallon at its recommended film thickness. [Ceiling paint sheet](https://media.benjaminmoore.com/WebServices/prod/FinalProductAssets/production/SellSheets/Waterborne_Ceiling_Paint_Sell_Sheet_SB.pdf#page=1) |
| Wallpaper | Area for a custom offer, with a separate full-drop roll estimate for uninterrupted walls and straight or random matches. The example roll is 20.5 in × 20 ft with a 20.5 in straight repeat. Openings, drop matches and cut reuse require a layout. [York product](https://www.yorkwallcoverings.com/products/synchronized-wallpaper) · [Installation guide](https://yorkwallcoverings.com/pages/installation-guide) |
| Flooring and tiles | Measured area and whole cartons from product coverage and explicit waste. Orientbell 10201 specifies four 600 × 600 mm tiles and 1.44 m² per carton. Confirm the actual cut layout and grout and adhesive yields. [Orientbell 10201](https://www.orientbell.com/10201) |
| Skirting | Sum installed runs and subtract approved deductions. Price by length with approved piece yield, or account for shared offcuts in the flooring procurement. [Orientbell installation guide](https://www.orientbell.com/blog/how-to-tile-a-floor/) |
| Gypsum false ceiling | Measured surface with separate face and drop quantities where the offer calls for them. Gypboard Plain’s published nominal dimensions support a board quantity allowance. The selected framing, hangers, fastening and jointing require a system takeoff. [Gypboard PB01](https://www.gyproc.in/pdf/PB01_Gypboard%C2%AE%20Plain.pdf#page=1) |
| POP false ceiling | Measured surface. Material purchasing requires the selected system’s coverage at the approved thickness or an installer takeoff. No generic POP mass coefficient is stored. [Gyproc ceiling guidance](https://www.gyproc.in/homeowners/designer-false-ceiling) |
| Wall panelling | Measured surface, usable cover width and approved panel layout. WoodUpp Akupanel gives a 2,400 × 600 mm product example. Its stated fixing count applies to the cited installation. [WoodUpp technical sheet](https://woodupp.com/wp-content/uploads/2025/01/Akupanel-Datasheet.pdf#page=6) |
| Electrical points | Count of defined installed points and separate quantities from the electrician’s recipe. The Allzy example is a one-module switch with product-specific packaging. Cable, conduit, boxes, plates and labour require approved schedules. [Legrand catalogue](https://cdn.legrand.co.in/legrand/public/PDF/downloads/switches-and-accessories/new/allzy.pdf#page=16) |
| Glass partitions | Surface work rate and approved individual pane-area arithmetic. Sleek’s indexed profile limit of up to 13.52 mm is product compatibility evidence. Fabrication, glass selection and support details require approval for the actual installation. [Saint-Gobain Sleek](https://in.saint-gobain-glass.com/hardware-solutions/clipper-modular-glass-partitions/sg-clipper-sleek) |

Nine new sources were captured locally, including three PDFs. The paint and gypsum PDF measurement pages were rendered and checked. Five direct captures were blocked or returned an unusable response. The exact York product, WoodUpp product and datasheet, Legrand catalogue, and Saint-Gobain Sleek specifications were reviewed from indexed official evidence. The local York installation guide and Legrand product page provide supplementary evidence. The source registry retains each capture outcome.

## Verification and required inputs

The offline run exercised 9 Phase 1 cases, 29 Phase 2 cases, 60 Phase 3 cases and 90 catalogue integration cases. The original 38 tests remain available and were run again. The validation results and the capture registry are written independently.

```powershell
& ./.venv/Scripts/python.exe -X utf8 scripts/run_phase3.py
```

For offline validation, keep these files under `sources/`.

- `wardrobe-cases.json` and `wardrobe-design.json` provide the original test cases and hinged profile inputs. `phase1-master/validation-cases.json` preserves the original handoff.
- `fixtures/phase3-fixture.json` supplies synthetic, isolated rate and import rows.
- `phase2-master/` provides the normalized source-backed catalogue and baseline master records for the Phase 3 build.
- `phase3-trade-evidence.json` and `phase3-source-registry.json` provide reviewed trade facts and capture statuses. The retained master calculation families, compatibility and construction profile files also remain inputs.

Research rebuilding uses `sources/raw/`, `sources/repositories/`, `sources/targets.json`, `sources/source-registry.json`, `sources/reviewed-evidence.json`, `sources/phase2-source-targets.json`, `sources/phase2-source-registry.json`, `sources/phase2-cabinetry-evidence.json` and `sources/phase3-source-targets.json`. Raw HTML, PDF downloads, page images, and repositories are unnecessary for the offline Phase 3 test run. Earlier phase scripts can regenerate their own outputs. Run the Phase 3 builder afterwards to restore the Phase 3 projections.

## Import and production readiness

The import contract and staging validator are ready for a dry run against the existing material and pricing export. The export was unavailable in this workspace. Its actual columns, unit conventions, historical revisions and pack multipliers remain unverified. There are 50 material roles, including the 28 existing roles, with zero approved client bindings and zero production rates. The candidate trade quantities require approval of the actual SKU, stock, coverage, waste and layout where applicable.

The backend implementation can begin from the versioned contracts. Production pricing and live quotation release require a successful dry run of the real export, approved work and supplier rates, role mappings, effective and activation policies, validated construction defaults where BOM quoting is used, and implemented server-managed scope, audit storage and approval workflows. The [approval checklist](master/designer-approval-checklist.json) lists the remaining decisions.
