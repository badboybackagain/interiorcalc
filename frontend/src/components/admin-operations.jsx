"use client";

import { AdminQuotationEditor } from "./admin-quotation-editor";
import { EstimatorIcon } from "./estimator-icon";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { adminRequest } from "@/lib/admin-client";
import { whatsappPage } from "@/lib/admin-navigation";
import { formatEstimateAmount } from "@/lib/estimator-workflow";

const stages = { new: "New", contacted: "Contacted", closed: "Closed" };
const deliveries = { not_configured: "Not configured", pending: "Pending", processing: "Processing", accepted: "Accepted", failed: "Failed" };
const pageSize = 20;
const date = value => value && Number.isFinite(Date.parse(value))
  ? new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value)) : "—";

function useAdminData(path) {
  const [version, setVersion] = useState(0);
  const [loaded, setLoaded] = useState(null);
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    adminRequest(path, { signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) setLoaded({ path, version, data });
    }).catch(error => {
      if (!controller.signal.aborted) setLoaded({ path, version, error });
    });
    return () => controller.abort();
  }, [path, version]);
  const fresh = loaded?.path === path && loaded?.version === version;
  return { ...(fresh ? loaded : {}), waiting: Boolean(path && !fresh), reload: () => setVersion(value => value + 1) };
}

function LoadState({ resource, label }) {
  if (resource.waiting) return <p className="admin-list-message" role="status">Loading {label}…</p>;
  if (!resource.error) return null;
  return <div className="admin-list-message">
    <p className="admin-notice admin-error" role="alert">{resource.error.message}</p>
    {[401, 403].includes(resource.error.status)
      ? <Link className="admin-button admin-secondary" href="/admin/login">Sign in again</Link>
      : <button className="admin-button admin-secondary" type="button" onClick={resource.reload}>Retry</button>}
  </div>;
}

function Pager({ offset, setOffset, received, busy }) {
  return <div className="admin-pager">
    <span>{received ? `Showing ${offset + 1}–${offset + received}` : "No records on this page"}</span>
    <div className="admin-actions">
      <button type="button" className="admin-button admin-secondary" onClick={() => setOffset(Math.max(0, offset - pageSize))} disabled={!offset || busy}>Previous</button>
      <button type="button" className="admin-button admin-secondary" onClick={() => setOffset(offset + pageSize)} disabled={received < pageSize || busy}>Next</button>
    </div>
  </div>;
}

function EnquiryTable({ records, select, selected }) {
  return <div className="admin-table-wrap"><table className="admin-table admin-enquiry-table">
    <thead><tr><th scope="col">Customer</th><th scope="col">Project</th><th scope="col" className="admin-enquiry-received">Received</th><th scope="col">Follow-up</th></tr></thead>
    <tbody>{records.map(lead => <tr key={lead.id} data-selected={selected === lead.id}>
      <td>{select
        ? <button type="button" id={"enquiry-row-" + lead.id} className="admin-row-action" onClick={() => select(lead.id)} aria-pressed={selected === lead.id}>{lead.customerName}</button>
        : lead.customerName}{lead.demo && <small className="admin-cell-note">Development estimate</small>}
      <small className="admin-cell-note admin-enquiry-mobile-date"><span className="sr-only">Received </span>{date(lead.createdAt)}</small></td>
      <td>{lead.requirements?.property?.name ?? "—"}<small className="admin-cell-note">{lead.requirements?.location?.name}</small></td>
      <td className="admin-enquiry-received">{date(lead.createdAt)}</td><td><span className="admin-status" data-kind={lead.status}>{stages[lead.status] ?? lead.status}</span></td>
    </tr>)}</tbody>
  </table></div>;
}

const amount = (value, currency = "INR") => value == null ? "—" : formatEstimateAmount(value, currency);

const quotationTestStatus = {
  pending_upload: "Preparing the test PDF for WhatsApp",
  uploaded: "PDF uploaded to WASMSNext",
  pending_delivery: "Waiting for WASMSNext to accept the message",
  accepted: "Accepted by WASMSNext. Delivery confirmation is pending.",
  delivered: "Delivered to WhatsApp",
  failed: "WASMSNext could not send the test",
  unknown: "Delivery could not be confirmed",
  not_configured: "Check the WhatsApp integration settings",
};

