import PDFDocument from "pdfkit";
import { createRequire } from "node:module";
import { D } from "./engine/measurement.js";

const require = createRequire(import.meta.url);
const fonts = {
  plain: require.resolve("@fontsource/noto-sans/files/noto-sans-latin-400-normal.woff"),
  bold: require.resolve("@fontsource/noto-sans/files/noto-sans-latin-600-normal.woff"),
  serif: require.resolve("@fontsource/cormorant/files/cormorant-latin-600-normal.woff"),
  rupee: require.resolve("@fontsource/noto-sans/files/noto-sans-latin-ext-400-normal.woff"),
};
const ink = "#29251f", soft = "#645b50", gold = "#8b673a", paper = "#f1ede5";
const dateFormat = new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

export function quotationMoney(value) {
  if (value == null) return null;
  const parts = /^(\d+)(?:\.(\d{1,2}))?$/.exec(String(value));
  if (!parts) throw new Error("Invalid frozen quotation amount");
  const fraction = parts[2]?.padEnd(2, "0");
  return `₹${new Intl.NumberFormat("en-IN").format(BigInt(parts[1]))}${fraction && fraction !== "00" ? "." + fraction : ""}`;
}

function investment({ minimum, maximum }) {
  return minimum === maximum ? quotationMoney(minimum) : `${quotationMoney(minimum)} – ${quotationMoney(maximum)}`;
}

export function quotationCaption({ branding, customerName, snapshot }) {
  const greeting = personalize(branding.greeting || "Dear {name},", { name: customerName, company: branding.companyName });
  const caption = personalize(branding.caption || "Thank you for considering {company}. Your personalized interior quotation is attached.",
    { name: customerName, company: branding.companyName });
  const details = [`Your estimated investment: ${investment(snapshot.result)}.`,
    "Warm regards,", `Team ${branding.companyName}`, branding.phone].filter(Boolean).join("\n");
  const introduction = [greeting, caption].join("\n");
  const available = 4095 - Array.from(details).length;
  const characters = Array.from(introduction);
  const content = characters.length > available ? characters.slice(0, available - 1).join("").trimEnd() + "…" : introduction;
  return content + "\n" + details;
}

function personalize(message, replacements) {
  return message.replace(/\{(name|company)\}/g, (_, key) => replacements[key] ?? "");
}

export const quotationTitle = "Your interior quotation";
export const quotationFilename = "3Delevate_quotation.pdf";
export const quotationIntroduction = "Here is an indicative budget for your selected interior scope and finishes.";
export const quotationServiceDescription = service => [service.material, service.finish, ...(service.includedServices ?? [])].filter(Boolean).join(" · ");
const tableLabel = value => value.replace(/\s+/g, " ").trim();

function quantityText(quantity) {
  if (quantity == null) return "";
  if (typeof quantity !== "object") return String(quantity);
  const units = { each: "", ft2: "sq ft", m2: "sq m", mm2: "sq mm" };
  const unit = units[quantity.unit] ?? quantity.unit;
  const value = new D(quantity.value);
  const rounded = value.toDecimalPlaces(2);
  return [rounded.isZero() && value.gt(0) ? "<0.01" : rounded.toFixed(), unit].filter(Boolean).join(" ");
}

