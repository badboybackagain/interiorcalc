"use client";

import { useEffect, useState } from "react";
import { adminRequest } from "@/lib/admin-client";
import { buildRateBinding, recipePayload, revisionState } from "@/lib/admin-pricing";

const PAGE_SIZE = 25;
const RATE_TYPES = {
  FINISHED_WORK: "Finished work", MATERIAL_PURCHASE: "Material purchase", SERVICE: "Service",
  LABOUR: "Labour", INSTALLATION: "Installation", ACCESSORY: "Accessory", MATERIAL_CONTRIBUTION: "Material contribution",
};
const UNITS = {
  ft2: "Square foot", m2: "Square metre", mm2: "Square millimetre", rft: "Running foot", rm: "Running metre",
  ft: "Foot", m: "Metre", cm: "Centimetre", mm: "Millimetre", in: "Inch", each: "Each", package: "Package",
  sheet: "Sheet", roll: "Roll", bag: "Bag", carton: "Carton", kg: "Kilogram", l: "Litre", us_gal: "US gallon",
  "person-hour": "Person-hour", "person-day": "Person-day",
};
const idPattern = "[A-Za-z0-9][A-Za-z0-9._:\\-]{0,119}";
const amountPattern = "[0-9]{1,14}(?:\\.[0-9]{1,6})?";
const revisionPath = id => "rates/" + encodeURIComponent(id) + "/revisions";
const listPath = (path, page) => `${path}?limit=${PAGE_SIZE}&offset=${page * PAGE_SIZE}`;
const money = (amount, currency) => amount == null ? "—" : `${currency ?? "INR"} ${amount}`;
const nowDate = () => new Date().toISOString().slice(0, 10);

function useResource(path) {
  const [result, setResult] = useState({});
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    adminRequest(path, { signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) setResult({ path, version, data });
    }).catch(error => {
      if (!controller.signal.aborted) {
        if (error.status === 401) window.location.replace("/admin/login?next=%2Fadmin%2Fpricing");
        else setResult({ path, version, error: error.message });
      }
    });
    return () => controller.abort();
  }, [path, version]);
  return {
    data: result.path === path ? result.data : undefined,
    error: result.path === path && result.version === version ? result.error : undefined,
    loading: Boolean(path) && (result.path !== path || result.version !== version),
    refresh: () => setVersion(value => value + 1),
  };
}

function useMutation() {
  const [status, setStatus] = useState({});
  async function submit(path, body, after, message) {
    if (status.pending) return;
    setStatus({ pending: true });
    try {
      const data = await adminRequest(path, { method: "POST", body });
      setStatus({ message: typeof message === "function" ? message(data) : message });
      after?.(data);
    } catch (error) {
      if (error.status === 401) window.location.replace("/admin/login?next=%2Fadmin%2Fpricing");
      else setStatus({ error: error.message });
    }
  }
  return { ...status, submit };
}

function RequestStatus({ resource }) {
  if (resource.error) return <div className="admin-notice admin-error" role="alert">
    {resource.error} <button type="button" className="admin-button admin-secondary" onClick={resource.refresh}>Retry</button>
  </div>;
  return resource.loading ? <p className="admin-field-help" role="status">Loading…</p> : null;
}

function MutationStatus({ mutation }) {
  return mutation.error ? <p className="admin-notice admin-error" role="alert">{mutation.error}</p>
    : mutation.message ? <p className="admin-notice" role="status">{mutation.message}</p> : null;
}

function Pagination({ page, setPage, resource, title }) {
  if (resource.data == null || (page === 0 && resource.data.length < PAGE_SIZE)) return null;
  return <nav className="admin-actions admin-pagination" aria-label={title}>
    <button type="button" className="admin-button admin-secondary" disabled={!page || resource.loading} onClick={() => setPage(page - 1)}>Previous</button>
    <span>Page {page + 1}</span>
    <button type="button" className="admin-button admin-secondary" disabled={resource.data.length < PAGE_SIZE || resource.loading}
      onClick={() => setPage(page + 1)}>Next</button>
  </nav>;
}

