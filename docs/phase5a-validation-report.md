# Phase 5A validation report

## Stage 5A.1

| Verification | Result |
| --- | --- |
| All tests | 209 executed and passed, 0 failed, 0 skipped |
| Research regressions | 188 preserved |
| Phase 4 baseline | All 205 cases covered. Four database integration cases now use SQL fixtures, and the retired Prisma CLI diagnostic check is covered by its replacement commands |
| Newly added | Commit and release on one connection, discard after failed rollback, durable rollback and exact decimal precision, plus rejection of TLS and target overrides |
| Disposable database | Restored from a schema-only dump of a previously initialized local PostgreSQL 16 database. Seed idempotency, locale-independent date handling, overlap protection, publication, ownership and snapshot replay passed |
| Supabase | Verified transaction and session poolers. Read-only inventory matched the accepted baseline |
| Live customer estimate | Commercial plywood wardrobe ₹1,00,800. BWR wardrobe ₹1,12,000. BWR wardrobe and cleaning ₹1,24,000 |
| Backend entry point | Imported successfully and served Express health and previews locally |
| Hosted Vercel and live valid-token authorization | Pending. No deployment and no shared authentication fixtures |

The immutable quotation snapshot and line triggers, price exclusion constraint, SQLSTATE error handling and credential redaction were exercised without altering Supabase. No Phase 5A.2 to 5A.5 tests were run.


## Stage 5A.2

| Verification | Result |
| --- | --- |
| Stage 5A.1 baseline before implementation | 209 passed |
| Full isolated suite after implementation | 213 passed, 0 failed, 0 skipped |
| Research regressions | All 188 preserved |
| Exact live configuration pricing | 90 of 90 through Method A, with 98 eligible linked offers |
| Shared development seed | 92 additions each in Offer, Rate and RateRevision. Repeat inserted zero |
| Data preservation | Before and after row fingerprints matched for existing catalogue, pricing, asset and quotation records |
| Eligibility | Missing, future, expired, inactive and unapproved rates produce no estimate total. New demo rates are rejected in production mode |
| Existing live demonstrations | ₹1,00,800 commercial plywood, ₹1,12,000 BWR and ₹1,24,000 BWR plus cleaning |
| Scope | No shared DDL, no hosted deployment and no work on Stage 5A.3 |

[Row-level verification](catalogue-pricing-coverage.md)

## Stage 5A.3

| Verification | Result |
| --- | --- |
| Stage 5A.2 baseline | 213 isolated tests passed. Supabase recheck found all 90 exact configurations and 98 linked offers |
| Full backend suite | 221 passed, 0 failed, 0 skipped |
| Research regressions | 188 preserved |
| Authorization and privacy | Public route accepts only a property type and avoids identity lookup. Legacy mutations and previews require designer access. Private price inputs and history stay out of the public response |
| Pricing integrity | Exact compatible selling rates and production-only client binding covered. Verified incomplete results, current published rate changes and tax applied once when configured |
| Shared development environment | Backend startup, database readiness and all four BHK prices verified with read-only queries |
| Scope boundary | No shared writes, schema changes, frontend integration or public deployment |

| Property | Counted rooms | Shared cleaning | Indicative total before tax |
| --- | ---: | ---: | ---: |
| 1 BHK | 3 | ₹12,000 | ₹2,60,617 |
| 2 BHK | 4 | ₹12,000 | ₹3,29,917 |
| 3 BHK | 5 | ₹12,000 | ₹3,99,217 |
| 4 BHK | 6 | ₹12,000 | ₹4,68,517 |

Live totals include the same living subtotal of ₹66,817, kitchen subtotal of ₹93,600 and primary bedroom subtotal of ₹88,200. Each additional bedroom costs ₹69,300 under the demo schedule. The isolated suite uses its previously repriced demonstration painting rate, so its seeded totals differ by ₹177.

## Stage 5A.4

