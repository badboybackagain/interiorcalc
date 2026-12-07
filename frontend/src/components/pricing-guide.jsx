"use client";

import { useState } from "react";
import { formatEstimateAmount } from "@/lib/estimator-workflow";
import { scopeDescriptions, scopeIcons } from "@/lib/estimator-content";
import { EstimatorIcon } from "@/components/estimator-icon";
import { EstimatorJumpLink } from "@/components/estimator-jump-link";

function Price({ value }) {
  return value == null ? "Not available" : formatEstimateAmount(value, "INR");
}

function Range({ range }) {
  if (!range) return <span className="guide-unavailable">Not yet priced</span>;
  return <span><Price value={range.minimum} /> – <Price value={range.maximum} /></span>;
}

function GuideHeading({ id, section, children }) {
  return <div className="guide-heading scroll-reveal">
    <p className="estimator-eyebrow">{section.eyebrow}</p>
    <h2 id={id}>{section.title}</h2>
    {children}
    {section.description && <p>{section.description}</p>}
  </div>;
}

export function PricingGuide({ guide, options, selection, sections, questions, roomGuideStatus, retryRoomGuide }) {
  const locations = options.locations ?? [];
  const [guideLocation, setGuideLocation] = useState("");
  const locationId = locations.some(location => location.id === guideLocation) ? guideLocation :
    locations.some(location => location.id === selection.locationId) ? selection.locationId : locations[0]?.id;
  const propertyId = selection.propertyTypeId || "2-bhk";
  const packageId = selection.packageId || "premium";
  const selectedProperty = options.properties.find(property => property.id === propertyId) ?? options.properties[0];
  const roomReference = guide?.properties.find(property => property.id === selectedProperty?.id)?.locations?.[locationId]?.[packageId];
  const roomReferences = roomReference?.rooms.filter(room => room.id !== "whole-property") ?? [];
  const publishedPrices = new Map((options.referencePrices ?? []).filter(row => row.locationId === locationId)
    .map(row => [`${row.propertyTypeId}/${row.packageId}`, row]));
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
      <GuideHeading id="services-title" section={sections.services} />
      <div className="service-grid">
        {services.map(service => <article className="service-card scroll-reveal" key={service.id}>
          <div className="service-card-top"><EstimatorIcon name={scopeIcons[service.id] ?? "layers"} size={22} /></div>
          <h3>{service.name}</h3>
          <p>{scopeDescriptions[service.id] ?? "Choose this scope when it fits your property and available pricing."}</p>
          <small>{[...service.sectors].map(sector => sector === "commercial" ? "Office & retail" : "Homes").join(" · ")}</small>
        </article>)}
      </div>
      <p className="guide-note scroll-reveal">Available services and estimate coverage depend on your property and the current published pricing.</p>
      <EstimatorJumpLink className="service-link scroll-reveal">Explore your project scope <EstimatorIcon name="right" size={16} /></EstimatorJumpLink>
    </section>

    <section className="guide-section scroll-reveal" id="price-guide" aria-labelledby="guide-title">
      <GuideHeading id="guide-title" section={sections.pricing} />
      <div className="guide-location" role="group" aria-label="Pricing guide location">
        <span>Reference location</span>
        {locations.map(location => <button key={location.id} type="button" aria-pressed={location.id === locationId}
          onClick={() => setGuideLocation(location.id)}>{location.name}</button>)}
      </div>
      <p className="guide-note scroll-reveal">Full property scope · {locations.find(location => location.id === locationId)?.name} · Published reference ranges</p>
      <div className="guide-table-wrap scroll-reveal" role="region" aria-label="Indicative price ranges by property and package" tabIndex="0">
        <table className="guide-table">
          <thead><tr><th scope="col">Property</th>{options.packages.map(tier => <th key={tier.id} scope="col">{tier.name}</th>)}</tr></thead>
          <tbody>{options.properties.map(property => <tr key={property.id}>
            <th scope="row">{property.name}</th>
            {options.packages.map(tier => <td key={tier.id}><Range range={publishedPrices.get(`${property.id}/${tier.id}`)} /></td>)}
          </tr>)}</tbody>
        </table>
      </div>
      <p className="guide-note scroll-reveal">These published ranges are for planning. Use the estimator for a range based on your selections.</p>
    </section>

    <section className="guide-section scroll-reveal" aria-labelledby="packages-title">
      <GuideHeading id="packages-title" section={sections.packages} />
      <div className="guide-package-grid">{options.packages.map(tier => <article className="guide-package scroll-reveal" key={tier.id}>
        <h3>{tier.name}</h3><p>{tier.description}</p>
        {tier.inclusions?.length > 0 ? <ul>{tier.inclusions.map(item => <li key={item}>{item}</li>)}</ul> : <p className="guide-note">Inclusions will appear when configured.</p>}
      </article>)}</div>
    </section>

    <section className="guide-section scroll-reveal" aria-labelledby="rooms-title">
      <GuideHeading id="rooms-title" section={sections.rooms}>
        <p>{selectedProperty?.name ?? "Your property"} · {options.packages.find(tier => tier.id === packageId)?.name ?? "Selected package"} · {locations.find(location => location.id === locationId)?.name ?? "Pune"}</p>
      </GuideHeading>
      {roomGuideStatus === "loading" ? <p role="status" className="guide-note">Loading room-level guidance…</p> : roomGuideStatus === "error" ? <div className="guide-empty">
        <p>Room-level guidance is temporarily unavailable.</p><button type="button" className="est-secondary" onClick={retryRoomGuide}>Try again</button>
      </div> : guide?.pricingMode === "fixed" ? <p className="guide-empty">Your room and service prices appear on your saved quotation.</p>
      : roomReference?.status === "calculated" && roomReferences.length > 0 ? <div className="guide-room-grid">
        {roomReferences.map(room => <article className="guide-room-card scroll-reveal" key={room.id}><h3>{room.name}</h3>
          <p><Price value={room.minimum} /> – <Price value={room.maximum} /></p><small>Indicative room contribution</small></article>)}
      </div> : <p className="guide-empty scroll-reveal">Room-level reference pricing is unavailable for this combination. When a tailored estimate is available, its priced room subtotals appear after the enquiry is saved.</p>}
      {roomReference?.status === "calculated" && roomReferences.length > 0 && <p className="guide-note">Room figures are calculated separately from the published property ranges.{guide.demo && <strong> Development data only.</strong>}</p>}
    </section>

    {questions.length > 0 && <section className="guide-section guide-faq scroll-reveal" id="common-questions" aria-labelledby="faq-title">
      <GuideHeading id="faq-title" section={sections.faq} />
      {questions.map(({ question, answer }, index) => <details className="scroll-reveal" key={index}
        onPointerEnter={event => { if (event.pointerType === "mouse") event.currentTarget.open = true; }}
        onPointerLeave={event => { if (event.pointerType === "mouse") event.currentTarget.open = false; }}>
        <summary>{question}</summary><p>{answer}</p>
      </details>)}
    </section>}
  </div>;
}
