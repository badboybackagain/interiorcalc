# Phase 5A progress

| Stage | Status |
| --- | --- |
| 5A.1 Replace Prisma with node-postgres | Implemented and verified |
| 5A.2 Complete synthetic pricing coverage | Implemented and verified |
| 5A.3 Predefined 1–4 BHK estimation | Implemented and verified |
| 5A.4 Single Super Admin backend | Implemented. Isolated tests and live Super Admin sign-in passed |
| 5A.5A Extended estimator backend and price gate | Implemented, verified and accepted |
| 5A.5B Enquiries, estimate unlocking and notification service | Implemented, verified on live Supabase development and accepted |
| 5A.5C Five-step estimator frontend | Implemented and verified in browser, pending review |
| 5A.5D Premium UI/UX refinement | Implemented, verified and reviewed |
| 5A.5E WhatsApp OTP verification | Shared Supabase SQL applied and verified with mocked WASMSNext. Positive Super Admin sign-in and live delivery pending |
| 5B.1 Super Admin dashboard foundation | Implemented and verified locally. Live dashboard sign-in and WhatsApp delivery pending operator verification |

## 5A.1 Database access

- Replaced the database adapter, catalogue and quote repository, component pricing service, seed, inspection tooling and integration-test fixtures with parameterized SQL using `pg`.
- Updated backend package scripts and the lockfile. Archived the historical schema and migration under `backend/research-reference/database/prisma/`.
- Verified 209 tests on an isolated PostgreSQL database loaded from a schema-only snapshot. All 205 baseline cases remain covered, including 188 research regressions. Four new tests cover single-connection transactions, rollback, exact numeric precision and TLS target overrides.
- Verified production-shaped Express startup and read-only runtime requests against Supabase. The wardrobe and cleaning estimates reproduced the accepted totals. Shared database inspection found all previous counts and both quotation immutability triggers.
- Updated `AGENTS.md`, active setup documentation and PostgreSQL access instructions. The calculation engine and customer UI were preserved.
- No manual action is required for this stage. Review Stage 5A.1 before expanding synthetic selling rates in Stage 5A.2.

## 5A.2 Synthetic catalogue pricing

- Reverified Stage 5A.1 with all 209 tests and both Supabase poolers before implementation.
- Added the independently priced synthetic schedule, additive seed with a read-only dry run, and row-level quote verification in backend/scripts/catalogue-pricing.js and backend/scripts/catalogue-demo-rates.json. Updated the seed helper, package commands and catalogue and PostgreSQL tests.
- Dry-run identified 92 additions. The first shared development apply inserted 92 offers, 92 selling rates and 92 initial demo revisions. The verified repeat inserted zero. Pre-existing records and quotation history had matching row fingerprints.
- All 90 exact archived configurations and 98 configuration-linked offers calculated successfully against Supabase. The existing wardrobe totals and wardrobe-plus-cleaning total still match the accepted baseline.
- All 213 tests passed in disposable PostgreSQL, with zero failed or skipped. Approval, effective dates, missing amounts, production gating and conflicting reserved IDs were covered. No schema changes were made.
- No manual action is required. Review the row-level pricing report before starting Stage 5A.3.

## 5A.3 Predefined BHK estimates

- Reverified Stage 5A.2 with 213 isolated tests and a read-only Supabase audit showing 90 configurations and 98 eligible linked selling offers.
- Added server-owned BHK templates, a public property type list and an unauthenticated preview accepting only the property type. Changed the legacy calculation, project and custom quote routes to require designer access. Saved quotations retain owner-only replay.
- Reused the existing engine and database schema. The preview resolves approved current rates and reads a consistent database snapshot without creating accounts, assets, projects or quotations.
- Verified all four BHK previews against Supabase. The synthetic indicative totals were ₹2,60,617, ₹3,29,917, ₹3,99,217 and ₹4,68,517. There was no approved tax configuration. Only read operations ran against Supabase.
- All 221 tests passed in isolated PostgreSQL and unit runs, with zero failures or skips. Tests cover incompatible rates, price changes, optional tax, client pricing with demo disabled, confidentiality and legacy authorization.
- Current-client-price bindings are defined but await approved real rates. The existing frontend still uses designer-only legacy routes until Stage 5A.5. No manual action is required for backend review. Review this stage before starting the single Super Admin backend.

