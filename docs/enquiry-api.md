# Stage 5A.5B enquiry API

## Public submission and estimate release

`POST /api/v1/enquiries` accepts estimator selections and contact details. It requires a client-generated UUID v4 in the `Idempotency-Key` header. Generate a new key for a new enquiry. Reuse the same key and selections for retries until a response arrives. The key is unrelated to the customer's phone number.

~~~json
{
  "selection": {
    "propertyTypeId": "1-bhk",
    "scopeId": "specific-rooms",
    "roomIds": ["kitchen"],
    "packageId": "essential",
    "locationId": "pune"
  },
  "contact": {
    "name": "Example Customer",
    "whatsappNumber": "+12025550123",
    "locality": "Example locality",
    "consent": true
  }
}
~~~

The name and WhatsApp number are required, locality is optional, and consent must be explicitly true. Ordinary Indian mobile numbers are normalized to `+91`. International numbers require a leading plus and are stored in E.164 format. Validation checks number syntax. The customer's consent text and its version are available under `contactConsent` in `GET /api/v1/estimates/options`. The frontend must present that notice and keep contact details out of persistent browser storage.

After server-side calculation, one PostgreSQL transaction saves the contact, original selection, frozen estimate snapshot, and delivery record. The result is released after commit. A new enquiry returns **HTTP 201** with `{ enquiryId, notificationStatus, estimate }` in `data`. The estimate includes currency, minimum, maximum, selected requirements, package inclusions, assumptions and a room breakdown. Responses exclude contact data, internal snapshots, prices from incomplete estimates and provider details.

A same-key retry with equivalent normalized values returns **HTTP 200** and the original estimate, even if approved prices have changed. The database unique constraint handles concurrent requests. Reusing the key with different details returns **HTTP 409**. Invalid contact details return **400**. Incompatible selections, unsupported commercial scopes and unavailable pricing return **422** without a new enquiry or a released amount. Storage errors also leave the estimate locked. There is no public enquiry lookup.

Hosted submission requires a platform rate limit configured for `POST /api/v1/enquiries` and `ENQUIRY_FIREWALL_CONFIGURED=true`. Use the existing trusted-origin allowlist. The API sets `Cache-Control: no-store`. Local development can exercise the form contract without public hosting.

## Super Admin management

| Endpoint | Behavior |
| --- | --- |
| GET /api/v1/admin/enquiries | Paginated list with optional `status` and `deliveryStatus` filters. Returns lead name, requirements, timestamps, and status. |
| GET /api/v1/admin/enquiries/:id | View the contact, consent version, frozen snapshot and notification history summary. |
| PATCH /api/v1/admin/enquiries/:id | Update `{ status }` to `new`, `contacted` or `closed`. A change records the verified actor and previous status. |

These routes use the existing verified single-Super-Admin policy. Admin status edits cannot update contact fields or replace a frozen estimate. Delivery details show attempt count, next attempt, last error category, and webhook acceptance time. Logs use existing request IDs and sanitized error codes.

## Durable n8n delivery

Actual delivery defaults to disabled. Development, missing configuration, and synthetic estimates produce terminal `not_configured` notification rows. The estimate still unlocks after a successful save. Neither worker activation nor a successful retry rewrites an earlier `not_configured` row. There is no historical backfill.

| Environment setting | Use |
| --- | --- |
| `N8N_LEAD_WEBHOOK_ENABLED` | Defaults to `false`. The service can enable delivery only in production configuration. |
| `N8N_LEAD_WEBHOOK_URL` | Backend-only HTTPS endpoint, without URL credentials or fragments. Redirects are rejected. |
| `N8N_WEBHOOK_SECRET` | Optional bearer secret or custom-header value. |
| `N8N_WEBHOOK_AUTH_HEADER` | Optional header name, defaults to `Authorization` when a webhook secret is supplied. A custom name must begin with `X-`. |
| `N8N_WEBHOOK_TIMEOUT_MS` | Defaults to 5,000 milliseconds. Configurable from 50 through 5,000. |
| `N8N_DELIVERY_WORKER_SECRET` | Separate bearer credential for the scheduled worker. Use a strong random value of at least 32 printable characters without spaces. Required before new leads can enter the queue. |

The authenticated worker is `POST /api/v1/internal/enquiry-deliveries/run`. It claims at most three due jobs per invocation. A future authorized scheduler must invoke it using the separate worker bearer secret. No scheduler is installed during this stage.

The current payload adapter supplies the lead ID, customer name and normalized number, locality, consent, selection IDs, range, currency, submission timestamp and source. Update or replace the adapter once the n8n payload and authentication contract is available. Keep the lead ID stable as the outbound `Idempotency-Key` and configure the receiver to deduplicate it.

The worker commits a lease before sending and checks the claim token when recording the result. A later invocation can recover an expired claim. Timeouts, network errors and HTTP 408, 429 or 5xx schedule a bounded retry with 30, 60, 120 and 240 second delays, up to five attempts total. Other HTTP failures and bad payload mappings are terminal. An accepted handoff confirms that n8n returned a successful HTTP status. Live WhatsApp delivery requires separate verification. Enquiry storage and estimate release do not wait on the webhook.

## Reviewed SQL and verification boundary

The additive [enquiry schema SQL](../backend/sql/stage-5a5b-enquiries.sql) creates two tables in `interior_calculator`, enables RLS, and protects the immutable contact and estimate data. It was applied transactionally to the authorized Supabase development project on 2026-12-04 and verified with a labeled synthetic enquiry. Other shared environments require separate operator approval. There is no startup DDL.

A separate [runtime policy SQL](../backend/sql/stage-5a5b-enquiry-runtime-role.sql) grants scoped access when the operator provisions the planned non-owner runtime login. Review the role name and execute the file as one transaction during authorized provisioning. Current development uses the existing owner connection. Browser roles receive no policy.
