import { spawnSync } from "node:child_process";
import pg from "pg";
import { expect, test } from "vitest";
import { createDatabase } from "../src/db.js";

const marker = "MalformedConnectionCanary";
const malformed = "postgresql://user:" + marker + "#/remainder@example.test:5432/postgres";

test("invalid runtime URLs do not survive in exception diagnostics", () => {
  let error;
  try { createDatabase(malformed); } catch (caught) { error = caught; }
  expect(error).toBeInstanceOf(Error);
  expect(JSON.stringify(error)).not.toContain(marker);
  expect(error.stack).not.toContain(marker);
});

test("database inspection and seed commands reject malformed URLs without printing them", () => {
  const commands = [
    ["scripts/inspect.js"],
    ["scripts/seed.js"],
  ];
  for (const args of commands) {
    const result = spawnSync(process.execPath, args, {
      encoding: "utf8", env: { ...process.env, DATABASE_URL: malformed, DIRECT_URL: malformed },
      timeout: 12000,
    });
    expect(result.status).not.toBe(0);
    expect(result.stdout + result.stderr).not.toContain(marker);
  }
}, 25000);



test("URL query parameters cannot replace the verified pooler or disable TLS", async () => {
  const pool = createDatabase("postgresql://user:" + marker + "@pooler.example.test:6543/postgres" +
    "?sslmode=verify-full&ssl=no-verify&host=other.example.test&port=5432&user=other");
  try {
    const client = new pg.Client(pool.options);
    expect(client.connectionParameters.host).toBe("pooler.example.test");
    expect(client.connectionParameters.port).toBe(6543);
    expect(client.connectionParameters.user).toBe("user");
    expect(client.ssl).toMatchObject({ rejectUnauthorized: true });
    expect(JSON.stringify(pool)).not.toContain(marker);
  } finally {
    await pool.end();
  }
});

