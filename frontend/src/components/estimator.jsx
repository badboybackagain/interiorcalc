"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { EstimateBreakdown, EstimatePanel, ResultRange } from "@/components/estimate-panel";
import { CustomerQuotation } from "@/components/customer-quotation";
import { RoomItemChoices } from "@/components/room-item-choices";
import { EstimatorIcon } from "@/components/estimator-icon";
import { PricingGuide } from "@/components/pricing-guide";
import { api } from "@/lib/api";
import { scopeDescriptions, scopeIcons } from "@/lib/estimator-content";
import { canContinue, estimateForm, initialContact, resolveSelections, roomSelectionLimit, scopeGaps, submissionIntent,
  transitionDirection, validateContact, otpAction, canResendOtp, estimatorSubmissionProblem, providerRetryAt } from "@/lib/estimator-workflow";
import { useEstimator } from "@/store/estimator";

const steps = [
  { name: "Property", title: "What are you designing?", hint: "Choose the property that best fits your project." },
  { name: "Scope", title: "What would you like to include?", hint: "Choose the extent of work you want estimated." },
  { name: "Package", title: "Choose a finish package", hint: "Compare the finish choices and services included in each package." },
  { name: "Location", title: "Where is your project?", hint: "Choose the city or region where the work will take place." },
  { name: "Contact", title: "Where can we reach you?", hint: "Share your contact details to unlock your indicative estimate." },
];
const guideIcons = ["buildings", "house", "layers", "pin", "lock"];
const propertyIcons = { villa: "house", bungalow: "house", penthouse: "tower", office: "office", retail: "retail" };
const contactFields = [
  { key: "name", label: "Full name", placeholder: "Enter your name", autoComplete: "name", maxLength: 120 },
  { key: "whatsappNumber", label: "WhatsApp number", placeholder: "Enter your WhatsApp number",
    hint: "For Indian numbers, enter 10 digits. For international numbers, include the country code.",
    type: "tel", autoComplete: "tel", maxLength: 32 },
  { key: "locality", label: "Area, locality or society", placeholder: "Enter your local area", maxLength: 160, optional: true },
];

function Hero({ hero }) {
  return <section className="estimator-hero scroll-reveal" aria-labelledby="estimator-title">
    <div className="estimator-intro">
      <p className="estimator-eyebrow">{hero.eyebrow}</p>
      <h1 id="estimator-title">{hero.title}</h1>
      {hero.description && <p>{hero.description}</p>}
    </div>
    <div className="estimator-hero-image">
      <Image src={hero.imageUrl || "/interiors-estimator.webp"} alt={hero.imageAlt}
        fill preload unoptimized={Boolean(hero.imageUrl)} sizes="(max-width: 720px) 100vw, 54vw" />
    </div>
  </section>;
}

function EstimateGuide({ guide, contactLinks }) {
  const guideActions = [
    { label: "Contact on WhatsApp", icon: "chat", tone: "whatsapp", href: contactLinks?.whatsappUrl },
    { label: "Book a consultation", icon: "calendar", tone: "consultation", href: contactLinks?.consultationUrl },
  ];
  return <section className="estimate-guide scroll-reveal" id="how-it-works" aria-labelledby="how-it-works-title">
    <div className="estimate-guide-header">
      <p className="estimator-eyebrow">{guide.eyebrow}</p>
      <h2 id="how-it-works-title">{guide.title}</h2>
      {guide.description && <p>{guide.description}</p>}
    </div>
    <ol className="estimate-guide-steps" role="list">
      {guide.steps.map(({ title, description }, index) => <li className="estimate-guide-step scroll-reveal" key={guideIcons[index]}>
        <div className="estimate-guide-step-top">
          <EstimatorIcon name={guideIcons[index]} size={21} />
          <span aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
        </div>
        <h3>{title}</h3>
        <p>{description}</p>
      </li>)}
    </ol>
    <div className="estimate-guide-actions scroll-reveal">
      {guideActions.map(({ label, icon, tone, href }) => {
        const className = `estimate-guide-action estimate-guide-action--${tone}`;
        const content = <><EstimatorIcon name={icon} size={17} />{label}</>;
        return href ? <a key={tone} className={className} href={href} target="_blank" rel="noopener noreferrer">{content}</a>
          : <button key={tone} className={className} type="button" disabled>{content}</button>;
      })}
    </div>
    {contactLinks && guideActions.some(({ href }) => !href) && <p className="estimate-guide-note">Dimmed contact options are currently unavailable.</p>}
    {guide.note && <p className="estimate-guide-note">{guide.note}</p>}
  </section>;
}

