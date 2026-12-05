"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { EstimateBreakdown, EstimatePanel } from "@/components/estimate-panel";
import { EstimatorIcon } from "@/components/estimator-icon";
import { PricingGuide } from "@/components/pricing-guide";
import { api } from "@/lib/api";
import { scopeDescriptions, scopeIcons } from "@/lib/estimator-content";
import { canContinue, estimateForm, initialContact, resolveSelections, roomSelectionLimit, scopeGaps, submissionIntent,
  transitionDirection, validateContact, otpAction, otpInput, canResendOtp, estimatorSubmissionProblem } from "@/lib/estimator-workflow";
import { useEstimator } from "@/store/estimator";

const steps = [
  { name: "Property", title: "What are you designing?", hint: "Choose the property that best fits your project." },
  { name: "Scope", title: "What would you like to include?", hint: "Choose the extent of work you want estimated." },
  { name: "Package", title: "Choose a finish package", hint: "Compare the finish choices and services included in each package." },
  { name: "Location", title: "Where is your project?", hint: "Choose the city or region where the work will take place." },
  { name: "Contact", title: "Where can we reach you?", hint: "Share your contact details to unlock your indicative estimate." },
];
const propertyIcons = { villa: "house", bungalow: "house", penthouse: "tower", office: "office", retail: "retail" };
const contactFields = [
  { key: "name", label: "Full name", placeholder: "Enter your name", autoComplete: "name", maxLength: 120 },
  { key: "whatsappNumber", label: "WhatsApp number", placeholder: "Enter your WhatsApp number",
    hint: "For Indian numbers, enter 10 digits. For international numbers, include the country code.",
    type: "tel", autoComplete: "tel", maxLength: 32 },
  { key: "locality", label: "Area, locality or society", placeholder: "Enter your local area", maxLength: 160, optional: true },
];

function Hero() {
  return <section className="estimator-hero scroll-reveal" aria-labelledby="estimator-title">
    <div className="estimator-intro">
      <p className="estimator-eyebrow">Interior cost estimator</p>
      <h1 id="estimator-title">Considered interiors, clearly costed.</h1>
      <p>Get an indicative estimate based on your space, project scope and finish preferences.</p>
    </div>
    <div className="estimator-hero-image">
      <Image src="/interiors-estimator.webp" alt="A light-filled living room with linen seating and warm walnut joinery"
        fill preload sizes="(max-width: 720px) 100vw, 54vw" />
    </div>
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
    {items.map((item, index) => <label key={item.id} className={"choice-card " + (name === "property" ? "property-card" : "") +
      (name === "scope" ? " scope-card" : "") + (name === "package" ? " package-card package-card--" + item.id : "") +
      (name === "location" ? " location-card" : "")} data-sector={name === "property" ? item.sector : undefined}>
      <input className="sr-only" type="radio" name={name} value={item.id} aria-labelledby={"option-" + name + "-" + item.id}
        checked={value === item.id} onChange={() => choose(item.id)}
        aria-describedby={[item.description && "help-" + item.id, item.inclusions?.length && "includes-" + item.id].filter(Boolean).join(" ") || undefined} />
      <span className="choice-top">
        {icon && <EstimatorIcon name={icon(item)} size={22} className="choice-icon" />}
        <span className="choice-marker" aria-hidden="true" />
      </span>
      {name === "property" && <span className="property-meta">{item.sector === "commercial" ? "Commercial" : "Residential"}</span>}
      {name === "package" && <span className="finish-preview"><span>Illustrative palette</span><span className="finish-swatch" aria-hidden="true"><i /><i /><i /></span></span>}
      <span className="choice-title" id={"option-" + name + "-" + item.id}>{item.name}</span>
      {item.description && <span className="choice-description" id={"help-" + item.id}>{item.description}</span>}
      {item.inclusions?.length > 0 && <span className="choice-inclusions" id={"includes-" + item.id}>
        {item.inclusions.map((inclusion, index) => <span key={index}><EstimatorIcon name="check" size={14} />{inclusion}</span>)}
      </span>}
    </label>)}
  </fieldset>;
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
    {gaps.length > 0 && <div className="estimator-alert" role="status">
      <strong>This scope can’t be estimated yet.</strong>
      {gaps.map(gap => <p key={gap}>{gap}</p>)}
      <p>Try selecting only the areas with pricing.</p>
    </div>}
  </>;
}

