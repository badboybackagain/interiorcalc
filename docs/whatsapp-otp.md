# WhatsApp OTP and customer quotations

## Implementation status

The additive SQL was applied to the existing Supabase development schema on 2026-12-04 with operator approval. PostgreSQL storage and access controls were verified with a mocked WhatsApp provider. Successful live Super Admin sign-in and WASMSNext configuration still require the account holder. No WhatsApp message was sent.

## Current verification policy

WASMSNext controls OTP expiry, attempts, resend timing, quotas and fraud prevention. `OTP_START_RATE_LIMIT_ENABLED` is obsolete. The application validates a signed estimator browser session and a honeypot, serializes in-flight verification operations, and consumes an approved session atomically with the enquiry. The original counter columns and table are retained for schema compatibility.

The managed OTP API has no documented message-template, code-length or device ID parameter. If workspace settings offer those controls, choose six digits and put the code at the start of the message. The estimator automatically submits six digits and offers an alternate-length input. It honors provider timing and sanitized `Retry-After` responses.

## Quotation setup

Use **Settings → Quotation settings** at `http://localhost:3000/admin/settings/quotation` to set company details, upload a PNG logo and preview an illustrative PDF. The linked account ID is used for admin test messages and customer PDF delivery. Managed OTP uses the workspace's OTP sender.

Run `npm run otp:diagnose` to check the managed channel and the token's `otp.send`, `wa.send` and `wa.read` abilities. `wa.send` authorizes upload and media send. `wa.read` authorizes status checks. The read-only account probe may require `account.view`. HTTP 202 means the provider has queued the send. Delivery is shown only when supported by the provider's status response.

The approved [quotation SQL](../backend/sql/stage-5a5f-customer-quotation.sql) was applied to Supabase development on 2026-12-05. Other shared environments require operator approval. In production, after a new verified enquiry is committed, the backend uses Vercel `waitUntil` to process that enquiry's quotation. It generates the PDF and, when automatic delivery is enabled, calls the native WASMSNext media upload and WhatsApp message endpoints. The request processes only its own new quotation. Replaying an enquiry does not start another send. [Vercel background processing](https://vercel.com/docs/functions/functions-api-reference/vercel-functions-package#waituntil)

The [Windows development worker](local-development.md#local-quotation-worker) invokes `POST /api/v1/internal/customer-quotations/run` with the backend-only bearer secret `QUOTATION_WORKER_SECRET`. A compatible Vercel plan can use the GET route and `CRON_SECRET` for retrying eligible queued jobs and checking accepted messages for delivery confirmation. Before starting a worker against production, review the pending queue and obtain operator approval for any historical sends. [Vercel Express cron documentation](https://vercel.com/kb/guide/ship-an-express-app-on-vercel)

The worker processes a bounded batch of due steps. It persists the PDF, upload handle and message ID, and stops ambiguous retries before the 24-hour provider replay window closes. New enquiries capture branding and delivery enablement. When enabled on the local app, newly verified sample enquiries can receive a labeled development PDF. Older enquiries are excluded from automatic backfill, and deployed environments exclude sample sends. Keep the designer n8n worker disabled in development.

For an authorized one-time development test, open **Admin → Enquiries**, select the verified enquiry with a ready PDF, confirm its WhatsApp number and choose **Send test PDF**. The local worker uses the existing frozen PDF and prefixes the WhatsApp message with a development test label. Each enquiry accepts one test request to its verified number. **Refresh WhatsApp status** shows whether WASMSNext accepted or confirmed delivery. This action is available only on the local development backend.

## Local setup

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

## Diagnose delivery safely

Run this from the backend directory to check the running API, OTP storage, saved credentials, and live WASMSNext account and channel capabilities. It performs read-only checks and prints sanitized status information.

```powershell
npm run otp:diagnose
```

The December 5, 2026 check found an enabled, connected general messaging device, an OTP-enabled plan, and a token with `otp.send`. WASMSNext advertised only `sms` for managed OTP. The calculator requests `wa`, which explains the recorded `no_channel_available` error. Enable the managed `wa` channel and its sender in the WASMSNext workspace, then run the diagnostic again. Messaging device connectivity alone does not establish managed OTP readiness.

For one live start test, use a WhatsApp number you control. The script uses the local customer OTP route and stops after starting the verification. An accepted start still needs a real code receipt and check to verify delivery.

```powershell
$env:OTP_TEST_PHONE = Read-Host 'Authorized WhatsApp test number with country code'
npm run otp:diagnose -- --send
Remove-Item Env:OTP_TEST_PHONE
```

## Customer flow and API

The browser first calls `POST /api/v1/otp/session` to establish an HttpOnly cookie. It starts verification at `POST /api/v1/otp/start` with a UUID `Idempotency-Key`. The customer verifies through `POST /api/v1/otp/{id}/check`. Resend, status and cancel use the same cookie. Saving the enquiry requires provider approval bound to the same cookie, phone, selections, consent and idempotency key. The frozen enquiry and OTP consumption commit together. Enquiry persistence is independent of n8n availability. Serve the frontend and API from the same site so that the browser can send the session cookie.

The adapter follows the checked-in provider contract and does not send `wa_account_id` to managed OTP endpoints. The account ID is sent only for the admin-authorized `/api/v1/messages/whatsapp` test message. Provider errors and response bodies are not forwarded or logged. Stable idempotency keys recover start/check/resend retries without logging OTP values.

WASMSNext generates, sends, and checks the OTP. InteriorCalculator forwards the entered code to `POST /api/v1/otp/verifications/{reference}/check` and never stores the code or a hash of the code in Supabase. The local OTP tables store the provider reference, verification state, session bindings, and rate counters. These records let the backend apply a successful provider verification once to the matching enquiry before revealing an estimate.

## Shared database verification

The transaction created `WhatsAppOtpSession` and `WhatsAppOtpRateLimit`, enabled row-level security and removed public privileges from the new tables. All 34 pre-existing table fingerprints and their constraints, indexes and triggers matched. Both poolers connected over verified TLS 1.3. Actual reads of the OTP tables and `AppSetting` failed under `anon` and `authenticated`.

A rollback-only probe stored a mocked pending session and its two rate-limit counters. The protected settings API used a local authorized fixture to store a synthetic token on the live database, verified the AES-256-GCM envelope and hid token fields in both responses. The probe rolled back all writes. Anonymous and invalid-token requests returned 401. Enquiry attempts without a cookie and with a pending OTP returned 403.

## Verification completed and remaining

- WASMS adapter: mocked contract tests for start/check/resend/status/cancel, account selection for test messages, origin allowlisting, provider status checks and token-safe errors.
- Backend authorization and estimate gate: unit/API coverage for designated-user checks, protected integration settings, direct enquiry bypass rejection, provider-approved state and missing encryption configuration.
- Frontend: unit/API tests, lint and production build. The OTP form keeps contact and code outside Zustand and adds resend timing, change-number handling, paste-capable numeric input, pending/error states and estimate reveal after the saved receipt.
- Disposable PostgreSQL 16 and mocked WASMSNext: 270 backend tests passed, including all 188 research checks. Twelve frontend tests passed. No tests failed or skipped. ESLint, both builds and local server health passed.
- The designated Supabase account is email-confirmed. Successful live sign-in requires the account holder. Sender validation and WhatsApp delivery require configured WASMSNext credentials and authorization for a test number. n8n remains disabled.
