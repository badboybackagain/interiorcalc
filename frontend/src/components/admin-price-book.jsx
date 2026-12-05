"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { adminRequest } from "@/lib/admin-client";
import { formatEstimateAmount } from "@/lib/estimator-workflow";

const path = "estimator/price-book";
const unitLabels = { ft2: "sq ft", m2: "sq m", mm2: "sq mm", ft: "ft", rft: "running ft", rm: "running m",
  each: "item", package: "package" };
const quantity = value => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 3 }).format(value);
const sellingAmount = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 6 });
const linePrice = rate => rate ? `${sellingAmount.format(rate.amount)} / ${unitLabels[rate.unit] ?? rate.unit}` : "Unpriced";
const measurementWords = { width: "Width", height: "Height", length: "Length", area: "Area", quantity: "Quantity", x: "Horizontal position", y: "Vertical position" };
const lengthUnits = ["mm", "cm", "m", "in", "ft", "rft", "rm"];

function DimensionInput({ field, value, update }) {
  return <label>{measurementWords[field]}<span className="admin-measurement-input">
    <input inputMode="decimal" type="number" min="0" step="any" value={value.value} required
      onChange={event => update({ ...value, value: event.target.value })} />
    <select aria-label={measurementWords[field] + " unit"} value={value.unit} onChange={event => update({ ...value, unit: event.target.value })}>
      {(field === "area" ? ["mm2", "m2", "ft2"] : lengthUnits).map(unit => <option key={unit} value={unit}>{unitLabels[unit] ?? unit}</option>)}
    </select>
  </span></label>;
}

function MeasurementInputs({ value, update }) {
  const openings = value.openings;
  return <div className="admin-form">
    <div className="admin-settings-grid">{Object.entries(value).filter(([key]) => key !== "openings").map(([key, input]) =>
      key === "quantity" ? <label key={key}>Quantity<input type="number" min="0" step="any" value={input} required
        onChange={event => update({ ...value, quantity: event.target.value })} /></label>
        : <DimensionInput key={key} field={key} value={input} update={next => update({ ...value, [key]: next })} />)}</div>
    {openings && <>
      {openings.map((opening, index) => <fieldset key={index} className="admin-fieldset">
        <legend>Opening {index + 1}</legend>
        <div className="admin-settings-grid">{Object.entries(opening).map(([field, dimension]) =>
          <DimensionInput key={field} field={field} value={dimension} update={next => update({ ...value,
            openings: openings.map((entry, position) => position === index ? { ...entry, [field]: next } : entry) })} />)}</div>
        <button className="admin-button admin-secondary" type="button"
          onClick={() => update({ ...value, openings: openings.filter((_, position) => position !== index) })}>Remove opening</button>
      </fieldset>)}
      <button className="admin-button admin-secondary" type="button" disabled={openings.length >= 40}
        onClick={() => update({ ...value, openings: [...openings, { width: { value: "", unit: "ft" }, height: { value: "", unit: "ft" } }] })}>Add opening</button>
    </>}
  </div>;
}

