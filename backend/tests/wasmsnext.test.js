import { expect, test, vi } from "vitest";
import { createWasmsNext } from "../src/wasmsnext.js";

function response(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

test("diagnostic account and channel checks use only documented read requests", async () => {
  const fetchImpl = vi.fn(async () => response(200, { data: {} }));
  const gateway = createWasmsNext({ accessToken: "private-token", fetchImpl });
  await gateway.account();
  await gateway.availableChannels();
  await gateway.whatsappAccount(4);
  expect(fetchImpl.mock.calls.map(([url, options]) => [new URL(url).pathname, options.method, options.body])).toEqual([
    ["/api/v1/me", "GET", undefined], ["/api/v1/channels/available", "GET", undefined], ["/api/v1/whatsapp/accounts/4", "GET", undefined],
  ]);
  expect(() => gateway.whatsappAccount("../4")).toThrow("Invalid WhatsApp account ID");
});

test("starts WhatsApp send-mode OTP with the documented request and accepts 202 pending", async () => {
  const fetchImpl = vi.fn(async () => response(202, { reference: "otp-123", status: "pending", mode: "send", channel: "wa", expires_at: "2026-12-04T12:00:00Z" }));
  const gateway = createWasmsNext({ accessToken: "private-token", fetchImpl });
  const result = await gateway.start("+919876501234", "26c206dbe8896f4be8d511bf45cc181a");
  expect(fetchImpl).toHaveBeenCalledWith("https://wasmsnext.nirosha.org/api/v1/otp/verifications", expect.objectContaining({
    method: "POST", headers: expect.objectContaining({ Authorization: "Bearer private-token" }),
    headers: expect.objectContaining({ "Idempotency-Key": "26c206dbe8896f4be8d511bf45cc181a" }),
    body: JSON.stringify({ mode: "send", to: "+919876501234", channels: ["wa"] }),
  }));
  expect(result.status).toBe("pending");
});

test("rejects a non-approved provider check even when its response is HTTP 200", async () => {
  const gateway = createWasmsNext({ accessToken: "private-token", fetchImpl: async () => response(200, { reference: "otp-123", status: "pending" }) });
  expect(await gateway.check("otp-123", "123456")).toMatchObject({ status: "pending" });
});

test("uses documented check, resend, status and cancel paths without an OTP account parameter", async () => {
  const calls = [];
  const gateway = createWasmsNext({ accessToken: "private-token", fetchImpl: async (url, options) => {
    calls.push({ url, options }); return response(200, { status: "pending" });
  } });
  await gateway.check("otp-123", "123456", "check-key");
  await gateway.resend("otp-123", "resend-key");
  await gateway.status("otp-123");
  await gateway.cancel("otp-123");
  expect(calls.map(({ url }) => url)).toEqual([
    "https://wasmsnext.nirosha.org/api/v1/otp/verifications/otp-123/check",
    "https://wasmsnext.nirosha.org/api/v1/otp/verifications/otp-123/resend",
    "https://wasmsnext.nirosha.org/api/v1/otp/verifications/otp-123",
    "https://wasmsnext.nirosha.org/api/v1/otp/verifications/otp-123/cancel",
  ]);
  expect(JSON.stringify(calls)).not.toContain("wa_account_id");
  expect(JSON.parse(calls[0].options.body)).toEqual({ code: "123456" });
  expect(calls[1].options.method).toBe("POST");
});

test("sends administrator test messages using the configured account ID", async () => {
  let request;
  const gateway = createWasmsNext({ accessToken: "private-token", accountId: 4,
    fetchImpl: async (url, options) => { request = { url, options }; return response(202, { data: { status: "queued" } }); } });
  await gateway.testMessage("+919876501234", "Authorized test");
  expect(request.url).toBe("https://wasmsnext.nirosha.org/api/v1/messages/whatsapp");
  expect(JSON.parse(request.options.body)).toEqual({ to: "+919876501234", type: "text", body: "Authorized test", wa_account_id: 4 });
});

test("restricts the gateway to the documented HTTPS origin and never surfaces the token in errors", async () => {
  expect(() => createWasmsNext({ baseUrl: "https://attacker.example", accessToken: "private-token" })).toThrow();
  const gateway = createWasmsNext({ accessToken: "private-token", fetchImpl: async () => response(401, { message: "private-token denied" }) });
  await expect(gateway.status("otp-123")).rejects.not.toThrow("private-token");
});

test("keeps provider refusal status available for safe OTP diagnostics without exposing response details", async () => {
  const gateway = createWasmsNext({ accessToken: "private-token", fetchImpl: async () => response(403, {
    error: { code: "feature_not_in_plan", message: "private-token cannot send", details: { token: "private-token" } },
  }) });
  await expect(gateway.start("+919876501234", "26c206dbe8896f4be8d511bf45cc181a"))
    .rejects.toMatchObject({ status: 403 });
});

test("retains only documented safe error codes from provider refusal bodies", async () => {
  const gateway = createWasmsNext({ accessToken: "private-token", fetchImpl: async () => response(422, {
    error: { code: "channel_unavailable", message: "details with private-token", details: { recipient: "+919999999999" } },
  }) });
  await expect(gateway.start("+919876501234", "26c206dbe8896f4be8d511bf45cc181a"))
    .rejects.toMatchObject({ status: 422, providerCode: "channel_unavailable" });
});

test("keeps only allowlisted field names for provider validation failures", async () => {
  const gateway = createWasmsNext({ accessToken: "private-token", fetchImpl: async () => response(422, {
    error: { code: "validation_failed", message: "private response", details: { fields: {
      channels: ["invalid"], phone: ["invalid"], recipient: ["+919999999999"],
    } } },
  }) });
  await expect(gateway.start("+919876501234", "26c206dbe8896f4be8d511bf45cc181a"))
    .rejects.toMatchObject({ status: 422, providerCode: "validation_failed", providerFields: ["channels", "phone"] });
});

test("retains safe provider-defined refusal codes that are not in the published code list", async () => {
  const gateway = createWasmsNext({ accessToken: "private-token", fetchImpl: async () => response(422, {
    error: { code: "otp_channel_not_enabled_by_admin", message: "private response", details: { token: "private-token" } },
  }) });
  await expect(gateway.start("+919876501234", "26c206dbe8896f4be8d511bf45cc181a"))
    .rejects.toMatchObject({ status: 422, providerCode: "otp_channel_not_enabled_by_admin" });
});

test("discards malformed provider error codes", async () => {
  const gateway = createWasmsNext({ accessToken: "private-token", fetchImpl: async () => response(422, {
    error: { code: "token=private-token", message: "private response" },
  }) });
  await expect(gateway.start("+919876501234", "26c206dbe8896f4be8d511bf45cc181a"))
    .rejects.toMatchObject({ status: 422, providerCode: null });
});