function LocalQuotationTest({ lead, onRefresh }) {
  const [authorized, setAuthorized] = useState(false);
  const [queued, setQueued] = useState(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const { requested, status } = lead.quotationTest;
  async function send(event) {
    event.preventDefault();
    if (!authorized || busy) return;
    setBusy(true);
    setProblem("");
    try {
      setQueued(await adminRequest("enquiries/" + encodeURIComponent(lead.id) + "/quotation-test",
        { method: "POST", body: { phone: lead.whatsappNumber, authorized } }));
    } catch (error) {
      setProblem(error.message);
    } finally {
      setBusy(false);
    }
  }
  return <section className="admin-snapshot">
    <h3>WhatsApp quotation test</h3>
    {requested || queued ? <>
      <p role="status">{quotationTestStatus[queued?.status ?? status] ?? "Test requested"}</p>
      <button type="button" className="admin-button admin-secondary" onClick={onRefresh}>Refresh WhatsApp status</button>
    </> : <form className="admin-form" onSubmit={send}>
      <p>Sends the saved PDF with a development test label.</p>
      <label><input type="checkbox" checked={authorized} onChange={event => setAuthorized(event.target.checked)} />{" "}
        I authorize one test to {lead.whatsappNumber}.
      </label>
      <button className="admin-button" type="submit" disabled={!authorized || busy}>{busy ? "Queueing…" : "Send test PDF"}</button>
    </form>}
    {problem && <p className="admin-notice admin-error" role="alert">{problem}</p>}
  </section>;
}

function EnquiryDetail({ lead, onSave, onRefresh, close }) {
  const [status, setStatus] = useState(lead.status);
  const [savedStatus, setSavedStatus] = useState(lead.status);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState("");
  const [notice, setNotice] = useState("");
  const estimate = lead.snapshot?.result;
  const requirements = estimate?.requirements;
  const heading = useRef(null);
  useEffect(() => { heading.current?.focus(); }, []);

  async function save(event) {
    event.preventDefault();
    setSaving(true); setProblem(""); setNotice("");
    try {
      await adminRequest("enquiries/" + encodeURIComponent(lead.id), { method: "PATCH", body: { status } });
      setSavedStatus(status);
      onSave();
      setNotice("Follow-up status saved.");
    } catch (error) { setProblem(error.message); }
    finally { setSaving(false); }
  }

  return <section className="admin-card admin-enquiry-detail" aria-labelledby="selected-enquiry">
    <div className="admin-card-heading"><h2 ref={heading} tabIndex={-1} id="selected-enquiry">{lead.customerName}</h2>
      <button type="button" className="admin-button admin-secondary" onClick={close}>Close details</button></div>
    <dl className="admin-facts">
      <div><dt>WhatsApp</dt><dd>{lead.whatsappNumber}</dd></div>
      <div><dt>Locality</dt><dd>{lead.locality || "—"}</dd></div>
      <div><dt>Contact consent</dt><dd>{lead.contactConsent ? "Recorded" : "Not recorded"}</dd></div>
      <div><dt>Notification</dt><dd>{deliveries[lead.notification?.status] ?? "—"}</dd></div>
      <div><dt>Received</dt><dd>{date(lead.createdAt)}</dd></div>
    </dl>
    {estimate && <section className="admin-snapshot">
      <h3>Saved estimate</h3>
      <p className="admin-snapshot-amount">{amount(estimate.minimum, estimate.currency)} – {amount(estimate.maximum, estimate.currency)}</p>
      <p>{[requirements?.property?.name, requirements?.scope?.name, requirements?.package?.name, requirements?.location?.name].filter(Boolean).join(" · ")}</p>
      {estimate.demo && <p className="admin-cell-note">Development pricing</p>}
      {!!estimate.rooms?.length && <details><summary>Room breakdown</summary>
        <dl className="admin-facts">{estimate.rooms.map(room => <div key={room.id}><dt>{room.name}</dt><dd>{amount(room.subtotal, estimate.currency)}</dd></div>)}</dl>
      </details>}
    </section>}
    {estimate && <AdminQuotationEditor key={lead.id} id={lead.id} />}
    {lead.quotationTest && <LocalQuotationTest lead={lead} onRefresh={onRefresh} />}
    <form className="admin-inline-form" onSubmit={save}>
      <label>Follow-up status<select value={status} onChange={event => { setStatus(event.target.value); setNotice(""); }}>
        {Object.entries(stages).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
      </select></label>
      <button className="admin-button" type="submit" disabled={saving || status === savedStatus}>{saving ? "Saving…" : "Save status"}</button>
    </form>
    {problem && <p className="admin-notice admin-error" role="alert">{problem}</p>}
    {notice && <p className="admin-notice" role="status">{notice}</p>}
  </section>;
}

export function AdminEnquiries() {
  const [stage, setStage] = useState("");
  const [delivery, setDelivery] = useState("");
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState("");
  const query = new URLSearchParams({ limit: String(pageSize), offset: String(offset) });
  if (stage) query.set("status", stage);
  if (delivery) query.set("deliveryStatus", delivery);
  const list = useAdminData("enquiries?" + query.toString());
  const detail = useAdminData(selected ? "enquiries/" + encodeURIComponent(selected) : null);
  return <div className={selected ? "admin-record-layout" : "admin-record-layout admin-record-single"}>
    <section className="admin-card admin-directory" aria-labelledby="enquiry-directory">
      <div className="admin-card-heading"><h2 id="enquiry-directory">Enquiry inbox</h2>
        <div className="admin-actions">
          <Link href="/admin/settings/quotation" className="admin-button admin-secondary">Edit default PDF</Link>
          <button type="button" className="admin-button admin-secondary" onClick={list.reload} disabled={list.waiting}>Refresh</button>
        </div>
      </div>
      <div className="admin-inline-form">
        <label>Follow-up<select value={stage} onChange={event => { setStage(event.target.value); setOffset(0); setSelected(""); }}>
          <option value="">All statuses</option>{Object.entries(stages).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <label>Notification<select value={delivery} onChange={event => { setDelivery(event.target.value); setOffset(0); setSelected(""); }}>
          <option value="">All notifications</option>{Object.entries(deliveries).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
      </div>
      <LoadState resource={list} label="enquiries" />
      {list.data && <>
        {list.data.length ? <EnquiryTable records={list.data} select={setSelected} selected={selected} /> : <p className="admin-list-message">No enquiries match these filters.</p>}
        <Pager offset={offset} setOffset={value => { setOffset(value); setSelected(""); }} received={list.data.length} busy={list.waiting} />
      </>}
    </section>
    {selected && (detail.data
      ? <EnquiryDetail key={selected} lead={detail.data} onRefresh={detail.reload} close={() => {
        setSelected("");
        requestAnimationFrame(() => document.getElementById("enquiry-row-" + selected)?.focus());
      }} onSave={list.reload} />
      : <aside className="admin-card"><LoadState resource={detail} label="enquiry" />
        <button type="button" className="admin-button admin-secondary" onClick={() => setSelected("")}>Close details</button></aside>)}
  </div>;
}

export function AdminOverviewContent() {
  const recent = useAdminData("enquiries?limit=6");
  const gateway = useAdminData("whatsapp");
  const revision = useAdminData("estimator/configuration");
  const links = [
    { href: "/admin/property-types", icon: "buildings", label: "Estimator configuration",
      detail: revision.data ? "Revision " + revision.data.revision : revision.waiting ? "Loading revision…" : "Revision unavailable" },
    { href: "/admin/quotation-pricing", icon: "scope", label: "Quotation pricing", detail: "Room and item prices" },
    { href: "/admin/settings/website", icon: "website", label: "Website content", detail: "Branding, copy and reviews" },
    { href: whatsappPage, icon: "integrations", label: "WhatsApp Gateway",
      detail: gateway.data ? gateway.data.configured ? "Configured" : "Not configured" : gateway.waiting ? "Checking settings…" : "Settings unavailable" },
  ];
  return <div className="admin-overview-grid">
    <section className="admin-card admin-directory" aria-labelledby="recent-enquiries">
      <div className="admin-card-heading"><h2 id="recent-enquiries">Recent enquiries</h2>
        <Link className="admin-button admin-secondary" href="/admin/enquiries" prefetch={false}>View inbox <EstimatorIcon name="right" size={16} /></Link></div>
      <LoadState resource={recent} label="recent enquiries" />
      {recent.data && (recent.data.length ? <EnquiryTable records={recent.data} /> : <div className="admin-empty-inbox">
        <EstimatorIcon name="chat" size={22} />
        <strong>No enquiries yet</strong>
        <p>New estimates appear here after customers submit their enquiries.</p>
      </div>)}
    </section>
    <section className="admin-card admin-overview-tools" aria-labelledby="workspace-tools">
      <h2 id="workspace-tools">Manage workspace</h2>
      <ul>{links.map(({ href, icon, label, detail }) => <li key={href}>
        <Link href={href} prefetch={false}>
          <span className="admin-tool-icon"><EstimatorIcon name={icon} size={18} /></span>
          <span><strong>{label}</strong><small>{detail}</small></span>
          <EstimatorIcon name="right" size={16} className="admin-tool-arrow" />
        </Link>
      </li>)}</ul>
    </section>
  </div>;
}

export function AdminAudit() {
  const [offset, setOffset] = useState(0);
  const audit = useAdminData(`audit?limit=${pageSize}&offset=${offset}`);
  return <section className="admin-card admin-directory" aria-labelledby="admin-audit">
    <div className="admin-card-heading"><h2 id="admin-audit">Audit history</h2>
      <button type="button" className="admin-button admin-secondary" onClick={audit.reload} disabled={audit.waiting}>Refresh</button></div>
    <LoadState resource={audit} label="audit history" />
    {audit.data && <>
      {audit.data.length ? <div className="admin-table-wrap"><table className="admin-table">
        <thead><tr><th scope="col">Event</th><th scope="col">Record</th><th scope="col">Date</th><th scope="col">Details</th></tr></thead>
        <tbody>{audit.data.map(event => <tr key={event.id}>
          <td>{event.action.toLowerCase().replaceAll("_", " ")}</td><td>{event.targetId || "—"}</td><td>{date(event.createdAt)}</td>
          <td><details><summary>View details</summary>
            <pre className="admin-audit-detail">{JSON.stringify({ actor: event.actorId, changes: event.detail }, null, 2)}</pre>
          </details></td>
        </tr>)}</tbody>
      </table></div> : <p className="admin-list-message">No audit events on this page.</p>}
      <Pager offset={offset} setOffset={setOffset} received={audit.data.length} busy={audit.waiting} />
    </>}
  </section>;
}

function PolicyForm({ initial, reload }) {
  const [saved, setSaved] = useState(initial);
  const [lower, setLower] = useState(initial.configuration.range.lowerFactor);
  const [upper, setUpper] = useState(initial.configuration.range.upperFactor);
  const [assumptions, setAssumptions] = useState(initial.configuration.assumptions.join("\n"));
  const [evidence, setEvidence] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const lines = assumptions.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const changed = lower !== saved.configuration.range.lowerFactor || upper !== saved.configuration.range.upperFactor ||
    JSON.stringify(lines) !== JSON.stringify(saved.configuration.assumptions);
  async function publish(event) {
    event.preventDefault();
    if (!changed || !evidence.trim() || busy || feedback?.conflict) return;
    setBusy(true); setFeedback(null);
    try {
      const updated = await adminRequest("estimator/configuration", { method: "PUT", body: {
        expectedRevision: saved.revision,
        configuration: { ...saved.configuration, range: { lowerFactor: lower, upperFactor: upper }, assumptions: lines },
        evidence: evidence.trim(),
      } });
      setSaved(updated); setAssumptions(updated.configuration.assumptions.join("\n")); setEvidence("");
      setFeedback({ text: "Estimator policy published." });
    } catch (error) {
      setFeedback({ failed: true, conflict: error.status === 409, text: error.message });
    } finally { setBusy(false); }
  }
  return <section className="admin-card admin-policy" aria-labelledby="estimator-policy">
    <div className="admin-card-heading"><h2 id="estimator-policy">Estimator policy</h2><span className="admin-status">Revision {saved.revision}</span></div>
    <p className="admin-field-help">Adjust the range around calculated totals and the notes shown on new estimates.</p>
    {feedback && <div className={"admin-notice" + (feedback.failed ? " admin-error" : "")}>
      <p role={feedback.failed ? "alert" : "status"}>{feedback.text}</p>
      {feedback.conflict && <button className="admin-button admin-secondary" type="button" onClick={reload}>Discard edits and reload</button>}
    </div>}
    <form className="admin-form" onSubmit={publish} aria-busy={busy}>
      <div className="admin-inline-form">
        <label>Lower range factor<input inputMode="decimal" pattern="[0-9](\.[0-9]{1,6})?" value={lower} required
          onChange={event => setLower(event.target.value)} /></label>
        <label>Upper range factor<input inputMode="decimal" pattern="[0-9](\.[0-9]{1,6})?" value={upper} required
          onChange={event => setUpper(event.target.value)} /></label>
      </div>
      <p className="admin-field-help">For example, 0.9 and 1.1 give a range 10% below and above the calculated total.</p>
      <label>Estimate assumptions, one per line<textarea rows={4} value={assumptions} maxLength={3612} onChange={event => setAssumptions(event.target.value)} /></label>
      <label>Reason for this change<textarea rows={2} value={evidence} required maxLength={2000} onChange={event => setEvidence(event.target.value)} /></label>
      <button className="admin-button" type="submit" disabled={!changed || !evidence.trim() || busy || feedback?.conflict}>{busy ? "Publishing…" : "Publish policy"}</button>
    </form>
  </section>;
}

export function AdminEstimatorPolicy() {
  const resource = useAdminData("estimator/configuration");
  return resource.data ? <PolicyForm initial={resource.data} reload={resource.reload} /> :
    <section className="admin-card"><h2>Estimator policy</h2><LoadState resource={resource} label="estimator policy" /></section>;
}

function PublicContactForm({ initial }) {
  const [saved, setSaved] = useState(initial);
  const [fields, setFields] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const changed = fields.whatsappNumber !== saved.whatsappNumber || fields.consultationUrl !== saved.consultationUrl;

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const result = await adminRequest("estimator/contact", { method: "PUT", body: fields });
      setSaved(result);
      setFields(result);
      setFeedback({ text: "Contact links saved. Refresh the calculator to see the update." });
    } catch (error) {
      setFeedback({ failed: true, text: error.message });
    } finally {
      setBusy(false);
    }
  }

  return <form className="admin-form" onSubmit={save} aria-busy={busy}>
    <div className="admin-inline-form">
      <label>Business WhatsApp number
        <input type="tel" maxLength={32} value={fields.whatsappNumber} autoComplete="off" disabled={busy}
          onChange={event => setFields(previous => ({ ...previous, whatsappNumber: event.target.value }))} />
        <small className="admin-field-help">Include + and the country code. Customers will message this number.</small>
      </label>
      <label>Consultation booking URL
        <input type="url" maxLength={2048} value={fields.consultationUrl} autoComplete="off" disabled={busy}
          onChange={event => setFields(previous => ({ ...previous, consultationUrl: event.target.value }))} />
        <small className="admin-field-help">Use the public HTTPS link where customers can book.</small>
      </label>
    </div>
    {feedback && <p className={"admin-notice" + (feedback.failed ? " admin-error" : "")} role={feedback.failed ? "alert" : "status"}>{feedback.text}</p>}
    <div className="admin-actions"><button type="submit" className="admin-button" disabled={busy || !changed}>{busy ? "Saving…" : "Save contact links"}</button></div>
  </form>;
}

export function AdminPublicContact() {
  const resource = useAdminData("estimator/contact");
  return <section className="admin-card admin-policy" aria-labelledby="public-contact-heading">
    <h2 id="public-contact-heading">Website contact links</h2>
    <p className="admin-field-help">Manage the WhatsApp and consultation buttons below How It Works. Save an empty field to disable its button.</p>
    {resource.data ? <PublicContactForm initial={resource.data} /> : <LoadState resource={resource} label="contact links" />}
  </section>;
}
