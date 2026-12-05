"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { adminRequest } from "@/lib/admin-client";

const action = "estimator/reference-prices";
const keyFor = ({ propertyTypeId, packageId, locationId }) => `${locationId}/${packageId}/${propertyTypeId}`;
const indexRanges = entries => Object.fromEntries(entries.map(entry => [keyFor(entry), entry]));
const clean = value => value.trim().replaceAll(",", "");
const amount = /^\d{1,10}(?:\.\d{1,2})?$/;

function RangeEditor({ data, reload }) {
  const [saved, setSaved] = useState(data);
  const [draft, setDraft] = useState(() => indexRanges(data.ranges));
  const [locationId, setLocation] = useState(data.locations[0]?.id ?? "");
  const [packageId, setPackage] = useState(data.packages[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const changed = JSON.stringify(draft) !== JSON.stringify(indexRanges(saved.ranges));

  function edit(ids, field, input) {
    const key = keyFor(ids);
    setDraft(previous => ({ ...previous, [key]: { ...ids, minimum: "", maximum: "", ...previous[key], [field]: input } }));
  }

  async function publish(event) {
    event.preventDefault();
    if (busy || !changed || feedback?.conflict) return;
    const ranges = Object.values(draft).map(row => ({ ...row, minimum: clean(row.minimum), maximum: clean(row.maximum) }))
      .filter(row => row.minimum || row.maximum);
    const invalid = ranges.find(({ minimum, maximum }) => !amount.test(minimum) || !amount.test(maximum) ||
      Number(minimum) <= 0 || Number(maximum) < Number(minimum));
    if (invalid) {
      setLocation(invalid.locationId);
      setPackage(invalid.packageId);
      const property = data.properties.find(item => item.id === invalid.propertyTypeId)?.name ?? invalid.propertyTypeId;
      setFeedback({ error: true, text: `${property}: enter two positive INR amounts with the maximum at least the minimum, or clear both fields.` });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const published = await adminRequest(action, { method: "PUT", body: { expectedRevision: saved.revision, ranges } });
      setSaved(published);
      setDraft(indexRanges(published.ranges));
      setFeedback({ text: "Published. Refresh the public price guide to see the updated ranges." });
    } catch (error) {
      setFeedback({ error: true, conflict: error.status === 409, text: error.message });
    } finally { setBusy(false); }
  }

  return <section className="admin-card admin-policy" aria-labelledby="reference-price-title">
    <div className="admin-card-heading">
      <div><h2 id="reference-price-title">Public price guide</h2><p className="admin-field-help">Full-property reference ranges in INR. Clear both fields to show “Not yet priced.”</p></div>
      <Link className="admin-button admin-secondary" href="/calculator#price-guide">View price guide</Link>
    </div>
    <form className="admin-form" onSubmit={publish} aria-busy={busy}>
      <fieldset disabled={busy} className="admin-reference-fields">
        <legend className="sr-only">Reference prices by property, location and package</legend>
        <div className="admin-inline-form">
          <label>Location<select value={locationId} onChange={event => setLocation(event.target.value)}>
            {data.locations.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select></label>
          <label>Package<select value={packageId} onChange={event => setPackage(event.target.value)}>
            {data.packages.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select></label>
        </div>
        <div className="admin-table-wrap"><table className="admin-table admin-reference-table">
          <thead><tr><th scope="col">Property</th><th scope="col">Minimum (₹)</th><th scope="col">Maximum (₹)</th></tr></thead>
          <tbody>{data.properties.map(({ id, name }) => {
            const ids = { propertyTypeId: id, packageId, locationId };
            const row = draft[keyFor(ids)];
            return <tr key={id}><th scope="row">{name}</th>{["minimum", "maximum"].map(field => <td key={field}>
              <input aria-label={`${name} ${field} price in rupees`} inputMode="decimal" maxLength={20}
                value={row?.[field] ?? ""} onChange={event => edit(ids, field, event.target.value)} />
            </td>)}</tr>;
          })}</tbody>
        </table></div>
      </fieldset>
      {feedback && <p role={feedback.error ? "alert" : "status"} className={"admin-notice" + (feedback.error ? " admin-error" : "")}>{feedback.text}</p>}
      <div className="admin-actions">
        <button className="admin-button" type="submit" disabled={!changed || busy || feedback?.conflict}>{busy ? "Publishing…" : "Publish reference prices"}</button>
        {feedback?.conflict ? <button className="admin-button admin-secondary" type="button" onClick={reload}>Discard edits and load latest</button>
          : changed && <button className="admin-button admin-secondary" type="button" disabled={busy} onClick={() => { setDraft(indexRanges(saved.ranges)); setFeedback(null); }}>Discard edits</button>}
        <span className="admin-field-help">{saved.ranges.length} published ranges{changed ? " · Unpublished edits" : ""}</span>
      </div>
    </form>
  </section>;
}

export function AdminReferencePrices() {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);
  const reload = () => setAttempt(value => value + 1);
  useEffect(() => {
    const controller = new AbortController();
    adminRequest(action, { signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) setResult({ data, attempt });
    }).catch(error => {
      if (!controller.signal.aborted) setResult({ error, attempt });
    });
    return () => controller.abort();
  }, [attempt]);
  if (result?.attempt !== attempt) return <p role="status" className="admin-list-message">Loading reference prices…</p>;
  if (result.error) return <section className="admin-card">
    <p className="admin-notice admin-error" role="alert">{result.error.message}</p>
    {[401, 403].includes(result.error.status) ? <Link className="admin-button admin-secondary" href="/admin/login?next=/admin/reference-prices">Sign in again</Link>
      : <button className="admin-button admin-secondary" type="button" onClick={reload}>Retry</button>}
  </section>;
  return <RangeEditor data={result.data} reload={reload} />;
}