## 5A.4 Single Super Admin backend

- Reverified Stage 5A.3 with all 221 tests and read-only Supabase previews for all four BHK property types.
- Added a single server-verified Supabase Super Admin UUID and management APIs for the catalogue, compatibility, pricing and recipes, BHK templates, existing quotations and audit history.
- Verified approval and publication by the same identity, overlapping price protection, stale or disabled dependency rejection, historical effective-price preservation and frozen quotation replay. Template and pricing changes are audited in their write transactions.
- Ran all 226 tests in isolated PostgreSQL, including all 188 research regressions. Zero failed or skipped. Frontend lint and production build passed.
- Verified live Supabase password sign-in for the designated account and a successful response from the local backend's `GET /api/v1/admin/session`. Anonymous and invalid-token requests were rejected. Live second-user rejection and quotation ownership still require dedicated fixtures. [Super Admin setup](admin-api-reference.md)
- The shared database was read-only during verification. Current development credentials still use the broad `postgres` role. [Least-privilege production role strategy](postgresql-access.md)

## 5A.5A Extended estimator backend and price gate

- Reused the archived measurement contracts, BHK template defaults, Method A aggregation and existing selling prices. Added nine properties, residential and commercial scopes, tier-specific offer mappings, location factors and an indicative range policy.
- Added validated Super Admin publication of versioned estimator settings with audit evidence. New estimator settings are independent of the protected legacy BHK overrides.
- Public options return selections and descriptions only. The revised pricing endpoint and the legacy BHK price preview require Super Admin authorization. Existing quotation history and owner replay remain available.
- Verified the 225-case development matrix and individual commercial areas on isolated PostgreSQL. Full Office and Retail estimates hold back totals where commercial prices are unavailable. The production path rejects synthetic configuration and rates.
- Read-only Supabase smoke verified all nine public options, both price gates, seven complete residential full-scope previews and two incomplete commercial full-scope previews.
- Final suite ran 236 tests on disposable PostgreSQL across 11 files. All 236 passed, including the original 226-case baseline and 188 research regressions. Zero failed, zero skipped and zero blocked in this substage. Backend build, frontend lint and frontend production build passed.

[Backend contract](estimator-backend.md) · [Combination coverage](estimator-coverage.md)

## 5A.5B Enquiries, estimate unlocking and notifications

- Added public contact submission with explicit consent, normalized WhatsApp numbers, optional locality and a client-generated idempotency key. Enquiry, frozen estimate and delivery status commit before the response unlocks the estimate. Unsupported or incomplete selections remain unavailable.
- Added Super Admin list, detail, filter and audited status updates. Contact details and snapshot provenance are restricted to the existing Super Admin policy.
- Added a disabled-by-default n8n service with an adaptable payload, optional authentication, timeout, stable lead ID and durable worker retries. Missing or disabled configuration and synthetic leads produce terminal `not_configured` rows. Earlier leads are outside the queue.
- Verified the additive schema, scoped runtime policies, concurrent duplicate prevention and mocked handoffs on disposable PostgreSQL. The full suite ran 248 tests across 13 files, including all 236 baseline cases and 188 research regressions. All 248 passed, with zero failures and zero skips. Frontend lint and build passed.
- With explicit approval on 2026-12-04, applied the additive enquiry SQL to the verified Supabase development project in one transaction. The 32 earlier tables, their row fingerprints, 74 constraints, 52 indexes and five user-defined triggers matched across the change. All 124 rate revisions were preserved.
- Three concurrent submissions of the labeled synthetic fixture created one enquiry and one delivery record. Retries returned the same frozen ₹84,240–₹1,02,960 estimate. A changed payload under the same key returned 409. A scoped update probe confirmed snapshot immutability and left the frozen estimate intact.
- The designated Super Admin signed in through live Supabase Auth. Session, filtered enquiry list and detail requests all returned 200. Public receipt lookup returned 404, and anonymous and invalid-token admin requests returned 401. PostgreSQL denied enquiry reads under both browser roles. RLS is enabled on both new tables, and the synthetic delivery remains `not_configured` with zero attempts.
- After the shared apply, reran all 248 tests on disposable PostgreSQL. All passed, with zero failures and zero skips. Frontend lint and production build passed again. Live webhook and WhatsApp verification await the final integration contract.

