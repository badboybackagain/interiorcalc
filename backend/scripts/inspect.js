import { createDatabase, query } from "../src/db.js";
import { config, databaseConfigured } from "../src/config.js";
import { parseDatabaseUrl } from "../src/database-url.js";

const settings = config();
function verifyTarget(url, port) {
  if (!databaseConfigured(url)) return false;
  let target;
  try { target = parseDatabaseUrl(url); } catch { return false; }
  return target.hostname === "aws-1-ap-southeast-1.pooler.supabase.com" &&
    target.username === "postgres.pqgunbdjfcdldtcvojpw" && target.port === port &&
    target.pathname === "/postgres" && target.searchParams.get("schema") === "interior_calculator" &&
    target.searchParams.get("sslmode") === "verify-full";
}

let runtime;
let session;
try {
  if (!verifyTarget(settings.databaseUrl, "6543") || !verifyTarget(settings.directUrl, "5432")) {
    throw new Error("Configure both development pooler URLs in backend/.env before checking connectivity");
  }
  runtime = createDatabase(settings.databaseUrl);
  session = createDatabase(settings.directUrl);
  for (const pool of [runtime, session]) {
    const { rows: [target] } = await query(pool, "SELECT current_database() AS database, to_regnamespace('interior_calculator') IS NOT NULL AS schema");
    if (target.database !== "postgres" || !target.schema) throw new Error("Unexpected database or application schema");
  }
  const { rows } = await query(session, `SELECT table_name FROM information_schema.tables
    WHERE table_schema = 'interior_calculator' AND table_type = 'BASE TABLE' ORDER BY table_name`);
  console.log("Verified both development poolers with TLS and the application schema");
  console.log("Application schema tables:", rows.length);
} catch (error) {
  console.error("Connectivity check failed:", error.code ?? error.message);
  process.exitCode = 1;
} finally {
  await Promise.allSettled([runtime?.end(), session?.end()]);
}
