# Local development on Windows

Use Node.js 24. Each application pins its dependencies in its own lockfile. The backend uses pg against the existing Supabase PostgreSQL schema.

## Backend connection and startup

Copy `backend/.env.example` to `backend/.env` for a new checkout. Put the URL-encoded password into each pooler URL in the ignored file. Use the Singapore transaction pooler on port 6543 for runtime and the session pooler on port 5432 for inspection. The supplied templates enable certificate and hostname verification and reference the bundled Supabase public CA. Set `SUPABASE_PUBLISHABLE_KEY` for live authentication checks.

In PowerShell from the repository root:

~~~powershell
Set-Location backend
npm.cmd ci
npm.cmd run build
npm.cmd run db:check
npm.cmd start
~~~

The existing development schema is already provisioned and seeded. `npm.cmd run db:seed` explicitly executes the idempotent Phase 4 catalogue seed for the designated development project. Ordinary startup and deployment have no schema or seed step. See [PostgreSQL access](postgresql-access.md) for roles, TLS and connection behavior.

## Frontend

In a second PowerShell terminal at the repository root:

~~~powershell
Set-Location frontend
npm.cmd ci
npm.cmd run dev
~~~

Open the five-step estimator at `http://localhost:3000/calculator` and Express at `http://localhost:5000`. The estimator loads public options and unlocks pricing through the enquiry endpoint after a successful save. Keep n8n disabled and use labeled synthetic contacts when verifying submissions in development. [Database readiness](http://localhost:5000/api/v1/health/database) · [Enquiry API](enquiry-api.md)

### Local quotation worker

After the approved quotation SQL is in place, set a random, backend-only `QUOTATION_WORKER_SECRET` of at least 32 printable characters in `backend/.env` and restart Express. Open a separate PowerShell window and run:

```powershell
Set-Location 'C:\Users\Admin\OneDrive\Desktop\InteriorCalculator\backend'
npm run quotations:worker
```

The worker polls the protected local API every 15 seconds. Leave it running while testing new enquiries. With automatic delivery enabled under **Quotation template**, new verified sample enquiries can receive a labeled WhatsApp PDF on the local app. For an older development enquiry, use **WhatsApp quotation test** in its Super Admin detail to authorize one send to its verified number. A deployed backend uses an authenticated scheduler as described in the [WhatsApp setup guide](whatsapp-otp.md) and excludes sample sends.

## Isolated PostgreSQL tests

Start a disposable local PostgreSQL instance on port 55437. Create a fresh database named `interior_phase4_test` or `interior_phase4_test_<digits>`. Restore a pre-5A.5B schema-only dump from an existing isolated database with the application schema and `btree_gist`, then apply the enquiry SQL to that disposable database. Use a local PostgreSQL role that can create temporary test roles for the RLS checks. Do not use the shared Supabase project as a test target.

From `backend`, with the disposable instance running:

~~~powershell
$testDatabase = 'interior_phase4_test'
psql.exe -X -v ON_ERROR_STOP=1 -h 127.0.0.1 -p 55437 -U postgres -d $testDatabase -f C:\path\to\isolated-schema-only.sql
psql.exe -X -v ON_ERROR_STOP=1 -h 127.0.0.1 -p 55437 -U postgres -d $testDatabase -f sql/stage-5a5b-enquiries.sql
$env:INTERIOR_TEST_DATABASE_URL = "postgresql://postgres@127.0.0.1:55437/${testDatabase}?schema=interior_calculator"
npm.cmd test
Remove-Item Env:INTERIOR_TEST_DATABASE_URL
~~~

If the existing isolated source database is reachable, produce its schema snapshot with `pg_dump --schema-only --no-owner --no-acl` using its local host, port and database. Include the extension schema. Tests seed their own records and exercise writes, rollover and rollback.

## Supabase Auth development accounts

Create or invite an account you control from the development project's **Authentication → Users** page. Copy the confirmed account's UUID to `SUPER_ADMIN_USER_ID` in the ignored backend environment and restart Express. The setup guide includes a PowerShell sign-in and access check. [Super Admin account setup](admin-api-reference.md)

Keep Auth bearer tokens and passwords out of command output and Git. A valid second user can verify live 403 behavior. Live quotation ownership tests also need a dedicated owned project and saved quotation.

[Supabase Auth user setup](https://supabase.com/docs/guides/auth/users) · [Supabase SSL configuration](https://supabase.com/docs/guides/platform/ssl-enforcement)

## Public website contact buttons

Sign in as Super Admin and open [Settings](http://localhost:3000/admin/settings). Under **Website contact links**, enter the public business WhatsApp number with its country code and the public HTTPS booking URL. Save and refresh the calculator to see the updated buttons under **How it works**. Clear a field and save to disable that button. The customer OTP sender is configured separately under **Integrations**.

## Website content and favicon

Open [Website content](http://localhost:3000/admin/settings/website) as Super Admin. Edit the brand, banner, section copy, FAQs, reviews, or footer and select **Publish website content**. The business name and tagline appear in both the navbar and footer. The **Footer** section also controls the main button text, column headings, and link labels. Keep fictional entries labeled as sample reviews. An empty banner image URL uses the built-in photo.

Use **Website logo** to upload and publish the image shared by the navbar and footer. Set the browser tab image separately in **Favicon**. The editors accept PNG, JPG, or WebP files up to 2 MB and convert them to PNG for display. Published changes take effect on reload without rebuilding or deploying.

In **Website Content → Footer**, edit the business description below the logo and the **Find us** heading, public phone, email, address, and HTTPS map link. These contact details appear in the footer and in the panel opened by the navbar’s **Find us** button. Blank contact fields are hidden.

## Public reference prices

Open [Reference prices](http://localhost:3000/admin/reference-prices) as Super Admin. Pick a location and package, then enter the minimum and maximum INR amounts for each property. Edits carry across the location and package selectors until publishing. Clear both fields to mark a combination **Not yet priced**, and select **Publish reference prices** to update the public table. These figures are separate from room guidance, the tailored estimator, and saved enquiries.

## Synthetic catalogue selling rates

From the backend directory, inspect the additive Stage 5A.2 price seed before applying it to the designated development project. The default dry run uses a read-only transaction.

~~~powershell
npm.cmd run db:seed:pricing -- --dry-run
npm.cmd run db:seed:pricing -- --apply
npm.cmd run db:seed:pricing -- --verify
~~~

On a fresh development database, run the base catalogue seed first. The pricing seed writes only missing synthetic offers, selling rates and initial published revisions. A conflicting reserved ID aborts the transaction. Later pricing revisions remain in place when the seed runs again. Review the exact coverage and selection policy in [catalogue pricing coverage](catalogue-pricing-coverage.md).

