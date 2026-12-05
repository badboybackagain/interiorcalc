import { readFileSync } from "node:fs";
import { validateNormalizedBatch } from "../src/engine/normalized-import.js";

try {
  const data = JSON.parse(readFileSync(process.argv[2], "utf8"));
  console.table(validateNormalizedBatch(data).map(({ sourceId, action }) => ({ sourceId, action })));
} catch (error) {
  console.error("Import validation failed", error.message);
  process.exitCode = 1;
}
