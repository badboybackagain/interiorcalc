import { expect, test } from "vitest";
import { transaction } from "../src/db.js";

test("transactions use and release a single connection on commit", async () => {
  const calls = [];
  const client = { query: async (sql, params) => { calls.push([sql, params]); return { rows: [] }; },
    release: () => calls.push(["release"]) };
  const pool = { connect: async () => client };
  await transaction(pool, tx => tx.query("SELECT $1::numeric", ["12345678901234.123456"]), "repeatable read");
  expect(calls).toEqual([["BEGIN ISOLATION LEVEL REPEATABLE READ", undefined],
    ["SET LOCAL search_path TO pg_catalog, interior_calculator", undefined], ["SELECT $1::numeric", ["12345678901234.123456"]], ["COMMIT", undefined], ["release"]]);
});

test("transactions roll back and discard bad connections if rollback fails", async () => {
  const calls = [];
  const client = { query: async sql => {
    calls.push(sql);
    if (sql === "ROLLBACK") throw new Error("network closed");
  }, release: discard => calls.push(discard) };
  await expect(transaction({ connect: async () => client }, () => { throw new Error("application failure"); }))
    .rejects.toThrow("application failure");
  expect(calls).toEqual(["BEGIN ISOLATION LEVEL READ COMMITTED", "SET LOCAL search_path TO pg_catalog, interior_calculator", "ROLLBACK", true]);
});

