# Stage 5A.5E WhatsApp OTP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Require provider-approved WhatsApp OTP before an enquiry is persisted and its estimate unlocked, while adding protected integration settings.

**Architecture:** Isolate WASMSNext HTTP calls behind a validated HTTPS-origin client. Encrypt integration credentials in the existing settings store; persist OTP sessions and throttling state in a minimal additive SQL change. The browser handles OTP phases but never holds provider credentials, and the current durable notification worker remains disabled.

**Tech Stack:** Node.js ES modules, Express, node-postgres, Supabase Auth, Node crypto, Next.js App Router, React, Zustand, Vitest, node:test.

**Spec:** `C:/Users/Admin/.codex/attachments/968cb01f-4cbc-4a50-b87d-f83bc1534ed2/Pasted text.txt`; provider contract `docs/WASMS Documentation/public-v1.yaml`.

## Global Constraints

- Use channel `wa` and mode `send`; never send undocumented `wa_account_id` to managed OTP routes.
- Only provider status `approved` unlocks an estimate; HTTP status alone is insufficient.
- Provider secrets are encrypted at rest and never returned or logged.
- Missing configuration keeps enquiry submission unavailable; n8n remains disabled.
- No Prisma, migrations framework, startup DDL, database reset, or destructive shared database operation.
- Existing selling-rate logic, pricing confidentiality, saved enquiry snapshots, UI design and 188 research checks remain protected.
- Shared Supabase SQL is prepared for operator review and is not applied without approval.
- Ruling: implementation stayed in the supplied workspace because `main` has only the empty initial commit and all project files are untracked; a Git worktree would not contain the application source. This risks mixing implementation with the user's existing workspace state, so review the listed files before any commit.

## Review Focus

- Provider returns 2xx with non-approved status — no enquiry is persisted or unlocked; test pending provider result.
- Browser replays, races or changes phone/selections after approval — only the bound, unconsumed session can submit; test mismatch and replay.
- Secret input or upstream errors contain credentials — responses/logs remain sanitized; test token non-disclosure.
- Rate limits and expiry survive backend restarts — database session state is authoritative; test repository transitions and SQL constraints.
- Existing direct enquiry clients bypass OTP — endpoint rejects missing/invalid verification; test legacy direct POST.

---

### Task 1: Provider adapter and encrypted settings

**Files:** create `backend/src/wasmsnext.js`, `backend/src/whatsapp-settings.js`; modify `backend/src/config.js`, `backend/src/admin-routes.js`, `backend/tests/admin-api.test.js`; create focused tests.

**Interfaces:** provider methods `start(phone)`, `check(reference, code)`, `resend(reference)`, `status(reference)`, `cancel(reference)`, `testMessage(phone, body, accountId)`; settings return only configured/masked metadata.

- [x] Write tests for contract payloads, origin rejection, encryption round-trip, and token redaction.
- [x] Ran tests before implementation for the missing provider/settings modules; observed expected import failures.
- [x] Implement provider adapter and authenticated encryption with backend-only key.
- [x] Add protected GET/PUT/test endpoints under `/admin/integrations/whatsapp`; audit changes.
- [x] Focused and full suites pass.

### Task 2: Persistent OTP session and enquiry gate

**Files:** create `backend/src/whatsapp-otp.js`, `backend/sql/stage-5a5e-whatsapp-otp.sql`; modify `backend/src/app.js`, `backend/src/enquiry-repository.js`, `backend/src/enquiries.js`, `.env.example`; create OTP/API tests.

**Interfaces:** public `POST /otp/session`, `POST /otp/start`, `POST /otp/:id/check`, `POST /otp/:id/resend`, `GET /otp/:id` and `POST /otp/:id/cancel`. A session binds normalized contact and selections to the HttpOnly cookie. The enquiry transaction consumes provider approval and saves the frozen estimate.

- [x] Added tests for provider approved/pending status, unavailable config, direct bypass, and idempotency contract.
- [x] Confirmed pre-implementation failures for missing OTP modules; tests now pass.
- [x] Implement durable session state and IP/phone throttling repository/SQL; shared DB untouched.
- [x] Gate the enquiry endpoint and preserve saved estimate/idempotency behavior after OTP.
- [x] Reviewed the additive SQL and exercised it on disposable PostgreSQL. Shared Supabase application remains pending approval.

### Task 3: Estimator OTP phase and Super Admin panel

**Files:** modify `frontend/src/components/estimator.jsx`, `frontend/src/lib/api.js`, `frontend/src/app/estimator.css`, `frontend/src/app/admin/page.jsx`; create `frontend/src/components/admin-whatsapp-settings.jsx`; add frontend tests and sanitized env examples as needed.

- [x] Added frontend API tests for cookie/idempotency and admin bearer requests, plus OTP phase, paste normalization and resend cooldown workflow tests.
- [x] Implement OTP contact/verification phase without persisting contact/OTP in Zustand; add protected settings page and Supabase Auth login.
- [x] Frontend tests (12), ESLint and production build pass.

### Task 4: Verification and tracker

**Files:** modify `docs/phase5a-progress.md`; create a short stage validation report.

- [x] Disposable PostgreSQL backend suite recorded 270 passes. Frontend recorded 12 passes. No failures or skips. Lint and builds passed.
- [x] Backend startup/health and mocked provider request tests pass; no live OTP or test message sent.
- [x] Recorded un-applied SQL, approval need, setup steps and live verification blockers in `docs/whatsapp-otp.md` and the progress tracker.
- [x] Final review: author self-review (no subagent dispatch per current collaboration constraint).