function UnitInput({ value, onChange, name = "unit", label = "Unit", disabled }) {
  return <label>{label}<select name={name} required disabled={disabled}
    {...(onChange ? { value, onChange } : { defaultValue: value ?? "" })}>
    <option value="" disabled>Select a unit</option>
    {Object.entries(UNITS).map(([id, name]) => <option key={id} value={id}>{name} ({id})</option>)}
  </select></label>;
}

function BindingForm({ after, close }) {
  const [kind, setKind] = useState("selling");
  const mutation = useMutation();
  const choices = useResource(kind === "selling" ? "catalogue/offers?limit=100" : kind === "material-purchase" ? "catalogue/variants?limit=100" : null);
  const field = kind === "selling" ? "offerId" : kind === "material-purchase" ? "variantId" : "resourceId";
  const targetLabel = kind === "selling" ? "Selling offer ID" : kind === "material-purchase" ? "Material variant ID" : "Cost resource ID";
  return <form className="admin-form" onSubmit={event => {
    event.preventDefault();
    const input = Object.fromEntries(new FormData(event.currentTarget));
    mutation.submit("rates", buildRateBinding(kind, input), after, "Rate binding created.");
  }}>
    <label>Binding type<select value={kind} onChange={event => setKind(event.target.value)} disabled={mutation.pending}>
      <option value="selling">Selling rate</option><option value="material-purchase">Material purchase cost</option>
      <option value="component-cost">Labour or installation cost</option>
    </select></label>
    <label>Rate ID<input name="id" required maxLength={120} pattern={idPattern} autoComplete="off" /></label>
    <label>{targetLabel}<input key={field} name={field} list={kind !== "component-cost" ? "pricing-binding-targets" : undefined}
      required maxLength={120} pattern={idPattern} autoComplete="off" /></label>
    {kind !== "component-cost" ? <datalist id="pricing-binding-targets">
      {(choices.data ?? []).filter(target => target.active).map(target => <option value={target.id} key={target.id}>{target.name}</option>)}
    </datalist> : <label>Purpose<select name="purpose"><option value="LABOUR">Labour</option><option value="INSTALLATION">Installation</option></select></label>}
    {choices.error && <p className="admin-field-help">Suggested IDs are unavailable. You can enter an existing ID.</p>}
    <MutationStatus mutation={mutation} />
    <div className="admin-actions">
      <button className="admin-button" disabled={mutation.pending}>{mutation.pending ? "Creating…" : "Create binding"}</button>
      <button className="admin-button admin-secondary" type="button" onClick={close} disabled={mutation.pending}>Cancel</button>
    </div>
  </form>;
}

function DraftForm({ rateId, unit, onSaved, onCancel }) {
  const mutation = useMutation();
  return <form className="admin-form" onSubmit={event => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    mutation.submit(revisionPath(rateId), { amount: data.get("amount"), unit: data.get("unit") }, onSaved, "Draft created. Review it before publishing.");
  }}>
    <label>Amount (INR)<input name="amount" type="text" inputMode="decimal" required pattern={amountPattern} maxLength={21} /></label>
    <UnitInput value={unit} />
    <MutationStatus mutation={mutation} />
    <div className="admin-actions">
      <button className="admin-button" disabled={mutation.pending}>{mutation.pending ? "Saving…" : "Save draft"}</button>
      <button className="admin-button admin-secondary" type="button" onClick={onCancel} disabled={mutation.pending}>Cancel</button>
    </div>
  </form>;
}

