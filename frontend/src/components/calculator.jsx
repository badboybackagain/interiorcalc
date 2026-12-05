"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { useDraft } from "@/store/draft";

const currency = (value, code) => value == null ? "—" :
  new Intl.NumberFormat("en-IN", { style: "currency", currency: code, maximumFractionDigits: 6 }).format(Number(value));
const unitNames = { ft2: "sq ft", m2: "m²", each: "each", ft: "ft", m: "m", package: "package" };
const describe = offer => [offer.name, offer.material?.name, offer.finish?.name].filter(Boolean).join(" · ");
const wall = "work.net_wall_area.v1";
const surface = "work.surface_area.v1";
const names = { width: "Width", height: "Height", length: "Length", area: "Measured area" };

function NumberField({ label, value, change, min = "0", step = "any" }) {
  return <label>{label}<input type="number" step={step} min={min} value={value ?? ""} onChange={event => change(event.target.value)} /></label>;
}

function Dimension({ label, value, change, area = false }) {
  const units = area ? ["ft2", "m2"] : ["ft", "m", "cm", "mm", "in"];
  const current = value ?? { value: "", unit: units[0] };
  return <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
    <NumberField label={label} value={current.value} change={value => change({ ...current, value })} />
    <label>Unit<select aria-label={label + " unit"} value={current.unit}
      onChange={event => change({ ...current, unit: event.target.value })}>{units.map(unit =>
      <option key={unit} value={unit}>{unitNames[unit] ?? unit}</option>)}</select></label>
  </div>;
}

function LineEditor({ line, available, update, remove }) {
  const offer = available.find(item => item.id === line.offerId);
  const inputs = line.inputs;
  const change = (key, value) => update({ inputs: { ...inputs, [key]: value } });
  const areaMode = line.areaMode === true && offer?.formula === surface;
  const measurementFields = offer?.fields.filter(key => key !== "quantity" && key !== "openings" &&
    (key === "area" ? areaMode : !areaMode || key !== "width" && key !== "height")) ?? [];

  return <div className="rounded-md border border-border p-4 space-y-4">
    <div className="flex items-end gap-3">
      <label className="flex-1">Work, material and finish
        <select value={line.offerId} onChange={event => {
          const next = available.find(item => item.id === event.target.value);
          update(next?.formula === offer?.formula ? { offerId: event.target.value } : {
            offerId: event.target.value, inputs: { quantity: "1", ...(next?.formula === wall ? { openings: [] } : {}) },
            areaMode: false,
          });
        }}>
          <option value="">Select a configuration</option>
          {available.map(item => <option key={item.id} value={item.id}>{describe(item)}{item.accessory ? " (add-on)" : ""}</option>)}
        </select>
      </label>
      <Button variant="outline" onClick={remove}>Remove</Button>
    </div>
    {offer && <>
      {offer.formula === surface && <label>Surface measurement
        <select value={areaMode ? "area" : "dimensions"} onChange={event => update({
          areaMode: event.target.value === "area", inputs: { quantity: inputs.quantity },
        })}><option value="dimensions">Width and height</option><option value="area">Measured area</option></select>
      </label>}
      <div className="grid gap-3 sm:grid-cols-3">
        {measurementFields.map(key => <Dimension key={key} label={names[key]} area={key === "area"} value={inputs[key]}
          change={value => change(key, value)} />)}
        <NumberField label="Quantity" min="1" step="1" value={inputs.quantity} change={value => change("quantity", value)} />
      </div>
      {offer.formula === wall && <div className="space-y-3">
        {(inputs.openings ?? []).map((opening, index, openings) => <div className="space-y-2" key={index}>
          <div className="grid gap-2 sm:grid-cols-2">
            {(openings.length > 1 || opening.x || opening.y ? ["width", "height", "x", "y"] : ["width", "height"]).map(key =>
              <Dimension key={key} label={"Opening " + (index + 1) + " " + (names[key] ?? key + " offset")} value={opening[key]}
                change={value => change("openings", openings.map((item, i) => i === index ? { ...item, [key]: value } : item))} />)}
          </div>
          <Button variant="outline" onClick={() => change("openings", openings.filter((_, i) => i !== index))}>Remove opening</Button>
        </div>)}
        <Button variant="outline" disabled={(inputs.openings ?? []).length >= 40}
          onClick={() => change("openings", [...(inputs.openings ?? []), {}])}>Add door or window</Button>
      </div>}
    </>}
  </div>;
}

