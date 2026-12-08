import { z } from "zod";
import { audit } from "./admin-audit.js";
import { quotationDocument, quotationFilename, quotationIntroduction, quotationServiceDescription, quotationTitle } from "./customer-quotation.js";
import { quotationTemplate } from "./quotation-settings.js";
import { httpError } from "./repository.js";

const settings = 'interior_calculator."AppSetting"';
const keyFor = id => `customer-quotation-revisions:v1:${id.toLowerCase()}`;
const revision = z.number().int().min(0).max(2147483647);
const text = max => z.string().trim().max(max);
const label = max => text(max).min(1);
const notes = z.array(text(400)).max(12);
const documentInput = z.strictObject({
  template: quotationTemplate,
  title: label(100),
  customerName: label(120),
  locality: text(160),
  greeting: text(220),
  introduction: text(900),
  closing: text(260),
  assumptions: notes,
  terms: notes,
  rooms: z.array(z.strictObject({
    name: label(180),
    services: z.array(z.strictObject({ name: label(180), description: text(800) })).max(100),
  })).max(100),
});
const editorInput = z.strictObject({ revision, document: documentInput });
export const quotationFileQuery = z.strictObject({
  revision: z.string().regex(/^(0|[1-9]\d{0,9})$/).transform(Number).pipe(revision),
});

async function setting(read, key, lock = false) {
  const { rows: [row] } = await read(`SELECT value FROM ${settings} WHERE key=$1${lock ? " FOR UPDATE" : ""}`, [key]);
  return row?.value;
}

function initialDocument(source) {
  const { branding } = source;
  return {
    template: "standard",
    title: branding.pdfTitle ?? quotationTitle,
    customerName: source.customerName,
    locality: source.locality ?? "",
    greeting: branding.greeting || "Dear {name},",
    introduction: branding.pdfIntroduction ?? quotationIntroduction,
    closing: branding.closing ?? "",
    assumptions: branding.assumptions ?? [],
    terms: branding.terms ?? [],
    rooms: (source.snapshot.result.rooms ?? []).map(room => ({
      name: room.name,
      services: (room.services ?? []).map(service => ({ name: service.name, description: quotationServiceDescription(service) })),
    })),
  };
}

function file(reference, pdf) {
  return { reference, filename: quotationFilename, pdf: pdf.toString("base64") };
}

async function sourceFor(quotations, id) {
  const source = await quotations.source(id);
  if (!source) throw httpError(404, "The original quotation PDF is not ready. Try again after it has been generated.");
  return source;
}

export async function readQuotationEditor(management, quotations, id) {
  const source = await sourceFor(quotations, id);
  const current = await setting(management.read, keyFor(id));
  const document = current?.document ?? initialDocument(source);
  return { reference: source.reference, revision: current?.revision ?? 0, document: { ...document, template: "standard" } };
}

async function prepareRevision(quotations, id, input) {
  const { revision, document } = editorInput.parse(input);
  const source = await sourceFor(quotations, id);
  const originalRooms = source.snapshot.result.rooms ?? [];
  if (document.rooms.length !== originalRooms.length || document.rooms.some((room, index) =>
    room.services.length !== (originalRooms[index].services?.length ?? 0))) {
    throw httpError(400, "Room and service rows must match the original quotation.");
  }
  const next = revision + 1;
  const reference = `${source.reference}-R${next}`;
  const { customerName, locality, greeting, closing, assumptions, terms } = document;
  const contents = file(reference, await quotationDocument({
    ...source, reference, customerName, locality,
    branding: { ...source.branding, greeting, closing, assumptions, terms },
    edits: document,
  }));
  return { revision, next, contents, document, originalReference: source.reference };
}

export async function previewQuotation(quotations, id, input) {
  return (await prepareRevision(quotations, id, input)).contents;
}

export async function saveQuotationRevision(management, quotations, id, input, actor) {
  const { revision, next, contents, document, originalReference } = await prepareRevision(quotations, id, input);
  return management.change(async tx => {
    const key = keyFor(id);
    const current = await setting(tx.query, key, true);
    if ((current?.revision ?? 0) !== revision) {
      throw httpError(409, "A newer quotation revision has been saved. Reload the editor before saving again.");
    }
    await tx.query(`INSERT INTO ${settings} (key,value) VALUES ($1,$2)`, [`${key}:${next}`, contents]);
    await tx.query(`INSERT INTO ${settings} (key,value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value`,
      [key, { revision: next, document }]);
    await audit(tx, actor, "CUSTOMER_QUOTATION_REVISED", id, { revision: next, template: document.template });
    return { reference: originalReference, revision: next, document };
  });
}

export async function readQuotationFile(management, quotations, id, revision) {
  if (revision === 0) {
    const original = await quotations.get(id, null, true, true);
    if (original?.pdf) return file(original.reference, original.pdf);
  } else {
    const contents = await setting(management.read, `${keyFor(id)}:${revision}`);
    if (contents) return contents;
  }
  throw httpError(404, "Quotation PDF not found.");
}