function Progress({ step, complete, busy, navigate }) {
  return <nav className="estimator-progress" aria-label="Estimate progress">
    <ol>
      {steps.map(({ name }, index) => {
        const number = index + 1;
        const done = complete || number < step;
        return <li key={name}>
          <button type="button" className={done ? "step-done" : undefined} aria-current={!complete && number === step ? "step" : undefined}
            disabled={complete || number >= step || busy} onClick={() => navigate(number)}>
            <span className="step-number">{done ? <EstimatorIcon name="check" size={14} /> : number}</span>
            <span>{name}</span>
          </button>
        </li>;
      })}
    </ol>
  </nav>;
}

function ChoiceGrid({ legend, name, items, value, choose, icon, className = "" }) {
  return <fieldset className={"choice-grid choice-grid--" + name + " " + className}>
    <legend className="sr-only">{legend}</legend>
    {items.map(item => <label key={item.id} className={"choice-card " + (name === "property" ? "property-card" : "") +
      (name === "scope" ? " scope-card" : "") + (name === "package" ? " package-card package-card--" + item.id : "") +
      (name === "location" ? " location-card" : "")}>
      <input className="sr-only" type="radio" name={name} value={item.id} aria-labelledby={"option-" + name + "-" + item.id}
        checked={value === item.id} onChange={() => choose(item.id)}
        aria-describedby={[item.description && "help-" + item.id, item.inclusions?.length && "includes-" + item.id].filter(Boolean).join(" ") || undefined} />
      <span className="choice-top">
        {icon && <EstimatorIcon name={icon(item)} size={22} className="choice-icon" />}
        <span className="choice-marker" aria-hidden="true" />
      </span>
      {name === "property" && <>
        {icon && <EstimatorIcon name={icon(item)} size={116} className="property-watermark" />}
        <span className="property-meta">{item.sector === "commercial" ? "Commercial" : "Residential"}</span>
      </>}
      {name === "package" && <span className="finish-preview"><span>Illustrative palette</span><span className="finish-swatch" aria-hidden="true"><i /><i /><i /></span></span>}
      <span className="choice-title" id={"option-" + name + "-" + item.id}>{item.name}</span>
      {item.description && <span className="choice-description" id={"help-" + item.id}>{item.description}</span>}
      {item.inclusions?.length > 0 && <span className="choice-inclusions" id={"includes-" + item.id}>
        {item.inclusions.map((inclusion, index) => <span key={index}><EstimatorIcon name="check" size={14} />{inclusion}</span>)}
      </span>}
    </label>)}
  </fieldset>;
}

function PropertyChoices({ properties, property, choose }) {
  return <>
    <ChoiceGrid legend="Property type" name="property" items={properties} value={property?.id}
      choose={id => choose("propertyTypeId", id)} icon={item => propertyIcons[item.id] ?? "buildings"} className="properties-grid" />
    {property?.itemPreview?.length > 0 && <section className="room-item-section" aria-labelledby="property-items-title">
      <h3 id="property-items-title">{property.name} rooms and items</h3>
      <p>{property.items ? "Choose the items you want in the next step." : "Item selection becomes available when fixed pricing is activated."}</p>
      <ul className="property-item-preview">{property.itemPreview.map(({ name, items }, index) => <li key={index}>
        <strong>{name}</strong><span>{items.join(", ")}</span>
      </li>)}</ul>
    </section>}
  </>;
}