function PriceForm({ book, selection, row, close, saved, save }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setProblem("");
    try {
      await save(path, "POST", {
        expectedRevision: book.revision, propertyTypeId: selection.propertyTypeId, packageId: selection.packageId,
        serviceKey: row.line.serviceKey, amount: form.get("amount").trim().replaceAll(",", ""),
        unit: form.get("unit"), effectiveFrom: form.get("effectiveFrom"), evidence: form.get("evidence").trim(),
      });
      saved();
    } catch (error) { setProblem(error.message); }
    finally { setBusy(false); }
  }
  const previous = row.scheduledRate ?? row.rate;
  const date = row.dedicated && previous?.effectiveFrom >= book.today
    ? new Date(Date.parse(previous.effectiveFrom) + 86400000).toISOString().slice(0, 10) : book.today;
  return <form className="admin-form admin-publish" onSubmit={submit}>
    <h3>{row.line.name} · {book.packages.find(tier => tier.id === selection.packageId).name}</h3>
    <p className="admin-field-help">This base rate applies to the service wherever this package includes it. The selected location adjusts the calculated total.</p>
    <div className="admin-settings-grid">
      <label>Selling price per unit (₹)<input name="amount" inputMode="decimal" required defaultValue={previous?.amount ?? ""}
        maxLength={24} placeholder="Enter your approved rate" /></label>
      <label>Rate unit<select name="unit" defaultValue={previous?.unit ?? ({ m2: "ft2", m: "rft" }[row.line.unit] ?? row.line.unit)} required>
        {row.units.map(unit => <option key={unit} value={unit}>{unitLabels[unit] ?? unit}</option>)}
      </select></label>
      <label>Effective from<input type="date" name="effectiveFrom" min={date} defaultValue={date} readOnly={!row.dedicated} required /></label>
    </div>
    <label>Approval note<textarea name="evidence" maxLength={2000} rows={2} required /></label>
    <label className="admin-consent"><input type="checkbox" required />I approve this selling price and unit.</label>
    {problem && <p className="admin-notice admin-error" role="alert">{problem}</p>}
    <div className="admin-actions">
      <button className="admin-button" disabled={busy} type="submit">{busy ? "Publishing…" : "Publish selling rate"}</button>
      <button className="admin-button admin-secondary" type="button" onClick={close} disabled={busy}>Cancel</button>
    </div>
  </form>;
}

function MeasurementForm({ book, property, save, saved }) {
  const required = property.lines.filter(line => line.requiresMeasurementReview);
  const [measurements, setMeasurements] = useState(() => Object.fromEntries(required.map(line => [line.id, line.inputs])));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setProblem("");
    try {
      await save(path + "/measurements", "PUT", {
        expectedRevision: book.revision, propertyTypeId: property.id, measurements, evidence: form.get("evidence"),
      });
      saved();
    } catch (error) { setProblem(error.message); }
    finally { setBusy(false); }
  }
  if (!required.length) return <p className="admin-field-help">This property has no inherited measurements that need a separate review.</p>;
  return <form className="admin-form" onSubmit={submit}>
    <p className="admin-field-help">Review the standard quantities for {property.name}. Replace development values with approved measurements before saving.</p>
    {required.map(line => <fieldset key={line.id} className="admin-fieldset">
      <legend>{property.rooms.find(room => room.id === line.roomId)?.name} · {line.name}</legend>
      {!line.measurementReviewed && <p className="admin-field-help">Review required</p>}
      <MeasurementInputs value={measurements[line.id]} update={value => setMeasurements(previous => ({ ...previous, [line.id]: value }))} />
    </fieldset>)}
    <label>Measurement approval note<textarea name="evidence" maxLength={2000} rows={2} required /></label>
    <label className="admin-consent"><input type="checkbox" required />I approve these measurements for future estimates.</label>
    {problem && <p className="admin-notice admin-error" role="alert">{problem}</p>}
    <button className="admin-button" type="submit" disabled={busy}>{busy ? "Saving…" : "Save reviewed measurements"}</button>
  </form>;
}

function Activation({ book, save, saved }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  if (book.origin === "CLIENT") return <p role="status">Approved client pricing is active.</p>;
  const missing = book.properties.filter(property => property.lines.some(line => line.requiresMeasurementReview && !line.measurementReviewed));
  const hasRates = book.rates.some(row => row.rate);
  async function activate(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setProblem("");
    try {
      await save(path + "/activate", "PUT", { expectedRevision: book.revision, reviewed: true,
        assumptions: form.get("assumptions"), evidence: form.get("evidence") });
      saved();
    } catch (error) { setProblem(error.message); }
    finally { setBusy(false); }
  }
  return <form className="admin-form" onSubmit={activate}>
    {!hasRates && <p role="status">Publish at least one effective client rate.</p>}
    {missing.length > 0 && <p role="status">Measurements still need review for {missing.map(item => item.name).join(", ")}.</p>}
    <p className="admin-field-help">Activation applies to future estimates. Combinations with missing rates or unsupported work stay unavailable.</p>
    <label>Customer-facing estimate assumptions<textarea name="assumptions" maxLength={300} rows={3} required /></label>
    <label>Approval note<textarea name="evidence" maxLength={2000} rows={2} required /></label>
    <label className="admin-consent"><input type="checkbox" required />I reviewed the properties, inclusions, locations and standard measurements.</label>
    {problem && <p className="admin-notice admin-error" role="alert">{problem}</p>}
    <button className="admin-button" type="submit" disabled={busy || !hasRates || missing.length > 0}>{busy ? "Activating…" : "Activate approved pricing"}</button>
  </form>;
}

