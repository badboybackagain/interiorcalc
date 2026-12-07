"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { adminRequest } from "@/lib/admin-client";
import { estimatorPublication, propertyPublicationKey, replaceEstimatorItem } from "./admin-estimator-model";

const captions = { properties: "Property types", scopes: "Project scopes", packages: "Packages", locations: "Locations" };
const sectorName = { residential: "Residential", commercial: "Commercial" };
const selectionName = { all: "Include all rooms or areas", work: "Include specified work only", specific: "Customer selects rooms or areas" };
const layoutKeys = ["1-bhk", "2-bhk", "3-bhk", "4-bhk"];
const fixedLayouts = new Set(["1-bhk", "2-bhk", "3-bhk", "4-bhk-plus"]);
const includedServices = ["tv", "ceiling", "primary-wardrobe", "second-wardrobe", "third-wardrobe", "fourth-wardrobe", "cleaning", "kitchen", "painting", "electrical"];

function displayId(id) {
  return id.replaceAll("-", " ");
}

function TextArea({ label, value, onChange, rows = 3, maxLength = 300, required = false }) {
  return <label>{label}<textarea rows={rows} value={value} maxLength={maxLength}
    onChange={event => onChange(event.target.value)} required={required} /></label>;
}

function LineList({ label, value, onChange, maxLength = 3612 }) {
  return <TextArea label={label} value={(value ?? []).join("\n")} rows={4} maxLength={maxLength}
    onChange={text => onChange(text.split("\n"))} />;
}

function InclusionFields({ title, entryName, items = [], onChange }) {
  return <fieldset className="admin-fieldset">
    <legend>{title}</legend>
    <p className="admin-field-help">Customers see these details on the selection card after publishing.</p>
    {items.map((item, index) => <div className="admin-inclusion-row" key={index}>
      <label>{entryName} {index + 1}<input value={item} maxLength={300}
        onChange={event => onChange(items.map((value, position) => position === index ? event.target.value : value))} /></label>
      <button type="button" className="admin-button admin-secondary" aria-label={`Remove ${entryName.toLowerCase()} ${index + 1}`}
        onClick={() => onChange(items.filter((_, position) => position !== index))}>Remove</button>
    </div>)}
    <button type="button" className="admin-button admin-secondary" disabled={items.length >= 12}
      onClick={() => onChange([...items, ""])}>Add {entryName.toLowerCase()}</button>
  </fieldset>;
}

