import { expect, test, vi } from "vitest";
import { createLeadWebhook, runEnquiryDeliveries, verifyDeliveryWorker } from "../src/lead-webhook.js";

const job = {
  id: "e8140735-4d7b-4d29-840b-c77ee8311545", claimId: "claim-fixture", attempts: 1,
  customerName: "Asha Fixture", whatsappNumber: "+919876501234", locality: "Sample",
  contactConsent: true, consentVersion: "estimator-contact-v1", createdAt: new Date("2026-12-03T10:00:00Z"), source: "interior-estimator",
  estimate: { minimum: "100.00", maximum: "150.00", currency: "INR",
    requirements: { property: { id: "1-bhk" }, scope: { id: "specific-rooms" },
      package: { id: "essential" }, location: { id: "pune" }, roomIds: ["kitchen"] } },
};
const cfg = { deployment: true, deliveryWorkerSecret: "isolated-worker-credential-123456",
  leadWebhook: { enabled: true, url: "https://webhook.example.test/fixture", timeoutMs: 100 } };

test("development and absent or insecure webhook configuration never send or claim a delivery", async () => {
  const fetch = vi.fn();
  const queue = { claimDelivery: vi.fn() };
  const cases = [{ ...cfg, deployment: false }, { deployment: true }, { ...cfg, leadWebhook: { enabled: true, url: "http://example.test" } },
    { ...cfg, leadWebhook: { ...cfg.leadWebhook, enabled: false } },
    { ...cfg, deliveryWorkerSecret: undefined }, { ...cfg, deliveryWorkerSecret: "not a valid worker credential for bearer auth" },
    { ...cfg, leadWebhook: { ...cfg.leadWebhook, url: "https://person:secret@example.test" } }];
  for (const config of cases) {
    const webhook = createLeadWebhook(config, { fetch });
    expect(webhook.configured).toBe(false);
    expect(await runEnquiryDeliveries(queue, webhook)).toEqual({ status: "not_configured", processed: 0 });
  }
  expect(fetch).not.toHaveBeenCalled();
  expect(queue.claimDelivery).not.toHaveBeenCalled();
});

test("the webhook uses an adaptable payload and stable lead key with optional authentication", async () => {
  const fetch = vi.fn(async () => new Response(null, { status: 202 }));
  const mapPayload = vi.fn(() => ({ format: "integration fixture" }));
  const service = createLeadWebhook({ ...cfg, leadWebhook: { ...cfg.leadWebhook, secret: "mock-auth" } }, { fetch, mapPayload });
  expect(await service.deliver(job)).toEqual({ accepted: true, httpStatus: 202 });
  expect(mapPayload).toHaveBeenCalledExactlyOnceWith(job);
  const [url, request] = fetch.mock.calls[0];
  expect(url).toBe(cfg.leadWebhook.url);
  expect(request).toMatchObject({ method: "POST", redirect: "error", body: '{"format":"integration fixture"}',
    headers: { Authorization: "Bearer mock-auth", "Idempotency-Key": job.id } });
  const normal = createLeadWebhook(cfg, { fetch });
  await normal.deliver(job);
  const normalRequest = fetch.mock.calls[1][1];
  expect(normalRequest.headers).not.toHaveProperty("Authorization");
  expect(JSON.parse(normalRequest.body)).toMatchObject({ leadId: job.id, customerName: job.customerName,
    whatsappNumber: job.whatsappNumber, consent: true, propertyType: "1-bhk", scope: "specific-rooms",
    rooms: ["kitchen"], package: "essential", location: "pune", minimum: "100.00", maximum: "150.00",
    currency: "INR", submittedAt: "2026-12-03T10:00:00.000Z", source: "interior-estimator" });
});

test("timeouts and transient failures are retried, while permanent errors and exhausted attempts are terminal", async () => {
  const fetch = vi.fn()
    .mockImplementationOnce((_url, { signal }) => new Promise((_resolve, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    }))
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(new Response(null, { status: 400 }))
    .mockResolvedValueOnce(new Response(null, { status: 429 }));
  const webhook = createLeadWebhook({ ...cfg, leadWebhook: { ...cfg.leadWebhook, timeoutMs: 50 } }, { fetch });
  const queue = { claimDelivery: vi.fn(), finishDelivery: vi.fn(async () => true) };
  const attempts = [1, 2, 3, 5];
  for (const attempt of attempts) {
    queue.claimDelivery.mockResolvedValueOnce({ ...job, attempts: attempt }).mockResolvedValueOnce(null);
    await runEnquiryDeliveries(queue, webhook);
  }
  expect(queue.finishDelivery.mock.calls.map(([, update]) => update)).toEqual([
    { accepted: false, nextDelaySeconds: 30, error: "timeout" },
    { accepted: false, nextDelaySeconds: 60, error: "http_error", httpStatus: 503 },
    { accepted: false, nextDelaySeconds: null, error: "http_error", httpStatus: 400 },
    { accepted: false, nextDelaySeconds: null, error: "http_error", httpStatus: 429 },
  ]);
  expect(new Set(fetch.mock.calls.map(([, init]) => init.headers["Idempotency-Key"]))).toEqual(new Set([job.id]));
});

test("the scheduled worker needs its own configured bearer secret", () => {
  const secret = "fixture-worker-credential-12345678";
  expect(() => verifyDeliveryWorker(undefined, secret)).toThrow(/required/i);
  expect(() => verifyDeliveryWorker("Bearer other", secret)).toThrow(/invalid/i);
  expect(() => verifyDeliveryWorker("Bearer " + secret, "")).toThrow(/unavailable/i);
  expect(() => verifyDeliveryWorker("Bearer " + secret, secret)).not.toThrow();
});
