# Phase 4 validation

> Historical Phase 4 record. See [Phase 5A PostgreSQL access](postgresql-access.md) for current database instructions.

## JavaScript research regression

| Suite | Executed | Passed |
| --- | ---: | ---: |
| Phase 1 wardrobe and benchmark arithmetic | 9 | 9 |
| Phase 2 measurements, scope and baseline pricing | 29 | 29 |
| Phase 3 approval, pricing, procurement and quotation integrity | 60 | 60 |
| Archived catalogue integration | 90 | 90 |
| **Total research** | **188** | **188** |

The suite preserves original IDs and expected values. Phase 1 cases are rebuilt from the original base and override data. The Phase 2/3 test runner invokes the JavaScript implementation with the original Python case inputs and reassembles chained checks where necessary. The archived replay uses the published amounts and direct whole-INR half-up rounding.

The first JavaScript run produced a different error for `invalid_dimensions`. The original expected error contained “positive” and the new engine returned “nonnegative” because it ran conversion validation first. Validating the supplied dimension before converting restored the original behavior.

## Application tests

| Suite | Executed | Passed |
| --- | ---: | ---: |
| Public engine | 5 | 5 |
| Express with isolated repositories | 5 | 5 |
| Normalized data import | 1 | 1 |
| Express and real PostgreSQL | 4 | 4 |
| **Total application** | **15** | **15** |

The complete run passed **203 tests**. The PostgreSQL 16 integration suite applied the reviewed migration to a fresh localhost database. It verified repeat seeding, rate overlap constraints, active revision resolution, owner-only save and replay, frozen snapshot protection, duplicate physical scope rejection and incomplete prices. The seed created 84 work identities, including the 72 original canonical codes, 90 source configurations, 50 roles, 9 construction profiles, 19 synthetic materials and 32 initial synthetic rate revisions.

The pricing workflow verified that an increased source material price flagged an affected draft, blocked stale publication and preserved the prior selling rate. Publishing a fresh approved draft changed the example painting total from ₹2,242 to ₹2,419. A separate test finalized a quote, replaced an effective rate and confirmed that new estimates changed while historical replay retained the original amount.

## Express and browser demonstrations

Express with the local PostgreSQL seed priced a commercial plywood wardrobe at ₹1,00,800 and a distinct BWR wardrobe at ₹1,12,000. Net wall painting after a door deduction returned ₹2,242 at the original published rate, three electrical points returned ₹2,625, and one cleaning package returned ₹12,000. The combined estimate was ₹2,29,667.

Chrome loaded the production Next.js build against the running Express process. The calculator kept the 56 sq ft measurement when the wardrobe material changed, combined the BWR wardrobe and cleaning into a ₹1,24,000 estimate, and restored the input draft on reload. Frontend linting and the production build passed. Prisma generation and schema validation passed. The exported Express app passed isolated request tests and started locally. Dependency audits reported zero known vulnerabilities after the patched Effect override.

## Supabase verification

Both poolers connected with certificate and hostname verification. Runtime used transaction mode on port 6543. Prisma deployment used session mode on port 5432. The designated schema was empty before deployment. Migration 202612020001_foundation applied, and Prisma reported the schema up to date. The before and after inventory matched for all non-application schemas, including Auth, Storage and Realtime.

| Seeded data | Rows |
| --- | ---: |
| Original canonical work codes | 72 |
| Work identities including additional trade and profile codes | 84 |
| Catalogue configurations | 90 |
| Property types / room types | 2 / 15 |
| Formulas / construction profiles / profile revisions | 12 / 9 / 9 |
| Material roles / bindings | 50 / 3 |
| Material categories / brands / materials / variants | 9 / 1 / 19 / 19 |
| Offers and corresponding synthetic selling revisions | 12 |
| All rate identities and revisions | 32 each |
| Pricing recipes / terms / rate dependencies | 1 / 2 / 2 |
| Projects / project rooms / physical assets / allowed asset offers | 2 / 10 / 22 / 46 |
| Quotation snapshots / application admins | 0 / 0 |
| Applied Prisma migrations | 1 |

Each application table had identical row counts and fingerprints after both seed runs. All seeded rate revisions were DEMO. A production-configured instance rejected the demo wardrobe offer while connected to the same Supabase database.

The production frontend build loaded the catalogue through the locally running Express API connected to Supabase. A 56 sq ft wardrobe cost ₹1,00,800 with commercial plywood or ₹1,12,000 with BWR plywood. The acrylic-finish API preview returned ₹1,25,440. The browser added a ₹12,000 cleaning package, showed ₹1,24,000, then restored the draft after reload. A component-derived net-wall painting preview returned ₹2,242. Public response field checks excluded internal costs, recipe dependencies and snapshot metadata. Missing-price handling was verified by withholding one Supabase-fetched rate from the in-memory quote service. That check made no database changes.

Supabase Auth health returned 200 with the configured publishable key. The backend returned 401 for an anonymous request and an invalid bearer token, and 503 when challenged with a token while Auth configuration was absent. Supabase had zero Auth users and zero quotation snapshots. Valid-token admin, owner and non-owner access and live saved snapshot replay require dedicated identities and quotes. Ownership and frozen replay passed in isolated PostgreSQL using test identities.

The full rerun reported 203 passed, 0 failed and 0 skipped. Live signed-in authorization and live historical replay were blocked manual checks outside that test count. The production build, lint, backend startup and local Vercel entry-point checks passed. Hosted Vercel behavior awaits an authorized deployment.

## Final recheck after database password rotation

| Check | Result |
| --- | --- |
| Transaction and session poolers | Authenticated through ports 6543 and 5432 with certificate-verified TLS 1.3 |
| Application schema and stored seed | All 32 table counts matched the earlier run. Original work and configuration identities matched the archived catalogue |
| Supabase changes | Read-only checks. No reset, migration, reseed or quotation writes |
| Auth | Configured project health 200, invalid bearer 401, missing-key challenge 503 |
| Live valid-token ownership and history | Pending. The development project has zero Auth users and zero persisted snapshots |
| Database access | Both connections use postgres. The application schema has zero RLS-enabled tables. Supabase anon and authenticated lack schema USAGE |
| Credential exposure regression | Two tests passed. Malformed connection canaries did not appear in runtime errors, inspection output or Prisma CLI output |
| Complete isolated suite | 205 passed, 0 failed, 0 skipped. Includes all 188 research regression cases |
| Frontend and backend | Frontend lint and production build passed. Backend startup, database health and the ₹1,00,800 live wardrobe preview passed |

Defer live replay until authorized fixtures exist. The migration installs immutable quotation-line and snapshot triggers and rate revision protections. Isolated tests cover authorization, snapshot mutation rejection and historical replay after a price revision.

[Exact catalogue pricing coverage](phase4-catalogue-pricing-coverage.md)