function PropertyRoomOptions({ rooms = [], suggestions, residential, onChange }) {
  const matches = (entry, suggestion) => entry.id === suggestion.id || entry.name.trim().toLowerCase() === suggestion.name.toLowerCase();
  return <fieldset className="admin-fieldset">
    <legend>Customer rooms and items</legend>
    <p className="admin-field-help">Choose the rooms and items customers can select for this property. Publish your choices, then set a unit price for each item.</p>
    <div className="admin-check-grid" role="group" aria-label="Suggested rooms">
      {suggestions.map(suggestion => {
        const added = rooms.some(room => matches(room, suggestion));
        return <button key={suggestion.id} type="button" className="admin-button admin-secondary"
          disabled={added || rooms.length >= 24}
          onClick={() => onChange([...rooms, { ...suggestion, items: [] }])}>{added ? `${suggestion.name} added` : `Add ${suggestion.name}`}</button>;
      })}
    </div>
    {!rooms.length && <>
      <p className="admin-field-help">The default pricing layout applies until you publish a custom room list.</p>
      <div className="admin-actions"><button type="button" className="admin-button admin-secondary"
        onClick={() => onChange(suggestions)}>Load all starter rooms and items</button></div>
    </>}
    {rooms.map((room, roomIndex) => {
      const updateRoom = patch => onChange(rooms.map(entry => entry.id === room.id ? { ...entry, ...patch } : entry));
      const suggestedItems = suggestions.find(suggestion => suggestion.id === room.id)?.items ?? [];
      return <section className="admin-card admin-compact-card admin-room-options" key={room.id}>
        <div className="admin-inclusion-row">
          <label>Room {roomIndex + 1} name<input value={room.name} required maxLength={300} placeholder="Hall"
            onChange={event => updateRoom({ name: event.target.value })} /></label>
          <button type="button" className="admin-button admin-secondary"
            onClick={() => onChange(rooms.filter(entry => entry.id !== room.id))}>Remove room</button>
        </div>
        {suggestedItems.length > 0 && <div className="admin-check-grid" role="group" aria-label={`Suggested items for ${room.name}`}>
          {suggestedItems.map(suggestion => {
            const added = room.items.some(item => matches(item, suggestion));
            return <button key={suggestion.id} type="button" className="admin-button admin-secondary"
              disabled={added || room.items.length >= 12}
              onClick={() => updateRoom({ items: [...room.items, suggestion] })}>{added ? `${suggestion.name} added` : `Add ${suggestion.name}`}</button>;
          })}
        </div>}
        {room.items.map((item, index) => {
          const updateItem = patch => updateRoom({ items: room.items.map(entry => entry.id === item.id ? { ...entry, ...patch } : entry) });
          return <div className="admin-room-option" key={item.id}>
            <div className="admin-settings-grid">
              <label>Item {index + 1} name<input value={item.name} required maxLength={300} placeholder="TV unit"
                onChange={event => updateItem({ name: event.target.value })} /></label>
              <label>Maximum quantity<input type="number" min={1} max={24} step={1} required value={item.maxQuantity}
                onChange={event => updateItem({ maxQuantity: event.target.value === "" ? "" : Number(event.target.value) })} /></label>
            </div>
            <div className="admin-actions">
              {residential && <label className="admin-consent"><input type="checkbox" checked={Boolean(item.kitchenWardrobes)}
                onChange={event => updateItem({ kitchenWardrobes: event.target.checked })} />Available in Kitchen + wardrobes</label>}
              <button type="button" className="admin-button admin-secondary"
                onClick={() => updateRoom({ items: room.items.filter(entry => entry.id !== item.id) })}>Remove item</button>
            </div>
          </div>;
        })}
        <button type="button" className="admin-button admin-secondary" disabled={room.items.length >= 12}
          onClick={() => updateRoom({ items: [...room.items, { id: crypto.randomUUID(), name: "", maxQuantity: 1 }] })}>Add custom item</button>
      </section>;
    })}
    <button type="button" className="admin-button admin-secondary" disabled={rooms.length >= 24}
      onClick={() => onChange([...rooms, { id: crypto.randomUUID(), name: "", items: [] }])}>Add custom room</button>
  </fieldset>;
}

