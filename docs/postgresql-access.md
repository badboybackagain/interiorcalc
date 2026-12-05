# PostgreSQL access

The Express backend runs parameterized, schema-qualified SQL through node-postgres. One reusable pool per process has a two-connection maximum, a five-second connection timeout, a ten-second idle timeout and a fifteen-second query timeout. Remote endpoints require `sslmode=verify-full`. The local Supabase configuration points to the bundled public root certificate. SQLSTATE codes are retained for conflict handling, and database error messages and connection URLs stay out of API responses and routine logs.

`DATABASE_URL` targets the Supabase transaction pooler on port 6543. It serves application and seed queries. `DIRECT_URL` targets the session pooler on port 5432 for read-only inspection and authorized operations. The application's SQL explicitly names `interior_calculator`. Existing trigger relation lookups use a transaction-local search path. Quote reads use repeatable-read snapshots, and publication and quote persistence use serializable transactions. Connection release follows both commit and rollback. If rollback fails, the connection is discarded. Prices remain PostgreSQL numeric values represented as strings in JavaScript.

The existing schema, constraints, indexes and triggers remain authoritative. The Phase 4 Prisma files are archived under `backend/research-reference/database/prisma/`. Startup and deployment issue no DDL. Prepare and review minimal SQL if a future task needs a schema change, and obtain approval before applying it to Supabase.

## Production role strategy

Both development connection URLs currently use the `postgres` role. Provision a dedicated runtime login for production with `CONNECT` on the database, `USAGE` on `interior_calculator` and explicit grants for the tables Express uses. Reserve schema ownership, DDL, grants and maintenance for a separate operator role on the session pooler. Keep the runtime login free of role administration, database creation, elevated schema privileges and unrelated schema access. Browser roles lack application schema access and Express uses direct PostgreSQL connections.

| Runtime operation | Required database access |
| --- | --- |
| Catalogue, templates, prices, quotation replay and history | `SELECT` on the tables used by the read queries |
| Catalogue management | `INSERT` and targeted `UPDATE` on the managed catalogue tables and material-role bindings |
| Pricing drafts and publication | `INSERT` on `Rate`, `PricingRecipe`, `PricingRecipeTerm`, `RateDependency` and `RateRevision`. Limit `RateRevision` updates to the status, activity, approval, date, inclusions and provenance columns used by publication or retirement |
| Template settings and registered physical scopes | `INSERT` and targeted `UPDATE` on `AppSetting`. `INSERT` on `WorkAsset` and `AssetOffer` |
| Quotation finalization and admin activity | `INSERT` on `Quotation`, `QuotationLine`, `QuotationSnapshot`, `QuotationStatusEvent` and `AuditEvent` |
| Enquiry submission and webhook processing | Role-scoped RLS policies, `SELECT`, `INSERT` and limited status updates on the two enquiry tables. [Operator runtime policy SQL](../backend/sql/stage-5a5b-enquiry-runtime-role.sql) |

Withhold `DELETE`, `TRUNCATE` and ownership from runtime credentials. Preserve the immutable quotation triggers and audit history. Validate the actual grants with representative smoke tests and denied-operation checks on isolated PostgreSQL before any production rollout. The separate runtime role remains a production provisioning step. Stage 5A.4 left shared role permissions as configured.
