"use client";

import { useEffect, useState } from "react";
import { adminRequest } from "@/lib/admin-client";
import { formatEstimateAmount, roomItemsForScope } from "@/lib/estimator-workflow";
import Link from "next/link";
import { propertyPublicationKey } from "./admin-estimator-model";
import { RoomItemChoices } from "./room-item-choices";

const path = "estimator/fixed-prices";
const keyFor = (propertyTypeId, packageId, locationId) => [propertyTypeId, packageId, locationId].join("/");
const format = value => formatEstimateAmount(value, "INR");
const amount = /^\d{1,10}(?:\.\d{1,2})?$/;

function OptionSelect({ label, options, value, onChange }) {
  return <label>{label}<select value={value} onChange={event => onChange(event.target.value)}>
    {options.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
  </select></label>;
}

function QuotePreview({ property, selection }) {
  const [scopeId, setScope] = useState(property.scopes[0].id);
  const [rooms, setRooms] = useState([]);
  const [items, setItems] = useState([]);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const scope = property.scopes.find(option => option.id === scopeId);
  const options = property.lines[selection.packageId].filter(line => line.maxQuantity);
  const availableItems = roomItemsForScope(options, scope, rooms);
  const selectedItems = items.filter(item => availableItems.some(option => option.id === item.id));
  async function preview(event) {
    event.preventDefault();
    setBusy(true);
    setResult(null);
    try {
      const quote = await adminRequest(path + "/preview", { method: "POST", body: { ...selection, scopeId,
        ...(scope.specific && { roomIds: rooms }), ...(options.length > 0 && { items: selectedItems }) } });
      setResult(quote);
    } catch (error) { setResult({ error: error.message }); }
    finally { setBusy(false); }
  }
  return <section className="admin-card">
    <div className="admin-card-heading"><h2>Preview saved prices</h2></div>
    <form className="admin-form" onSubmit={preview}>
      <fieldset disabled={busy} className="admin-form">
        <OptionSelect label="Project scope" options={property.scopes} value={scopeId} onChange={value => {
          setScope(value); setRooms([]); setItems([]); setResult(null);
        }} />
        {scope.specific && <fieldset className="admin-fieldset"><legend>Room selection</legend>
          <div className="admin-check-grid">{property.rooms.filter(room => room.id !== "whole-property").map(room =>
            <label key={room.id} className="admin-consent"><input type="checkbox" checked={rooms.includes(room.id)}
              onChange={event => { setRooms(event.target.checked ? [...rooms, room.id] : rooms.filter(id => id !== room.id)); setResult(null); }}
            />{room.name}</label>)}</div>
        </fieldset>}
        {availableItems.length > 0 && <RoomItemChoices rooms={property.rooms} items={availableItems} selected={selectedItems}
          onChange={value => { setItems(value); setResult(null); }} />}
        <button type="submit" className="admin-button admin-secondary"
          disabled={(scope.specific && !rooms.length) || (options.length > 0 && !selectedItems.length)}>
          {busy ? "Loading…" : "Preview quotation"}
        </button>
      </fieldset>
      {result && <div className="admin-notice" role={result.error ? "alert" : "status"}>
        {result.error ?? (result.total == null ? `This selection still needs ${result.missing.length} item price(s).` : <>
          <strong>Quotation total {format(result.total)}</strong>
          <ul>{result.rooms.map(room => <li key={room.id}>{room.name} · {format(room.subtotal)}</li>)}</ul>
        </>)}
      </div>}
    </form>
  </section>;
}

function ActivatePrices({ revision, update }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function activate(event) {
    event.preventDefault();
    const evidence = new FormData(event.currentTarget).get("evidence");
    setBusy(true);
    setError("");
    try {
      await adminRequest(path + "/activate", { method: "PUT", body: { expectedRevision: revision, evidence, confirmed: true } });
      await update("Fixed prices are active for new quotations.");
    } catch (error) { setError(error.message); }
    finally { setBusy(false); }
  }
  return <details className="admin-card">
    <summary>Activate fixed prices</summary>
    <form className="admin-form" onSubmit={activate}>
      <p>Customers can get a quotation when all items included in their selection have a published price.</p>
      <label>Activation note<textarea name="evidence" required maxLength={2000} rows={2} /></label>
      <label className="admin-consent"><input type="checkbox" required />I approve these prices for new customer quotations.</label>
      {error && <p className="admin-notice admin-error" role="alert">{error}</p>}
      <button className="admin-button" disabled={busy}>{busy ? "Activating…" : "Activate fixed prices"}</button>
    </form>
  </details>;
}

function RoomPrices({ property, selection, book, update, dirty, setDirty }) {
  const saved = book.prices[keyFor(selection.propertyTypeId, selection.packageId, selection.locationId)] ?? {};
  const [edits, setEdits] = useState({});
  const prices = { ...saved, ...edits };
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const lines = property.lines[selection.packageId];
  async function publish(event) {
    event.preventDefault();
    const evidence = new FormData(event.currentTarget).get("evidence");
    const values = Object.fromEntries(lines.map(line => [line.id, (prices[line.id] ?? "").trim().replaceAll(",", "")])
      .filter(([, value]) => value.length));
    if (Object.values(values).some(value => !amount.test(value))) {
      setProblem("Enter valid INR amounts with up to two decimal places.");
      return;
    }
    setBusy(true);
    setProblem("");
    try {
      await adminRequest(path, { method: "PUT", body: { ...selection, expectedRevision: book.revision, prices: values, evidence } });
      await update(book.active ? "Prices published for new quotations." : "Prices saved. Preview them before activating.");
    } catch (error) { setProblem(error.message); }
    finally { setBusy(false); }
  }
  const count = lines.filter(line => (prices[line.id] ?? "").trim()).length;
  return <form className="admin-form" onSubmit={publish}>
    <p className="admin-field-help">{count} of {lines.length} items priced. Leave an item blank until its price is approved. Enter 0 only for an item included at no extra charge.</p>
    <fieldset disabled={busy} className="admin-form">
      {property.rooms.map(room => {
        const items = lines.filter(line => line.roomId === room.id);
        if (!items.length) return null;
        return <fieldset className="admin-fieldset" key={room.id}>
          <legend>{room.name}</legend>
          <div className="admin-settings-grid">{items.map(line => <label key={line.id}>
            {line.name} <small>{line.maxQuantity ? "(₹ per unit)" : "(₹)"}</small>
            <input inputMode="decimal" maxLength={18} value={prices[line.id] ?? ""} placeholder="Unpriced"
              onChange={event => { setEdits(previous => ({ ...previous, [line.id]: event.target.value })); setDirty(true); }} />
          </label>)}</div>
        </fieldset>;
      })}
      <label>Price approval note<textarea name="evidence" maxLength={2000} rows={2} required /></label>
      {problem && <p className="admin-notice admin-error" role="alert">{problem}</p>}
      <div className="admin-actions">
        <button className="admin-button" disabled={!dirty || busy}>{busy ? "Saving…" : book.active ? "Publish prices" : "Save fixed prices"}</button>
        {dirty && <button type="button" className="admin-button admin-secondary" onClick={() => {
          setEdits({}); setDirty(false); setProblem("");
        }}>Discard edits</button>}
      </div>
    </fieldset>
  </form>;
}

export function AdminFixedPrices() {
  const [book, setBook] = useState(null);
  const [propertyId, setProperty] = useState("");
  const [packageId, setPackage] = useState("");
  const [locationId, setLocation] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    let pending;
    function refresh() {
      pending?.abort();
      const controller = new AbortController();
      pending = controller;
      adminRequest(path, { signal: controller.signal }).then(data => {
        if (controller.signal.aborted) return;
        const requested = new URLSearchParams(window.location.search).get("property");
        if (data.properties.some(property => property.id === requested)) setProperty(previous => previous || requested);
        setBook(previous => {
          if (previous && (data.revision < previous.revision || (dirty && data.revision !== previous.revision))) return previous;
          return data;
        });
      }).catch(error => {
        if (!controller.signal.aborted) setError(error.message);
      });
    }
    function propertyPublished(event) {
      if (event.key === propertyPublicationKey) refresh();
    }
    refresh();
    window.addEventListener("storage", propertyPublished);
    window.addEventListener("focus", refresh);
    return () => {
      pending?.abort();
      window.removeEventListener("storage", propertyPublished);
      window.removeEventListener("focus", refresh);
    };
  }, [attempt, dirty]);

  async function update(message) {
    setBook(await adminRequest(path));
    setNotice(message);
    setDirty(false);
  }

  if (!book) return <section className="admin-card">
    <p role={error ? "alert" : "status"}>{error || "Loading quotation prices…"}</p>
    {error && <button type="button" className="admin-button admin-secondary" onClick={() => {
      setError(""); setAttempt(value => value + 1);
    }}>Retry</button>}
  </section>;
  const property = book.properties.find(option => option.id === propertyId) ?? book.properties[0];
  const selection = { propertyTypeId: property.id, packageId: packageId || book.packages[0].id,
    locationId: locationId || book.locations[0].id };
  const key = keyFor(selection.propertyTypeId, selection.packageId, selection.locationId) + "/" + book.revision;
  const change = set => value => { set(value); setNotice(""); };
  return <div className="admin-form">
    {notice && <p className="admin-notice" role="status">{notice}</p>}
    <section className="admin-card admin-form">
      <div className="admin-card-heading"><h2>Room and service prices</h2>
        <span className="admin-status">{book.active ? "Fixed prices active" : "Fixed prices staged"}</span>
      </div>
      <fieldset className="admin-settings-grid" disabled={dirty}>
        <OptionSelect label="Property type" options={book.properties} value={property.id} onChange={change(setProperty)} />
        <OptionSelect label="Finish package" options={book.packages} value={selection.packageId} onChange={change(setPackage)} />
        <OptionSelect label="Location" options={book.locations} value={selection.locationId} onChange={change(setLocation)} />
      </fieldset>
      {dirty && <p className="admin-field-help">Save or discard your edits before changing property, package or location.</p>}
      <p className="admin-field-help">Add and publish room items in <Link href="/admin/property-types">Property types</Link>. Set their prices here.</p>
      <RoomPrices key={key} property={property} selection={selection} book={book} update={update} dirty={dirty} setDirty={setDirty} />
    </section>
    <QuotePreview key={key} property={property} selection={selection} />
    {!book.active && !dirty && <ActivatePrices revision={book.revision} update={update} />}
  </div>;
}
