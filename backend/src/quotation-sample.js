export function sampleQuotation({ branding = { companyName: "Interior Design Studio", closing: "Contact your designer to review the scope and next steps." }, long = false } = {}) {
  const rooms = [
    { name: "Modular kitchen", subtotal: "245000.00", services: [{ name: "Kitchen cabinetry", quantity: 1, includedServices: ["Base and wall storage", "Countertop allowance"] }] },
    { name: "Bedrooms", subtotal: "330000.00", services: [{ name: "Wardrobes and storage", quantity: 3, includedServices: ["Three bedrooms"] }] },
    { name: "Living and dining", subtotal: "135000.00", services: [{ name: "Media and storage units", quantity: 1 }] },
    { name: "Ceilings and finishes", subtotal: "240000.00", services: [{ name: "False ceiling, painting, electrical and lighting" }] },
  ];
  if (long) for (let i = 0; i < 26; i++) rooms[i % 4].services.push({ name: `Scope note ${i + 1}`, includedServices: ["Illustrative design detail with a longer description for pagination review. Site dimensions and finish selection remain subject to confirmation."] });
  return {
    reference: `${branding.prefix ?? "EST"}-SAMPLE-001`, createdAt: "2026-12-05T12:00:00Z", customerName: long ? "Sample Customer with a Long Display Name for Layout Verification" : "Sample Customer",
    whatsappNumber: "+12025550123", locality: "Baner, Pune", branding,
    snapshot: { result: { minimum: "850000.00", maximum: "1050000.00", subtotal: "950000.00", total: "950000.00", tax: null, demo: true,
      requirements: { property: { name: "3 BHK Apartment" }, scope: { name: "Full home" }, package: { name: "Premium" }, location: { name: "Pune, India" } },
      rooms, assumptions: ["Sample figures for document review only.", "Taxes and site-specific work are not confirmed."] } },
  };
}
