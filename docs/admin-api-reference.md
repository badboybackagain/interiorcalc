# Super Admin API

## Account setup

The API authorizes one Supabase Auth user UUID configured as `SUPER_ADMIN_USER_ID` in the backend environment. Access requires a valid Supabase bearer token for that exact user. The backend ignores legacy application roles and token metadata when granting management access.

1. In the intended Supabase development project, open **Authentication → Users → Add user → Create new user**. Enter an email address you control and a unique password. Select **Auto Confirm User** for this account and click **Create user**. If you need email confirmation, choose **Send invitation** and finish the configured invitation flow instead.
2. Copy the confirmed account's UUID from **Authentication → Users**. Set `SUPER_ADMIN_USER_ID=<user UUID>` in the ignored `backend/.env`. Keep `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` configured. From `backend`, restart Express with `npm.cmd start`.
3. From `backend` in a second PowerShell terminal, run this check. It prompts for the account password and outputs only the result.

~~~powershell
$env:INTERIOR_ADMIN_CHECK_EMAIL = Read-Host 'Super Admin email'
$credential = Read-Host 'Super Admin password' -AsSecureString
try {
  $env:INTERIOR_ADMIN_CHECK_PASSWORD = [pscredential]::new('supabase', $credential).GetNetworkCredential().Password
  @'
import { createClient } from "@supabase/supabase-js";

try {
  const env = process.env;
  const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await supabase.auth.signInWithPassword({
    email: env.INTERIOR_ADMIN_CHECK_EMAIL, password: env.INTERIOR_ADMIN_CHECK_PASSWORD,
  });
  if (error || !data.session) throw new Error("Supabase sign-in failed");
  const port = Number(env.PORT || 5000);
  const result = await fetch("http://localhost:" + port + "/api/v1/admin/session", {
    headers: { Authorization: "Bearer " + data.session.access_token },
  });
  const body = await result.json();
  if (!result.ok || body.data?.authorized !== true) throw new Error("Super Admin check returned HTTP " + result.status);
  console.log("Super Admin verified.");
} catch (error) {
  const known = /^(Supabase sign-in failed|Super Admin check returned HTTP [0-9]{3})$/.test(error.message);
  console.error(known ? error.message : "Super Admin check could not connect.");
  process.exitCode = 1;
}
'@ | node --env-file=.env --input-type=module -
} finally {
  Remove-Item Env:INTERIOR_ADMIN_CHECK_EMAIL, Env:INTERIOR_ADMIN_CHECK_PASSWORD -ErrorAction SilentlyContinue
  $credential.Dispose()
}
~~~

Anonymous and invalid credentials receive 401. A different authenticated user receives 403. Missing Auth or administrator configuration fails closed. No service-role key, default administrator credential, or application roster entry is required. [Supabase account invitations](https://supabase.com/docs/guides/auth/users) · [Supabase password sign-in](https://supabase.com/docs/reference/javascript/auth-signinwithpassword)

## Management routes

All routes use the `/api/v1/admin` prefix and require the configured Super Admin. Lists accept `limit` and `offset`. Create and update bodies reject unexpected fields.

| Method and path | Operation |
| --- | --- |
| GET /session | Confirm the configured identity |
| GET, PUT /estimator/configuration | Inspect or publish a validated revision of the extended estimator settings |
| POST /estimator/preview | Calculate an indicative range for the revised estimator without persisting a lead |
| GET /enquiries, /enquiries/:id | List enquiries and inspect the frozen estimate, contact consent and notification state |
| PATCH /enquiries/:id | Audit a follow-up status change |
| GET, POST /catalogue/:resource | List and create catalogue records |
| PATCH /catalogue/:resource/:id | Edit allowed metadata or toggle active state where supported |
| GET /material-roles/:id/variants | Read recorded compatibility bindings |
| PUT /material-roles/:id/variants/:variant | Record `{ compatible, evidence }` for a variant |
| GET, POST /rates | List rate bindings or create a purchase, labour, installation or selling binding |
| GET, POST /rates/:id/revisions | Read price history or create a manual draft |
| GET /rates/:id/affected | Inspect stale component dependencies |
| POST /rates/:id/publish | Approve and publish the addressed **revision** |
| POST /rates/:id/retire | Retire a published **revision** with evidence |
| GET, POST /recipes | List recipes and create immutable recipe revisions |
| POST /recipes/:id/drafts | Build a draft from eligible source revisions |
| GET, PUT /templates/:id | Read or replace validated settings for a predefined BHK template |
| GET /quotations, /quotations/:id | Inspect existing saved quotations |
| GET /audit | Read audit records |
| POST /projects/:id/rooms/:room/assets | Register an eligible physical scope and record the actor |

Catalogue resources are `material-categories`, `brands`, `materials`, `variants`, `roles`, `work-categories`, `services`, and `offers`. Material variants carry purchase units, grade and specifications. Compatibility review records the actor and rationale. An active approved selling offer binds the selected variants to the exact work and measurement basis. Create a new variant when changing grade, unit or specifications used by an offer or rate.

Purchase binding input is `{ kind: "material-purchase", id, variantId }`. Standalone client labour and installation costs use `{ kind: "component-cost", id, resourceId, purpose }`, with purpose `LABOUR` or `INSTALLATION`. Selling binding input is `{ kind: "selling", id, offerId }`. A manual draft accepts `{ amount, unit }`. Use decimal strings for prices.

A new component recipe contains an ID, the offer ID, unit and terms with `rateId`, `quantity`, `unit` and `components`. The components are the charges each term covers. Installed work requires a labour or installation dependency. A selected material or finish also requires a material-cost dependency. The engine derives the selling rate from approved source revisions. Publication accepts `{ effectiveFrom, evidence }` with a `YYYY-MM-DD` date. It records the same actor's approval and rejects unavailable or stale component dependencies and overlapping effective windows. Retirement closes an effective price from the current day while preserving its previous date range. A scheduled revision can be withdrawn before its price takes effect.

Template updates accept `{ overrides, evidence }`. Overrides may include `rooms`, per-scope `measurements`, per-scope `clientOffers` and a tax fraction, or `null` to clear tax. A property keeps its bedroom count, kitchen and living room. Offer overrides must match the original work, exact configuration and formula. `GET /templates/:id` provides the scope keys. A template change affects following public estimates.

Catalogue changes, price operations and template changes are audited in their write transactions. Saved quotations are read-only through management. Owner-only quotation replay remains available on its existing route.
