# InteriorCalculator

InteriorCalculator is a standalone interior estimator for a single design business. Customers choose their property, scope, finish package and location, then submit an enquiry to unlock a room-by-room indicative estimate.

The repository contains two independently deployable JavaScript applications. `frontend` is a Next.js App Router client. `backend` is an Express API with a Decimal.js calculation engine and node-postgres repository.

## Run locally

Open PowerShell in the repository. Node.js 24 and npm are required.

```powershell
Set-Location backend
npm.cmd ci
npm.cmd run build
npm.cmd test
npm.cmd start
```

Start the frontend in another terminal.

```powershell
Set-Location frontend
npm.cmd ci
Copy-Item .env.example .env.local
npm.cmd run dev
```

Open the frontend at `http://localhost:3000/calculator`. Configure the backend for the existing Supabase development schema before loading calculator selections. The API process health endpoint works before the database is configured.

- [Development and database setup](docs/local-development.md)
- [Architecture and request paths](docs/architecture.md)
- [API reference](docs/api-reference.md)
- [Research and regression mapping](docs/research-implementation-mapping.md)
- [Validation results](docs/phase5a-validation-report.md)
- [Frontend verification and screenshots](docs/frontend-verification-report.md)
- [Vercel deployment](docs/vercel-deployment.md)


