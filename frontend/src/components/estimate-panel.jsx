import { EstimatorIcon } from "@/components/estimator-icon";
import { formatEstimateAmount } from "@/lib/estimator-workflow";

export function EstimateRange({ estimate }) {
  const format = value => formatEstimateAmount(value, estimate.currency);
  return <span className="estimate-range">{format(estimate.minimum)}{estimate.minimum !== estimate.maximum &&
    <><span className="range-divider">–</span>{format(estimate.maximum)}</>}</span>;
}

function RangeCaption({ estimate }) {
  return <p className="estimate-caption">{estimate.pricingMode === "fixed" ? "Total for the selected scope" : "Indicative range"}
    {estimate.demo ? " · Development estimate" : ""}</p>;
}

export function ResultRange({ estimate }) {
  return <section className="estimate-panel-top result-investment" aria-labelledby="result-investment-title">
    <div className="estimate-kicker">
      <h3 id="result-investment-title">Your estimated investment</h3>
      <EstimatorIcon name="check" size={18} />
    </div>
    <p className="estimate-value"><EstimateRange estimate={estimate} /></p>
    <RangeCaption estimate={estimate} />
  </section>;
}

export function EstimatePanel({ model, estimate }) {
  const roomNames = estimate
    ? estimate.rooms.filter(room => estimate.requirements.roomIds.includes(room.id)).map(room => room.name)
    : model.rooms.map(room => room.name);
  const requirement = estimate?.requirements;
  const rows = [
    ["Property", requirement?.property.name ?? model.property?.name],
    ["Scope", requirement?.scope.name ?? model.scope?.name],
    ["Finish package", requirement?.package.name ?? model.tier?.name],
    ["Location", requirement?.location.name ?? model.location?.name],
  ];
  return <aside className={"estimate-panel" + (estimate ? " estimate-unlocked" : "")} id="estimate-summary"
    aria-labelledby={estimate ? "estimate-selections-title" : "estimate-title"}>
    {!estimate && <div className="estimate-panel-top">
      <div className="estimate-kicker">
        <span id="estimate-title">Your estimate</span>
        <EstimatorIcon name="lock" size={18} />
      </div>
      <p className="estimate-value">Estimate locked</p>
      <p className="estimate-caption">Submit your contact details to see your price range.</p>
    </div>}
    <div className="estimate-panel-body">
      <h3 id="estimate-selections-title">Your selections</h3>
      <dl className="estimate-selections">
        {rows.map(([label, value]) => <div key={label}>
          <dt>{label}</dt><dd className={value ? undefined : "selection-empty"}>{value ?? "Not selected"}</dd>
        </div>)}
        {roomNames.length > 0 && model.scope?.requiresRoomSelection && <div><dt>Areas</dt><dd>{roomNames.join(", ")}</dd></div>}
      </dl>
      <p className="estimate-footnote">Final pricing depends on site measurements and the confirmed scope.</p>
    </div>
  </aside>;
}

export function EstimateBreakdown({ estimate }) {
  const included = estimate.requirements.package.inclusions;
  return <>
    {included.length > 0 && <section className="result-section" aria-labelledby="package-includes">
      <h3 id="package-includes">Package inclusions</h3>
      <ul className="result-inclusions">
        {included.map((item, index) => <li key={index}><EstimatorIcon name="check" size={17} />{item}</li>)}
      </ul>
    </section>}
    {estimate.rooms.length > 0 && <section className="result-section" aria-labelledby="room-breakdown">
      <h3 id="room-breakdown">Room-wise breakdown</h3>
      <div className="room-breakdown">
        {estimate.rooms.map((room, index) => <details key={room.id} open={index === 0}>
          <summary>
            <span>{room.name}</span>
            {room.subtotal != null && <strong>{formatEstimateAmount(room.subtotal, estimate.currency)}</strong>}
          </summary>
          <ul className="room-services">
            {room.services.map((service, index) => <li key={index}>
              <span>{service.name}{service.quantity && ` × ${service.quantity}`}{service.amount != null && <strong className="room-service-amount">{formatEstimateAmount(service.amount, estimate.currency)}</strong>}</span>
              {(service.material || service.finish) && <small>{[service.material, service.finish].filter(Boolean).join(" · ")}</small>}
            </li>)}
          </ul>
        </details>)}
      </div>
    </section>}
    {estimate.assumptions?.length > 0 && <details className="estimate-notes">
      <summary>Estimate assumptions</summary>
      <ul>{estimate.assumptions.map((note, index) => <li key={index}>{note}</li>)}</ul>
    </details>}
  </>;
}
