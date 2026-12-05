# Security boundaries

- Express accepts a strict allowlist of measurements and offer selectors. Unknown pricing and scope fields fail validation. The database resolves active material and finish selections, pricing, scope, and project ownership.
- Supabase Auth verifies bearer tokens server-side. Management compares the verified user UUID to the single backend `SUPER_ADMIN_USER_ID` setting. Publication records that identity, the effective date and approval evidence.
- Physical registration is audited and restricted to the Super Admin. Scope keys are unique per room. Resolve overlapping site takeoffs across distinct assets before registration.
- Pricing publication and quote finalization use serializable transactions. Published pricing terms and frozen snapshot payloads are protected in PostgreSQL.
- Public results use narrow field selection at the query and calculation boundaries. Request logs record generated IDs, methods, durations and status codes. Credentials and request bodies remain out of logs.
- Request size and line and opening limits are enforced inside Express. Configure Vercel Firewall for distributed public quote protection. CORS uses explicit trusted origins.
- Contact details and frozen enquiry estimates are protected by RLS and the Super Admin API gate. Public submission returns only the saved estimate and receipt. Hosted submission requires a separately configured firewall rule. [Enquiry security and delivery](enquiry-api.md)
- The Supabase Data API remains outside application data flow. Store passwords only in backend or authorized migration environments. [PostgreSQL access](postgresql-access.md)
