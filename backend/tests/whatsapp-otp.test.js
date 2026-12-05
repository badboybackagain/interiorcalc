import { expect, test, vi } from "vitest";
import { createWhatsAppOtp } from "../src/whatsapp-otp.js";

const body = { selection: { propertyTypeId: "1-bhk", scopeId: "specific-rooms", packageId: "essential", locationId: "pune", roomIds: ["kitchen"] },
  contact: { name: "Test Person", whatsappNumber: "+919876501234", locality: "Pune", consent: true } };
const sessionToken = "opaque-random-browser-session";
const sessionId = "e8140735-4d7b-4d29-840b-c77ee8311545";
const key = "c206dbe8-89f6-4fbe-8d50-11bf45cc181a";
const encryptionKey = Buffer.alloc(32, 9).toString("base64");

function rig(checkStatus = "approved") {
  let status = "pending";
  const repository = {
    reserve: vi.fn(async () => ({ id: sessionId, created: true })),
    setStarted: vi.fn(async (_id, _ref, expiresAt, nextResendAt) => ({ id: sessionId, status, expiresAt, nextResendAt, attempts: 0, resends: 0 })),
    byId: vi.fn(async () => ({ id: sessionId, providerReference: "wasms-ref", status, expiresAt: new Date(Date.now() + 300000), nextResendAt: new Date(Date.now() + 60000), attempts: 0, resends: 0 })),
    reserveCheck: vi.fn(async () => 1),
    updateCheck: vi.fn(async (_id, next) => { status = next; return { id: sessionId, status, expiresAt: new Date(Date.now() + 300000), nextResendAt: null, attempts: 1, resends: 0 }; }),
    syncStatus: vi.fn(async (_id, next) => ({ id: sessionId, status: next, expiresAt: new Date(0), attempts: 0, resends: 0 })),
    updateResend: vi.fn(async (_id, expiresAt, nextResendAt) => ({ id: sessionId, status: "pending", expiresAt, nextResendAt, attempts: 0, resends: 1 })),
    assertSubmission: vi.fn(async () => true), consume: vi.fn(async () => true),
  };
  const settings = { credentials: async () => ({ gatewayUrl: "https://wasmsnext.nirosha.org", token: "provider-secret", waAccountId: 7 }) };
  const fetchImpl = vi.fn(async (url) => ({ ok: true, status: url.endsWith("/check") ? 200 : 202, json: async () => url.endsWith("/check")
    ? { reference: "wasms-ref", status: checkStatus } : { reference: "wasms-ref", mode: "send", channel: "wa", status: "pending", expires_at: new Date(Date.now() + 300000).toISOString() } }));
  return { repository, fetchImpl, otp: createWhatsAppOtp({ repository, settings, encryptionKey, fetchImpl }) };
}

test("sends a WhatsApp verification and binds it to a random browser session and submitted details", async () => {
  const { otp, repository, fetchImpl } = rig();
  const result = await otp.start({ body, idempotencyKey: key, sessionToken, ip: "127.0.0.1" });
  expect(result).toMatchObject({ verificationId: sessionId, status: "pending", whatsappNumber: "+91••••••234" });
  expect(repository.reserve.mock.calls[0][0]).toMatchObject({ idempotencyKey: key, requestHash: expect.any(String),
    phoneHash: expect.any(String), sessionHash: otp.sessionHash(sessionToken) });
  expect(fetchImpl).toHaveBeenCalledOnce();
  expect(JSON.stringify(result)).not.toContain("provider-secret");
});

test("HTTP 200 with pending provider status never approves an OTP session", async () => {
  const { otp, repository } = rig("pending");
  await otp.check({ id: sessionId, code: "123456", sessionToken });
  expect(repository.updateCheck).toHaveBeenCalledWith(sessionId, "pending");
});

test("only the provider approved status authorizes the matching enquiry payload", async () => {
  const { otp, repository } = rig("approved");
  await otp.check({ id: sessionId, code: "123456", sessionToken });
  const assertion = { idempotencyKey: key, requestHash: "digest", sessionHash: otp.sessionHash(sessionToken), phone: body.contact.whatsappNumber };
  await otp.assertSubmission(assertion);
  expect(repository.assertSubmission.mock.calls[0][0]).toMatchObject({ idempotencyKey: key, requestHash: "digest", phoneHash: expect.any(String) });
});

