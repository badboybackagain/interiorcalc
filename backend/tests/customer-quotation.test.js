import PDFDocument from "pdfkit";
import { expect, test, vi } from "vitest";
import { quotationDocument, quotationMoney } from "../src/customer-quotation.js";
import { sampleQuotation } from "../src/quotation-sample.js";

const result = {
  minimum: "850000.20", maximum: "1050000.00", total: "950000.00", subtotal: "950000.00", tax: null,
  requirements: { property: { name: "3 BHK" }, scope: { name: "Full home" }, package: { name: "Premium" }, location: { name: "Pune" } },
  assumptions: ["Tax is not configured."],
  rooms: [{ name: "Kitchen", subtotal: "950000.00", services: [{ name: "Modular kitchen", includedServices: ["Installation"] }] }],
};

async function render(fixture) {
  const draw = vi.spyOn(PDFDocument.prototype, "text");
  try {
    const bytes = await quotationDocument(fixture);
    return { bytes, drawn: draw.mock.calls.map(([value]) => value) };
  } finally {
    draw.mockRestore();
  }
}

test("prints selected items, quantities and frozen prices without the quotation reference", async () => {
  const fixture = sampleQuotation();
  fixture.snapshot.result = { ...result, pricingMode: "fixed", minimum: "228000.00", maximum: "228000.00", subtotal: "228000.00", total: "228000.00", rooms: [
    { name: "Hall", subtotal: "80000.00", services: [
      { name: "TV unit", quantity: 1, amount: "50000.00" }, { name: "Seating", quantity: 1, amount: "30000.00" },
    ] },
    { name: "Bedroom", subtotal: "82000.00", services: [
      { name: "Bed", quantity: 1, amount: "32000.00" }, { name: "Wardrobe", quantity: 2, amount: "40000.00" },
      { name: "Bedside table", quantity: 1, amount: "10000.00" },
    ] },
    { name: "Bathroom", subtotal: "66000.00", services: [
      { name: "Vanity", quantity: 1, amount: "44000.00" }, { name: "Bathroom storage", quantity: 1, amount: "22000.00" },
    ] },
  ] };
  const { bytes, drawn } = await render(fixture);
  const pdf = bytes.toString("latin1");
  expect(pdf.startsWith("%PDF-")).toBe(true);
  expect(pdf).toContain("/MediaBox [0 0 595.28 841.89]");
  expect(pdf.match(/\/Type \/Page\b/g)).toHaveLength(1);
  expect(pdf).not.toContain(fixture.reference);
  expect(drawn).not.toContain(fixture.reference);
  expect(drawn).toEqual(expect.arrayContaining(["QTY", "TV unit", "Seating", "Bed", "Bedside table", "Vanity", "Bathroom storage"]));
  expect(drawn.slice(drawn.indexOf("Wardrobe"), drawn.indexOf("Wardrobe") + 4)).toEqual(["Wardrobe", "2", "₹", "40,000"]);
  expect(quotationMoney(result.minimum)).toBe("₹8,50,000.20");
  expect(quotationMoney(result.maximum)).toBe("₹10,50,000");
  expect(quotationMoney(null)).toBeNull();
});

test("long company branding stays inside the existing page footer", async () => {
  const branding = { companyName: "Long Company Name For Branding and Document Pagination in Interior Design Studios" };
  const bytes = await quotationDocument(sampleQuotation({ branding }));
  expect(bytes.toString("latin1").match(/\/Type \/Page\b/g)).toHaveLength(1);
});

test("long quotations continue room item rows onto additional pages", async () => {
  const branding = { companyName: "Sample Studio", template: "detailed", pdfTitle: "Design proposal " + "for the new home ".repeat(5),
    pdfIntroduction: "An introduction to the interior work. ".repeat(24), terms: Array(12).fill("Please discuss the project terms with the studio. ".repeat(8)) };
  const { bytes, drawn } = await render(sampleQuotation({ branding, long: true }));
  expect(bytes.toString("latin1").match(/\/Type \/Page\b/g).length).toBeGreaterThan(1);
  expect(drawn.filter(value => value.startsWith("Scope note "))).toHaveLength(26);
  expect(drawn).toEqual(expect.arrayContaining(["SCOPE & COST BREAKDOWN · CONTINUED", "Estimate total"]));
});

test("reads legacy quantities from the matching frozen priced lines", async () => {
  const fixture = sampleQuotation();
  fixture.snapshot = { result: { ...result, rooms: [{ ...result.rooms[0], id: "kitchen" }] },
    quote: { lines: [{ roomId: "kitchen", name: "Modular kitchen", quantity: { value: "33.125", unit: "ft2" } }] } };
  const { drawn } = await render(fixture);
  expect(drawn).toContain("33.13 sq ft");
});
