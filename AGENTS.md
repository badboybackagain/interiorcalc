# InteriorCalculator repository instructions

- Use JavaScript ES modules and JSX for application source. `frontend` and `backend` have separate lockfiles and service roots in the existing Vercel project.
- For the five-step estimator, an activated fixed price book uses approved INR amounts for each property, finish package, location and service in its room. Add only the selected scope's fixed amounts. Keep missing mandatory prices unset. Legacy Method A resolves approved effective selling rates from the compatible offer, material, finish, formula and strategy. Preserve published direct and component-derived selling rates.
- The calculator aggregates room and property estimates with Decimal.js. Apply approved tax once. The legacy Super Admin workflow retains Phase 4 project adjustments. Keep unknown mandatory amounts unset. Public scope comes from the server-owned BHK template. Existing saved quotes are still tied to authorized projects and registered assets.
- Keep raw prices, internal labour, procurement, markup, margins, drafts and the BOM out of public response schemas. The hinged wardrobe candidate is the only executable research BOM. Preserve verification and designer approval gates.
- Normalize real data externally through the documented contract. Classify research references, demo data and client data separately. The backend must reject demo rates in production.
- Keep original research read-only. Use checked-in reference contracts and fixtures. Do not import the sibling research workspace or its Python environment at runtime.
- Update test fixtures only when documenting a real contract change. Run the original case IDs and expected values, plus application tests and frontend lint/build.
- Use the transaction pooler for runtime and the session pooler for inspection. Keep the Supabase Data API disabled.
- Use native Vercel GitHub integration for releases. Push development work to `sujal_dev` and open a pull request into `main`. An approved merge into `main` triggers production. Preserve the root `vercel.json`, both services and their routing and binding. Follow [Vercel deployment](docs/vercel-deployment.md).
- Require explicit project-owner authorization for production merges, deployment settings changes and public mutations. Use the existing Vercel project, domain and environment variables.

Never commit credentials, tokens, API keys, database
passwords, or secret environment variables.

## Finalized Phase 5A requirements

- One standalone interior design business and an independent subdomain. Keep Next.js App Router, JavaScript and JSX, Tailwind, shadcn/ui, Zustand, Express, Decimal.js, Zod and Supabase Auth. Keep frontend and backend independently deployable on Vercel.
- Use node-postgres against the existing interior_calculator schema. Preserve tables, data, indexes, constraints and history triggers. No ORM, migration framework or startup DDL. Any necessary shared schema change requires reviewed SQL and operator approval.
- The public estimator uses five steps: property, scope, Essential/Premium/Luxury finish package, location and contact consent. Support 1–3 BHK, 4 BHK & Above, Villa, Bungalow, Penthouse, Office and Retail. Use server-defined rooms, services, materials and measurements. Keep the estimate locked until a successfully stored enquiry. Customers need no account, project, individual material selection or dimension entry.
- Keep BOM, purchase prices, supplier rates, labour allocations and profit private. The Phase 5A target has no discounts, coupons or promotions. Preserve the existing estimator until the Super Admin activates approved fixed prices. Legacy calculation workflows retain Method A.
- Use one designated Super Admin. The same identity can manage and publish pricing. Keep the Supabase Data API disabled and retain the production abuse-protection gate.
- Use synthetic prices for development. Normalize client data externally. Do not add OCR, AI extraction or scraping.
- Complete and verify each stage before the next. Stage 5A.5A covers the extended estimator backend and price gate. Stage 5A.5B covers lead storage, frozen estimates and unlocking independently of notifications. Stage 5A.5C covers the frontend. Keep n8n delivery disabled in development, leave historical leads out of future automatic delivery, and verify live WhatsApp delivery only after the webhook contract is supplied for final integration. Follow docs/phase5a-progress.md for the current stage.
- WASMSNext owns OTP usage restrictions. Keep the signed estimator session, honeypot, provider idempotency and atomic verification consumption. Generate private customer quotations from the frozen public estimate and captured branding. Keep customer PDF delivery separate from n8n designer notifications. Never automatically backfill historical quotations. New verified sample quotations may be delivered during local development when the admin enables automatic quotation delivery. Label each message as a development test and keep sample sends disabled on deployed environments.


