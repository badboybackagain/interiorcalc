# Database schema

```mermaid
erDiagram
  WorkCategory ||--o{ Work : categorizes
  Work ||--o{ WorkConfiguration : configures
  RoomType ||--o{ WorkConfiguration : scopes
  Work ||--o{ Offer : offers
  Formula ||--o{ Offer : measures
  Material ||--o{ MaterialVariant : specifies
  MaterialVariant ||--o{ Offer : selects
  MaterialRole ||--o{ MaterialRoleBinding : maps
  Offer ||--o{ Rate : binds
  Offer ||--o{ PricingRecipe : derives
  PricingRecipe ||--o{ PricingRecipeTerm : uses
  Rate ||--o{ RateRevision : versions
  RateRevision ||--o{ RateDependency : records
  Work ||--o{ ConstructionProfile : defines
  ConstructionProfile ||--o{ ConstructionProfileRevision : versions
  PropertyType ||--o{ Project : describes
  Project ||--o{ ProjectRoom : contains
  ProjectRoom ||--o{ WorkAsset : registers
  WorkAsset ||--o{ AssetOffer : permits
  Project ||--o{ Quotation : owns
  Quotation ||--o{ QuotationLine : includes
  Quotation ||--|| QuotationSnapshot : freezes
  Quotation ||--o{ QuotationStatusEvent : records
```

Stable source identifiers preserve the 72 archived canonical items and their 90 configurations. The seed adds distinct research trade and profile work codes where the archived catalogue has no corresponding code. Formula definitions retain variable input metadata in JSON, with executable implementations selected by an explicit registry. Variant specifications, provenance and frozen quote payloads use JSON. Identity, relations, rate lifecycle, scope ownership and money are relational.

The migration creates the dedicated `interior_calculator` schema. PostgreSQL constrains amount and revision values, active published date ranges and approval evidence. An exclusion constraint prevents overlapping published revisions for a rate. Rate IDs, offer bindings and frozen line payloads are protected by database triggers. A published revision can end or retire and its amount is preserved. Quote creation, line snapshots and status history commit together.

One registered scope key per room provides a stable identity for duplicate checks. Authorized designer registration must first reconcile site overlap and bundled costs. PostgreSQL enforces the registered identity and the engine enforces semantic charge uniqueness.
