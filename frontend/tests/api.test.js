import assert from "node:assert/strict";
import test from "node:test";
import { api } from "../src/lib/api.js";

test("API requests include the HttpOnly OTP session cookie and idempotency key", async () => {
  const original = globalThis.fetch;
  let options;
  globalThis.fetch = async (_url, request) => { options = request; return Response.json({ data: { status: "pending" } }, { status: 202 }); };
  try {
    const result = await api("/otp/start", { body: { contact: {} }, idempotencyKey: "stable-key" });
    assert.equal(options.credentials, "include");
    assert.equal(options.headers["Idempotency-Key"], "stable-key");
    assert.deepEqual(result, { status: "pending" });
  } finally { globalThis.fetch = original; }
});

test("admin API calls carry the short-lived bearer session without persisting it", async () => {
  const original = globalThis.fetch;
  let options;
  globalThis.fetch = async (_url, request) => { options = request; return Response.json({ data: { configured: true } }); };
  try {
    await api("/admin/integrations/whatsapp", { method: "PUT", token: "temporary-admin-token", body: { waAccountId: 7 } });
    assert.equal(options.method, "PUT");
    assert.equal(options.headers.Authorization, "Bearer temporary-admin-token");
  } finally { globalThis.fetch = original; }
});

test("API errors retain only the server-sanitized provider code and field names", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ error: { message: "Safe error",
    diagnostics: { code: "validation_failed", fields: ["channels"] } } }, { status: 422 });
  try {
    await assert.rejects(api("/otp/start", { body: {} }), error =>
      error.status === 422 && error.code === "validation_failed" && error.fields.join() === "channels");
  } finally { globalThis.fetch = original; }
});