[Enquiry API and worker](enquiry-api.md) · [Additive enquiry SQL](../backend/sql/stage-5a5b-enquiries.sql)

## 5A.5C Five-step estimator frontend

- Built the customer estimator at `/calculator` with property, scope, finish package, location and contact consent. It loads options from Express and releases the range, selections, inclusions and room-wise amounts only after a committed enquiry response.
- Zustand persists the selection fields only. Draft contact details, consent, submission keys and unlocked amounts remain in memory. Editing a property clears its scope and rooms. Start over clears the saved selections and the unlocked estimate.
- Verified the residential journey, commercial gaps, keyboard use, mobile layout, server rejection and network recovery in Chromium. A labeled synthetic lead saved once despite a lost response and retry, and its delivery remains `not_configured`.
- All 248 backend tests and six frontend workflow tests passed. Frontend lint and production build passed. The verification report includes 12 desktop and mobile screenshots. Phase 5B remains pending.

[Frontend verification and screenshots](frontend-verification-report.md)

## 5A.5D Premium UI/UX refinement

- Audited the five estimator states in a real browser at 1440 × 900 and 390 × 844. Property choices were visually interchangeable, each step reused a card grid, step changes had no directional feedback, and the result lacked a distinct reveal. The supplied references offered design guidance but no approved extra project photography.
- Kept the warm neutral palette and refined the hero hierarchy, turned property selections into architectural editorial cards, made scope choices descriptive rows, differentiated finish packages with restrained illustrative swatches, and aligned location choices as concise rows. Premium typography now uses locally hosted Cormorant and Manrope variable fonts.
- Added forward/reverse step transitions, hover and selected states, form focus feedback, animated progress and estimate reveal, smooth room-selector expansion, staged room rows, and `prefers-reduced-motion` handling. Existing APIs, pricing, contact handling, persistence and access rules are unchanged.
- Versioned the persisted estimator draft and migrated the earlier draft once, clearing its stale location while preserving other selections. Current-design location choices still persist after reload.
- Captured before images from Stage 5A.5C and six after states at desktop and mobile. Recorded a desktop walkthrough. The browser loaded the current options response from the running backend; enquiry POST was intercepted with a visual-only synthetic result, so no enquiry or webhook delivery was created.
- Browser checks reported no horizontal overflow or runtime errors. Hover movement and forward/reverse transitions were observed. Reduced-motion mode reported `1e-05s` transition animation duration.
- Frontend: 8 passed, 0 failed, 0 skipped. Lint and production build passed. A browser storage migration check confirmed the old Mumbai choice clears and a newly chosen Mumbai value survives reload. Backend suite: 229 passed, 0 failed, 19 skipped because `INTERIOR_TEST_DATABASE_URL` is unset and the isolated PostgreSQL port is unavailable. Backend source and database were not changed; the previously accepted 248-test baseline remains documented in Stage 5A.5C.

[UI refinement report, screenshots and walkthrough](premium-ui-refinement-report.md)

## Public pricing guide enhancement

- Added a read-only public guide endpoint that calculates full-property ranges for configured property, finish package and location combinations from current effective backend selling rates in one repeatable-read snapshot. It returns only aggregate ranges and room contribution ranges; missing or synthetic production pricing remains unavailable.
- Expanded `/calculator` with location-specific price ranges, server-configured package descriptions and inclusions, selected-combination room guidance, and FAQs. The existing tailored estimate remains locked until successful enquiry storage. Synthetic development data is clearly labeled.
- Added API regression checks for the public response boundary and synthetic-price production gate. No database changes were made.

## Premium typography refinement

- Replaced Fraunces and Instrument Sans with locally hosted Cormorant and Manrope variable fonts. Cormorant styles editorial headings and estimate amounts; Manrope styles navigation and interface copy.
- At guide verification time, frontend tests: 8 passed, 0 failed, 0 skipped; ESLint and the Next.js production build passed. The frontend and backend served on ports 3000 and 5000 during that verification.
- The guide renders from the live backend: 9 properties, 81 property/package/location combinations, 63 priced and 18 unavailable. Synthetic development ranges are labeled; the tailored estimate remains locked.

