# Phase 4 completion report

> Historical Phase 4 record. See [Phase 5A PostgreSQL access](postgresql-access.md) for current database instructions.

## Application foundation

The repository contains independently deployable Next.js and Express applications with pinned dependencies. Node.js 24.11.0 and npm 11.19.1 were used for verification. The frontend uses Next.js 16.4.6, React 19.3.1, Tailwind 4.3.5 and Zustand 5.1.0. The backend uses Express 5.3.0, Prisma and its PostgreSQL adapter 7.10.1, Decimal.js 10.6.0, Zod 4.6.7, Vitest 4.1.12 and Supertest 7.3.2. Prisma generates ignored client code using its JavaScript client generator.

- `backend/prisma/schema.prisma` defines the catalogue, offers, supplier and selling records, effective rate revisions, recipe and dependency relationships, trusted physical assets and historical quotation snapshots.
- `backend/src/engine/` contains the six measurement families, three pricing strategies, trade quantity helpers, the validated hinged wardrobe candidate and customer quote aggregation.
- `backend/src/app.js` exports the Vercel-compatible Express app. Its API supports catalogue, material options, single and grouped previews, designer-gated scope registration and component publication, owner-only quotation finalization and historical replay.
- `frontend/src/components/calculator.jsx` and `frontend/src/store/draft.js` provide a working room-by-room demonstration with current server pricing and persisted non-sensitive drafts.
- `backend/research-reference/` carries selected catalogue data, contracts, attributed evidence and regression fixtures.
- `backend/prisma/import-example.json` and `import-example.csv` document the external normalization boundary. The import validator previews candidate changes and leaves writes to a future migration utility.

See [architecture](architecture.md), [database schema](database-schema.md), [API reference](api-reference.md) and [validation results](phase4-validation-report.md).

## Verified

The initial migration was applied to disposable PostgreSQL 16 and its seed ran twice without duplicating the original records. The latest full suite passed 203 tests, including 188 research checks and four real database integration cases. The browser demonstration ran against the actual Express backend and seed. The frontend lint and production build passed.

The database keeps the original 72 archive work codes plus additional trade/profile identities. Archived prices remain in reference data. Demo offers, raw material prices and recipe inputs are synthetic. The app uses per-offer selling units and settings stored with each estimate project. A completed snapshot records original inputs, selected options, rate revisions, date and result.

## Supabase integration

Verified both poolers with the Supabase root certificate and applied the existing migration to the dedicated application schema. Unrelated schema inventories matched. Both seed runs produced identical counts and row fingerprints. The live browser and Express checks matched the expected wardrobe and cleaning totals. Frontend lint and production build passed. The complete isolated suite passed all 203 tests, including the original 188 research cases. See [the validation report](phase4-validation-report.md) for seeded record counts, pricing results and verification limits.

## Remaining work

- Provision a separate least-privilege runtime database role before production. Both development connections currently use the PostgreSQL postgres role. The application schema has no table RLS policies and the anon and authenticated roles lack schema usage. The backend currently enforces application authorization and ownership.
- Provision dedicated Auth test users and authorized test projects for live valid-token, role and quotation ownership verification. No Auth users or snapshots were present in the development database. The frontend still demonstrates registered development projects. See [local development](local-development.md) for the manual setup.
- Verify hosted deployment and configure Vercel Firewall after authorization. The Vercel configuration and application entry point passed local checks. See [deployment instructions](vercel-deployment.md).
- Normalize and approve actual client rates and construction data. The applied-back hinged wardrobe remains the only executable candidate BOM. Designers reconcile overlapping site takeoffs before registering scopes.

## Independent audit files

Use the repository root instructions and lockfiles, backend Prisma schema and migration, seed and demo data, backend engine and API source, backend test suites and checked-in research fixtures, frontend source, and both Vercel manifests. The backend includes the public Supabase root certificate. The ignored environment files are supplied privately by the operator. The original research workspace is unnecessary at runtime.



## Final verification after credential rotation

Both updated connection URLs authenticated to the intended development project. Transaction mode used port 6543 and migration session mode used port 5432. Both connections negotiated TLS 1.3 and verified the certificate and hostname. The 32-table inventory and the 72 original work identities and 90 configuration identities were intact. The verification ran read-only SQL against Supabase and did not apply a migration or reseed.

The application started and returned a Supabase-backed wardrobe preview. The full isolated suite passed 205 tests with zero failures or skips, including 188 research regressions and two new credential-redaction tests. Frontend lint and production build passed. The rotated values are confined to the ignored backend environment file. Runtime URL parsing, the connection checker and Prisma CLI rejected malformed canary input without printing it.

Three archived configurations have eligible synthetic rates. The other 87 and the coverage definition are in [catalogue pricing coverage](phase4-catalogue-pricing-coverage.md). Live valid-token role and ownership checks and saved-quote replay await dedicated test identities and quotes. The Supabase development project contains neither. PostgreSQL triggers protect quotation rows and snapshots, and isolated tests verify owner-only access and frozen replay after repricing.

