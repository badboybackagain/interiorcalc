# Phase 5B.1 Super Admin Dashboard Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans to implement and verify each task.

**Goal:** Give the designated Super Admin a persistent local dashboard session and a working WhatsApp settings page.

**Architecture:** Next.js handles the admin browser session and forwards only the existing admin actions to Express. The session uses an HttpOnly cookie with the Supabase access token and expires at or before the provider expiry. Express verifies identity and the designated UUID on protected requests. Existing Supabase tables continue to store integration settings.

**Tech Stack:** Next.js App Router, React JSX, Node.js, Express, PostgreSQL and Supabase Auth.

**Spec:** Phase 5B.1 request and `docs/whatsapp-otp.md`.

## Constraints

- Keep customer OTP required, n8n disabled and the shared database free of schema changes.
- Keep the access token in an HttpOnly cookie and the WASMSNext token in existing encrypted storage.
- Restrict writes to the dashboard origin and expose only the existing WhatsApp actions.
- Show unfinished modules without management forms or invented data.

## Tasks

- [x] Verify Stage 5A.5E schema readiness with read-only checks.
- [x] Add failing session and API tests for unauthorized access, origin checks, expiry, logout, and credential masking. Implement the frontend admin routes and server checks.
- [x] Add the responsive sidebar, login and overview. Connect the existing WhatsApp form to the protected session and retain its prior URL.
- [x] Verify with mocked auth and WASMSNext, run all suites and builds, start local services, and record results.
