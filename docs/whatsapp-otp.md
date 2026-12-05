# Stage 5A.5E — WhatsApp OTP setup and verification

## Implementation status

The additive SQL was applied to the existing Supabase development schema on 2026-12-04 with operator approval. PostgreSQL storage and access controls were verified with a mocked WhatsApp provider. Successful live Super Admin sign-in and WASMSNext configuration still require the account holder. No WhatsApp message was sent.

## Local setup

### Temporary local OTP start-throttle override

For local development only, `backend/.env` currently sets `OTP_START_RATE_LIMIT_ENABLED=false`. This bypasses the application's per-IP and per-phone OTP-start counters so repeated local attempts are not blocked by the app's hourly 10-per-IP / 5-per-phone limits. Set it to `true` (or remove it) to restore those limits. The override is ignored outside local development, including Vercel. OTP code-attempt limits, resend cooldowns, and WASMSNext/provider limits remain enabled; this does not guarantee WASMSNext will accept a request.

1. Generate a backend-only encryption key in PowerShell:

   ```powershell
   node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
   ```

2. Put the generated value in `backend/.env` as `WHATSAPP_SETTINGS_ENCRYPTION_KEY`. Keep it out of Git and chat. If you rotate the key, restart the backend with the new value and re-enter the WASMS token in the admin panel. The change also invalidates outstanding OTP bindings.
3. Keep `N8N_LEAD_WEBHOOK_ENABLED=false`. Use `TRUST_PROXY_HOPS=0` for direct local access. Configure one trusted proxy hop only in a deployment that is actually behind one trusted reverse proxy.
4. Stop any older local frontend and backend processes in their terminals. In separate PowerShell windows, start the current services:

   ```powershell
   Set-Location C:\Users\Admin\OneDrive\Desktop\InteriorCalculator\backend
   npm run dev
   ```

   ```powershell
   Set-Location C:\Users\Admin\OneDrive\Desktop\InteriorCalculator\frontend
   npm run dev
   ```

5. Open the public estimator at `http://localhost:3000/calculator`. The API health endpoint is `http://localhost:5000/api/v1/health`.
6. Open `http://localhost:3000/admin/login` and sign in with the designated, confirmed Supabase Super Admin account. The dashboard opens at `http://localhost:3000/admin`. Select **Integrations → WhatsApp Gateway**, or open `http://localhost:3000/admin/settings/integrations/whatsapp`. You can refresh the page without losing the session. Sign out from the dashboard header. The session expires at or before the Supabase access token expiry, with a one-hour maximum.
7. Set **Gateway address** to `https://wasmsnext.nirosha.org`. In **WhatsApp account / device ID**, enter the numeric ID of your linked WASMSNext WhatsApp account. Paste your WASMSNext API token into **Access token** and click **Save settings** in the Connection settings card. The panel should show **Configured** and a **Replace token** button. Saved settings persist in Supabase. Use the separate test card only once a live test is authorized. Managed OTP uses the sender configured in the WASMSNext workspace. The saved device ID applies to administrator test messages.

If a customer cannot start OTP, first confirm that managed OTP and a WhatsApp sender/channel are active in the WASMSNext workspace. In the provider contract, `channel_unavailable` means the requested channel is inactive. The numeric account/device ID in this dashboard is only used for administrator test messages; it does not route managed OTP. The estimator now reads only an allowlist of documented provider error codes and distinguishes safe failures: rejected saved token, OTP feature unavailable, insufficient workspace credits, no active WhatsApp OTP sender/channel, invalid recipient, and provider outage. Raw provider error bodies and credentials are never returned to the customer.

The checked-in `POST /api/v1/otp/verifications` contract accepts `mode: "send"`, an E.164 `to` value, and `channels: ["wa"]`; `locale` is optional and defaults to English. The adapter sends that exact request. A 422 response can mean `validation_failed` (with field names in `details.fields`) or a channel refusal. The local API now passes only a documented code and allowlisted field names to the contact page so the response can distinguish a number rejection from a `channels` rejection without exposing the phone number or provider message.

## Customer flow and API

The browser first calls `POST /api/v1/otp/session` to establish an HttpOnly cookie. It starts verification at `POST /api/v1/otp/start` with a UUID `Idempotency-Key`. The customer verifies through `POST /api/v1/otp/{id}/check`. Resend, status and cancel use the same cookie. Saving the enquiry requires provider approval bound to the same cookie, phone, selections, consent and idempotency key. The frozen enquiry and OTP consumption commit together. Enquiry persistence is independent of n8n availability. Serve the frontend and API from the same site so that the browser can send the session cookie.

The adapter follows the checked-in provider contract and does not send `wa_account_id` to managed OTP endpoints. The account ID is sent only for the admin-authorized `/api/v1/messages/whatsapp` test message. Provider errors and response bodies are not forwarded or logged. Stable idempotency keys recover start/check/resend retries without logging OTP values.

## Shared database verification

The transaction created `WhatsAppOtpSession` and `WhatsAppOtpRateLimit`, enabled row-level security and removed public privileges from the new tables. All 34 pre-existing table fingerprints and their constraints, indexes and triggers matched. Both poolers connected over verified TLS 1.3. Actual reads of the OTP tables and `AppSetting` failed under `anon` and `authenticated`.

A rollback-only probe stored a mocked pending session and its two rate-limit counters. The protected settings API used a local authorized fixture to store a synthetic token on the live database, verified the AES-256-GCM envelope and hid token fields in both responses. The probe rolled back all writes. Anonymous and invalid-token requests returned 401. Enquiry attempts without a cookie and with a pending OTP returned 403.

## Verification completed and remaining

- WASMS adapter: mocked contract tests for start/check/resend/status/cancel, account selection for test messages, origin allowlisting, provider status checks and token-safe errors.
- Backend authorization and estimate gate: unit/API coverage for designated-user checks, protected integration settings, direct enquiry bypass rejection, provider-approved state and missing encryption configuration.
- Frontend: unit/API tests, lint and production build. The OTP form keeps contact and code outside Zustand and adds resend timing, change-number handling, paste-capable numeric input, pending/error states and estimate reveal after the saved receipt.
- Disposable PostgreSQL 16 and mocked WASMSNext: 270 backend tests passed, including all 188 research checks. Twelve frontend tests passed. No tests failed or skipped. ESLint, both builds and local server health passed.
- The designated Supabase account is email-confirmed. Successful live sign-in requires the account holder. Sender validation and WhatsApp delivery require configured WASMSNext credentials and authorization for a test number. n8n remains disabled.
