"use client";

import { useEffect, useRef, useState } from "react";
import { adminRequest } from "@/lib/admin-client";
import { catalogueDefinitions, catalogueFields, catalogueLabel, cataloguePayload, catalogueValues } from "@/lib/admin-catalogue";
import "./admin-catalogue.css";

const pageSize = 20;
const resourceLinks = Object.entries(catalogueDefinitions);
const listAction = (resource, limit, offset = 0) => "catalogue/" + resource + "?" + new URLSearchParams({ limit, offset });
const roleAction = id => "material-roles/" + encodeURIComponent(id) + "/variants";

function Status({ value }) {
  return <span className="admin-status" data-configured={value}>{value ? "Active" : "Inactive"}</span>;
}

function Cell({ field, value }) {
  if (field === "active") return <Status value={value} />;
  if (value == null || value === "") return <span className="admin-field-help">—</span>;
  return catalogueLabel(value);
}

function Field({ field, value, change, options = [] }) {
  const id = "catalogue-field-" + field.key;
  const required = !field.optional && !field.nullable;
  if (field.kind === "toggle") return <label className="admin-consent catalogue-toggle">
    <input id={id} type="checkbox" checked={value} onChange={event => change(event.target.checked)} />{field.label}
  </label>;

  if (field.kind === "choice") return <label htmlFor={id}>{field.label}
    <select id={id} required={required} value={value} onChange={event => change(event.target.value)}>
      <option value="">{field.nullable ? "None" : "Select " + field.label.toLowerCase()}</option>
      {field.options.map(option => <option key={option} value={option}>{field.labels?.[option] ?? catalogueLabel(option)}</option>)}
    </select>
  </label>;

  if (field.kind === "list" || field.kind === "object") {
    return <label className="catalogue-field-wide" htmlFor={id}>{field.label}
      <textarea id={id} rows={field.kind === "object" ? 4 : 2} required={required} className={field.kind === "object" ? "catalogue-code" : undefined}
        aria-describedby={id + "-hint"} spellCheck={field.kind !== "object"} value={value}
        onChange={event => change(event.target.value)} />
      <small className="admin-field-help" id={id + "-hint"}>{field.kind === "object" ? "Enter a JSON object." : "Separate items with commas or new lines."}</small>
    </label>;
  }
  return <label htmlFor={id}>{field.label}
    <input id={id} type="text" required={required} maxLength={field.kind === "id" ? 120 : 160} value={value}
      list={options.length > 0 ? id + "-options" : undefined} autoComplete="off" spellCheck={field.kind !== "id"}
      onChange={event => change(event.target.value)} />
    {options.length > 0 && <datalist id={id + "-options"}>{options.map(option =>
      <option key={option.id} value={option.id}>{option.name}</option>)}</datalist>}
  </label>;
}

function RoleBindings({ role, report }) {
  const [bindings, setBindings] = useState(null);
  const [offset, setOffset] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [variantId, setVariantId] = useState("");
  const [evidence, setEvidence] = useState("");
  const [issue, setIssue] = useState("");
  const [busy, setBusy] = useState(false);
  const limit = 10;

  useEffect(() => {
    const controller = new AbortController();
    adminRequest(roleAction(role.id) + "?" + new URLSearchParams({ limit: limit + 1, offset }), { signal: controller.signal })
      .then(items => { if (!controller.signal.aborted) setBindings(items); })
      .catch(error => { if (!controller.signal.aborted) setIssue(error.message); });
    return () => controller.abort();
  }, [role.id, offset, refresh]);

  async function save(event) {
    event.preventDefault();
    if (busy) return;
    setIssue("");
    setBusy(true);
    try {
      await adminRequest(roleAction(role.id) + "/" + encodeURIComponent(variantId.trim()), {
        method: "PUT", body: { compatible: true, evidence: evidence.trim() },
      });
      setVariantId("");
      setEvidence("");
      setBindings(null);
      setRefresh(count => count + 1);
      report("Compatible variant recorded.");
    } catch (error) { setIssue(error.message); }
    finally { setBusy(false); }
  }

  return <section className="admin-card catalogue-role-bindings" aria-labelledby="catalogue-binding-title">
    <div className="catalogue-card-header">
      <div><h2 id="catalogue-binding-title">Compatible variants</h2><p className="admin-field-help">{role.name}</p></div>
    </div>
    {issue && <p className="admin-notice admin-error" role="alert">{issue}</p>}
    {bindings?.length ? <div className="admin-table-wrap catalogue-bindings-table">
      <table className="admin-table"><thead><tr><th scope="col">Variant</th><th scope="col">Source</th><th scope="col">Evidence</th></tr></thead>
        <tbody>{bindings.slice(0, limit).map(item => <tr key={item.variantId}>
          <td>{item.variantId}</td><td>{catalogueLabel(item.origin)}</td>
          <td>{typeof item.evidence === "string" ? item.evidence : typeof item.evidence?.evidence === "string" ? item.evidence.evidence : "—"}</td>
        </tr>)}</tbody>
      </table>
    </div> : <p className="admin-field-help" role="status">{bindings ? "No compatible variants recorded on this page." : issue ? "Bindings unavailable." : "Loading bindings…"}</p>}
    {(offset > 0 || bindings?.length > limit) && <div className="admin-actions catalogue-pagination">
      <button type="button" className="admin-button admin-secondary" disabled={offset === 0} onClick={() => { setBindings(null); setOffset(offset - limit); }}>Previous bindings</button>
      <button type="button" className="admin-button admin-secondary" disabled={!bindings || bindings.length <= limit}
        onClick={() => { setBindings(null); setOffset(offset + limit); }}>Next bindings</button>
    </div>}
    <form className="admin-form" onSubmit={save}>
      <fieldset disabled={busy} className="catalogue-form-grid">
        <label className="catalogue-field-wide">Compatible variant ID
          <input required maxLength={120} value={variantId} onChange={event => setVariantId(event.target.value)} />
        </label>
        <label className="catalogue-field-wide">Review evidence
          <textarea required maxLength={2000} rows={2} value={evidence} onChange={event => setEvidence(event.target.value)} />
        </label>
        <div className="admin-actions catalogue-field-wide">
          <button className="admin-button" type="submit">{busy ? "Recording…" : "Record compatibility"}</button>
        </div>
      </fieldset>
    </form>
  </section>;
}

