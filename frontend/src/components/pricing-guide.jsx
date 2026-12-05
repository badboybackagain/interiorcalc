"use client";

import { useState } from "react";
import { formatEstimateAmount } from "@/lib/estimator-workflow";
import { scopeDescriptions, scopeIcons } from "@/lib/estimator-content";
import { EstimatorIcon } from "@/components/estimator-icon";
import Link from "next/link";

function Price({ value }) {
  return value == null ? "Not available" : formatEstimateAmount(value, "INR");
}

function Range({ estimate }) {
  if (estimate?.status !== "calculated") return <span className="guide-unavailable">Not yet priced</span>;
  return <span><Price value={estimate.minimum} /> – <Price value={estimate.maximum} /></span>;
}

const questions = [
  ["How is the estimate calculated?", "The estimator uses the property, scope, package and location you choose with the measurements and effective selling rates configured on the server. It shows an indicative range, not a final quotation."],
  ["What does each package include?", "Package descriptions and inclusions below come from the current estimator configuration. The estimate breakdown shows the services covered by your selected package and scope."],
  ["Can I estimate only selected rooms?", "Yes. Choose Specific rooms or areas in the scope step, then select the rooms or areas available for your property. The unlocked estimate shows a separate subtotal for each priced room."],
  ["Why is a property or package marked not yet priced?", "A compatible selling rate is not currently published for every required part of that combination. The calculator leaves incomplete combinations unavailable instead of guessing a price."],
  ["Is the estimate the final project price?", "No. It is an indicative range based on the configured reference layout and current pricing. Site measurements and the confirmed design scope are needed for a final quotation."],
  ["Why do I need to submit my contact details?", "Submitting the form stores your enquiry and a snapshot of the selections and estimate. The tailored estimate is shown after that submission succeeds."],
];