function PropertyFields({ id, record, areas, savedAreas, suggestions, change }) {
  const taxMode = record.tax === null ? "exempt" : typeof record.tax === "string" ? "specified" : "default";
  const referenceAreas = new Set([...savedAreas, ...record.areas, ...suggestions.map(room => room.id.replace(/^suggested-/, ""))]);
  return <>
    <PropertyRoomOptions rooms={record.roomOptions} suggestions={suggestions} residential={record.sector === "residential"}
      onChange={roomOptions => change({ roomOptions })} />
    <div className="admin-actions"><Link className="admin-button admin-secondary"
      href={{ pathname: "/admin/quotation-pricing", query: { property: id } }}>Set item prices for {record.name}</Link></div>
    <p className="admin-field-help">Customers can select these items once fixed pricing is active. An item needs a price for the chosen package and location.</p>
    <details className="admin-fieldset">
      <summary>Reference estimate settings</summary>
      <div className="admin-form">
    <div className="admin-settings-grid">
      <label>Sector<input value={sectorName[record.sector]} readOnly /></label>
      {record.sector === "residential" && <label>Reference layout
        <select value={record.baseBhk ?? ""} disabled={fixedLayouts.has(id)} onChange={event => change({ baseBhk: event.target.value || undefined })}>
          {!record.baseBhk && <option value="">Custom areas</option>}
          {layoutKeys.map((layout, index) => <option key={layout} value={layout}>{index + 1} BHK</option>)}
        </select>
      </label>}
    </div>
    {[...referenceAreas].some(areaId => Object.hasOwn(areas, areaId)) && <fieldset className="admin-fieldset">
      <legend>{record.baseBhk ? "Additional areas" : "Included areas"}</legend>
      <p className="admin-field-help">{record.baseBhk ? "The reference layout already includes its standard rooms." : "Select the configured areas available for this property."}</p>
      <div className="admin-check-grid">
        {Object.entries(areas).filter(([areaId]) => referenceAreas.has(areaId) && (areaId !== "whole-property" || !record.baseBhk)).map(([areaId, area]) =>
          <label key={areaId} className="admin-consent">
            <input type="checkbox" checked={record.areas.includes(areaId)} onChange={event => {
              change({ areas: event.target.checked ? [...record.areas, areaId] : record.areas.filter(value => value !== areaId) });
            }} />{area.name}
          </label>
        )}
      </div>
    </fieldset>}
    <LineList label="Assumptions (one per line)" value={record.assumptions} onChange={assumptions => change({ assumptions })} />
    <div className="admin-settings-grid">
      <label>Tax policy
        <select value={taxMode} onChange={event => change({ tax: { default: undefined, exempt: null, specified: "0" }[event.target.value] })}>
          <option value="default">Inherit from reference layout</option>
          <option value="exempt">No tax</option>
          <option value="specified">Set tax fraction</option>
        </select>
      </label>
      {taxMode === "specified" && <label>Tax fraction
        <input value={record.tax} inputMode="decimal" maxLength={8} required onChange={event => change({ tax: event.target.value })} />
      </label>}
    </div>
    {taxMode === "specified" && <p className="admin-field-help">Enter a fraction from 0 to 1. For example, 0.18 applies 18%.</p>}
      </div>
    </details>
  </>;
}

function ScopeFields({ record, change }) {
  return <>
    <div className="admin-settings-grid">
      <label>Sector<input value={sectorName[record.sector]} readOnly /></label>
      <label>Selection rule<input value={selectionName[record.pick]} readOnly /></label>
    </div>
    <InclusionFields title="What’s included in this scope" entryName="Inclusion" items={record.inclusions}
      onChange={inclusions => change({ inclusions })} />
    {record.pick === "work" && <>
      <LineList label="Included work codes (one per line)" value={record.workCodes} maxLength={2904} onChange={workCodes => change({ workCodes })} />
      <p className="admin-field-help">Use catalogue work codes for kitchen and wardrobe work.</p>
    </>}
  </>;
}

function OfferOverride({ origin, value, update }) {
  const choice = value === undefined ? "default" : value === null ? "unavailable" : "specified";
  return <div className="admin-form">
    <label>{origin === "demo" ? "Development offer" : "Client offer"}
      <select value={choice} onChange={event => update({ default: undefined, unavailable: null, specified: "" }[event.target.value])}>
        <option value="default">Use service default</option>
        <option value="unavailable">Unavailable</option>
        <option value="specified">Use a specific offer</option>
      </select>
    </label>
    {choice === "specified" && <label>Offer ID
      <input required maxLength={120} value={value} onChange={event => update(event.target.value)} />
    </label>}
  </div>;
}

