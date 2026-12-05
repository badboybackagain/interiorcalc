"use client";

import { useEffect, useState } from "react";
import { adminRequest } from "@/lib/admin-client";
import { quotationPdfUrl } from "./admin-quotation";

const fields = [
  ["title", "PDF title", 100, true],
  ["customerName", "Prepared for", 120, true],
  ["locality", "Locality on the PDF", 160, false],
  ["greeting", "Greeting", 220, false],
];
const multiline = [
  ["introduction", "Introduction", 900],
  ["closing", "Closing message", 260],
  ["assumptions", "Additional assumptions", 4812, true],
  ["terms", "Terms and conditions", 4812, true],
];

export function AdminQuotationEditor({ id }) {
  const path = "enquiries/" + encodeURIComponent(id) + "/quotation-editor";
  const [saved, setSaved] = useState(null);
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const [pdf, setPdf] = useState(null);
  const [revision, setRevision] = useState("");
  useEffect(() => () => { if (pdf) URL.revokeObjectURL(pdf.url); }, [pdf]);

  function loadRecord(record) {
    setSaved(record);
    setDraft(record.document);
    setRevision(String(record.revision));
    setPdf(null);
  }
  async function run(operation) {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try { await operation(); }
    catch (error) { setNotice({ message: error.message, error: true, conflict: error.status === 409 }); }
    finally { setBusy(false); }
  }
  const load = () => run(async () => {
    try { loadRecord(await adminRequest(path)); }
    catch (error) {
      if (error.status !== 404) throw error;
      setNotice({ error: true, message: "The original quotation PDF is not available yet. Try again after it has been generated." });
    }
  });
  function change(key, value) {
    setDraft(current => ({ ...current, [key]: value }));
    setPdf(null);
  }
  function changeRoom(index, update) {
    change("rooms", draft.rooms.map((room, position) => position === index ? update(room) : room));
  }
  function changeService(roomIndex, serviceIndex, key, value) {
    changeRoom(roomIndex, room => ({ ...room, services: room.services.map((service, index) =>
      index === serviceIndex ? { ...service, [key]: value } : service) }));
  }
  function submit(event) {
    event.preventDefault();
    const preview = event.nativeEvent.submitter?.value === "preview";
    run(async () => {
      const result = await adminRequest(path + (preview ? "/preview" : ""), {
        method: preview ? "POST" : "PUT",
        body: { revision: saved.revision, document: draft },
      });
      if (preview) setPdf({ filename: result.filename, url: quotationPdfUrl(result.pdf), label: "Unsaved preview" });
      else {
        loadRecord(result);
        setNotice({ message: "Revision " + result.revision + " saved. It is ready to download." });
      }
    });
  }
  function prepareFile(version) {
    run(async () => {
      const result = await adminRequest(path + "/pdf?revision=" + version);
      setPdf({ filename: result.filename, url: quotationPdfUrl(result.pdf), label: Number(version) ? "Revision " + version : "Original quotation" });
    });
  }
  const changed = saved && draft !== saved.document;

  return <section className="admin-quotation-editor" aria-label="Quotation PDF">
    <div className="admin-card-heading">
      <div><h3>Quotation PDF</h3><p className="admin-field-help">Edit the copy and layout. Each saved revision keeps the original estimate and verified WhatsApp number.</p></div>
      {!saved && <button type="button" className="admin-button admin-secondary" disabled={busy} onClick={load}>{busy ? "Loading…" : "Edit quotation PDF"}</button>}
    </div>
    {notice && <p role={notice.error ? "alert" : "status"} className={"admin-notice" + (notice.error ? " admin-error" : "")}>{notice.message}</p>}
    {saved && <>
      <div className="admin-quotation-files">
        <button className="admin-button admin-secondary" type="button" onClick={() => prepareFile(0)} disabled={busy}>Get original PDF</button>
        {saved.revision > 0 && <div className="admin-inline-form">
          <label>Revision (1–{saved.revision})<input type="number" min={1} max={saved.revision} step={1} value={revision}
            onChange={event => setRevision(event.target.value)} /></label>
          <button className="admin-button admin-secondary" type="button" disabled={busy || !/^[1-9]\d*$/.test(revision) || Number(revision) > saved.revision}
            onClick={() => prepareFile(revision)}>Get saved PDF</button>
        </div>}
      </div>
      {pdf && <div className="admin-inline-form">
        <a className="admin-button admin-secondary" href={pdf.url} target="_blank" rel="noopener noreferrer">Open {pdf.label.toLowerCase()}</a>
        <a className="admin-button admin-secondary" href={pdf.url} download={pdf.filename}>Download PDF</a>
      </div>}
      {notice?.conflict && <button className="admin-button admin-secondary" type="button" onClick={load} disabled={busy}>Reload latest saved revision</button>}
      <form className="admin-form" onSubmit={submit}>
        <fieldset className="admin-fieldset admin-quotation-fields" disabled={busy}>
          <legend>{saved.revision ? "Editing revision " + saved.revision : "Editing a copy of the original"}</legend>
          {fields.map(([key, label, maxLength, required]) => <label key={key}>{label}
            <input value={draft[key]} maxLength={maxLength} required={required} onChange={event => change(key, event.target.value)} />
          </label>)}
          {multiline.map(([key, label, maxLength, list]) => <label key={key}>{label}{list && " (one per line)"}
            <textarea rows={3} value={list ? draft[key].join("\n") : draft[key]} maxLength={maxLength}
              onChange={event => change(key, list ? event.target.value.split("\n") : event.target.value)} />
          </label>)}
          {!!draft.rooms.length && <div className="admin-quotation-wide admin-quotation-rooms">
            <h4>Room and service wording</h4>
            {draft.rooms.map((room, roomIndex) => <details key={roomIndex}><summary>{saved.document.rooms[roomIndex].name}</summary>
              <label>Room name<input value={room.name} required maxLength={180}
                onChange={event => changeRoom(roomIndex, current => ({ ...current, name: event.target.value }))} /></label>
              {room.services.map((service, serviceIndex) => <div className="admin-quotation-fields" key={serviceIndex}>
                <label>Service {serviceIndex + 1} name<input value={service.name} required maxLength={180}
                  onChange={event => changeService(roomIndex, serviceIndex, "name", event.target.value)} /></label>
                <label>Service {serviceIndex + 1} description<textarea rows={2} value={service.description} maxLength={800}
                  onChange={event => changeService(roomIndex, serviceIndex, "description", event.target.value)} /></label>
              </div>)}
            </details>)}
          </div>}
        </fieldset>
        <div className="admin-actions">
          <button className="admin-button admin-secondary" value="preview" disabled={busy}>Prepare preview</button>
          <button className="admin-button" value="save" disabled={busy || !changed}>{busy ? "Working…" : "Save as new revision"}</button>
        </div>
        <p className="admin-field-help">Saving a revision updates the admin copy only. To share it, download the revised PDF.</p>
      </form>
    </>}
  </section>;
}
