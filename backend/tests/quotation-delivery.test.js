import { expect, test, vi } from "vitest";
import { processQuotation, runCustomerQuotations } from "../src/quotation-delivery.js";
import { sampleQuotation } from "../src/quotation-sample.js";

const id = "e8140735-4d7b-4d29-840b-c77ee8311545";
const fixture = () => ({ ...sampleQuotation(), enquiryId: id, pdf: Buffer.from("%PDF-1.4"), demo: false, deliveryEnabled: true });
function rig(fetchImpl) {
  return { jobs: { finish: vi.fn(async (_job, value) => value), checkpoint: vi.fn(async () => true) },
    fetchImpl, loadBranding: async () => ({ deliveryEnabled: true }),
    settings: { credentials: async () => ({ gatewayUrl: "https://wasmsnext.nirosha.org", token: "fixture", waAccountId: 16 }) } };
}

test("uploads the PDF privately and sends its durable handle with stable request identifiers", async () => {
  const job = fixture();
  const fetchImpl = vi.fn(async url => {
    if (url.endsWith("/whatsapp/media")) return Response.json({ media_path: "files/quotation.pdf", media_url: "https://example.test/temporary", mime_type: "application/pdf" }, { status: 201 });
    return Response.json({ data: { id: 71, reference: job.reference, status: "queued" } }, { status: 202 });
  });
  const deps = rig(fetchImpl);
  const uploaded = await processQuotation(job, deps);
  expect(uploaded).toMatchObject({ status: "uploaded", mediaPath: "files/quotation.pdf" });
  const upload = fetchImpl.mock.calls[0][1];
  expect(upload.body.get("file").type).toBe("application/pdf");
  expect(upload.body.get("file").name).toBe("3Delevate_quotation.pdf");
  expect(upload.headers["Content-Type"]).toBeUndefined();
  expect(upload.headers["Idempotency-Key"]).toBe(`${id}:quotation-upload`);
  const queued = await processQuotation({ ...job, mediaPath: uploaded.mediaPath }, deps);
  expect(queued).toMatchObject({ status: "accepted", messageId: 71 });
  const send = fetchImpl.mock.calls[1][1];
  expect(send.headers["Idempotency-Key"]).toBe(`${id}:quotation-send`);
  expect(JSON.parse(send.body)).toMatchObject({ reference: job.reference, to: job.whatsappNumber, wa_account_id: 16,
    type: "media", media_path: "files/quotation.pdf", body: expect.stringContaining("₹8,50,000 – ₹10,50,000") });
});

test("WhatsApp uploads the generated PDF from the captured default and uses its saved caption", async () => {
  const job = { ...fixture(), pdf: null, branding: { companyName: "Saved Studio", pdfTitle: "Saved design proposal", template: "standard",
    caption: "Here is the saved proposal from {company}." } };
  const fetchImpl = vi.fn(async url => url.endsWith("/whatsapp/media")
    ? Response.json({ media_path: "files/updated.pdf", mime_type: "application/pdf" }, { status: 201 })
    : Response.json({ data: { id: 71, reference: job.reference, status: "queued" } }, { status: 202 }));
  const deps = rig(fetchImpl);
  const generated = await processQuotation(job, deps);
  expect(generated).toMatchObject({ status: "generated", pdf: expect.any(Buffer) });
  expect(generated.pdf.toString("latin1")).toContain("Saved design proposal");
  const uploaded = await processQuotation({ ...job, pdf: generated.pdf }, deps);
  const file = fetchImpl.mock.calls[0][1].body.get("file");
  expect(Buffer.from(await file.arrayBuffer())).toEqual(generated.pdf);
  await processQuotation({ ...job, pdf: generated.pdf, mediaPath: uploaded.mediaPath }, deps);
  expect(JSON.parse(fetchImpl.mock.calls[1][1].body)).toMatchObject({
    to: job.whatsappNumber, media_path: "files/updated.pdf", body: expect.stringContaining("saved proposal from Saved Studio"),
  });
});