function PackageFields({ record, services, change }) {
  const [serviceId, setServiceId] = useState("");
  const serviceKeys = [...new Set([...includedServices, ...Object.keys(services)])];
  const available = serviceKeys.filter(key => !Object.hasOwn(record.offers, key));
  function updateOverride(key, origin, value) {
    const mapping = { ...record.offers[key], [origin]: value };
    if (value === undefined) delete mapping[origin];
    change({ offers: { ...record.offers, [key]: mapping } });
  }
  function removeOverride(key) {
    const next = { ...record.offers };
    delete next[key];
    change({ offers: next });
  }
  return <>
    <TextArea label="Description" value={record.description} onChange={description => change({ description })} required />
    <InclusionFields title="Package benefits" entryName="Benefit" items={record.inclusions} onChange={inclusions => change({ inclusions })} />
    <details className="admin-fieldset">
      <summary>Service offer overrides · Advanced</summary>
      <p className="admin-field-help">Use an override when a package needs a different catalogue offer for a service, such as acrylic wardrobe shutters for Luxury. Development offers apply to sample pricing and client offers apply to live catalogue pricing. The server validates each offer ID.</p>
      {Object.entries(record.offers).map(([key, binding]) => <section key={key} className="admin-card admin-compact-card" aria-label={displayId(key)}>
        <div className="admin-card-heading">
          <h3>{services[key]?.name ?? displayId(key)}</h3>
          <button type="button" className="admin-button admin-secondary" onClick={() => removeOverride(key)}>Remove override</button>
        </div>
        <div className="admin-settings-grid">
          {["demo", "client"].map(origin => <OfferOverride key={origin} origin={origin} value={binding[origin]} update={value => updateOverride(key, origin, value)} />)}
        </div>
      </section>)}
      {available.length > 0 && <div className="admin-settings-grid">
        <label>Service
          <select value={serviceId} onChange={event => setServiceId(event.target.value)}>
            <option value="">Choose service</option>
            {available.map(key => <option value={key} key={key}>{services[key]?.name ?? displayId(key)}</option>)}
          </select>
        </label>
        <div className="admin-actions">
          <button className="admin-button admin-secondary" type="button" disabled={!available.includes(serviceId)} onClick={() => {
            change({ offers: { ...record.offers, [serviceId]: {} } });
            setServiceId("");
          }}>Add override</button>
        </div>
      </div>}
    </details>
  </>;
}

function LocationFields({ record, change }) {
  return <>
    <TextArea label="Description" value={record.description} onChange={description => change({ description })} required />
    <label>Price multiplier
      <input inputMode="decimal" maxLength={8} required value={record.multiplier} onChange={event => change({ multiplier: event.target.value })} />
    </label>
    <p className="admin-field-help">Enter 0.25 to 3.00. A factor of 1.08 increases the base estimate by 8%.</p>
  </>;
}

function redirectForSession(error) {
  if (error.status !== 401) return false;
  window.location.replace("/admin/login?next=" + encodeURIComponent(window.location.pathname));
  return true;
}