export function PricingGuide({ guide, options, selection }) {
  const locations = options.locations ?? [];
  const [guideLocation, setGuideLocation] = useState("");
  const locationId = locations.some(location => location.id === guideLocation) ? guideLocation :
    locations.some(location => location.id === selection.locationId) ? selection.locationId : locations[0]?.id;
  const propertyId = selection.propertyTypeId || "2-bhk";
  const packageId = selection.packageId || "premium";
  const selectedProperty = guide.properties.find(property => property.id === propertyId) ?? guide.properties[0];
  const roomReference = selectedProperty?.locations?.[locationId]?.[packageId];
  const roomReferences = roomReference?.rooms.filter(room => room.id !== "whole-property") ?? [];
  const serviceMap = new Map();
  for (const property of options.properties ?? []) {
    for (const scope of property.scopes ?? []) {
      const service = serviceMap.get(scope.id) ?? { ...scope, sectors: new Set() };
      service.sectors.add(property.sector);
      serviceMap.set(scope.id, service);
    }
  }
  const services = [...serviceMap.values()];

  return <div className="pricing-guide">
    <section className="guide-section services-section scroll-reveal" id="services" aria-labelledby="services-title">
      <div className="guide-heading scroll-reveal">
        <p className="estimator-eyebrow">Interior services</p>
        <h2 id="services-title">A considered scope for every kind of space</h2>
        <p>Start with the areas you want to transform. Choose a complete property estimate or focus on selected rooms and work areas.</p>
      </div>
      <div className="service-grid">
        {services.map((service, index) => <article className="service-card scroll-reveal" key={service.id}>
          <div className="service-card-top"><span>{String(index + 1).padStart(2, "0")}</span><EstimatorIcon name={scopeIcons[service.id] ?? "layers"} size={22} /></div>
          <h3>{service.name}</h3>
          <p>{scopeDescriptions[service.id] ?? "Choose this scope when it fits your property and available pricing."}</p>
          <small>{[...service.sectors].map(sector => sector === "commercial" ? "Office & retail" : "Homes").join(" · ")}</small>
        </article>)}
      </div>
      <p className="guide-note scroll-reveal">Available services and estimate coverage depend on your property and the current published pricing.</p>
      <Link className="service-link scroll-reveal" href="/calculator#estimator-workflow">Explore your project scope <EstimatorIcon name="right" size={16} /></Link>
    </section>

    <section className="guide-section scroll-reveal" id="price-guide" aria-labelledby="guide-title">
      <div className="guide-heading scroll-reveal">
        <p className="estimator-eyebrow">Interior cost guide</p>
        <h2 id="guide-title">Understand the range before you begin</h2>
        <p>Compare full-property reference ranges by property type and finish package. Your tailored estimate uses the selections in the calculator and stays locked until your enquiry is saved.</p>
      </div>
      <div className="guide-location" role="group" aria-label="Pricing guide location">
        <span>Reference location</span>
        {locations.map(location => <button key={location.id} type="button" aria-pressed={location.id === locationId}
          onClick={() => setGuideLocation(location.id)}>{location.name}</button>)}
      </div>
      <p className="guide-note scroll-reveal">Full property scope · {locations.find(location => location.id === locationId)?.name ?? "Pune"} reference · amounts are indicative and backend-priced.
        {guide.demo && <strong> Development data only.</strong>}</p>
      <div className="guide-table-wrap scroll-reveal" role="region" aria-label="Indicative price ranges by property and package" tabIndex="0">
        <table className="guide-table">
          <thead><tr><th scope="col">Property</th>{options.packages.map(tier => <th key={tier.id} scope="col">{tier.name}</th>)}</tr></thead>
          <tbody>{guide.properties.map(property => <tr key={property.id}>
            <th scope="row">{property.name}</th>
            {options.packages.map(tier => <td key={tier.id}><Range estimate={property.locations?.[locationId]?.[tier.id]} /></td>)}
          </tr>)}</tbody>
        </table>
      </div>
      <p className="guide-note scroll-reveal">Ranges use the configured full-property reference layouts and current effective selling rates. They do not replace your tailored estimate or final site quotation.</p>
    </section>

    <section className="guide-section scroll-reveal" aria-labelledby="packages-title">
      <div className="guide-heading scroll-reveal"><p className="estimator-eyebrow">Compare finish packages</p><h2 id="packages-title">What changes between packages?</h2></div>
      <div className="guide-package-grid">{options.packages.map((tier, index) => <article className="guide-package scroll-reveal" key={tier.id}>
        <p className="guide-package-index">0{index + 1}</p><h3>{tier.name}</h3><p>{tier.description}</p>
        {tier.inclusions?.length > 0 ? <ul>{tier.inclusions.map(item => <li key={item}>{item}</li>)}</ul> : <p className="guide-note">Inclusions will appear when configured.</p>}
      </article>)}</div>
    </section>

    <section className="guide-section scroll-reveal" aria-labelledby="rooms-title">
      <div className="guide-heading scroll-reveal">
        <p className="estimator-eyebrow">Room-by-room guidance</p><h2 id="rooms-title">See what contributes to the range</h2>
        <p>{selectedProperty?.name ?? "Your property"} · {options.packages.find(tier => tier.id === packageId)?.name ?? "Selected package"} · {locations.find(location => location.id === locationId)?.name ?? "Pune"}</p>
        <p>These are full-home reference-layout contributions. Your selected scope and room subtotals appear in the tailored estimate after your enquiry is saved.</p>
      </div>
      {roomReference?.status === "calculated" && roomReferences.length > 0 ? <div className="guide-room-grid">
        {roomReferences.map(room => <article className="guide-room-card scroll-reveal" key={room.id}><h3>{room.name}</h3>
          <p><Price value={room.minimum} /> – <Price value={room.maximum} /></p><small>Indicative room contribution</small></article>)}
      </div> : <p className="guide-empty scroll-reveal">Room-level reference pricing is unavailable for this combination. When a tailored estimate is available, its priced room subtotals appear after the enquiry is saved.</p>}
    </section>

    <section className="guide-section guide-faq scroll-reveal" id="common-questions" aria-labelledby="faq-title">
      <div className="guide-heading scroll-reveal"><p className="estimator-eyebrow">Cost FAQ</p><h2 id="faq-title">Common questions</h2></div>
      {questions.map(([question, answer]) => <details className="scroll-reveal" key={question}
        onPointerEnter={event => { if (event.pointerType === "mouse") event.currentTarget.open = true; }}
        onPointerLeave={event => { if (event.pointerType === "mouse") event.currentTarget.open = false; }}>
        <summary>{question}</summary><p>{answer}</p>
      </details>)}
    </section>
  </div>;
}
