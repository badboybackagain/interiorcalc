# Vercel deployment

Create two projects against the repository. Use `frontend` and `backend` as the root directories. Both use Node.js 24 and `npm ci` for installation. Frontend build uses `npm run build`. Backend build imports the Express entry point with npm run build. Vercel discovers the default Express export at `src/app.js`. Local startup uses `src/start.js`.

Configure frontend `NEXT_PUBLIC_API_BASE_URL` to the backend's HTTPS URL with `/api/v1` appended. Configure backend `FRONTEND_URL` to an explicit comma-separated allowlist. Supply the transaction pooling `DATABASE_URL`, app environment, Supabase Auth URL and publishable key on the backend. Set `SUPER_ADMIN_USER_ID` on the backend when enabling management. Keep `DIRECT_URL` in the authorized operator and inspection environment. Singapore `sin1` keeps the function near the database.

Configure Vercel Firewall rate limits on the protected revised and legacy estimator previews, single-offer calculations, quotation previews and quotation creation before setting `PREVIEW_FIREWALL_CONFIGURED=true`. The hosted API disables these routes until the switch is set. Public `GET /api/v1/estimates/options` contains selection metadata and no prices. Verify the platform rule and actual Vercel build in the authorized deployment project. Use a production domain and matching CORS origin once the client supplies them.

See the [Express entry point documentation](https://vercel.com/docs/frameworks/backend/express) and [the PostgreSQL access guide](postgresql-access.md).

Before enabling hosted enquiries, apply the reviewed schema with operator approval and configure a firewall rule for `POST /api/v1/enquiries`. Set `ENQUIRY_FIREWALL_CONFIGURED=true` after the rule is active. Leave actual webhook delivery disabled until the n8n contract, worker credential and scheduler are configured and verified. [Enquiry deployment contract](enquiry-api.md)



