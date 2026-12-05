import { expect, test } from "vitest";
import { quotationDocument, quotationMoney } from "../src/customer-quotation.js";
import { sampleQuotation } from "../src/quotation-sample.js";

const result = {
  minimum: "850000.20", maximum: "1050000.00", total: "950000.00", subtotal: "950000.00", tax: null,
  requirements: { property: { name: "3 BHK" }, scope: { name: "Full home" }, package: { name: "Premium" }, location: { name: "Pune" } },
  assumptions: ["Tax is not configured."],
  rooms: [{ name: "Kitchen", subtotal: "950000.00", services: [{ name: "Modular kitchen", includedServices: ["Installation"] }] }],
};

test("renders a valid one-page A4 PDF with frozen amounts even for a long scope", async () => {
  const bytes = await quotationDocument({ reference: "EST-TEST", createdAt: "2026-12-05T12:00:00Z", customerName: "Sample Customer",
    whatsappNumber: "+12025550123", locality: "Pune", branding: { companyName: "Sample Studio" },
    snapshot: { result: { ...result, rooms: Array.from({ length: 35 }, (_, index) => ({ ...result.rooms[0], name: `Room ${index}` })) } } });
  const pdf = bytes.toString("latin1");
  expect(pdf.startsWith("%PDF-")).toBe(true);
  expect(pdf).toContain("/MediaBox [0 0 595.28 841.89]");
  expect(pdf.match(/\/Type \/Page\b/g)).toHaveLength(1);
  expect(quotationMoney(result.minimum)).toBe("₹8,50,000.20");
  expect(quotationMoney(result.maximum)).toBe("₹10,50,000");
  expect(quotationMoney(null)).toBeNull();
});

test("long company branding stays inside the existing page footer", async () => {
  const branding = { companyName: "Long Company Name For Branding and Document Pagination in Interior Design Studios" };
  const bytes = await quotationDocument(sampleQuotation({ branding }));
  expect(bytes.toString("latin1").match(/\/Type \/Page\b/g)).toHaveLength(1);
});

test("queued Detailed settings and long admin copy still use one page for a newly generated PDF", async () => {
  const branding = { companyName: "Sample Studio", template: "detailed", pdfTitle: "Design proposal " + "for the new home ".repeat(5),
    pdfIntroduction: "An introduction to the interior work. ".repeat(24), terms: Array(12).fill("Please discuss the project terms with the studio. ".repeat(8)) };
  const bytes = await quotationDocument(sampleQuotation({ branding, long: true }));
  expect(bytes.toString("latin1").match(/\/Type \/Page\b/g)).toHaveLength(1);
});
