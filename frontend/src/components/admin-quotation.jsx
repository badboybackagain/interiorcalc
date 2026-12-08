"use client";

import { useEffect, useState } from "react";
import { adminRequest } from "@/lib/admin-client";
import { brandPng } from "./admin-website";

const companyFields = [["companyName", "Company name", 100], ["address", "Business address", 350], ["phone", "Phone", 36],
  ["email", "Email", 254], ["website", "Website", 250], ["prefix", "Quotation reference prefix", 12]];
const copyFields = [["greeting", "Greeting", 220], ["pdfIntroduction", "Introduction", 900], ["closing", "Closing message", 260]];

export const quotationPdfUrl = pdf => URL.createObjectURL(new Blob(
  [Uint8Array.from(atob(pdf), char => char.charCodeAt(0))], { type: "application/pdf" }));

export function AdminQuotation() {
  const [record, setRecord] = useState(null);
  const [hasLogo, setHasLogo] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const [preview, setPreview] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    adminRequest("quotation/settings", { signal: controller.signal }).then(({ hasLogo, ...settings }) => {
      setRecord(settings);
      setHasLogo(hasLogo);
    }).catch(error => { if (!controller.signal.aborted) setNotice({ error: true, message: error.message }); });
    return () => controller.abort();
  }, []);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  const set = (key, value) => {
    setRecord(current => ({ ...current, [key]: value }));
    setPreview(null);
    setNotice(null);
  };
  async function run(operation, message) {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try { await operation(); setNotice({ message }); }
    catch (error) { setNotice({ error: true, message: error.message }); }
    finally { setBusy(false); }
  }
  function submit(event) {
    event.preventDefault();
    if (event.nativeEvent.submitter?.value === "preview") {
      run(async () => {
        const { pdf } = await adminRequest("quotation/preview", { method: "POST", body: record });
        setPreview(quotationPdfUrl(pdf));
      }, "Preview prepared with sample customer details and your current edits.");
      return;
    }
    run(async () => {
      const { hasLogo: logoSaved, ...settings } = await adminRequest("quotation/settings", { method: "PUT", body: record });
      setRecord(settings);
      setHasLogo(logoSaved);
    }, "Default quotation saved. New verified enquiries will use these settings.");
  }
  function logo(file) {
    run(async () => {
      const png = file ? await brandPng(file, { size: 128, maxBytes: 30 * 1024 }) : null;
      const result = await adminRequest("quotation/logo", { method: "PUT", body: { png } });
      setHasLogo(result.hasLogo);
      setPreview(null);
    }, file ? "Quotation logo saved." : "Custom quotation logo removed.");
  }
  return <section className="admin-card admin-policy">
    <h2>Default one-page quotation PDF</h2>
    <p className="admin-field-help">Save the layout and wording for future quotations. After verification, each customer gets a PDF with their own details, selections and estimate.</p>
    {record ? <>
      <form className="admin-form" onSubmit={submit}>
        <fieldset className="admin-website-fields" disabled={busy}>
          <fieldset className="admin-fieldset admin-website-group"><legend>PDF wording</legend>
            <label>PDF title<input required maxLength={100} value={record.pdfTitle} onChange={event => set("pdfTitle", event.target.value)} /></label>
            {copyFields.map(([key, label, limit]) => <label key={key}>{label}<textarea rows={2} value={record[key]} maxLength={limit}
              onChange={event => set(key, event.target.value)} /></label>)}
            {[["assumptions", "Assumptions and exclusions"], ["terms", "Terms and conditions"]].map(([key, label]) => <label key={key}>{label} (one per line)
              <textarea rows={3} value={record[key].join("\n")} maxLength={4812} onChange={event => set(key, event.target.value.split("\n"))} /></label>)}
          </fieldset>
          <fieldset className="admin-fieldset admin-website-group"><legend>Company information</legend>
            {companyFields.map(([key, label, limit]) => <label key={key}>{label}<input value={record[key]} maxLength={limit}
              required={["companyName", "prefix"].includes(key)} onChange={event => set(key, event.target.value)} /></label>)}
          </fieldset>
          <fieldset className="admin-fieldset admin-website-group"><legend>WhatsApp delivery</legend>
            <label>WhatsApp caption<textarea rows={2} value={record.caption} maxLength={900} onChange={event => set("caption", event.target.value)} /></label>
            <p className="admin-field-help">Use {"{name}"} and {"{company}"} in the greeting and WhatsApp caption.</p>
            <label className="admin-website-check"><input type="checkbox" checked={record.deliveryEnabled}
              onChange={event => set("deliveryEnabled", event.target.checked)} /> Automatically deliver quotations to verified WhatsApp numbers</label>
            <p className="admin-field-help">Requires a configured WhatsApp integration. Production starts processing each new verified quotation automatically. Local testing uses the quotation worker and labels sample estimates as development tests.</p>
          </fieldset>
        </fieldset>
        <div className="admin-actions">
          <button className="admin-button" value="save" disabled={busy}>Save default quotation</button>
          <button className="admin-button admin-secondary" value="preview" disabled={busy}>Preview PDF</button>
          {preview && <a className="admin-button admin-secondary" href={preview} target="_blank" rel="noopener noreferrer">Open sample PDF</a>}
        </div>
        {notice && <p role={notice.error ? "alert" : "status"} className={"admin-notice" + (notice.error ? " admin-error" : "")}>{notice.message}</p>}
      </form>
      <div className="admin-form"><label>Quotation logo (PNG, JPG or WebP, up to 2 MB)
        <input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={event => {
          const file = event.target.files?.[0]; event.target.value = ""; if (file) logo(file);
        }} />
      </label><p className="admin-field-help">{hasLogo ? "Custom logo saved." : "Uses the website logo when available."}</p></div>
      {hasLogo && <button className="admin-button admin-secondary" type="button" disabled={busy} onClick={() => logo(null)}>Use website logo</button>}
    </> : notice ? <p className="admin-notice admin-error" role="alert">{notice.message}</p> : <p role="status">Loading quotation settings…</p>}
  </section>;
}