function QuoteResult({ estimate }) {
  const format = value => currency(value, estimate.currency);
  return <section className="panel space-y-4" aria-live="polite">
    <div className="flex justify-between gap-4"><h2>Estimate</h2>{estimate.demo && <p className="text-sm font-semibold">Synthetic demo pricing</p>}</div>
    {estimate.status === "incomplete" && <p className="notice">This estimate is incomplete. Review any missing measurements and selling rates.</p>}
    <div className="overflow-x-auto"><table className="w-full text-left text-sm">
      <thead><tr><th>Work</th><th>Quantity</th><th>Selling rate</th><th>Amount</th></tr></thead>
      <tbody>{estimate.lines.map(line => <tr key={line.id} className="border-t border-border">
        <td className="py-2 pr-3">{[line.name, line.material?.name, line.finish?.name].filter(Boolean).join(" · ")}
          {estimate.missing.filter(item => item.lineId === line.id).map(item =>
            <p key={item.reason} className="text-red-800">{item.detail ?? (item.reason === "missing_selling_rate" ? "Selling rate unavailable" : "A required cost is missing")}</p>)}
        </td>
        <td className="pr-3">{line.quantity ? line.quantity.value + " " + (unitNames[line.quantity.unit] ?? line.quantity.unit) : "—"}</td>
        <td className="pr-3">{format(line.rate)}{line.rateUnit && " / " + (unitNames[line.rateUnit] ?? line.rateUnit)}</td>
        <td>{format(line.amount)}</td>
      </tr>)}</tbody>
    </table></div>
    <dl className="space-y-1 border-t border-border pt-3">
      {estimate.rooms.filter(room => estimate.lines.some(line => line.roomId === room.id)).map(room =>
        <div key={room.id} className="flex justify-between"><dt>{room.name}</dt><dd>{format(room.subtotal)}</dd></div>)}
      <div className="flex justify-between"><dt>Known subtotal</dt><dd>{format(estimate.knownSubtotal)}</dd></div>
      <div className="flex justify-between"><dt>Discount</dt><dd>{format(estimate.discount)}</dd></div>
      <div className="flex justify-between"><dt>Tax</dt><dd>{format(estimate.tax)}</dd></div>
      <div className="flex justify-between font-bold"><dt>Property total</dt><dd>{format(estimate.total)}</dd></div>
    </dl>
  </section>;
}

function cleanInputs(inputs) {
  const result = {};
  for (const [key, value] of Object.entries(inputs)) {
    if (key === "openings") {
      result[key] = value.map(opening => Object.fromEntries(Object.entries(opening).filter(([, dim]) => dim.value !== "")));
    } else if (value !== "" && value?.value !== "") {
      result[key] = value;
    }
  }
  return result;
}

