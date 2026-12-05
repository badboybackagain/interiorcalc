# API reference

All routes start with `/api/v1`. Success responses wrap the payload in `data`. Errors wrap a controlled message in `error`, with validation paths when applicable.

Method and path | Purpose
--- | ---
GET /health | Process readiness
GET /health/database | Database availability
GET /catalogue or /work-types | Search and page canonical work, optionally filter by room or category
GET /property-types | List the four supported BHK types
GET /room-types | Room dimensions of the catalogue
GET /work-types/:id | Work and research configuration identifiers
GET /work-types/:id/options | Customer-facing material, finish, formula and field choices
GET /materials, /materials/:id | Customer-safe material names and variants
GET /projects, /projects/:id | Super Admin access to eligible projects and registered scope options
GET /estimates/options | Public property, scope, room, finish package and location options without prices
POST /enquiries | Validate and save contact details, then release the frozen estimate after commit
POST /estimates/preview | Protected legacy predefined BHK estimate for the Super Admin
POST /admin/estimator/preview | Protected revised estimator calculation and indicative range
GET /admin/enquiries, /admin/enquiries/:id | List and inspect enquiries as the Super Admin
PATCH /admin/enquiries/:id | Update enquiry follow-up status with audit
POST /internal/enquiry-deliveries/run | Process due webhook attempts with the dedicated worker bearer credential
GET, PUT /admin/estimator/configuration | Inspect or publish a validated estimator configuration revision
POST /calculations/preview | Super Admin single-offer preview
POST /quotations/preview | Super Admin preview across registered scopes
POST /quotations | Finalize an estimate for the Super Admin with project ownership
GET /quotations/:id | Replay an owned immutable quote
GET /admin/session | Verify the authenticated user is the designated Super Admin
POST /admin/projects/:id/rooms/:room/assets | Register a Super Admin-approved physical scope
GET /admin/rates/:id/affected | Find recipes and known selling revisions affected by a source change
POST /admin/recipes/:id/drafts | Derive a selling-rate draft
POST /admin/rates/:id/publish | Publish a fresh draft with effective date and evidence

The protected legacy BHK preview accepts only the property type. A single-offer preview accepts `{ offerId, inputs }`. A quotation preview accepts `{ projectId, lines: [{ id, assetId, offerId, inputs }] }`. A dimension is `{ value: "8", unit: "ft" }`. Quantity is a positive whole number. A response can be incomplete with line-level reasons and a null property total. Authenticated endpoints use a Supabase bearer token. Management routes require the designated Super Admin. [Revised estimator](estimator-backend.md) · [BHK estimation](bhk-estimation-contract.md) · [Super Admin API](admin-api-reference.md)


