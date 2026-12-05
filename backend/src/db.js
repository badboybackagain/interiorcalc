import { readFileSync } from "node:fs";
import pg from "pg";
import { parseDatabaseUrl } from "./database-url.js";

const levels = { "read committed": "READ COMMITTED", "repeatable read": "REPEATABLE READ", serializable: "SERIALIZABLE" };
const bundleCertificate = new URL("../certs/supabase-prod-ca-2021.crt", import.meta.url);

function databaseError(error) {
  const code = /^[0-9A-Z]{5}$/.test(error?.code ?? "") ? error.code : "PG_CONNECTION_ERROR";
  return Object.assign(new Error("Database operation failed"), { code });
}

export function createDatabase(input) {
  const url = parseDatabaseUrl(input);
  const local = ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
  let ssl;
  if (!local || url.searchParams.has("sslmode")) {
    if (url.searchParams.get("sslmode") !== "verify-full") throw new Error("Database connections require verify-full TLS");
    const path = url.searchParams.get("sslrootcert");
    try {
      ssl = { rejectUnauthorized: true, ...(path ? { ca: readFileSync(
        path === "certs/supabase-prod-ca-2021.crt" ? bundleCertificate : path, "utf8",
      ) } : {}) };
    } catch {
      throw new Error("Database TLS certificate could not be loaded");
    }
  }
  // Explicit options prevent query parameters from overriding the target or TLS settings.
  let credentials;
  try {
    credentials = { user: decodeURIComponent(url.username) || undefined,
      password: decodeURIComponent(url.password) || undefined,
      database: decodeURIComponent(url.pathname.slice(1)) || undefined };
  } catch {
    throw new Error("Invalid database URL. URL-encode the password and check the connection settings.");
  }
  const pool = new pg.Pool({
    ...credentials, host: url.hostname.replace(/^\[|\]$/g, ""), port: Number(url.port || 5432),
    ssl, max: 2, connectionTimeoutMillis: 5000, idleTimeoutMillis: 10000, query_timeout: 15000, allowExitOnIdle: true,
  });
  pool.on("error", error => console.error("Idle database connection failed", databaseError(error).code));
  return pool;
}

let pool;
export function database() {
  pool ??= createDatabase(process.env.DATABASE_URL);
  return pool;
}

export async function query(db, sql, params) {
  try {
    return await db.query(sql, params);
  } catch (error) {
    throw databaseError(error);
  }
}

export async function transaction(pool, work, isolation = "read committed") {
  if (!Object.hasOwn(levels, isolation)) throw new Error("Unsupported database isolation level");
  let client;
  try {
    client = await pool.connect();
  } catch (error) {
    throw databaseError(error);
  }
  const tx = { query: (sql, values) => query(client, sql, values) };
  let discard = false;
  try {
    await tx.query("BEGIN ISOLATION LEVEL " + levels[isolation]);
    // Existing triggers resolve their relation names within this transaction.
    await tx.query("SET LOCAL search_path TO pg_catalog, interior_calculator");
    const result = await work(tx);
    await tx.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await tx.query("ROLLBACK");
    } catch {
      discard = true;
    }
    throw error;
  } finally {
    if (discard) client.release(true);
    else client.release();
  }
}




