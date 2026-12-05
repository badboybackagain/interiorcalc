# Phase 5A implementation report

## Stage 5A.1

Replaced the active Prisma stack with node-postgres in the database pool, repositories, component publication service, development seed, inspector, package scripts and integration tests. The Express Vercel entry point and frontend remain independent. Stage 5A.1 did not modify the calculation engine or shared schema and did not write data to Supabase.

Both poolers authenticated with TLS. Read-only inspection confirmed 84 work identities, 90 archived configurations, 50 material roles, 19 material variants, 12 offers and 32 rate revisions. The application schema still reports 74 constraints, 52 indexes and two quotation immutability triggers. Hosting configuration was checked locally.

Pricing coverage remains three exact archived configurations out of 90. The report for the accepted baseline lists the 87 others. The existing public preview and authorization contracts were preserved during this refactor. The BHK estimates, expanded price catalogue and single Super Admin are later stages. Live valid-token ownership still requires Supabase test users and saved quotations.

[Progress tracker](phase5a-progress.md) · [Verification](phase5a-validation-report.md) · [PostgreSQL access](postgresql-access.md)

## Stage 5A.2

Added an explicit synthetic selling-price schedule for the archived catalogue. The seed uses stable demo IDs and validates source configuration, canonical work, formula, active material identity and pricing evidence. It preserves prior published rates and quotation snapshots. The CLI defaults to a read-only dry run and reports conflicts before applying. Application of the seed is additive and transactional.

Exactly 90 of 90 archived configurations priced successfully with 98 eligible linked selling offers. The database now contains 104 demo offers, including six standalone offers, and 124 rate revisions. Three previously priced configurations retain their original offers. No BHK templates or admin routes were added in this stage.

[Catalogue coverage by configuration](catalogue-pricing-coverage.md)

## Stage 5A.3

The backend exposes a public four-option BHK property list and a read-only indicative estimate API. Property selection determines predefined physical scopes, existing catalogue and service bindings, materials, quantities and eligible selling prices. Compatibility checks keep the work, formula, catalogue configuration and rate units aligned. Unavailable prices leave the estimate incomplete.

The existing public customization capability is now designer-only. Quote creation still verifies ownership, and only the owner can replay a saved quotation. No shared database records or permissions were changed. The BHK frontend and single Super Admin remain later stages.

[BHK estimation contract](bhk-estimation-contract.md)

## Stage 5A.4

Express verifies the user's bearer token with Supabase Auth and authorizes one configured UUID. The designated user can manage the catalogue and compatibility, create purchase and selling price revisions, review component dependencies, publish or retire prices, and edit predefined BHK defaults. Management includes read-only existing quotations and audit history. The legacy quotation routes still enforce project ownership, and quotation replay returns the original frozen result.

PostgreSQL transactions cover price publication, catalogue writes, compatibility reviews, template changes and their audit entries. Component publication resolves current eligible sources before committing. Retirement preserves past effective date windows. Public BHK previews read template overrides and eligible selling rates from the same database snapshot.

The shared Supabase database required no schema change, permission change or reseeding. The designated account passed live Supabase Auth sign-in and the backend Super Admin session check. Frontend integration remains in Stage 5A.5. [Super Admin API](admin-api-reference.md) · [Validation report](phase5a-validation-report.md)