export function AdminPriceBook() {
  const [book, setBook] = useState(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [loadError, setLoadError] = useState("");
  const [propertyId, setProperty] = useState("");
  const [scopeId, setScope] = useState("");
  const [packageId, setPackage] = useState("");
  const [locationId, setLocation] = useState("");
  const [rooms, setRooms] = useState([]);
  const [editing, setEditing] = useState(null);
  const [preview, setPreview] = useState(null);
  const [previewing, setPreviewing] = useState(false);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    adminRequest(path, { signal: controller.signal }).then(setBook).catch(error => {
      if (!controller.signal.aborted) setLoadError(error.message);
    });
    return () => controller.abort();
  }, [loadAttempt]);
  async function save(action, method, body) {
    await adminRequest(action, { method, body });
    setBook(await adminRequest(path));
    setPreview(null);
  }
  function saved(message) {
    setEditing(null);
    setNotice(message);
  }
  if (!book) return <section className="admin-card">
    <p role={loadError ? "alert" : "status"}>{loadError || "Loading quotation pricing…"}</p>
    {loadError && <button className="admin-button admin-secondary" onClick={() => { setLoadError(""); setLoadAttempt(value => value + 1); }}>Retry</button>}
  </section>;
  const property = book.properties.find(item => item.id === propertyId) ?? book.properties[0];
  const scope = property.scopes.find(item => item.id === scopeId) ?? property.scopes[0];
  const tier = book.packages.find(item => item.id === packageId) ?? book.packages[0];
  const location = book.locations.find(item => item.id === locationId) ?? book.locations[0];
  const selection = { propertyTypeId: property.id, scopeId: scope.id, packageId: tier.id, locationId: location.id,
    ...(scope.pick === "specific" && { roomIds: rooms }) };
  const selectionKey = JSON.stringify(selection);
  const previewResult = preview?.key === selectionKey ? preview : null;
  const rates = new Map(book.rates.filter(rate => rate.packageId === tier.id).map(rate => [rate.serviceKey, rate]));
  const lines = property.lines.filter(line => line.scopeIds.includes(scope.id) && line.packageIds.includes(tier.id) &&
    (scope.pick !== "specific" || rooms.includes(line.roomId)));
  const roomNames = new Map(property.rooms.map(room => [room.id, room.name]));
  const gaps = property.rooms.filter(room => room.coverageGap &&
    (scope.pick === "all" || lines.some(line => line.roomId === room.id)));
  function change(set, value) {
    set(value);
    setEditing(null);
    setPreview(null);
    setNotice("");
  }
  async function previewEstimate(useClientRates = false) {
    const action = useClientRates ? path + "/preview" : "estimator/preview";
    setPreviewing(true);
    try { setPreview({ ...await adminRequest(action, { method: "POST", body: selection }), key: selectionKey }); }
    catch (error) { setPreview({ error: error.message, key: selectionKey }); }
    finally { setPreviewing(false); }
  }
  return <div className="admin-form">
    {notice && <p className="admin-notice" role="status">{notice}</p>}
    <section className="admin-card admin-form">
      <div className="admin-card-heading"><h2>Service selling rates</h2>
        <span className="admin-status">{book.origin === "CLIENT" ? "Client pricing active" : "Development pricing active"}</span></div>
      <div className="admin-settings-grid">
        <label>Property type<select value={property.id} onChange={event => { change(setProperty, event.target.value); setScope(""); setRooms([]); }}>
          {book.properties.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
        <label>Project scope<select value={scope.id} onChange={event => { change(setScope, event.target.value); setRooms([]); }}>
          {property.scopes.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
        <label>Finish package<select value={tier.id} onChange={event => change(setPackage, event.target.value)}>
          {book.packages.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
        <label>Location<select value={location.id} onChange={event => change(setLocation, event.target.value)}>
          {book.locations.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
      </div>
      <p className="admin-field-help">{location.name} uses a {location.multiplier}× location adjustment. <Link href="/admin/locations">Manage location adjustments</Link>.</p>
      {scope.pick === "specific" && <fieldset className="admin-fieldset"><legend>Rooms or areas</legend>
        <div className="admin-check-grid">{property.rooms.filter(room => room.id !== "whole-property").map(room => <label key={room.id} className="admin-consent">
          <input type="checkbox" checked={rooms.includes(room.id)} onChange={event => change(setRooms,
            event.target.checked ? [...rooms, room.id] : rooms.filter(id => room.id !== id))} />{room.name}
        </label>)}</div>
      </fieldset>}
      {gaps.map(room => <p key={room.id} className="admin-notice">{room.name} · {room.coverageGap}</p>)}
      {!!lines.length && <div className="admin-table-wrap"><table className="admin-table">
        <thead><tr><th scope="col">Room and service</th><th scope="col">Measured quantity</th><th scope="col">Client rate</th><th scope="col">Action</th></tr></thead>
        <tbody>{lines.map(line => {
          const row = rates.get(line.serviceKey);
          const hasPrice = Boolean(row.rate || row.scheduledRate);
          return <tr key={line.id}><td>{line.name}<small className="admin-cell-note">{roomNames.get(line.roomId)}</small></td>
            <td>{quantity(line.quantity)} {unitLabels[line.unit] ?? line.unit}</td>
            <td>{linePrice(row.rate)}{row.rate && <small className="admin-cell-note">Effective from {row.rate.effectiveFrom}</small>}
              {row.scheduledRate && <small className="admin-cell-note">Scheduled {linePrice(row.scheduledRate)} from {row.scheduledRate.effectiveFrom}</small>}</td>
            <td><button className="admin-button admin-secondary" type="button"
              aria-label={(hasPrice ? "Edit price for " : "Add price for ") + line.name}
              onClick={() => setEditing({ ...row, line })}>{hasPrice ? "Edit price" : "Add price"}</button></td></tr>;
        })}</tbody>
      </table></div>}
      {!lines.length && <p>Choose at least one room or area to see the included services.</p>}
      {editing && <PriceForm key={tier.id + "/" + editing.line.serviceKey} book={book} selection={selection} row={editing}
        close={() => setEditing(null)} save={save} saved={() => saved(book.origin === "CLIENT" ? "Selling rate published." : "Client rate saved. Development pricing is still active.")} />}
      <div className="admin-actions">
        <button className="admin-button admin-secondary" type="button" onClick={() => previewEstimate()}
          disabled={previewing || !lines.length}>{previewing ? "Calculating…" : "Preview current calculator"}</button>
        {book.origin !== "CLIENT" && <button className="admin-button admin-secondary" type="button" onClick={() => previewEstimate(true)}
          disabled={previewing || !lines.length}>Preview approved client rates</button>}
      </div>
      {previewResult && <p className="admin-notice" role="status">{previewResult.error ?? (previewResult.status === "calculated"
        ? `${previewResult.demo ? "Development estimate" : "Client estimate"} · ${formatEstimateAmount(previewResult.minimum, "INR")} – ${formatEstimateAmount(previewResult.maximum, "INR")}`
        : "This selection remains unpriced because one or more required services or areas are unavailable.")}</p>}
    </section>
    <details className="admin-card">
      <summary>Review standard measurements for {property.name}</summary>
      <MeasurementForm key={property.id + "/" + book.revision} book={book} property={property} save={save}
        saved={() => saved("Approved measurements saved.")} />
    </details>
    <details className="admin-card"><summary>Activate approved pricing</summary>
      <Activation book={book} save={save} saved={() => saved("Approved client pricing is active for future estimates.")} />
    </details>
  </div>;
}