function RevisionForm({ revision, mode, today, onSaved, onCancel }) {
  const publishing = mode === "publish";
  const mutation = useMutation();
  return <form className="admin-form" onSubmit={event => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const body = { evidence: data.get("evidence").trim() };
    if (publishing) body.effectiveFrom = data.get("effectiveFrom");
    mutation.submit("rates/" + encodeURIComponent(revision.id) + "/" + mode, body, onSaved,
      publishing ? "Revision published." : "Revision retired; its history remains available.");
  }}>
    <p>{publishing ? "Publish" : "Retire"} revision {revision.revision} · {money(revision.amount, revision.currency)} / {revision.unit}.</p>
    {publishing && <label>Effective from<input name="effectiveFrom" type="date" min={today} defaultValue={today} required /></label>}
    <label>{publishing ? "Approval evidence" : "Reason for retirement"}
      <textarea name="evidence" minLength={1} maxLength={2000} rows={3} required /></label>
    <label className="admin-consent"><input type="checkbox" required />{publishing
      ? "I have reviewed the amount, unit and effective date."
      : "I understand this may remove pricing for future estimates."}</label>
    <MutationStatus mutation={mutation} />
    <div className="admin-actions">
      <button className="admin-button" disabled={mutation.pending}>{mutation.pending ? "Saving…" : publishing ? "Publish revision" : "Retire revision"}</button>
      <button type="button" className="admin-button admin-secondary" onClick={onCancel} disabled={mutation.pending}>Cancel</button>
    </div>
  </form>;
}

function RateHistory({ rate, showRecipes }) {
  const [page, setPage] = useState(0);
  const [mode, setMode] = useState("");
  const [selected, setSelected] = useState("");
  const [notice, setNotice] = useState("");
  const [today] = useState(nowDate);
  const history = useResource(listPath(revisionPath(rate.id), page));
  const affected = useResource(mode === "affected" ? "rates/" + encodeURIComponent(rate.id) + "/affected" : null);
  const revisions = history.data ?? [];
  const revision = revisions.find(record => record.id === selected);
  const component = rate.strategy === "COMPONENT_RATE";
  const after = message => {
    history.refresh();
    setMode("");
    setNotice(message);
  };
  function open(action, id = "") {
    setNotice("");
    setSelected(id);
    setMode(action === mode && id === selected ? "" : action);
  }
  return <section className="admin-card" aria-label="Rate history">
    <div className="admin-card-heading">
      <div><h2>Revision history</h2><p className="admin-field-help admin-code">{rate.id}</p></div>
      <div className="admin-actions">
        {component ? <button className="admin-button admin-secondary" type="button" onClick={showRecipes}>Open recipes</button> :
          <button className="admin-button" type="button" onClick={() => open("draft")}>New draft</button>}
        <button className="admin-button admin-secondary" type="button" aria-expanded={mode === "affected"} onClick={() => open("affected")}>Dependency check</button>
      </div>
    </div>
    {notice && <p className="admin-notice" role="status">{notice}</p>}
    {mode === "draft" && <DraftForm key={rate.id} rateId={rate.id} unit={revisions[0]?.unit} onCancel={() => setMode("")}
      onSaved={() => { setPage(0); after("Draft saved. Select Publish when it has been reviewed."); }} />}
    {["publish", "retire"].includes(mode) && revision && <RevisionForm key={revision.id + mode} mode={mode} revision={revision} today={today}
      onCancel={() => setMode("")} onSaved={() => after(mode === "publish" ? "Revision published." : "Revision retired.")} />}
    {mode === "affected" && <section className="admin-form" aria-label="Rate dependencies">
      <RequestStatus resource={affected} />
      {affected.data && <>
        <p>Effective source revision: {affected.data.sourceRevision ?? "None"}. Linked recipes: {affected.data.recipeIds?.join(", ") || "None"}.</p>
        {(affected.data.affected ?? []).length ? <ul className="admin-list">
          {affected.data.affected.map(item => <li key={item.id}>{item.offerId ?? item.id} · {item.needsReview ? "Needs review" : "Up to date"}</li>)}
        </ul> : <p className="admin-field-help">No dependent revisions found.</p>}
      </>}
    </section>}
    <RequestStatus resource={history} />
    {history.data && (revisions.length ? <div className="admin-table-wrap"><table className="admin-table">
      <thead><tr><th scope="col">Revision</th><th scope="col">Amount</th><th scope="col">Status</th><th scope="col">Effective dates</th><th scope="col">Action</th></tr></thead>
      <tbody>{revisions.map(record => {
        const state = revisionState(record, today);
        return <tr key={record.id}>
          <th scope="row">#{record.revision}{record.origin === "DEMO" && <small className="admin-field-help">Demo</small>}</th>
          <td>{money(record.amount, record.currency)}<small className="admin-field-help">per {record.unit}</small></td>
          <td><span className="admin-status" data-configured={state === "Current"}>{state}</span></td>
          <td>{state === "Draft" ? "After approval" : record.effectiveFrom ?? "—"}
            {record.effectiveTo && <small className="admin-field-help">Ends {record.effectiveTo}</small>}</td>
          <td>{state === "Draft" ? <button type="button" className="admin-button admin-secondary" aria-label={`Publish revision ${record.revision}`}
            onClick={() => open("publish", record.id)}>Publish</button> :
            ["Current", "Scheduled"].includes(state) ? <button className="admin-button admin-secondary" type="button"
              aria-label={`Retire revision ${record.revision}`} onClick={() => open("retire", record.id)}>Retire</button> :
              record.approvalEvidence ? null : "—"}
            {record.approvalEvidence && <details><summary>Approval evidence</summary><p>{record.approvalEvidence}</p></details>}
          </td>
        </tr>;
      })}</tbody>
    </table></div> : <p className="admin-notice">No revisions on this page.</p>)}
    <Pagination page={page} setPage={value => { setPage(value); setMode(""); }} resource={history} title="Rate history pages" />
  </section>;
}