function ScopeChoices({ model, selection, choose }) {
  const gaps = scopeGaps(model);
  const areaLabel = model.property.sector === "commercial" ? "Areas" : "Rooms";
  return <>
    <ChoiceGrid legend="Project scope" name="scope" value={selection.scopeId}
      choose={id => choose("scopeId", id)} icon={item => scopeIcons[item.id] ?? "layers"}
      items={model.property.scopes.map(scope => ({ ...scope, description: scope.description || scopeDescriptions[scope.id] }))} />
    {model.scope?.requiresRoomSelection && <fieldset className="room-choices">
      <legend>{areaLabel} to include</legend>
      {model.property.rooms.length > roomSelectionLimit && <p className="room-limit">Choose up to {roomSelectionLimit} {areaLabel.toLowerCase()}.</p>}
      <div className="room-choice-grid">
        {model.property.rooms.map(room => {
          const selected = selection.roomIds.includes(room.id);
          return <label key={room.id} className="room-choice">
            <input type="checkbox" checked={selected} disabled={!selected && selection.roomIds.length >= roomSelectionLimit}
              onChange={() => choose("roomIds", selected
              ? selection.roomIds.filter(id => id !== room.id) : [...selection.roomIds, room.id])} />
            <span>{room.name}{room.coverageGap && <small>Pricing unavailable</small>}</span>
          </label>;
        })}
      </div>
    </fieldset>}
    {model.scope && model.roomItems && (model.roomItems.length > 0 ? <section className="room-item-section" aria-labelledby="room-item-title">
      <h3 id="room-item-title">Choose items by {model.property.sector === "commercial" ? "area" : "room"}</h3>
      <p>Tick the items you want or choose a quantity. Untick an item or set it to “Not included” to remove it from your quotation.</p>
      <RoomItemChoices rooms={model.property.rooms} items={model.roomItems} selected={model.selectedItems}
        onChange={items => choose("items", items)} pricedItems={model.pricedItems} />
    </section> : !model.scope.requiresRoomSelection && <p className="guide-note">There are no selectable items for this scope.</p>)}
    {gaps.length > 0 && <div className="estimator-alert" role="status">
      <strong>This scope can’t be estimated yet.</strong>
      {gaps.map(gap => <p key={gap}>{gap}</p>)}
      <p>Try selecting only the areas with pricing.</p>
    </div>}
  </>;
}

function ContactFields({ contact, setField, errors, notice, busy, website, setWebsite }) {
  return <fieldset className="contact-fields" disabled={busy}>
    <legend className="sr-only">Contact details</legend>
    <div className="estimator-trap" aria-hidden="true" inert><input name="website" tabIndex={-1} autoComplete="off" value={website} onChange={event => setWebsite(event.target.value)} /></div>
    <p className="sr-only" role="alert">{Object.values(errors).filter(Boolean).join(" ")}</p>
    {contactFields.map(({ key, label, placeholder, hint, type = "text", autoComplete, maxLength, optional }) => <label key={key} htmlFor={key}>
      <span id={key + "-label"}>{label}{optional && <small>Optional</small>}</span>
      <input id={key} name={key} type={type} autoComplete={autoComplete} placeholder={placeholder} maxLength={maxLength}
        required={!optional} value={contact[key]} onChange={event => setField(key, event.target.value)}
        aria-labelledby={key + "-label"} aria-invalid={Boolean(errors[key])}
        aria-describedby={[hint && key + "-hint", errors[key] && key + "-error"].filter(Boolean).join(" ") || undefined} />
      {hint && <small className="field-hint" id={key + "-hint"}>{hint}</small>}
      {errors[key] && <small className="field-error" id={key + "-error"}>{errors[key]}</small>}
    </label>)}
    <label className="contact-consent" htmlFor="consent">
      <input id="consent" name="consent" type="checkbox" required checked={contact.consent}
        onChange={event => setField("consent", event.target.checked)} aria-invalid={Boolean(errors.consent)}
        aria-labelledby="consent-label" aria-describedby={errors.consent ? "consent-error" : undefined} />
      <span><span id="consent-label">{notice}</span>{errors.consent && <small className="field-error" id="consent-error">{errors.consent}</small>}</span>
    </label>
  </fieldset>;
}