## Shared navigation and footer refinement

- Updated the shared header to a floating, translucent capsule with refined navigation states and a clear estimate action. Added compact tablet and narrow mobile layouts.
- Added a responsive editorial footer with estimator, pricing guide, FAQ and estimate-process links, plus the indicative-pricing note.
- Preserved existing estimator, pricing guide and enquiry routes; all links target their current sections.




- Frontend verification for this refinement: 8 tests passed, ESLint passed, and the Next.js production build completed successfully. Desktop browser review confirmed the floating navigation and footer render; estimator options could not load in that browser session because the local backend was unavailable. Mobile styles were reviewed in CSS but not browser-tested.

## Scroll reveals and Services navigation

- Added a Services link in the shared navigation and footer. It opens a service overview built from the current public estimator scope options: full home, kitchen + wardrobes, specific rooms, full commercial space and specific commercial areas. The section notes that coverage depends on property and published pricing.
- Replaced the ineffective CSS scroll timeline with an IntersectionObserver reveal on the hero, estimator, service overview and cards, price guide, packages, room guidance, FAQs, estimate notes and footer. Dynamically inserted guide content is observed too; reduced-motion preference and browsers without IntersectionObserver leave all content visible.
- Frontend lint and production build passed. Browser review confirmed the Services link and backend-fed scope cards; the new scroll transition could not be visually reviewed because local browser access was unavailable. The frontend test suite was not rerun for this presentation-only update.
- FAQ interaction refinement: pointer-hover opens each answer, pointer-leave closes it, and native summary toggling remains for keyboard/touch. The answer uses a short entrance motion with reduced-motion support. Frontend lint and production build passed; tests were not rerun.

## Stage 5A.5E — WhatsApp OTP verification

- Added a WASMSNext adapter based on the checked-in `docs/WASMS Documentation/public-v1.yaml`. OTP requests use the documented `wa` send channel, managed paths, stable provider idempotency keys, bounded timeouts and sanitized errors. Provider `approved` status is required; a 2xx response with `pending` remains locked. OTP calls never send `wa_account_id`; the authorized administrator test-message call uses the configured `wa_account_id`.
- Added protected Super Admin login and WhatsApp integration settings endpoints, plus `/admin/settings/integrations/whatsapp`. The admin password is verified through Supabase Auth; only the designated UUID receives a short-lived access token. The panel holds that token in memory. The WASMS access token is encrypted with AES-256-GCM in the existing `AppSetting`; GET responses and audit details never include it.
- Added customer OTP session/start/check/resend/status/cancel routes and an HttpOnly session cookie. The browser establishes the cookie before requesting a code so a lost start response can be retried with the same session and key. The session binds the phone, selections and consent. OTP consumption commits with the frozen enquiry and its delivery record. Added persistent phone and IP limits, expiry, resend cooldown, and attempt limits.
- Changed the delivery worker eligibility query to require an OTP-consumed session matching the enquiry idempotency key and request hash. This prevents pre-Stage-5A.5E and synthetic development leads from entering the future n8n queue. n8n remains disabled and no live message was sent.
- With operator approval on 2026-12-04, applied `backend/sql/stage-5a5e-whatsapp-otp.sql` to the existing development project using node-postgres over the session pooler in one transaction. Both poolers used certificate-verified TLS 1.3. The 34 existing tables matched by row fingerprints, and their 94 constraints, 58 indexes and six user-defined triggers matched. This preserved 124 rate revisions and six enquiries with six delivery records. The enquiry fingerprints include their frozen snapshots.
- Confirmed row-level security on both new tables, no PUBLIC grants and no table or column grants to `anon` or `authenticated` on the OTP tables or `AppSetting`. Actual reads under each browser role were denied. The least-privilege production runtime role has not been provisioned in development.
- Against the live transaction pooler, local Express returned 200 for database health. A rollback-only probe exercised real PostgreSQL writes with a mocked provider and a local authorized test identity. OTP start returned 202, replay reused the same session, and the IP and phone rate limits were persisted. The settings API saved and read a synthetic token in an AES-256-GCM envelope and returned only configuration metadata. No synthetic OTP session, counter, setting or audit event was retained. Enquiry requests without a cookie or with a pending OTP returned 403 and no estimate.
- Backend suite on disposable PostgreSQL 16: 270 passed, 0 failed, 0 skipped, including the original 188 research checks. The database tests covered pending and approved codes, cookie binding, resend, phone and IP limits across repository instances, concurrent submissions, frozen replay and exclusion of unverified leads from the webhook queue. Backend build and local startup health passed.
- Frontend suite: 12 passed, 0 failed, 0 skipped. ESLint and the Next.js production build passed. The fresh build served the WhatsApp settings sign-in page with HTTP 200. The older local frontend on port 3000 still served HTTP 404 and needs a restart. No live browser OTP journey was run.
- The designated Supabase account exists and is email-confirmed. Live Auth rejected invalid sign-in credentials and an invalid bearer token. Anonymous settings requests returned 401. Successful sign-in with the designated account requires the operator's password, which is unavailable to the verification runner. Live WASMS credentials, device setup and delivery remain pending. No live WhatsApp message was sent. See [WhatsApp OTP setup and verification](whatsapp-otp.md).