function RecordEditor({ resource, record, onClose, onSaved, busy, setBusy, report }) {
  const definition = catalogueDefinitions[resource];
  const heading = useRef(null);
  const [values, setValues] = useState(() => catalogueValues(resource, record));
  const [options, setOptions] = useState({});
  const [error, setError] = useState("");

  useEffect(() => { heading.current?.focus(); }, []);
  useEffect(() => {
    const controller = new AbortController();
    const references = [...new Set(catalogueFields(resource, Boolean(record)).map(field => field.reference).filter(Boolean))];
    for (const ref of references) {
      adminRequest(listAction(ref, 100), { signal: controller.signal })
        .then(data => { if (!controller.signal.aborted) setOptions(previous => ({ ...previous, [ref]: data })); })
        .catch(() => {});
    }
    return () => controller.abort();
  }, [resource, record]);

  async function save(event) {
    event.preventDefault();
    setError("");
    try {
      const body = cataloguePayload(resource, values, record);
      if (Object.keys(body).length === 0) {
        setError("No changes to save.");
        return;
      }
      setBusy(true);
      const action = "catalogue/" + resource + (record ? "/" + encodeURIComponent(record.id) : "");
      const saved = await adminRequest(action, { method: record ? "PATCH" : "POST", body });
      onSaved(saved, record ? "Changes saved." : "Record created.");
    } catch (cause) {
      const constrainedVariant = resource === "variants" && record && cause.status === 409;
      setError(constrainedVariant ? "This change conflicts with an existing offer or rate. Create a new variant for revised specifications." : cause.message);
    } finally { setBusy(false); }
  }

  const lockedFields = record ? definition.fields.filter(field => field.locked) : [];
  return <div className="catalogue-editor">
    <section className="admin-card" aria-labelledby="catalogue-editor-title">
      <div className="catalogue-card-header">
        <div>
          <h2 ref={heading} tabIndex={-1} id="catalogue-editor-title">{record ? "Edit " : "New "}{definition.single}</h2>
          {record && <p className="admin-field-help catalogue-record-id">{record.id}</p>}
        </div>
        <button className="admin-button admin-secondary" type="button" onClick={onClose} disabled={busy}>Close</button>
      </div>
      {error && <p className="admin-notice admin-error" role="alert">{error}</p>}
      <form className="admin-form" onSubmit={save} aria-busy={busy}>
        <fieldset disabled={busy} className="catalogue-form-grid">
          {catalogueFields(resource, Boolean(record)).map(field => <Field key={field.key} field={field}
            value={values[field.key]} options={options[field.reference] ?? []}
            change={value => setValues(previous => ({ ...previous, [field.key]: value }))} />)}
          <div className="admin-actions catalogue-field-wide">
            <button className="admin-button" type="submit">{busy ? "Saving…" : record ? "Save changes" : "Create " + definition.single}</button>
          </div>
        </fieldset>
      </form>
      {lockedFields.length > 0 && <details className="catalogue-record-details">
        <summary>Record details</summary>
        <dl>{lockedFields.map(field => <div key={field.key}><dt>{field.label}</dt>
          <dd>{field.labels?.[record[field.key]] ?? <Cell field={field.key}
            value={Array.isArray(record[field.key]) ? record[field.key].join(", ") : record[field.key]} />}</dd></div>)}</dl>
      </details>}
    </section>
    {resource === "roles" && record && <RoleBindings key={record.id} role={record} report={report} />}
  </div>;
}