function Rates({ showRecipes }) {
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState(null);
  const [search, setSearch] = useState("");
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState("");
  const resource = useResource(listPath("rates", page));
  const records = (resource.data ?? []).filter(rate =>
    [rate.id, rate.offerId, rate.materialId, rate.resourceId, RATE_TYPES[rate.purpose]].some(value => value?.toLowerCase().includes(search.trim().toLowerCase())));
  return <div className="admin-settings-grid admin-pricing-split">
    <section className="admin-card" aria-label="Rate bindings">
      <div className="admin-card-heading"><h2>Rate bindings</h2>
        <button className="admin-button" type="button" aria-expanded={creating} onClick={() => { setCreating(!creating); setNotice(""); }}>New binding</button>
      </div>
      {notice && <p className="admin-notice" role="status">{notice}</p>}
      {creating && <BindingForm close={() => setCreating(false)} after={rate => {
        setCreating(false);
        setNotice(rate.strategy === "COMPONENT_RATE"
          ? "Binding created. Use a pricing recipe to calculate its first draft."
          : "Binding created. You can now add the first draft.");
        setSelected(rate);
        resource.refresh();
      }} />}
      <div className="admin-form"><label>Filter current page<input type="search" value={search} onChange={event => setSearch(event.target.value)} /></label></div>
      <RequestStatus resource={resource} />
      {resource.data && (records.length ? <div className="admin-table-wrap"><table className="admin-table">
        <thead><tr><th scope="col">Rate</th><th scope="col">Purpose</th></tr></thead>
        <tbody>{records.map(rate => <tr key={rate.id}><th scope="row">
          <button type="button" className="admin-table-link" aria-pressed={selected?.id === rate.id} onClick={() => setSelected(rate)}>{rate.id}</button>
        </th><td>{RATE_TYPES[rate.purpose] ?? rate.purpose}</td></tr>)}</tbody>
      </table></div> : <p className="admin-notice">{search ? "No rates match this page filter." : "No rate bindings on this page."}</p>)}
      <Pagination page={page} setPage={setPage} resource={resource} title="Rate binding pages" />
    </section>
    {selected ? <RateHistory key={selected.id} rate={selected} showRecipes={showRecipes} /> :
      <section className="admin-card"><h2>Revision history</h2><p className="admin-field-help">Select a rate binding to review its history, add a draft, or check dependencies.</p></section>}
  </div>;
}