## Phase 5B.1 — Super Admin dashboard foundation

- Rechecked Supabase development readiness over the TLS session pooler. Both Stage 5A.5E tables already exist. The development database retained 124 rate revisions and six enquiries. This stage ran no shared schema changes.
- Added /admin/login, the overview at /admin, and protected Settings and Integrations navigation. The sidebar marks enquiries, property types, project scopes, packages, pricing, locations, and materials and services as planned. It shows no placeholder statistics.
- Next.js stores the existing Supabase access token in a scoped HttpOnly cookie. Sign-in survives reload until the cookie expires or the admin signs out. The cookie lasts at most one hour and never past the Supabase token expiry. Express still verifies the single designated Super Admin. The dashboard forwards only the existing allowlisted settings actions and rejects cross-origin mutations.
- The WhatsApp settings page uses the existing encrypted Supabase store and shows a masked token status, token replacement, numeric device ID and last test result. The test form requires explicit authorization for the recipient. Managed OTP uses the separate WASMSNext workspace sender.
- Browser verification used a mocked account and gateway on an isolated local port. Verified sign-in, protected settings, save and reload, a masked token, device ID persistence, responsive stacked forms with no horizontal overflow, authorized mock test results, sign-out, and protected navigation after sign-out. A separate rollback-only live database check verified AES-256-GCM token storage and the masked response without leaving fixture records.
- Backend: 270 passed, including the 188 research regressions, with zero failed or skipped. Frontend: 18 passed, with zero failed or skipped. ESLint and both builds passed. The live local app returned 200 for database health and the calculator. The dashboard redirected anonymous requests to login and rejected an invalid session. The public enquiry endpoint still returned 403 without OTP.
- Local frontend runs on http://localhost:3000 and backend on http://localhost:5000. The account holder must sign in and save their credentials to verify the live dashboard session. Live test messages and OTP delivery require authorization for a test number. n8n remains disabled.

### Dashboard management panels — 2026-12-04

- Replaced the planned sidebar placeholders with protected, API-backed screens for enquiries, property configuration, project scopes, finish packages, pricing, locations, and materials/services. Overview, Settings, Integrations, and WhatsApp pages remain connected to their real read or management endpoints. The enquiry screen supports filtering, pagination, frozen estimate details, and audited status updates; pricing supports rate revisions, draft/publish/retire and recipes; catalogue screens use the existing catalogue endpoints; estimator screens edit and publish the existing server-owned configuration.
- Expanded the same-origin admin API allowlist only for the actions needed by these screens, with protected cookie checks, origin checks for writes, query validation, bounded streamed request bodies, and safe error handling. The new request cap accommodates valid recipe bodies while keeping the built-in WhatsApp settings payload cap unchanged. No database schema or Supabase data was changed.
- Improved the full-height sidebar, sticky workspace header, content widths, responsive editor/list layouts, forms and tables so the desktop workspace uses the available width while narrow layouts remain usable. Added accessible skip navigation, mobile navigation, and page-level loading/error/retry states.
- Frontend tests: 32 passed, 0 failed, 0 skipped. ESLint passed. Next.js production build passed. Backend tests: 249 passed, 0 failed, 21 skipped out of 270; 21 database-backed cases were skipped because `INTERIOR_TEST_DATABASE_URL` was not configured for an isolated test database. Backend build passed.
- Local route checks: login and calculator returned 200; every protected dashboard destination redirected unauthenticated requests to login; backend health returned 200. Replaced the stale local frontend process on port 3000 with the fresh production build. No authenticated live dashboard session or real WhatsApp test was performed in this pass.
- Scope limit: property types and estimator definitions are edits to the existing server-owned configuration; this screen does not invent new property identifiers or measurement definitions. Unsupported commercial pricing remains unavailable. Live WASMS delivery and n8n remain operator/integration tasks.