export function quotationDocument({ createdAt, customerName, whatsappNumber, locality, branding, snapshot, edits }) {
  const { result, pricingPolicy } = snapshot;
  const fixed = result?.pricingMode === "fixed";
  const title = edits?.title ?? branding.pdfTitle ?? quotationTitle;
  if (!result?.requirements || result.minimum == null || result.maximum == null) throw new Error("Cannot quote an incomplete estimate");
  const doc = new PDFDocument({ size: "A4", margin: 37,
    info: { Title: title, Author: branding.companyName, CreationDate: new Date(createdAt) } });
  for (const [name, path] of Object.entries(fonts)) doc.registerFont(name, path);
  const chunks = [];
  const output = new Promise((resolve, reject) => {
    doc.on("data", chunk => chunks.push(chunk));
    doc.once("end", () => resolve(Buffer.concat(chunks)));
    doc.once("error", reject);
  });
  const left = 37, right = 558, width = right - left, bottom = 750;
  let y;
  const type = (font, size, color = ink) => doc.font(font).fontSize(size).fillColor(color);
  function text(value, x, top, w, opts = {}) {
    const { font = "plain", size = 9, color = ink, ...layout } = opts;
    type(font, size, color).text(String(value ?? ""), x, top, { width: w, ...layout });
  }
  function height(value, w, size = 9, font = "plain") {
    return type(font, size).heightOfString(String(value ?? ""), { width: w });
  }
  function boundedText(value, x, top, w, limit, opts = {}) {
    const h = Math.min(height(value, w, opts.size, opts.font), limit);
    text(value, x, top, w, { ...opts, height: h + .1, ellipsis: true });
    return h;
  }
  const rule = top => doc.moveTo(left, top).lineTo(right, top).lineWidth(.5).strokeColor("#d5c7b5").stroke();
  function cash(value, x, top, w, { size = 10, color = ink, align = "right" } = {}) {
    const parts = value.split(/(₹)/).filter(Boolean).map(part => {
      const font = part === "₹" ? "rupee" : "plain";
      return { part, font, advance: type(font, size).widthOfString(part) };
    });
    let offset = align === "right" ? x + w - parts.reduce((sum, part) => sum + part.advance, 0) : x;
    for (const part of parts) {
      type(part.font, size, color).text(part.part, offset, top, { lineBreak: false });
      offset += part.advance;
    }
  }
  function tableHeader() {
    doc.rect(left, y, width, 20).fill(paper);
    text("ROOM / ITEM", left + 9, y + 5, 163, { font: "bold", size: 8 });
    text("DETAILS", left + 177, y + 5, 145, { font: "bold", size: 8 });
    text("QTY", left + 332, y + 5, 72, { align: "right", font: "bold", size: 8 });
    text("AMOUNT", right - 109, y + 5, 100, { align: "right", font: "bold", size: 8 });
    y += 20;
  }
  function rowHeight({ name, description, quantity, room }) {
    return Math.max(18, height(name, 154, 9, room ? "bold" : "plain") + 7,
      Math.min(54, height(description, 145, 8)) + 7, height(quantity, 72, 8) + 7);
  }
  function row({ name, description, quantity, amount, room = false }) {
    const size = rowHeight({ name, description, quantity, room });
    if (room) doc.rect(left, y, width, size).fill("#faf7f0");
    text(name, left + (room ? 9 : 18), y + 3, 154, { font: room ? "bold" : "plain" });
    if (description) boundedText(description, left + 177, y + 3, 145, size - 7, { size: 8, color: soft });
    if (quantity) text(quantity, left + 332, y + 3, 72, { align: "right", size: 8 });
    if (amount != null) cash(quotationMoney(amount), right - 114, y + 3, 105);
    y += size;
    rule(y);
  }
  const logo = branding.logo && Buffer.from(branding.logo, "base64");
  const logoHeight = 48;
  if (logo) doc.image(logo, left, 30, { fit: [146, logoHeight], valign: "center" });
  const brandHeight = logo ? logoHeight : boundedText(branding.companyName, left, 35, 235, 40, { font: "bold", size: 13 });
  const companyContact = [branding.address, [branding.phone, branding.email].filter(Boolean).join("  |  "), branding.website].filter(Boolean).join("\n");
  const companyContactHeight = boundedText(companyContact, 300, 32, right - 300, 54, { size: 8, align: "right", color: soft });
  y = 38 + Math.max(42, brandHeight, companyContactHeight);
  rule(y);
  y += 12;
  const dateY = y + 1;
  text("PERSONALIZED INTERIOR ESTIMATE", left, y, 285, { color: gold, font: "bold" });
  const titleSize = height(title, 315, 30, "serif") > 78 ? 24 : 30;
  const titleHeight = boundedText(title, left, y + 12, 315, 90, { font: "serif", size: titleSize });
  text(dateFormat.format(new Date(createdAt)), right - 158, dateY, 158, { align: "right", color: soft });
  text(result.demo ? "SAMPLE / INDICATIVE QUOTATION" : "INDICATIVE QUOTATION", right - 195, dateY + 17, 195,
    { align: "right", color: gold, size: 8, font: "bold" });
  y += Math.max(dateY - y + 43, titleHeight + 25);
  const { property, scope, package: tier, location } = result.requirements;
  const contact = [customerName, `WhatsApp: ${whatsappNumber}`, locality]
    .filter(Boolean).map(line => line.replace(/\s+/g, " ")).join("\n");
  const project = [property.name + " / " + scope.name, `Package: ${tier.name}`, `Location: ${location.name}`].join("\n");
  const panelHeight = Math.min(59, Math.max(height(contact, 242), height(project, 239))) + 31;
  doc.rect(left, y, width, panelHeight).fill(paper);
  text("PREPARED FOR", left + 12, y + 8, 233, { color: gold, font: "bold", size: 8 });
  text("PROJECT DETAILS", left + 269, y + 8, 239, { color: gold, font: "bold", size: 8 });
  boundedText(contact, left + 12, y + 21, 242, panelHeight - 30);
  boundedText(project, left + 269, y + 21, 239, panelHeight - 30);
  y += panelHeight + 10;
  for (const [line, bold] of [[personalize(edits?.greeting ?? (branding.greeting || "Dear {name},"), { name: customerName, company: branding.companyName }), true],
    [edits?.introduction ?? branding.pdfIntroduction ?? quotationIntroduction, false]]) {
    if (!line) continue;
    y += boundedText(line, left, y, width, bold ? 28 : 43, { font: bold ? "bold" : "plain", color: bold ? ink : soft }) + 5;
  }
  doc.rect(left, y, width, 72).fill(ink);
  text("YOUR INDICATIVE INVESTMENT", left + 12, y + 10, 290, { color: "#ead1aa", size: 8, font: "bold" });
  cash(investment(result), left + 12, y + 25, width - 24, { size: 19, color: "#fffaf0", align: "left" });
  text(fixed ? "Selected scope  ·  INR" : "Indicative range  ·  INR", left + 12, y + 54, 225, { color: "#eadfce", size: 8 });
  if (!fixed && result.subtotal != null) {
    text("BASE ESTIMATE", right - 124, y + 10, 112, { align: "right", color: "#ead1aa", size: 8, font: "bold" });
    cash(quotationMoney(result.subtotal), right - 124, y + 30, 112, { size: 12, color: "#fffaf0" });
  }
  y += 86;
  const pricedServices = Map.groupBy(snapshot.quote?.lines ?? [], line => line.roomId);
  const rooms = (result.rooms ?? []).map((room, roomIndex) => {
    const roomEdit = edits?.rooms[roomIndex];
    const priced = pricedServices.get(room.id);
    const services = (room.services ?? []).map((service, serviceIndex) => {
      const serviceEdit = roomEdit?.services[serviceIndex];
      const description = serviceEdit?.description ?? quotationServiceDescription(service);
      const legacy = priced?.[serviceIndex];
      const legacyQuantity = legacy?.name === service.name ? legacy.quantity : null;
      return { name: tableLabel(serviceEdit?.name ?? service.name), description,
        quantity: quantityText(service.quantity ?? (fixed ? 1 : legacyQuantity)),
        amount: fixed ? service.amount : null };
    });
    return { name: tableLabel(roomEdit?.name ?? room.name), description: "Room subtotal", amount: room.subtotal, room: true, services };
  });
  const totals = [
    ...(!fixed && result.subtotal != null ? [{ name: "Subtotal", description: "Includes any applicable location adjustment", amount: result.subtotal, room: true }] : []),
    ...(result.tax != null ? [{ name: "Tax", description: "Configured tax", amount: result.tax }] : []),
    ...(result.total != null ? [{ name: "Estimate total", description: fixed ? "Total for the selected services" : "Before applying the indicative range",
      amount: result.total, room: true }] : []),
  ];
  const notes = ["Indicative quotation only. This document is not a binding quotation or GST invoice.",
    ...(pricingPolicy?.locationMultiplier && pricingPolicy.locationMultiplier !== "1" ? [`Location factor applied to room subtotals: ×${pricingPolicy.locationMultiplier}.`] : []),
    ...(result.assumptions ?? []), ...(branding.assumptions ?? []), ...(branding.terms ?? []), branding.closing].filter(Boolean)
    .map(note => `•  ${note}`);
  const stackHeight = rows => rows.reduce((sum, item) => sum + rowHeight(item), 0);
  const noteHeight = note => height(note, width, 8) + 5;
  const noteBudget = Math.min(145, notes.reduce((sum, note) => sum + noteHeight(note), 0));
  function footer() {
    rule(778);
    if (logo) doc.image(logo, left, 784, { fit: [105, 27], valign: "center" });
    else boundedText(branding.companyName, left, 787, 240, 16, { font: "serif", size: 12 });
  }

  function scopeHeader(label) {
    text(label, left, y, width, { color: gold, font: "bold" });
    y += 16;
    tableHeader();
  }

  function continueTable(label) {
    footer();
    doc.addPage();
    y = 40;
    scopeHeader(label);
  }

  scopeHeader("SCOPE & COST BREAKDOWN");
  for (const room of rooms) {
    const firstItemHeight = room.services.length ? rowHeight(room.services[0]) : 0;
    if (y + rowHeight(room) + firstItemHeight > bottom) continueTable("SCOPE & COST BREAKDOWN · CONTINUED");
    row(room);
    for (const item of room.services) {
      if (y + rowHeight(item) > bottom) {
        continueTable("SCOPE & COST BREAKDOWN · CONTINUED");
        row({ name: room.name + " (continued)", room: true });
      }
      row(item);
    }
  }
  if (y + stackHeight(totals) + 31 + noteBudget > bottom) continueTable("ESTIMATE TOTALS");
  for (const item of totals) row(item);
  y += 11;
  text("Important estimate notes", left, y, width, { font: "bold", size: 11 });
  y += 20;
  for (const [index, note] of notes.entries()) {
    if (y + noteHeight(note) > bottom - (index < notes.length - 1 ? 14 : 0)) {
      text("•  Ask the studio for the full estimate notes and terms.", left, y, width, { size: 8, color: soft });
      break;
    }
    text(note, left, y, width, { size: 8, color: soft });
    y += noteHeight(note);
  }
  footer();
  doc.end();
  return output;
}