test("missing encryption configuration fails closed before any OTP provider request", async () => {
  const fetchImpl = vi.fn();
  const otp = createWhatsAppOtp({ repository: {}, settings: { credentials: vi.fn() }, fetchImpl });
  await expect(otp.start({ body, idempotencyKey: key, sessionToken, ip: "127.0.0.1" })).rejects.toMatchObject({ status: 503 });
  expect(fetchImpl).not.toHaveBeenCalled();
});

test("turns provider configuration and channel refusals into safe, actionable errors", async () => {
  for (const [upstreamStatus, status, message, providerCode] of [
    [401, 503, "WASMSNext rejected the saved access token", "arbitrary_provider_code"],
    [403, 503, "WASMSNext OTP access is not enabled for this workspace", "arbitrary_provider_code"],
    [402, 503, "WASMSNext requires available workspace credits for OTP", "arbitrary_provider_code"],
    [422, 503, "WASMSNext has no active WhatsApp OTP channel or sender in this workspace", "channel_unavailable"],
    [422, 503, "WASMSNext has no active WhatsApp OTP channel or sender in this workspace", "no_channel_available"],
  ]) {
    const { otp, fetchImpl } = rig();
    fetchImpl.mockImplementationOnce(async () => ({ ok: false, status: upstreamStatus, json: async () => ({ error: {
      code: providerCode, message: "sensitive" } }) }));
    await expect(otp.start({ body, idempotencyKey: key, sessionToken, ip: "127.0.0.1" }))
      .rejects.toMatchObject({ status, message });
  }
  const { otp, fetchImpl } = rig();
  fetchImpl.mockImplementationOnce(async () => ({ ok: false, status: 422,
    json: async () => ({ error: { code: "validation_failed", message: "sensitive", details: { fields: {
      channels: ["sensitive"], phone: ["sensitive"], recipient: ["sensitive"] } } } }) }));
  await expect(otp.start({ body, idempotencyKey: key, sessionToken, ip: "127.0.0.1" }))
    .rejects.toMatchObject({ status: 422, message: "WASMSNext rejected the requested WhatsApp channel",
      providerCode: "validation_failed", providerFields: ["channels", "phone"] });
});

test("provider expiry is persisted after calling WASMS", async () => {
  const { otp, repository, fetchImpl } = rig("pending");
  repository.byId.mockResolvedValue({ id: sessionId, providerReference: "wasms-ref", status: "pending", expiresAt: new Date(0), attempts: 0 });
  fetchImpl.mockResolvedValueOnce(new Response('{}', { status: 410 }));
  await expect(otp.check({ id: sessionId, code: "123456", sessionToken })).rejects.toMatchObject({ status: 410 });
  expect(repository.syncStatus).toHaveBeenCalledWith(sessionId, "expired");
  expect(fetchImpl).toHaveBeenCalledOnce();
});

test("legacy local attempt counts do not block provider checks", async () => {
  const { otp, repository, fetchImpl } = rig("pending");
  repository.byId.mockResolvedValue({ id: sessionId, providerReference: "wasms-ref", status: "pending",
    expiresAt: new Date(Date.now() + 300000), attempts: 5 });
  await expect(otp.check({ id: sessionId, code: "123456", sessionToken })).resolves.toMatchObject({ status: "pending" });
  expect(fetchImpl).toHaveBeenCalledOnce();
});

test("the provider decides whether resend is too early and supplies Retry-After", async () => {
  const { otp, repository, fetchImpl } = rig("pending");
  fetchImpl.mockResolvedValueOnce(new Response('{"error":{"code":"rate_limited"}}', { status: 429, headers: { "Retry-After": "27" } }));
  await expect(otp.resend({ id: sessionId, sessionToken, idempotencyKey: key })).rejects.toMatchObject({ status: 429, retryAfter: "27" });
  expect(repository.updateResend).not.toHaveBeenCalled();
  expect(fetchImpl).toHaveBeenCalledOnce();
});
