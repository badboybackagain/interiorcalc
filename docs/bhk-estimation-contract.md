# Predefined BHK estimation contract

## Legacy BHK API

- `GET /api/v1/property-types` lists the four supported IDs and bedroom counts.
- `POST /api/v1/estimates/preview` requires the designated Super Admin from Stage 5A.5A onward. It accepts exactly one JSON field, `propertyTypeId`. Valid IDs are `1-bhk`, `2-bhk`, `3-bhk` and `4-bhk`. After authorization, extra properties and query parameters return HTTP 400. A successful response wraps the estimate in `data`.

~~~json
{ "propertyTypeId": "2-bhk" }
~~~

This protected route uses the same hosted abuse-protection gate as earlier calculation routes. It still needs no customer project or saved quotation. Historical quote replay remains owner-scoped. Stage 5A.5A exposes public options for the revised estimator separately. [Estimator backend contract](estimator-backend.md)

## Templates and selling rates

The server-owned manifest in `backend/src/data/bhk-templates.json` defines each property's living room, kitchen and bedroom set. Whole-property cleaning is shown separately and excluded from the physical room count. Each counted room contains its own named physical scopes.

Wardrobes, TV storage, the living-room false ceiling and cleaning use archived measurement fixtures. A 13 ft kitchen base run, a 10 × 8 ft wall minus one 3 × 7 ft door, and four electrical points are synthetic development assumptions. Measure the actual site before confirming a quote.

Each scope pins a synthetic selling offer for demo mode and a separate `bhk.*` client offer ID for real-price mode. The chosen finished-work or service offer must match the work ID, exact archived configuration where applicable, formula and rate unit dimension. Publishing a new approved effective revision changes following estimates through the existing pricing rules. The Super Admin can save room and scope measurement overrides, compatible client offer IDs and tax. Preview reads the template and rates in one repeatable-read transaction. Configure the client offer records with compatible real material variants before enabling real estimates. [Super Admin API](admin-api-reference.md)

## Response semantics

- `propertyType`, `bedroomCount` and `roomCount` identify the predefined layout.
- Each `rooms` entry and the `wholeProperty` entry include known subtotals, completed subtotals and services with material and finish descriptions, chargeable quantity, rate, rate unit and line amount.
- `knownSubtotal` is the sum of successfully priced amounts. A missing, expired, incompatible or unauthorized required rate leaves the affected subtotal and overall total unset. Missing prices are identified by line ID.
- An approved template tax applies once to the estimate. `tax: null` means tax is unavailable or unconfigured. A complete estimate with omitted tax is indicative before tax, as identified in its assumptions.
- Supplier costs, raw prices, recipes, profit details, BOM quantities, approval evidence and internal pricing history are omitted.

The five-step interface is planned for Stage 5A.5C. Use a verified administrator bearer token to test the legacy route.