### Customer OTP error diagnosis — 2026-12-04

- The contact form validation accepts a correctly formatted Indian mobile number. Read-only checks against the current local app returned 200 for database health and estimator options, and OTP session establishment returned 204 with the expected HttpOnly cookie attributes. No customer details were submitted and no OTP was sent.
- The failure path was opaque: the WASMS adapter collapsed authentication, workspace/feature, credit and channel refusals to HTTP 502, while the contact form showed one generic error. It now preserves those upstream status categories without returning or logging provider response bodies. The backend maps each known refusal to a sanitized actionable message, and the contact step explains the managed OTP sender versus the admin test-message device ID.
- Verification: backend suite 251 passed, 0 failed, 21 skipped (272 total); frontend suite 33 passed, 0 failed, 0 skipped; frontend lint and production build passed. The 21 backend database cases remain skipped because `INTERIOR_TEST_DATABASE_URL` is not configured. No live WASMS request was made, so the precise rejection from the screenshot cannot be determined retroactively; the next user retry will show which supported provider category applies.

### Provider error-code refinement

- The supplied browser console confirms the previous OTP request received HTTP 422. The client now reads only documented, allowlisted provider error codes from refusal responses; arbitrary response text, phone details, and credentials remain discarded. If WASMS returns `channel_unavailable`, the UI now identifies that the managed WhatsApp OTP channel/sender must be enabled in WASMS workspace settings. This code is the likely explanation for a valid E.164 number with HTTP 422, but the previous response body was discarded, so it cannot be confirmed from the screenshot alone.
- Added tests for safe error-code allowlisting and the `channel_unavailable` path. Backend suite: 252 passed, 0 failed, 21 skipped (273 total). Frontend suite: 33 passed. Frontend lint/build and backend build passed. Local calculator, API health and database health returned HTTP 200 after restarting the updated services. No OTP was sent during verification.
- Compared the exact adapter request with `POST /api/v1/otp/verifications` in the checked-in provider YAML: `mode: "send"`, E.164 `to`, and `channels: ["wa"]` are all valid; optional `locale` defaults to English. The contract describes HTTP 422 as either `validation_failed` (which may include `details.fields`) or a channel refusal. Updated the error response to pass only allowlisted provider codes and field names, and the UI now differentiates `to`/`phone` from `channels` validation failures. Backend suite: 254 passed, 0 failed, 21 skipped (275 total); frontend suite: 34 passed; lint/builds passed. The previous 422 body is not available to inspect and no live request was made in this pass.
- The screenshot still showed the generic message because the provider may use an additional refusal code not enumerated in the YAML. The contract explicitly allows provider-defined codes, so the adapter now retains any code matching a bounded lowercase identifier format and still discards provider message/details. Unknown safe codes are shown to the user for support; malformed values are dropped. Backend suite: 256 passed, 0 failed, 21 skipped (277 total); frontend: 34 passed; frontend lint/build and backend build passed. The local calculator and API/database health returned 200 after restarting both services. No OTP was sent.
- The later HTTP 429 screenshot is the app's own hourly abuse guard, triggered by repeated OTP starts. It permits up to five starts per phone and ten per IP per hour; retries after a refusal count toward these thresholds. Updated customer copy to distinguish the local hourly cap from a WASMS-side rate limit and explain the wait. Frontend suite: 34 passed, lint/build passed; backend build passed. Services were restarted. The secure limits were not cleared or weakened, and no OTP was sent.
