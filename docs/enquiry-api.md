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

### Customer quotation

After WASMSNext approval, the enquiry transaction consumes verification and, when the quotation table is present, creates one quotation job with the captured branding. Retries reuse the frozen enquiry. The PDF uses public room subtotals and service descriptions from that snapshot. Quantities, units and selling rates are omitted when the public snapshot does not supply them. The PDF generator and WhatsApp worker run separately from the save.

| Endpoint | Authorization and response |
| --- | --- |
| `GET /api/v1/enquiries/:id/quotation` | Original signed estimator cookie with consumed verification. Returns the reference, readiness, and delivery state. |
| `GET /api/v1/admin/enquiries/:id/quotation/pdf` | Verified Super Admin. Returns the same frozen document. |
| `GET, PUT /api/v1/admin/enquiries/:id/quotation-editor` | Verified Super Admin. Read the document fields and current revision or save a new revision. Saves require the loaded revision number and reject stale writes. The original PDF must be ready. |
| `POST /api/v1/admin/enquiries/:id/quotation-editor/preview` | Verified Super Admin. Renders the proposed revision and returns the PDF in JSON without saving. |
| `GET /api/v1/admin/enquiries/:id/quotation-editor/pdf?revision=0` | Verified Super Admin. Returns the original PDF or the numbered revision as base64 in JSON. |
| `GET, PUT /api/v1/admin/quotation/settings` | Verified Super Admin. Read or save quotation branding, content and the default template for new enquiries. |
| `PUT /api/v1/admin/quotation/logo` | Verified Super Admin. Sets or replaces a validated PNG. |
| `GET /api/v1/admin/quotation/preview` | Verified Super Admin. Returns the illustrative one-page PDF as base64 in JSON. |
| `POST /api/v1/admin/quotation/preview` | Verified Super Admin. Previews the unsaved default fields with sample enquiry details and the saved logo. |
| `POST /api/v1/internal/customer-quotations/run` | Separate worker bearer secret. Scheduled Vercel GET uses `CRON_SECRET`. |

Customers can check delivery status after verification. They receive the PDF through WhatsApp when eligible. During local development, the automatic delivery setting also applies to newly verified sample enquiries, whose WhatsApp messages carry a development test label. Existing enquiries are not backfilled. The former customer PDF URL returns 404, and authorized admin PDF access remains available.

The owner session has a 30-minute signed lifetime, refreshed on session setup while still valid. Super Admin access remains available after customer access expires. Browser datastore roles have no quotation table access. The [additive quotation SQL](../backend/sql/stage-5a5f-customer-quotation.sql) must be approved before applying it to a shared database.

In **Enquiries**, open a record and choose **Edit quotation PDF**. Edit the title, displayed customer details, room and service wording, notes and terms. Each save keeps a numbered PDF and an audit event in the existing private database schema. The editor leaves the original PDF, verified recipient, frozen prices and existing delivery job intact. A revision is available for manual download and sharing.

To change the PDF that future customers receive, select **Quotation template** in the admin sidebar or **Edit default PDF** in the enquiry inbox. Preview the text, then select **Save default quotation**. A new successfully verified and stored enquiry captures those settings when its quotation job is created. The worker uses the captured settings to generate the PDF it uploads for WhatsApp delivery. The one-page PDF summarizes longer scopes while keeping the total intact. The enquiry retains the full breakdown. Previously generated PDFs retain their original layout. Delivery still requires an eligible estimate, saved opt-in, a configured gateway and a running worker.

The additive [enquiry schema SQL](../backend/sql/stage-5a5b-enquiries.sql) creates two tables in `interior_calculator`, enables RLS, and protects the immutable contact and estimate data. It was applied transactionally to the authorized Supabase development project on 2026-12-04 and verified with a labeled synthetic enquiry. Other shared environments require separate operator approval. There is no startup DDL.

A separate [runtime policy SQL](../backend/sql/stage-5a5b-enquiry-runtime-role.sql) grants scoped access when the operator provisions the planned non-owner runtime login. Review the role name and execute the file as one transaction during authorized provisioning. Current development uses the existing owner connection. Browser roles receive no policy.