export function AdminCatalogue() {
  const [resource, setResource] = useState("materials");
  const [offset, setOffset] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [data, setData] = useState(null);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [editor, setEditor] = useState(null);
  const [busy, setBusy] = useState(false);
  const trigger = useRef(null);
  const definition = catalogueDefinitions[resource];
  const page = data?.slice(0, pageSize) ?? [];
  const term = search.trim().toLowerCase();
  const rows = term ? page.filter(item => [item.name, item.id, ...definition.columns.map(([field]) => item[field])]
    .some(value => typeof value === "string" && value.toLowerCase().includes(term))) : page;

  useEffect(() => {
    const controller = new AbortController();
    adminRequest(listAction(resource, pageSize + 1, offset), { signal: controller.signal })
      .then(items => { if (!controller.signal.aborted) setData(items); })
      .catch(problem => { if (!controller.signal.aborted) setError(problem.message); });
    return () => controller.abort();
  }, [resource, offset, refresh]);

  function reload() {
    setError("");
    setData(null);
    setRefresh(count => count + 1);
  }
  function changeResource(next) {
    if (resource === next || busy) return;
    setEditor(null);
    setError("");
    setMessage("");
    setData(null);
    setSearch("");
    setOffset(0);
    setResource(next);
  }
  function changePage(next) {
    setError("");
    setData(null);
    setSearch("");
    setOffset(next);
  }
  function openEditor(event, record) {
    trigger.current = event.currentTarget;
    setMessage("");
    setEditor({ record });
  }
  function closeEditor() {
    setEditor(null);
    trigger.current?.focus();
  }

  return <div className="admin-catalogue">
    <nav className="catalogue-switcher" aria-label="Catalogue sections">
      {resourceLinks.map(([key, item]) => <button type="button" key={key} aria-pressed={key === resource} disabled={busy}
        onClick={() => changeResource(key)}>{item.label}</button>)}
    </nav>
    {message && <p className="admin-notice" role="status">{message}</p>}
    <div className={"catalogue-workspace" + (editor ? " catalogue-split" : "")}>
      <section className="admin-card catalogue-list" aria-labelledby="catalogue-list-title">
        <div className="catalogue-card-header">
          <div><h2 id="catalogue-list-title">{definition.label}</h2><p className="admin-field-help">{definition.description}</p></div>
          <button className="admin-button" type="button" disabled={busy} onClick={event => openEditor(event, null)}>Add {definition.single}</button>
        </div>
        {error ? <div className="admin-notice admin-error" role="alert">{error}
          <button className="admin-button admin-secondary" type="button" onClick={reload}>Retry</button>
        </div> : data ? <>
          {page.length > 0 && <label className="catalogue-search">Filter this page
            <input type="search" value={search} placeholder={"Name or record ID"} onChange={event => setSearch(event.target.value)} />
          </label>}
          {rows.length ? <div className="admin-table-wrap catalogue-table-wrap" tabIndex={0} aria-label={definition.label + " table"}>
            <table className="admin-table catalogue-table">
              <thead><tr><th scope="col">Name</th>{definition.columns.map(([key, label]) =>
                <th scope="col" key={key}>{label}</th>)}<th scope="col">Action</th></tr></thead>
              <tbody>{rows.map(item => <tr key={item.id} data-selected={editor?.record?.id === item.id}>
                <th scope="row"><span>{item.name}</span><small>{item.id}</small></th>
                {definition.columns.map(([key]) => <td key={key}><Cell field={key} value={item[key]} /></td>)}
                <td><button type="button" className="admin-button admin-secondary" aria-label={"Edit " + item.name}
                  disabled={busy} onClick={event => openEditor(event, item)}>Edit</button></td>
              </tr>)}</tbody>
            </table>
          </div> : <p className="catalogue-empty" role="status">{term ? "No records on this page match your filter." : "No records on this page."}</p>}
          {(page.length > 0 || offset > 0) && <div className="admin-actions catalogue-pagination">
            <p className="admin-field-help">{page.length > 0 ? "Records " + (offset + 1) + "–" + (offset + page.length) : "Page " + (offset / pageSize + 1)}</p>
            <button type="button" className="admin-button admin-secondary" disabled={busy || offset === 0}
              onClick={() => changePage(offset - pageSize)}>Previous</button>
            <button type="button" className="admin-button admin-secondary" disabled={busy || data.length <= pageSize}
              onClick={() => changePage(offset + pageSize)}>Next</button>
          </div>}
        </> : <p className="catalogue-empty" role="status">Loading {definition.label.toLowerCase()}…</p>}
      </section>
      {editor && <RecordEditor key={resource + ":" + (editor.record?.id ?? "new") + ":" + refresh}
        resource={resource} record={editor.record} onClose={closeEditor} busy={busy} setBusy={setBusy} report={setMessage}
        onSaved={(record, notice) => { setMessage(notice); setEditor({ record }); reload(); }} />}
    </div>
  </div>;
}