export function Calculator({ quotation = false }) {
  const draft = useDraft();
  const [projects, setProjects] = useState(null);
  const [project, setProject] = useState(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [roomChoice, chooseRoom] = useState("");

  useEffect(() => { Promise.resolve(useDraft.persist.rehydrate()).finally(() => setReady(true)); }, []);
  useEffect(() => {
    if (!ready) return;
    const abort = new AbortController();
    api("/projects", { signal: abort.signal }).then(setProjects).catch(error => {
      if (!abort.signal.aborted) setError(error.message);
    });
    return () => abort.abort();
  }, [ready]);
  useEffect(() => {
    if (!draft.projectId) return;
    const id = draft.projectId;
    const abort = new AbortController();
    api("/projects/" + encodeURIComponent(id), { signal: abort.signal }).then(data => {
      setProject(data);
      const saved = useDraft.getState();
      if (saved.projectId !== id) return;
      const lines = saved.lines.filter(line => data.assets.find(asset => asset.id === line.assetId &&
        asset.roomId === line.roomId && (!line.offerId || asset.offerIds.includes(line.offerId))));
      const roomIds = saved.roomIds.filter(id => data.rooms.some(room => room.id === id));
      if (lines.length !== saved.lines.length || roomIds.length !== saved.roomIds.length) {
        useDraft.setState({ lines, roomIds });
        setError("Some saved selections are no longer available and were removed.");
      }
    }).catch(error => { if (!abort.signal.aborted) setError(error.message); });
    return () => abort.abort();
  }, [draft.projectId]);

  const activeProject = project?.id === draft.projectId ? project : null;
  const change = fn => {
    setResult(null);
    setError("");
    fn();
  };
  const addLine = (roomId, assetId) => change(() => draft.line({
    id: crypto.randomUUID(), roomId, assetId, offerId: "", inputs: { quantity: "1" },
  }));

  async function calculate() {
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const lines = draft.lines.map(({ id, assetId, offerId, inputs }) => ({ id, assetId, offerId, inputs: cleanInputs(inputs) }));
      const estimate = await api("/quotations/preview", { body: { projectId: draft.projectId, lines } });
      const current = useDraft.getState();
      if (current.projectId === draft.projectId && current.lines === draft.lines) {
        setResult(estimate);
        draft.stepTo(3);
      }
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }

  if (!ready || projects == null && !error) return <p role="status">Loading calculator…</p>;

  return <div className="max-w-5xl space-y-5">
    {error && <p className="notice text-red-800" role="alert">{error}</p>}
    {projects?.length === 0 && <p className="notice">No quotation projects are available for this session.</p>}
    {projects?.length > 0 && <section className="panel space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-48">Property type
          <select value={draft.projectId} onChange={event => change(() => {
            const selected = projects.find(item => item.id === event.target.value);
            draft.project(selected?.id ?? "", selected?.propertyTypeId ?? "");
            if (selected) draft.stepTo(2);
            chooseRoom("");
          })}><option value="">Select a property</option>{projects.map(item =>
            <option value={item.id} key={item.id}>{item.name}</option>)}</select>
        </label>
        {draft.projectId && <Button variant="outline" onClick={() => change(draft.reset)}>Reset draft</Button>}
        {activeProject?.demo && <p className="text-sm font-semibold">Synthetic demo pricing</p>}
      </div>
      {activeProject && <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-48">Room<select value={roomChoice} onChange={event => chooseRoom(event.target.value)}>
          <option value="">Select a room</option>
          {activeProject.rooms.filter(room => !draft.roomIds.includes(room.id)).map(room =>
            <option key={room.id} value={room.id}>{room.name}</option>)}
        </select></label>
        <Button disabled={!roomChoice} onClick={() => change(() => { draft.room(roomChoice); chooseRoom(""); })}>Add room</Button>
      </div>}
    </section>}
    {activeProject?.rooms.filter(room => draft.roomIds.includes(room.id)).map(room => {
      const assets = activeProject.assets.filter(asset => asset.roomId === room.id);
      return <section key={room.id} className="panel space-y-4">
        <div className="flex items-center justify-between"><h2>{room.name}</h2><Button variant="outline"
          onClick={() => change(() => draft.removeRoom(room.id))}>Remove room</Button></div>
        {assets.map(asset => <div key={asset.id} className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold">{asset.label}</p>
            <Button variant="outline" onClick={() => addLine(room.id, asset.id)}>Add work</Button></div>
          {draft.lines.filter(line => line.assetId === asset.id).map(line => <LineEditor key={line.id} line={line}
            available={activeProject.offers.filter(offer => asset.offerIds.includes(offer.id))}
            update={next => change(() => draft.update(line.id, next))}
            remove={() => change(() => draft.remove(line.id))} />)}
        </div>)}
      </section>;
    })}
    {activeProject && <Button onClick={calculate} disabled={busy || !draft.lines.length || draft.lines.some(line => !line.offerId)}>
      {busy ? "Calculating…" : quotation ? "Refresh quotation" : "Calculate estimate"}
    </Button>}
    {result && <QuoteResult estimate={result} />}
  </div>;
}

