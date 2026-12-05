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

## Synthetic catalogue selling rates

From the backend directory, inspect the additive Stage 5A.2 price seed before applying it to the designated development project. The default dry run uses a read-only transaction.

~~~powershell
npm.cmd run db:seed:pricing -- --dry-run
npm.cmd run db:seed:pricing -- --apply
npm.cmd run db:seed:pricing -- --verify
~~~

On a fresh development database, run the base catalogue seed first. The pricing seed writes only missing synthetic offers, selling rates and initial published revisions. A conflicting reserved ID aborts the transaction. Later pricing revisions remain in place when the seed runs again. Review the exact coverage and selection policy in [catalogue pricing coverage](catalogue-pricing-coverage.md).

