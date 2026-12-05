import assert from "node:assert/strict";
import test from "node:test";
import { api } from "../src/lib/api.js";
import { backendUrl } from "../src/lib/backend-url.js";

test("API requests default to the shared /api/v1 path and include session cookie and idempotency key", async () => {
  const original = globalThis.fetch;
  let url;
  let options;
  globalThis.fetch = async (target, request) => { url = target; options = request; return Response.json({ data: { status: "pending" } }, { status: 202 }); };
  try {
    const result = await api("/otp/start", { body: { contact: {} }, idempotencyKey: "stable-key" });
    assert.equal(url, "/api/v1/otp/start");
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

test("server-side backend URL prefers the Vercel service binding and falls back safely", () => {
  assert.equal(backendUrl("/admin/session", { BACKEND_URL: "http://127.0.0.1:4100" }), "http://127.0.0.1:4100/api/v1/admin/session");
  assert.equal(backendUrl("/website/content", { BACKEND_URL: "https://backend.internal/" }), "https://backend.internal/api/v1/website/content");
  assert.equal(backendUrl("/admin/session", { NEXT_PUBLIC_API_BASE_URL: "/api/v1" }), "http://localhost:5000/api/v1/admin/session");
  assert.throws(() => backendUrl("/admin/session", { ADMIN_API_BASE_URL: "http://untrusted.example/api/v1" }), /Invalid admin API address/);
  assert.throws(() => backendUrl("/admin/session", { BACKEND_URL: "ftp://backend.internal" }), /Invalid backend service URL/);
});
