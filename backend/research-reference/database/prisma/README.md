# Phase 4 database archive

These files record the schema and migration used to initialize the Phase 4 database. The current backend connects to the existing schema using node-postgres. Application startup, builds, seed operations and the verification suite do not execute the historical migration. Restore a schema-only snapshot from an authorized development or disposable database when preparing a fresh isolated test database.
