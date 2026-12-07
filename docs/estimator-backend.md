# Stage 5A.5A estimator backend

## Request and price gate

| Endpoint | Access | Behavior |
| --- | --- | --- |
| GET /api/v1/estimates/options | Public | Nine property types, compatible scopes, rooms and areas, finish tiers and locations. The response has descriptions and `estimateLocked: true`. |
| GET /api/v1/estimates/guide | Public | Indicative full-property ranges for each configured property, package and location, plus room-level reference ranges where the combination is fully priced. Uses one repeatable-read pricing snapshot. Synthetic data is identified; unsupported combinations return unavailable without exposing internal rates or recipes. |
| POST /api/v1/admin/estimator/preview | Super Admin | Validate a selection and calculate its result and range in memory. |
| GET /api/v1/admin/estimator/configuration | Super Admin | Read the current revision and configuration. Revision zero is the checked-in default. |
| PUT /api/v1/admin/estimator/configuration | Super Admin | Validate and publish `{ expectedRevision, evidence, configuration }`. A stale revision returns 409. |
| POST /api/v1/estimates/preview | Super Admin | Preserve the four original BHK calculations behind authentication. |

Use this request body for a revised preview.

~~~json
{
  "propertyTypeId": "2-bhk",
  "scopeId": "specific-rooms",
  "roomIds": ["primary", "bedroom-2"],
  "packageId": "premium",
  "locationId": "pune"
}
~~~

Provide distinct `roomIds` for `specific-rooms` and `specific-areas` only. Other scopes derive their rooms from the configuration. Full scopes may include whole-property cleaning once. A specific room or kitchen and wardrobes selection does not include whole-property cleaning. Commercial properties offer Full Space and Specific Areas. Residential properties offer Full home, Kitchen + wardrobes and Specific rooms.

The options response has no totals, selling prices, pricing factors, measurements, private offer mappings, supplier costs or recipes. The separate public guide exposes only indicative aggregate selling ranges and room contribution ranges computed from effective backend pricing; it does not unlock a customer's tailored selection. Old customer price previews are protected. Authorized legacy quotation replay remains owner-scoped. Both admin preview routes use the existing hosted abuse-protection gate.

## Configuration and price calculation

`backend/src/data/estimator-defaults.json` layers new properties and areas on the existing BHK template and measurement contracts. The estimator config supports named scopes, per-property measurement overrides, tier-specific offers and area service inclusions, location rules, optional tax and range factors. The original BHK admin settings remain scoped to the protected legacy calculator.

The existing `interior_calculator."AppSetting"` table holds the active configuration at `estimator:configuration:v1`. Publication checks effective layout structure and configured offer compatibility. It commits the next revision and audit entry together. The audit entry preserves the published configuration and evidence. Preview reads its configuration, active offers and effective selling revisions in one repeatable-read transaction. No migration is required.

- The package maps each service to a compatible active offer. The underlying price is its approved, effective selling rate. Mandatory services without eligible offers or rates leave the estimate incomplete.
- The existing quote engine measures and aggregates each scope under Method A. Stage 5A.5A uses its tax-exclusive room subtotals. Apply the configured location factor once per room and round each subtotal to the nearest paisa. Sum the room subtotals, then apply approved tax once if configured.
- Multiply the resulting total by the lower and upper range factors. Round the lower bound down and the upper bound up to the nearest paisa. An incomplete estimate returns null subtotal, total, tax and bounds. A protected preview may still show prices for priced rooms in that selection.
- Internal calculation returns revision and price provenance for the later frozen enquiry snapshot. Stage 5A.5A writes settings and audits only when the Super Admin explicitly publishes configuration.

Development defaults use location factors of **1.00 Pune**, **1.08 Mumbai** and **1.03 Elsewhere in India**, with a **0.90–1.10** indicative range. These are synthetic estimation policies. All extended property defaults and the checked-in configuration are marked synthetic. Production requires approved client configuration and compatible client rates. Without them, the estimate remains incomplete. Client settings must explicitly supply approved dimensions for inherited synthetic kitchen, paint and electrical defaults.

## Stage 5A.5B enquiry and notification API

The customer-facing estimate now unlocks through the enquiry endpoint after PostgreSQL commits the saved estimate. An unavailable or incomplete estimate stays locked. Delivery remains independent and defaults to `not_configured`. The additive SQL awaits approval before applying it to shared Supabase. [Enquiry API and deployment boundary](enquiry-api.md)

[Combination coverage](estimator-coverage.md)

## Quotation price book

**Quotation pricing** lists ready-to-price rooms and items for each property. For example, 1 BHK starts with a Hall (TV unit, seating, dining), Bedroom (bed, wardrobe, bedside table), Kitchen, and Bathroom. Select a finish package and location, then enter the unit prices. A blank amount is unpriced. An explicit zero means the item is included at no extra charge. A property with saved reference-layout prices keeps its reference layout until a custom list is published.

Manage rooms and items in **Property types**. Publishing a property revision refreshes **Quotation pricing** in open tabs in the same browser. Newly added items start without a price for each package and location. Unsaved price edits for existing items stay in the pricing form.

Customers see the room and item names when they select a property. The list is informational while fixed pricing is inactive. With fixed pricing active, customers use checkboxes or quantity menus in **Scope**. Multi-unit items can be set directly to a quantity or to **Not included**. The quotation includes only the selected lines.

Save with an approval note, use **Preview saved prices** to check the result for a full scope or selected rooms, and activate fixed prices when ready. The customer total is the sum of the configured line amounts. Location selects a separate price list. The entered values already include any applicable charges the business has chosen to quote. The estimator does not apply a measurement, location multiplier, tax calculation or range factor in fixed mode.

In **Property types → Customer rooms and items**, build a custom list from suggestions or load the full starter layout to edit it. Loading the starter layout keeps the IDs used by its existing prices. Publish the changes and use **Set item prices** to open **Quotation pricing** for that property. Once fixed pricing is active, customers choose items and quantities in **Scope**. The server multiplies the saved unit price by the quantity and adds the selected line amounts. Public options expose configurability and availability, and the verified enquiry freezes quantities and amounts for the quotation. Clearing the custom room list restores the applicable default layout.

The configuration uses the existing `AppSetting` and audit tables. The guide remains independently curated. Customers can see availability before giving contact details and receive exact totals and item prices only after the verified enquiry is stored. Older estimates and PDFs keep their original snapshots.

### Legacy method and pricing endpoints

Earlier price-book endpoints remain available for legacy rate management. Method A rates are approved INR selling prices per compatible unit, shared by the same service and package across property layouts. The selected location adjusts the measured subtotal through its configured multiplier.

Publish a service rate with its unit, effective date and approval note. The server creates a separate client offer for that package and service, then saves its rate revision and estimator binding together. Published catalogue offers and pricing recipes remain available. A separate rate first takes effect on its publication date. Later revisions can be scheduled.

The legacy unit-rate workflow retains its original measurement and publication rules. **Reference prices** continue to edit the public planning guide.