test("the new-enquiry runner generates and sends a PDF using native WASMSNext endpoints", async () => {
  let job = { ...fixture(), pdf: null };
  const fetchImpl = vi.fn(async url => url.endsWith("/whatsapp/media")
    ? Response.json({ media_path: "files/quotation.pdf", mime_type: "application/pdf" }, { status: 201 })
    : Response.json({ data: { id: 71, reference: job.reference, status: "queued" } }, { status: 202 }));
  const deps = rig(fetchImpl);
  deps.render = vi.fn(async () => Buffer.from("%PDF-1.4 new quotation"));
  deps.jobs.claim = vi.fn(async enquiryId => enquiryId === id && !job.messageId ? job : null);
  deps.jobs.finish.mockImplementation(async (_job, next) => {
    job = { ...job, ...next };
    return true;
  });
  expect(await runCustomerQuotations(deps, id)).toEqual({ processed: 3 });
  expect(deps.render).toHaveBeenCalledOnce();
  expect(deps.jobs.claim.mock.calls).toEqual([[id], [id], [id], [id]]);
  expect(fetchImpl.mock.calls.map(([url]) => url)).toEqual([
    "https://wasmsnext.nirosha.org/api/v1/whatsapp/media",
    "https://wasmsnext.nirosha.org/api/v1/messages/whatsapp",
  ]);
  expect(job).toMatchObject({ status: "accepted", messageId: 71 });
});

test("a rate limit defers the worker and the replay deadline stops ambiguous sends", async () => {
  const fetchImpl = vi.fn(async () => new Response('{}', { status: 429, headers: { "Retry-After": "137" } }));
  const deps = rig(fetchImpl);
  const job = { ...fixture(), mediaPath: "files/quotation.pdf" };
  expect(await processQuotation(job, deps)).toMatchObject({ status: "pending_delivery", delay: 137 });
  deps.jobs.checkpoint.mockResolvedValue(false);
  expect(await processQuotation(job, deps)).toMatchObject({ status: "unknown" });
  expect(fetchImpl.mock.calls.filter(([url]) => url.endsWith("/messages/whatsapp"))).toHaveLength(1);
});

test("provider evidence is needed for delivery and synthetic estimates never dispatch", async () => {
  const job = { ...fixture(), messageId: "71" };
  const fetchImpl = vi.fn(async () => Response.json({ data: { id: 71, reference: job.reference, status: "delivered", delivered_at: "2026-12-05T12:30:00Z" } }));
  const deps = rig(fetchImpl);
  expect(await processQuotation(job, deps)).toMatchObject({ status: "delivered" });
  expect(await processQuotation({ ...job, demo: true }, deps)).toMatchObject({ status: "not_configured" });
  expect(fetchImpl).toHaveBeenCalledOnce();
});

test("an explicitly queued local demo sends one labeled PDF to the saved number", async () => {
  const job = { ...fixture(), demo: true, mediaPath: "files/quotation.pdf" };
  const fetchImpl = vi.fn(async () => Response.json({ data: { id: 71, reference: job.reference, status: "queued" } }, { status: 202 }));
  const deps = { ...rig(fetchImpl), allowLocalDemoTest: true, loadBranding: async () => ({ deliveryEnabled: false }) };
  expect(await processQuotation({ ...job, deliveryEnabled: false }, deps)).toMatchObject({ status: "not_configured" });
  expect(await processQuotation(job, deps)).toMatchObject({ status: "accepted", messageId: 71 });
  expect(fetchImpl).toHaveBeenCalledOnce();
  const request = fetchImpl.mock.calls[0][1];
  expect(JSON.parse(request.body)).toMatchObject({ to: job.whatsappNumber, type: "media", body: expect.stringMatching(/^DEVELOPMENT TEST/) });
  expect(request.headers["Idempotency-Key"]).toBe(`${id}:quotation-send`);
});

test("automatically queued sample PDFs require the local environment and the current admin toggle", async () => {
  const original = fixture();
  const job = { ...original, branding: { ...original.branding, localDemoAuto: true }, demo: true, mediaPath: "files/quotation.pdf" };
  const fetchImpl = vi.fn(async () => Response.json({ data: { id: 71, reference: job.reference, status: "queued" } }));
  const deps = rig(fetchImpl);
  expect(await processQuotation(job, deps)).toMatchObject({ status: "not_configured" });
  expect(await processQuotation(job, { ...deps, allowLocalDemoTest: true, loadBranding: async () => ({ deliveryEnabled: false }) }))
    .toMatchObject({ status: "not_configured" });
  expect(fetchImpl).not.toHaveBeenCalled();
  expect(await processQuotation(job, { ...deps, allowLocalDemoTest: true })).toMatchObject({ status: "accepted" });
  expect(fetchImpl).toHaveBeenCalledOnce();
});
