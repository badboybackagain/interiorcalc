# Admin Management Implementation Plan

**Goal:** Replace each planned sidebar section with a working protected screen and make full use of the desktop dashboard without crowding mobile.

**Architecture:** Keep the existing admin cookie, Express authorization, and PostgreSQL contracts. Allowlist the needed management actions through the Next.js gateway. Use structured editors for estimator configuration and existing audited workflows for pricing, catalogue and enquiries.

**Tech Stack:** Next.js App Router, JSX, Express, Supabase Auth, node-postgres.

- [x] Cover allowlisted actions, query strings, same-origin writes and protected records with focused tests.
- [x] Hook up dashboard navigation, real enquiry follow-up, overview and audit history.
- [x] Add usable editor screens for estimator configuration, catalogue and rates.
- [x] Verify responsive layout rules and protected route access, run frontend/backend checks, and update the tracker.

Existing rates and snapshots remain under their current server validation and history rules. Verification writes use disposable or mocked data.
