# Normalized data import

Normalize supplier and client records externally. The ingest boundary accepts a JSON array of normalized records. The included CSV is a normalization template with explicit columns for supplier data, identity, dimensions, pack contents and selling rate bindings. Convert it to the JSON shape before validation.

- Purchase rows carry a stable external ID, canonical material ID, aliases, category, brand and grade, tagged dimensions, purchase unit, pack contents, coverage, currency, amount, revision and effective dates. Roles and provenance are explicit.
- Selling rows carry exact offer, canonical work, variant and formula IDs, plus measurement unit, currency, price, revision, effective period and lifecycle metadata.
- Both carry source classification and staging approval status. Approval metadata from a file is retained for review. Publication requires trusted runtime authorization and evidence.
- Stage an explicit zero only where the source supplies one. Missing and unknown units must be resolved during normalization.

From `backend` run:

```powershell
node .\scripts\dry-run.js .\scripts\import-example.json
```

`validateNormalizedBatch` also accepts an optional trusted identity index to report staged inserts, revisions, duplicates and ambiguous mappings. The executable dry run is file-only. A future import writer should resolve exact SKU and offer bindings, perform publication transactionally, report manually configured rates with known source dependencies and deactivate synthetic rate eligibility without rewriting historical quotations.

Examples are under `backend/scripts/import-example.json` and `backend/scripts/import-example.csv`.