function OtpFields({ verification, code, setCode, onCodeReady, onChangeNumber, onResend, onRestartCode, seconds, expired, busy }) {
  const [alternate, setAlternate] = useState(false);
  function changeCode(raw) {
    const next = raw.replace(/\D/g, "");
    if (next.length > 10) return;
    setCode(next);
    if (!alternate && next.length === 6) onCodeReady(next);
    if (next.length > 6) setAlternate(true);
  }
  if (verification.status === "approved" && !expired) return <section className="whatsapp-otp" aria-label="WhatsApp verification">
    <p>WhatsApp number verified. You can retry saving your enquiry.</p>
    <div className="otp-secondary-actions"><button type="button" disabled={busy} onClick={onChangeNumber}>Change number</button></div>
  </section>;
  const canRequestResend = verification.sendsRemaining !== 0;
  return <section className="whatsapp-otp" aria-label="WhatsApp verification">
    <p>A verification code was sent to <strong>{verification.whatsappNumber}</strong>.</p>
    <label htmlFor="whatsapp-otp-code">WhatsApp verification code</label>
    <div className={alternate ? "otp-entry" : "otp-entry otp-entry--slots"}>
      {!alternate && <div className="otp-slots" aria-hidden="true">{Array.from({ length: 6 }, (_, index) => <span key={index} data-active={index === code.length}>{code[index] ?? "·"}</span>)}</div>}
      <input id="whatsapp-otp-code" name="otp" type="text" inputMode="numeric" autoComplete="one-time-code"
        autoFocus value={code} disabled={busy || expired} onChange={event => changeCode(event.target.value)}
        onPaste={event => { event.preventDefault(); changeCode(event.clipboardData.getData("text")); }} />
    </div>
    {busy && <p className="otp-verifying" role="status">Verifying your code…</p>}
    {verification.attemptsRemaining != null && !expired && <p>Attempts remaining: {verification.attemptsRemaining}</p>}
    {expired ? <p role="status">This code can no longer be used. Send a new code to continue.</p> :
      canRequestResend && seconds > 0 && <p className="otp-countdown">You can request another code in {seconds}s.</p>}
    <div className="otp-secondary-actions">
      {!expired && canRequestResend && <button type="button" disabled={busy || !canResendOtp(verification, seconds, expired)} onClick={onResend}>Resend code</button>}
      {!expired && !canRequestResend && <button type="button" disabled={busy} onClick={onRestartCode}>Request a new code</button>}
      {!expired && !alternate && <button type="button" disabled={busy} onClick={() => setAlternate(true)}>I received a different code length</button>}
      {!expired && alternate && <button type="button" disabled={busy || code.length < 4} onClick={() => onCodeReady(code)}>Use this code</button>}
      <button type="button" disabled={busy} onClick={onChangeNumber}>Change number</button>
    </div>
  </section>;
}