| Verification | Result |
| --- | --- |
| Stage 5A.3 baseline | 221 isolated tests passed and all four live BHK prices matched |
| Final test suite | 226 passed across 10 files, 0 failed, 0 skipped. All 188 research regressions retained |
| Authentication in tests | Designated verified identity accepted. Anonymous, invalid, different and formerly privileged identities rejected. Missing or malformed configuration failed securely |
| Management and pricing | Validated catalogue changes, compatibility recording, purchase and selling prices, component-rate eligibility, transactional publication, overlap prevention, price retirement, BHK configuration and audit records |
| Historical quotations | Owned finalization and replay verified. The original snapshot and sale amount survived repricing. Database immutability remained active |
| Live Supabase | Verified both TLS poolers and read-only schema inventory. Express readiness and BHK estimates passed. Synthetic totals were ₹2,60,617, ₹3,29,917, ₹3,99,217 and ₹4,68,517 |
| Live Auth | The confirmed Super Admin signed in through Supabase Auth. The local backend verified the live bearer token and returned HTTP 200 with `authorized: true` from `GET /api/v1/admin/session`. Anonymous and invalid-token requests returned HTTP 401. Live second-user rejection and quotation ownership still require dedicated fixtures |
| Frontend checks | Lint and production build passed. The existing frontend remains in place for Stage 5A.5 |
| Deployment and permissions | Public deployment and shared role changes remain pending. Shared queries were read-only |

## Stage 5A.5A

| Verification | Result |
| --- | --- |
| Final suite on disposable PostgreSQL | 236 executed, 236 passed, 0 failed, 0 skipped, 0 blocked. Prior 226-case baseline and all 188 research regressions retained |
| Selection coverage | 225 property, scope, package and location combinations verified, plus individual commercial areas and multi-room selection |
| Pricing | Exact package offers, location adjustments, tax once, custom range bounds, held totals for missing prices, and client-only production estimates verified |
| Privacy and protection | Public options contain no pricing. Supabase smoke returned HTTP 401 on anonymous calls to both legacy and revised price preview routes |
| Configuration | Validated updates, stale revision rejection, audit history and independent legacy and revised settings verified in isolated PostgreSQL |
| Live read-only smoke | Nine public properties, seven calculated residential full scopes, two incomplete commercial full scopes and synthetic production rejection |
| Application checks | Backend build, frontend lint and frontend production build passed |
| Later integration | Lead persistence, unlocking and mocked notifications belong to 5A.5B. Live webhook and WhatsApp verification await the final integration contract |

[Estimator backend](estimator-backend.md) · [Combination coverage](estimator-coverage.md)

## Stage 5A.5B

| Group | Result |
| --- | --- |
| Final suite on disposable PostgreSQL | 248 executed and passed across 13 files. Zero failed or skipped. Prior 236 tests and all 188 research regressions retained. |
| Enquiry and unlock | Valid contact normalization and consent, wait for commit, stable concurrent idempotency, frozen replay, rollback, commercial gaps and synthetic price protection passed. |
| Access and audit | Existing single Super Admin gate, status audit, immutable snapshot and isolated least-privilege RLS policies passed. |
| Mocked n8n delivery | Disabled and incomplete configuration, timeouts, transient and permanent failures, persisted retries, claim fencing, receiver deduplication key, and no backfill passed. |
| Frontend | Lint and production build passed. |
| Live development apply and storage | Verified both TLS poolers and the development project before applying the reviewed SQL transactionally. The 32 existing tables matched by row fingerprints, with 74 constraints, 52 indexes and five user-defined triggers unchanged. All 124 rate revisions were preserved. |
| Live idempotency and unlock | One labeled synthetic enquiry persisted after three concurrent submissions. First submission returned 201 and two retries returned 200 with the same ₹84,240–₹1,02,960 estimate. Changed payload returned 409. PostgreSQL rejected a snapshot update, and the original snapshot remained intact. |
| Live admin access, privacy and outbound status | A verified token for the designated Super Admin returned HTTP 200 for session, enquiry detail and filtered list. Public receipt lookup returned 404. Anonymous and invalid-token admin access returned 401. PostgreSQL denied direct reads for `anon` and `authenticated`. RLS is enabled on both new tables. The synthetic notification remained `not_configured` with zero attempts. |
| Pending live integration | Live n8n and WhatsApp delivery require the final integration contract. |

[Enquiry verification contract](enquiry-api.md)