function RecipeForm({ after, close }) {
  const [method, setMethod] = useState("");
  const [next, setNext] = useState(2);
  const [termIds, setTermIds] = useState([1]);
  const [offerId, setOfferId] = useState("");
  const offers = useResource("catalogue/offers?limit=100");
  const chosenOffer = (offers.data ?? []).find(offer => offer.id === offerId.trim());
  const rates = useResource("rates?limit=100");
  const mutation = useMutation();
  return <form className="admin-form" onSubmit={event => {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    const terms = termIds.map(id => ({
      rateId: fields[`rate-${id}`].trim(), unit: fields[`unit-${id}`], quantity: fields[`quantity-${id}`],
      components: fields[`components-${id}`].split(",").map(value => value.trim()).filter(Boolean),
    }));
    mutation.submit("recipes", recipePayload(fields, terms), after, "Recipe saved.");
  }}>
    <div className="admin-settings-grid">
      <label>Recipe ID<input name="id" required maxLength={120} pattern={idPattern} /></label>
      <label>Component selling offer ID<input name="offerId" value={offerId} onChange={event => setOfferId(event.target.value)}
        list="recipe-offers" required maxLength={120} pattern={idPattern} /></label>
      <datalist id="recipe-offers">{(offers.data ?? []).filter(offer => offer.active && offer.strategy === "COMPONENT_RATE")
        .map(offer => <option key={offer.id} value={offer.id}>{offer.name}</option>)}</datalist>
      <UnitInput label="Selling unit" />
      <label>Pricing adjustment<select name="adjustment" value={method} onChange={event => setMethod(event.target.value)}>
        <option value="">No adjustment</option><option value="markup">Markup fraction</option><option value="margin">Profit margin</option>
      </select></label>
      {method && <label>{method === "markup" ? "Markup fraction" : "Profit margin"}
        <input name="adjustmentValue" type="text" inputMode="decimal" required
          pattern={method === "markup" ? "[0-9]{1,4}(?:\\.[0-9]{1,6})?" : "0(?:\\.[0-9]{1,6})?"}
          placeholder="0.15" /></label>}
    </div>
    {chosenOffer?.includes?.length > 0 && <p className="admin-field-help">Cover these offer charge codes across the components: {chosenOffer.includes.join(", ")}.</p>}
    <datalist id="recipe-source-rates">{(rates.data ?? []).filter(rate => rate.resourceId && !rate.strategy)
      .map(rate => <option key={rate.id} value={rate.id}>{RATE_TYPES[rate.purpose] ?? rate.purpose}</option>)}</datalist>
    {termIds.map((id, index) => <fieldset className="admin-card admin-form" key={id}>
      <legend>Cost component {index + 1}</legend>
      <div className="admin-settings-grid">
        <label>Source rate ID<input name={`rate-${id}`} list="recipe-source-rates" required maxLength={120} pattern={idPattern} /></label>
        <label>Quantity per selling unit<input name={`quantity-${id}`} type="text" inputMode="decimal" required pattern="[0-9]{1,12}(?:\.[0-9]{1,8})?" /></label>
        <UnitInput name={`unit-${id}`} label="Source unit" />
        <label>Covered charges (comma separated)<input name={`components-${id}`} required maxLength={2400} /></label>
      </div>
      {termIds.length > 1 && <button type="button" className="admin-button admin-secondary" onClick={() => setTermIds(termIds.filter(term => term !== id))}>
        Remove component {index + 1}
      </button>}
    </fieldset>)}
    <MutationStatus mutation={mutation} />
    <div className="admin-actions">
      <button className="admin-button admin-secondary" type="button" disabled={termIds.length >= 40 || mutation.pending}
        onClick={() => { setTermIds([...termIds, next]); setNext(next + 1); }}>Add component</button>
      <button className="admin-button" disabled={mutation.pending}>{mutation.pending ? "Saving…" : "Save recipe"}</button>
      <button type="button" className="admin-button admin-secondary" disabled={mutation.pending} onClick={close}>Cancel</button>
    </div>
  </form>;
}