export function Estimator({ content }) {
  const selection = useEstimator(state => state.selection);
  const step = useEstimator(state => state.step);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [resource, setResource] = useState({ status: "loading" });
  const [guideResource, setGuideResource] = useState({ status: "loading" });
  const [contact, setContact] = useState(initialContact);
  const [website, setWebsite] = useState("");
  const [errors, setErrors] = useState({});
  const [issue, setIssue] = useState("");
  const [receipt, setReceipt] = useState(null);
  const [verification, setVerification] = useState(null);
  const [otpCode, setOtpCode] = useState("");
  const [resendSeconds, setResendSeconds] = useState(0);
  const [retryAt, setRetryAt] = useState(0);
  const [retrySeconds, setRetrySeconds] = useState(0);
  const [otpExpired, setOtpExpired] = useState(false);
  const [busy, setBusy] = useState(false);
  const [direction, setDirection] = useState("forward");
  const inFlight = useRef(null);
  const pendingSubmissions = useRef(new Map());
  const activeSubmission = useRef(null);
  const resendKey = useRef(null);
  const heading = useRef(null);
  const shouldFocus = useRef(false);
  const invalidField = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    api("/estimates/guide", { signal: controller.signal }).then(guide => {
      if (!controller.signal.aborted) setGuideResource({ status: "ready", guide });
    }).catch(() => {
      if (!controller.signal.aborted) setGuideResource({ status: "error" });
    });
    Promise.all([
      Promise.resolve(useEstimator.persist?.rehydrate()).catch(() => {}),
      api("/estimates/options", { signal: controller.signal }),
    ]).then(([, options]) => {
      if (controller.signal.aborted) return;
      if (!options?.properties?.length || !options?.packages?.length || !options?.locations?.length || !options?.contactConsent?.text) {
        setResource({ status: "empty" });
        return;
      }
      useEstimator.getState().reconcile(options);
      setResource({ status: "ready", options });
    }).catch(() => {
      if (!controller.signal.aborted) setResource({ status: "error" });
    });
    return () => controller.abort();
  }, [loadAttempt]);

  useEffect(() => () => inFlight.current?.abort(), []);

  useEffect(() => {
    if (!retryAt) return;
    const interval = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((retryAt - Date.now()) / 1000));
      setRetrySeconds(remaining);
      if (!remaining) clearInterval(interval);
    }, 1000);
    return () => clearInterval(interval);
  }, [retryAt]);

  useEffect(() => {
    if (!verification || verification.status !== "pending") return;
    const update = () => {
      setResendSeconds(verification.nextResendAt ? Math.max(0, Math.ceil((Date.parse(verification.nextResendAt) - Date.now()) / 1000)) : 0);
      setOtpExpired(Date.parse(verification.expiresAt) <= Date.now());
    };
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [verification]);

  useEffect(() => {
    if (shouldFocus.current && heading.current) {
      shouldFocus.current = false;
      heading.current.focus({ preventScroll: true });
      heading.current.scrollIntoView({ block: receipt ? "start" : "nearest", inline: "nearest" });
    }
  }, [step, receipt]);

  useEffect(() => {
    if (invalidField.current) {
      document.getElementById(invalidField.current)?.focus();
      invalidField.current = null;
    }
  }, [errors]);

  const ready = resource.status === "ready";
  const options = resource.options ?? {};
  const model = resolveSelections(options, selection);
  const estimate = receipt?.estimate;
  const current = steps[step - 1];

  function navigate(next) {
    if (inFlight.current) return;
    setDirection(transitionDirection(step, next));
    shouldFocus.current = true;
    setIssue("");
    useEstimator.getState().goTo(next);
  }

  function choose(field, value) {
    clearVerification();
    useEstimator.getState().choose(field, value);
    setReceipt(null);
    setIssue("");
  }

  function setField(field, value) {
    clearVerification();
    setContact(previous => ({ ...previous, [field]: value }));
    setErrors(previous => ({ ...previous, [field]: undefined }));
  }

  function restart() {
    shouldFocus.current = true;
    pendingSubmissions.current.clear();
    clearVerification();
    setReceipt(null);
    setContact(initialContact());
    setErrors({});
    setIssue("");
    useEstimator.getState().reset();
  }

  function clearVerification() {
    if (verification?.verificationId) api(`/otp/${verification.verificationId}/cancel`, { body: {} }).catch(() => {});
    pendingSubmissions.current.clear();
    setVerification(null);
    setOtpCode("");
    resendKey.current = null;
    setOtpExpired(false);
    setResendSeconds(0);
    activeSubmission.current = null;
  }

  function changeNumber() {
    clearVerification();
    setIssue("");
    requestAnimationFrame(() => document.getElementById("whatsappNumber")?.focus());
  }

  async function resendOtp() {
    if (!verification?.verificationId || inFlight.current || resendSeconds > 0) return;
    const controller = new AbortController();
    inFlight.current = controller;
    setBusy(true);
    setIssue("");
    try {
      resendKey.current ??= crypto.randomUUID();
      const updated = await api(`/otp/${verification.verificationId}/resend`, { body: { website }, idempotencyKey: resendKey.current, signal: controller.signal });
      resendKey.current = null;
      if (!controller.signal.aborted) {
        setVerification(current => ({ ...current, ...updated }));
        setResendSeconds(updated.nextResendAt ? Math.max(0, Math.ceil((Date.parse(updated.nextResendAt) - Date.now()) / 1000)) : 0);
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        if (error.status && error.status < 500) resendKey.current = null;
        if (error.status === 410) setOtpExpired(true);
        const next = providerRetryAt(error.retryAfter);
        if (next) {
          setResendSeconds(Math.ceil((next - Date.now()) / 1000));
          setVerification(current => ({ ...current, nextResendAt: new Date(next).toISOString() }));
        }
        if (error.scope === "max_sends") setVerification(current => ({ ...current, sendsRemaining: 0 }));
        setIssue(estimatorSubmissionProblem(error));
      }
    } finally {
      inFlight.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  async function submit(event, enteredCode) {
    event?.preventDefault();
    if (inFlight.current || !canContinue(step, model) || (step === 5 && Date.now() < retryAt)) return;
    if (step < 5) {
      navigate(step + 1);
      return;
    }
    const fieldErrors = validateContact(contact);
    invalidField.current = Object.keys(fieldErrors)[0] ?? null;
    setErrors(fieldErrors);
    if (invalidField.current) return;
    const body = estimateForm(options, selection, contact);
    if (!body) return;
    const controller = new AbortController();
    inFlight.current = controller;
    setBusy(true);
    setIssue("");
    try {
      let intent = pendingSubmissions.current.get(JSON.stringify(body));
      const expired = otpExpired || (verification?.status === "pending" && Date.parse(verification.expiresAt) <= Date.now());
      let currentVerification = verification;
      if (expired && verification?.status === "pending") {
        const status = await api(`/otp/${verification.verificationId}`, { signal: controller.signal });
        if (status.status === "approved") {
          currentVerification = { ...verification, ...status };
          setVerification(currentVerification);
          setOtpExpired(false);
        }
      }
      const action = otpAction(currentVerification, expired && currentVerification?.status !== "approved");
      const verificationClosed = currentVerification && action === "send";
      if (!intent || verificationClosed) {
        intent = { key: crypto.randomUUID() };
        pendingSubmissions.current.set(JSON.stringify(body), intent);
        activeSubmission.current = { body, key: intent.key };
      }
      activeSubmission.current ??= { body, key: intent.key };
      if (action === "send") {
        await api("/otp/session", { body: { website }, signal: controller.signal });
        currentVerification = await api("/otp/start", { body: { ...body, website }, signal: controller.signal, idempotencyKey: intent.key });
        if (controller.signal.aborted) return;
        setVerification(currentVerification);
        setOtpCode("");
        setOtpExpired(false);
        setResendSeconds(currentVerification.nextResendAt ? Math.max(0, Math.ceil((Date.parse(currentVerification.nextResendAt) - Date.now()) / 1000)) : 0);
        return;
      }
      if (action === "verify") {
        const code = enteredCode ?? otpCode;
        if (!/^[0-9]{4,10}$/.test(code)) return;
        const checked = await api(`/otp/${currentVerification.verificationId}/check`, { body: { code, website }, signal: controller.signal });
        if (controller.signal.aborted) return;
        currentVerification = { ...currentVerification, ...checked };
        setVerification(currentVerification);
        setOtpExpired(checked.status !== "pending" && checked.status !== "approved");
        if (checked.status !== "approved") {
          setOtpCode("");
          setIssue(checked.status === "expired" ? "This code has expired. Send a new code to continue." : "That code was not approved. Check it and try again.");
          return;
        }
      }
      const result = await api("/enquiries", { body: { ...activeSubmission.current.body, website }, signal: controller.signal,
        idempotencyKey: activeSubmission.current.key });
      if (controller.signal.aborted) return;
      if (!result?.enquiryId || result.estimate?.status !== "calculated" || result.estimate.minimum == null || result.estimate.maximum == null) {
        throw new Error("The server did not return an unlocked estimate");
      }
      pendingSubmissions.current.clear();
      activeSubmission.current = null;
      shouldFocus.current = true;
      setContact(initialContact());
      setVerification(null);
      setOtpCode("");
      setOtpExpired(false);
      setResendSeconds(0);
      setReceipt(result);
    } catch (error) {
      if (!controller.signal.aborted) {
        if (error.status === 410 || (error.status === 403 && activeSubmission.current && verification)) setOtpExpired(true);
        if (!verification && error.status === 410) pendingSubmissions.current.clear();
        if (error.code === "verification_binding_changed") clearVerification();
        const next = providerRetryAt(error.retryAfter);
        if (next) {
          setRetryAt(next);
          setRetrySeconds(Math.ceil((next - Date.now()) / 1000));
        }
        setIssue(estimatorSubmissionProblem(error));
      }
    } finally {
      inFlight.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return <div className="estimator">
    <Hero hero={content.hero} />
    <div className="estimator-workflow scroll-reveal" id="estimator-workflow" tabIndex={-1} data-result={estimate ? "true" : undefined}>
      <div className="estimator-main">
        <Progress step={step} complete={Boolean(estimate)} busy={busy} navigate={navigate} />
        {!ready ? <section className="estimator-state" aria-busy={resource.status === "loading"}>
          {resource.status === "loading" ? <p role="status">Loading estimator options…</p> : <>
            <h2>{resource.status === "empty" ? "Estimates are temporarily unavailable" : "We couldn’t load the estimator"}</h2>
            <p>Try again to load the latest available options.</p>
            <Button type="button" className="est-action" onClick={() => {
              setResource({ status: "loading" }); setLoadAttempt(value => value + 1);
            }}>Try again <EstimatorIcon name="right" size={17} /></Button>
          </>}
        </section> : <div className="wizard-stage" key={estimate ? "result" : step} data-direction={direction}
          data-unlocked={estimate ? "true" : undefined}>
          <div className="wizard-heading">
            {!estimate && <div className="wizard-context">
              <p className="estimator-eyebrow">{"Step " + step + " of " + steps.length}</p>
              <a href="#estimate-summary" className="mobile-summary-link"><EstimatorIcon name="lock" size={13} /> Estimate locked</a>
            </div>}
            <h2 ref={heading} id="wizard-title" tabIndex="-1">{estimate ? "Your estimate is ready." : current.title}</h2>
            <p>{estimate ? "Your enquiry is saved. Review your estimate and check the WhatsApp delivery status." : current.hint}</p>
          </div>
          {estimate ? <>
            <div className="result-overview">
              <ResultRange estimate={estimate} />
              <CustomerQuotation key={receipt.enquiryId} enquiryId={receipt.enquiryId} />
            </div>
            <EstimateBreakdown estimate={estimate} />
            <div className="wizard-actions">
              <Button type="button" variant="outline" className="est-secondary" onClick={restart}>
                <EstimatorIcon name="reset" size={17} /> Start over
              </Button>
            </div>
          </> : <form onSubmit={submit} noValidate aria-labelledby="wizard-title" aria-busy={busy}>
            {step === 1 && <PropertyChoices properties={options.properties} property={model.property} choose={choose} />}
            {step === 2 && <ScopeChoices model={model} selection={selection} choose={choose} />}
            {step === 3 && <ChoiceGrid legend="Finish package" name="package" items={options.packages}
              value={selection.packageId} choose={id => choose("packageId", id)} icon={() => "layers"} className="packages-grid" />}
            {step === 4 && <ChoiceGrid legend="Location" name="location" items={options.locations}
              value={selection.locationId} choose={id => choose("locationId", id)} icon={() => "pin"} />}
            {step >= 4 && model.priceAvailable === false && <p className="estimator-alert" role="status">
              Some items in this selection don’t have a published price. Change your items, scope, finish package or location.
            </p>}
            {step === 5 && (verification ? <OtpFields verification={verification} code={otpCode} setCode={setOtpCode} onCodeReady={code => submit(null, code)}
              onChangeNumber={changeNumber} onResend={resendOtp} onRestartCode={() => { clearVerification(); setIssue(""); }} seconds={resendSeconds}
              expired={otpExpired || !["pending", "approved"].includes(verification.status)} busy={busy} /> :
              <ContactFields contact={contact} setField={setField} errors={errors} busy={busy} notice={options.contactConsent.text} website={website} setWebsite={setWebsite} />)}
            {issue && <div className="estimator-alert" role="alert">{issue}</div>}
            {step === 5 && retrySeconds > 0 && <p className="otp-countdown">Try again in {retrySeconds}s.</p>}
            <div className="wizard-actions">
              {step > 1 && <Button type="button" variant="outline" className="est-secondary" disabled={busy} onClick={() => navigate(step - 1)}>
                <EstimatorIcon name="left" size={17} /> Back
              </Button>}
              {!(step === 5 && otpAction(verification, otpExpired) === "verify" && (!issue || !otpCode)) && <Button type="submit" className="est-action" aria-busy={busy} disabled={busy || (step === 5 && retrySeconds > 0) || !canContinue(step, model)}>
                {busy ? (verification?.status === "approved" ? "Saving your enquiry…" : verification ? "Verifying your number…" : "Sending your code…") : step < 5 ? "Continue" :
                  otpAction(verification, otpExpired) === "reveal" ? "Reveal estimate" : otpAction(verification, otpExpired) === "verify"
                    ? "Retry verification" : verification ? "Send a new code" : "Send WhatsApp code"}<EstimatorIcon name="right" size={18} />
              </Button>}
            </div>
          </form>}
        </div>}
      </div>
      <EstimatePanel model={model} estimate={estimate} />
    </div>
    <EstimateGuide guide={content.guide} contactLinks={options.contactLinks} />
    {ready && <PricingGuide guide={guideResource.guide} options={options} selection={selection} sections={content.sections}
      questions={content.faq} roomGuideStatus={guideResource.status} retryRoomGuide={() => {
        setGuideResource({ status: "loading" }); setLoadAttempt(value => value + 1);
      }} />}
  </div>;
}