function ContactFields({ contact, setField, errors, notice, busy }) {
  return <fieldset className="contact-fields" disabled={busy}>
    <legend className="sr-only">Contact details</legend>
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

function OtpFields({ verification, code, setCode, onChangeNumber, onResend, seconds, expired, busy }) {
  if (verification.status === "approved" && !expired) return <section className="whatsapp-otp" aria-label="WhatsApp verification">
    <p>WhatsApp number verified. You can retry saving your enquiry.</p>
    <div className="otp-secondary-actions"><button type="button" disabled={busy} onClick={onChangeNumber}>Change number</button></div>
  </section>;
  const canRequestResend = Boolean(verification.nextResendAt && verification.resends < 3);
  return <section className="whatsapp-otp" aria-label="WhatsApp verification">
    <p>A verification code was sent to <strong>{verification.whatsappNumber}</strong>.</p>
    <label htmlFor="whatsapp-otp-code">WhatsApp verification code</label>
    <input id="whatsapp-otp-code" name="otp" type="text" inputMode="numeric" autoComplete="one-time-code"
      pattern="[0-9]{4,10}" maxLength={10} autoFocus value={code} disabled={busy || expired}
      onChange={event => setCode(otpInput(event.target.value))} />
    {expired ? <p role="status">This code can no longer be used. Send a new code to continue.</p> :
      canRequestResend && <p className="otp-countdown">{seconds > 0 ? `You can request another code in ${seconds}s.` : "You can request another code now."}</p>}
    <div className="otp-secondary-actions">
      {!expired && canRequestResend && <button type="button" disabled={busy || !canResendOtp(verification, seconds, expired)} onClick={onResend}>Resend code</button>}
      <button type="button" disabled={busy} onClick={onChangeNumber}>Change number</button>
    </div>
  </section>;
}

export function Estimator() {
  const selection = useEstimator(state => state.selection);
  const step = useEstimator(state => state.step);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [resource, setResource] = useState({ status: "loading" });
  const [guideResource, setGuideResource] = useState({ status: "loading" });
  const [contact, setContact] = useState(initialContact);
  const [errors, setErrors] = useState({});
  const [issue, setIssue] = useState("");
  const [receipt, setReceipt] = useState(null);
  const [verification, setVerification] = useState(null);
  const [otpCode, setOtpCode] = useState("");
  const [resendSeconds, setResendSeconds] = useState(0);
  const [otpExpired, setOtpExpired] = useState(false);
  const [busy, setBusy] = useState(false);
  const [direction, setDirection] = useState("forward");
  const inFlight = useRef(null);
  const pendingSubmissions = useRef(new Map());
  const activeSubmission = useRef(null);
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
    if (!verification?.expiresAt || verification.status !== "pending") return;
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
      heading.current.scrollIntoView({ block: "nearest" });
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
    if (!verification?.verificationId || busy || resendSeconds > 0) return;
    const controller = new AbortController();
    inFlight.current = controller;
    setBusy(true);
    setIssue("");
    try {
      const updated = await api(`/otp/${verification.verificationId}/resend`, { body: {}, signal: controller.signal });
      if (!controller.signal.aborted) {
        setVerification(current => ({ ...current, ...updated }));
        setResendSeconds(updated.nextResendAt ? Math.max(0, Math.ceil((Date.parse(updated.nextResendAt) - Date.now()) / 1000)) : 0);
      }
    } catch (error) {
      if (!controller.signal.aborted) setIssue(estimatorSubmissionProblem(error));
    } finally {
      inFlight.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  async function submit(event) {
    event.preventDefault();
    if (inFlight.current || !canContinue(step, model)) return;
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
      const action = otpAction(verification, expired);
      const verificationClosed = verification && action === "send";
      if (!intent || verificationClosed) {
        intent = { key: crypto.randomUUID() };
        pendingSubmissions.current.set(JSON.stringify(body), intent);
        activeSubmission.current = { body, key: intent.key };
      }
      activeSubmission.current ??= { body, key: intent.key };
      let currentVerification = verification;
      if (action === "send") {
        await api("/otp/session", { method: "POST", signal: controller.signal });
        currentVerification = await api("/otp/start", { body, signal: controller.signal, idempotencyKey: intent.key });
        if (controller.signal.aborted) return;
        setVerification(currentVerification);
        setOtpCode("");
        setOtpExpired(false);
        setResendSeconds(currentVerification.nextResendAt ? Math.max(0, Math.ceil((Date.parse(currentVerification.nextResendAt) - Date.now()) / 1000)) : 0);
        return;
      }
      if (action === "verify") {
        if (!otpCode) { setIssue("Enter the WhatsApp code to continue."); return; }
        const checked = await api(`/otp/${currentVerification.verificationId}/check`, { body: { code: otpCode }, signal: controller.signal });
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
      const result = await api("/enquiries", { body: activeSubmission.current.body, signal: controller.signal,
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
        if (!verification && [409, 410].includes(error.status)) pendingSubmissions.current.clear();
        setIssue(estimatorSubmissionProblem(error));
      }
    } finally {
      inFlight.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return <div className="estimator">
    <Hero />
    <div className="estimator-workflow scroll-reveal" id="estimator-workflow">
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
            <div className="wizard-context">
              <p className="estimator-eyebrow">{estimate ? "Estimate ready" : "Step " + step + " of " + steps.length}</p>
              {!estimate && <a href="#estimate-summary" className="mobile-summary-link"><EstimatorIcon name="lock" size={13} /> Estimate locked</a>}
            </div>
            <h2 ref={heading} id="wizard-title" tabIndex="-1">{estimate ? "Your estimate is ready." : current.title}</h2>
            <p>{estimate ? "Your enquiry has been saved. Review your indicative range and what’s included." : current.hint}</p>
          </div>
          {estimate ? <>
            <EstimateBreakdown estimate={estimate} />
            <div className="wizard-actions">
              <Button type="button" variant="outline" className="est-secondary" onClick={restart}>
                <EstimatorIcon name="reset" size={17} /> Start over
              </Button>
            </div>
          </> : <form onSubmit={submit} noValidate aria-labelledby="wizard-title" aria-busy={busy}>
            {step === 1 && <ChoiceGrid legend="Property type" name="property" items={options.properties}
              value={selection.propertyTypeId} choose={id => choose("propertyTypeId", id)}
              icon={item => propertyIcons[item.id] ?? "buildings"} className="properties-grid" />}
            {step === 2 && <ScopeChoices model={model} selection={selection} choose={choose} />}
            {step === 3 && <ChoiceGrid legend="Finish package" name="package" items={options.packages}
              value={selection.packageId} choose={id => choose("packageId", id)} icon={() => "layers"} className="packages-grid" />}
            {step === 4 && <ChoiceGrid legend="Location" name="location" items={options.locations}
              value={selection.locationId} choose={id => choose("locationId", id)} icon={() => "pin"} />}
            {step === 5 && (verification ? <OtpFields verification={verification} code={otpCode} setCode={setOtpCode}
              onChangeNumber={changeNumber} onResend={resendOtp} seconds={resendSeconds}
              expired={otpExpired || !["pending", "approved"].includes(verification.status)} busy={busy} /> :
              <ContactFields contact={contact} setField={setField} errors={errors} busy={busy} notice={options.contactConsent.text} />)}
            {issue && <div className="estimator-alert" role="alert">{issue}</div>}
            <div className="wizard-actions">
              {step > 1 && <Button type="button" variant="outline" className="est-secondary" disabled={busy} onClick={() => navigate(step - 1)}>
                <EstimatorIcon name="left" size={17} /> Back
              </Button>}
              <Button type="submit" className="est-action" aria-busy={busy} disabled={busy || (step < 5 && !canContinue(step, model))}>
                {busy ? (verification?.status === "approved" ? "Saving your enquiry…" : verification ? "Verifying your number…" : "Sending your code…") : step < 5 ? "Continue" :
                  otpAction(verification, otpExpired) === "reveal" ? "Reveal estimate" : otpAction(verification, otpExpired) === "verify"
                    ? "Verify & reveal estimate" : verification ? "Send a new code" : "Send WhatsApp code"}<EstimatorIcon name="right" size={18} />
              </Button>
            </div>
          </form>}
        </div>}
      </div>
      <EstimatePanel model={model} estimate={estimate} />
    </div>
    {ready && guideResource.status === "ready" && <PricingGuide guide={guideResource.guide} options={options} selection={selection} />}
    {ready && guideResource.status === "error" && <section className="guide-section guide-empty scroll-reveal" aria-live="polite">
      <h2>Pricing guide is temporarily unavailable</h2><p>You can still use the estimator to request a tailored range.</p>
      <Button type="button" variant="outline" onClick={() => {
        setGuideResource({ status: "loading" }); setLoadAttempt(value => value + 1);
      }}>Try again</Button>
    </section>}
    <footer id="how-it-works" className="estimator-footer scroll-reveal">
      <h2>How the estimate works</h2>
      <p>We use your selections and typical measurements to build an indicative range. A designer can confirm the scope and final cost after a site review.</p>
    </footer>
  </div>;
}