function RecipeDetail({ recipe, showRates }) {
  const mutation = useMutation();
  return <section className="admin-card">
    <h2>Recipe details</h2><p className="admin-field-help">{recipe.id} · Revision {recipe.revision}</p>
    <p>Offer {recipe.offerId} · Selling unit {recipe.definition?.unit ?? "—"}</p>
    {(recipe.terms ?? []).length > 0 && <div className="admin-table-wrap"><table className="admin-table">
      <thead><tr><th scope="col">Source rate</th><th scope="col">Quantity</th><th scope="col">Covered charges</th></tr></thead>
      <tbody>{recipe.terms.map(term => <tr key={term.resourceId}><th scope="row">{term.rateId}</th>
        <td>{term.quantity} {term.unit}</td><td>{recipe.definition?.coverage?.[term.resourceId]?.join(", ") || "—"}</td></tr>)}</tbody>
    </table></div>}
    <MutationStatus mutation={mutation} />
    <div className="admin-actions">
      <button type="button" className="admin-button" disabled={mutation.pending} onClick={() =>
        mutation.submit("recipes/" + encodeURIComponent(recipe.id) + "/drafts", {}, null,
          data => `Draft revision ${data.revision} created. Review the linked rate before publishing.`)}>
        {mutation.pending ? "Calculating…" : "Calculate draft"}</button>
      {mutation.message && <button type="button" className="admin-button admin-secondary" onClick={showRates}>Open rate bindings</button>}
    </div>
  </section>;
}

function Recipes({ showRates }) {
  const [page, setPage] = useState(0);
  const [chosen, setChosen] = useState(null);
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState("");
  const resource = useResource(listPath("recipes", page));
  return <div className="admin-settings-grid admin-pricing-split">
    <section className="admin-card" aria-label="Pricing recipes">
      <div className="admin-card-heading"><h2>Pricing recipes</h2>
        <button type="button" className="admin-button" aria-expanded={creating} onClick={() => { setCreating(!creating); setNotice(""); }}>New recipe</button>
      </div>
      {notice && <p className="admin-notice" role="status">{notice}</p>}
      {creating && <RecipeForm after={recipe => { resource.refresh(); setChosen(recipe); setCreating(false); setNotice("Recipe saved."); }}
        close={() => setCreating(false)} />}
      <RequestStatus resource={resource} />
      {resource.data && (resource.data.length ? <div className="admin-table-wrap"><table className="admin-table">
        <thead><tr><th scope="col">Recipe</th><th scope="col">Selling offer</th></tr></thead>
        <tbody>{resource.data.map(recipe => <tr key={recipe.id}><th scope="row">
          <button type="button" className="admin-table-link" aria-pressed={chosen?.id === recipe.id} onClick={() => setChosen(recipe)}>{recipe.id}</button>
        </th><td>{recipe.offerId}</td></tr>)}</tbody>
      </table></div> : <p className="admin-notice">No recipes on this page.</p>)}
      <Pagination page={page} setPage={setPage} resource={resource} title="Pricing recipe pages" />
    </section>
    {chosen ? <RecipeDetail key={chosen.id} recipe={chosen} showRates={showRates} /> :
      <section className="admin-card"><h2>Recipe details</h2><p className="admin-field-help">Select a recipe to inspect its costs or calculate a draft selling rate.</p></section>}
  </div>;
}

export function AdminPricing() {
  const [mode, setMode] = useState("rates");
  return <div className="admin-pricing">
    <div className="admin-actions admin-module-tabs" role="group" aria-label="Pricing views">
      <button type="button" aria-pressed={mode === "rates"} className={`admin-button${mode === "rates" ? "" : " admin-secondary"}`}
        onClick={() => setMode("rates")}>Rate bindings</button>
      <button type="button" aria-pressed={mode === "recipes"} className={`admin-button${mode === "recipes" ? "" : " admin-secondary"}`}
        onClick={() => setMode("recipes")}>Pricing recipes</button>
    </div>
    {mode === "rates" ? <Rates showRecipes={() => setMode("recipes")} /> : <Recipes showRates={() => setMode("rates")} />}
  </div>;
}