export function AdminEstimatorConfig({ section }) {
  const [saved, setSaved] = useState(null);
  const [draft, setDraft] = useState(null);
  const [selected, setSelected] = useState("");
  const [evidence, setEvidence] = useState("");
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [publishing, setPublishing] = useState(false);
  const [notice, setNotice] = useState(null);
  const items = draft?.[section];
  const active = items && Object.hasOwn(items, selected) ? selected : Object.keys(items ?? {})[0];
  const changed = items && Object.keys(items).filter(id => JSON.stringify(items[id]) !== JSON.stringify(saved.configuration[section][id]));

  useEffect(() => {
    const abort = new AbortController();
    adminRequest("estimator/configuration", { signal: abort.signal }).then(data => {
      setSaved(data);
      setDraft(data.configuration);
      setEvidence("");
      setLoading(false);
    }).catch(error => {
      if (abort.signal.aborted || redirectForSession(error)) return;
      setNotice({ text: error.message, failed: true });
      setLoading(false);
    });
    return () => abort.abort();
  }, [attempt]);

  function reload() {
    setNotice(null);
    setLoading(true);
    setAttempt(value => value + 1);
  }

  async function publish(event) {
    event.preventDefault();
    if (!changed?.length || publishing) return;
    setNotice(null);
    setPublishing(true);
    try {
      const data = await adminRequest("estimator/configuration", {
        method: "PUT", body: estimatorPublication(saved, draft, section, evidence),
      });
      setSaved(data);
      setDraft(data.configuration);
      setEvidence("");
      setNotice({ text: "Published revision " + data.revision + "." });
      if (section === "properties") {
        try {
          window.localStorage.setItem(propertyPublicationKey, String(data.revision));
        } catch {
          // Quotation pricing also reloads when opened or focused.
        }
      }
    } catch (error) {
      if (redirectForSession(error)) return;
      setNotice(error.status === 409
        ? { text: "A newer configuration revision is available. Your edits are still here. Review them before reloading the latest revision.", failed: true, conflict: true }
        : { text: error.message, failed: true });
    } finally { setPublishing(false); }
  }

  if (loading || !active) return <section className="admin-card" aria-label={captions[section]}>
    {loading ? <p role="status">Loading estimator settings…</p> : <>
      <p role="alert">{notice?.text ?? "No records were returned."}</p>
      <button type="button" className="admin-button admin-secondary" onClick={reload}>Retry</button>
    </>}
  </section>;

  const record = items[active];
  const change = patch => setDraft(previous => replaceEstimatorItem(previous, section, active, patch));
  return <>
    {notice && <div className={"admin-notice" + (notice.failed ? " admin-error" : "")}>
      <p role={notice.failed ? "alert" : "status"}>{notice.text}</p>
      {notice.conflict && <button type="button" className="admin-button admin-secondary" onClick={reload}>Discard edits and reload</button>}
    </div>}
    <div className={section === "properties" ? "admin-editor-grid admin-editor-grid--properties" : "admin-editor-grid"}>
      <section className="admin-card">
        <div className="admin-card-heading"><h2>{section === "properties" ? "Choose a property" : captions[section]}</h2><span className="admin-status">Revision {saved.revision}</span></div>
        <ul className="admin-record-list" aria-label={"Choose " + captions[section].toLowerCase() + " record"}>
          {Object.entries(items).map(([id, item]) => <li key={id}>
            <button type="button" className="admin-record-button" aria-pressed={id === active} disabled={publishing} onClick={() => setSelected(id)}>
              <span>{item.name || displayId(id)}</span>{changed.includes(id) && <small>Edited</small>}
            </button>
          </li>)}
        </ul>
      </section>
      <section className="admin-card" aria-label="Editor">
        <div className="admin-card-heading">
          <h2>{record.name || displayId(active)}</h2>
          <span className="admin-status">{draft.origin === "DEMO" ? "Development configuration" : "Client configuration"}</span>
        </div>
        <form className="admin-form" onSubmit={publish} aria-busy={publishing}>
          <fieldset className="admin-form" disabled={publishing}>
            <label>Display name<input required maxLength={300} value={record.name} onChange={event => change({ name: event.target.value })} /></label>
            {section === "properties" && <PropertyFields key={active} id={active} record={record} areas={draft.areas}
              savedAreas={saved.configuration.properties[active].areas} suggestions={saved.starterRooms?.[active] ?? []} change={change} />}
            {section === "scopes" && <ScopeFields record={record} change={change} />}
            {section === "packages" && <PackageFields key={active} record={record} services={draft.services} change={change} />}
            {section === "locations" && <LocationFields record={record} change={change} />}
          </fieldset>
          <fieldset className="admin-form admin-publish" disabled={publishing || changed.length === 0}>
            <legend>Publish changes</legend>
            <p className="admin-field-help">Publication updates future estimates and records your reason in the audit log.</p>
            <TextArea label="Reason for publishing" value={evidence} onChange={setEvidence} rows={2} maxLength={2000} required />
            <div className="admin-actions">
              <button className="admin-button" type="submit" disabled={notice?.conflict || !evidence.trim()}>{publishing ? "Publishing…" : "Publish revision"}</button>
              <button type="button" className="admin-button admin-secondary" onClick={() => {
                setDraft(saved.configuration);
                setEvidence("");
                if (!notice?.conflict) setNotice(null);
              }}>Discard edits</button>
            </div>
          </fieldset>
        </form>
      </section>
    </div>
  </>;
}
