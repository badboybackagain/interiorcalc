# Application architecture

```mermaid
flowchart LR
  Browser["Next.js and Zustand"] --> API["Express REST API"]
  API --> Auth["Supabase Auth"]
  API --> Repository["node-postgres repository"]
  Repository --> Pool["Supabase transaction pooler"]
  Pool --> DB["PostgreSQL application schema"]
  API --> Engine["Decimal.js measurement and quote engine"]
  CLI["Database operator"] --> Session["Supabase session pooler"]
  Session --> DB
  Research["Versioned research files"] --> Seeds["Catalogue seed and regression suite"]
```

The customer calculator loads rooms, registered physical assets and configuration choices from the API. A choice identifies a compatible material, finish and work offer. Customers send measurements and identifiers. The quote service resolves current eligible revisions, then aggregates independent lines within a property. The backend produces a response containing only selling quantities, applicable selling rates, tax, discount and totals. Only non-sensitive draft selections use local browser storage.

Method A supports a published manual price or published component-derived selling revision. A component draft binds exact source revisions. An authorized reviewer publishes through a transaction, with date, dependency and rate overlap checks. Earlier quotes replay immutable snapshots.

The hinged wardrobe BOM and trade procurement arithmetic are internal engine modules. Their reference fixtures preserve evidence and limits. They have no dependency on Next.js, Express or the database driver and use no external runtime data. The additional eight cabinet profiles retain their research status and require designer inputs.

The estimator targets one business. Its frontend and backend have independent build and deployment roots. Real supplier and client data is normalized externally and staged against the application contract.

