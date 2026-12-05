import { setTimeout } from "node:timers/promises";
import { config } from "../src/config.js";

const { localApi, port, quotationWorkerSecret } = config();
if (!localApi || !/^[!-~]{32,512}$/.test(quotationWorkerSecret ?? "")) {
  console.error("The local quotation worker requires APP_ENV=development and QUOTATION_WORKER_SECRET.");
  process.exit(1);
}

const endpoint = `http://127.0.0.1:${port}/api/v1/internal/customer-quotations/run`;
console.info("Local quotation worker started.");
while (true) {
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { Authorization: `Bearer ${quotationWorkerSecret}` },
      redirect: "error",
      signal: AbortSignal.timeout(45_000),
    });
    if (!response.ok) {
      console.error(`Quotation worker endpoint returned HTTP ${response.status}.`);
    } else {
      const { data } = await response.json();
      if (data.processed > 0) console.info(`Processed ${data.processed} quotation steps.`);
    }
  } catch {
    console.error("The local quotation worker could not reach the API.");
  }
  await setTimeout(15_000);
}
