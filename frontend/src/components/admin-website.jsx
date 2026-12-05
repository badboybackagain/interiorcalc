"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { adminRequest } from "@/lib/admin-client";
import { websiteContent } from "@/lib/website-content";

const panels = [
  ["brand", "Brand & banner"], ["guide", "How it works"], ["sections", "Page sections"],
  ["faq", "FAQs"], ["reviews", "Reviews"], ["footer", "Footer"],
];
const sectionNames = { services: "Services", pricing: "Price guide", packages: "Finish packages", rooms: "Room guidance", faq: "FAQs" };
const headlineFields = [["eyebrow", "Small heading", 48], ["title", "Heading", 110], ["description", "Description", 450, true]];
const footerNavigation = [
  ["cta", "Main button"], ["explore", "Explore group heading"], ["estimate", "Estimator link"], ["services", "Services link"],
  ["pricing", "Price guide link"], ["faq", "FAQs link"], ["planning", "Planning group heading"],
  ["guide", "How it works link"], ["packages", "Finish packages link"], ["scope", "Project scope link"],
].map(([key, label]) => [key, label, 45]);
const imageSettings = {
  favicon: { title: "Favicon", description: "The small icon shown on a browser tab. Square images work best.",
    path: "/site-icon", version: "faviconVersion", size: 64, maxBytes: 20 * 1024 },
  logo: { title: "Website logo", description: "Shown beside your business name in the navbar and footer. A transparent PNG works best.",
    path: "/site-logo", version: "logoVersion", size: 128, maxBytes: 30 * 1024 },
};

function Fields({ fields, value, update }) {
  return fields.map(([key, label, maxLength, multiline, type]) => <label key={key}>{label}
    {multiline ? <textarea rows={3} maxLength={maxLength} value={value[key]} onChange={event => update({ [key]: event.target.value })} />
      : <input type={type ?? "text"} maxLength={maxLength} value={value[key]} onChange={event => update({ [key]: event.target.value })} />}
  </label>);
}

function Card({ title, children }) {
  return <fieldset className="admin-fieldset admin-website-group"><legend>{title}</legend>{children}</fieldset>;
}

function Entries({ label, entries, limit, create, update, render }) {
  return <>
    {entries.map((entry, index) => <Card title={`${label} ${index + 1}`} key={index}>
      {render(entry, patch => update(entries.map((item, at) => at === index ? { ...item, ...patch } : item)))}
      <button type="button" className="admin-button admin-secondary" onClick={() => update(entries.filter((_, at) => at !== index))}>Remove {label.toLowerCase()}</button>
    </Card>)}
    <div className="admin-actions">
      <button type="button" className="admin-button admin-secondary" disabled={entries.length >= limit} onClick={() => update([...entries, create()])}>Add {label.toLowerCase()}</button>
      <small className="admin-field-help">{entries.length} of {limit}</small>
    </div>
  </>;
}

function EditorPanel({ panel, content, change }) {
  const patch = key => fields => change(key, { ...content[key], ...fields });
  if (panel === "brand") return <>
    <Card title="Brand and search preview"><Fields value={content.brand} update={patch("brand")} fields={[
      ["name", "Business name", 48], ["tagline", "Tagline", 55], ["pageTitle", "Browser page title", 95], ["pageDescription", "Search description", 240, true],
    ]} /></Card>
    <Card title="Homepage banner"><Fields value={content.hero} update={patch("hero")} fields={[
      ...headlineFields, ["imageUrl", "Public image URL (optional)", 2048, false, "url"], ["imageAlt", "Image description for accessibility", 160],
    ]} /><p className="admin-field-help">Leave the image URL empty to use the default banner.</p></Card>
  </>;
  if (panel === "guide") return <>
    <Card title="Guide introduction"><Fields value={content.guide} update={patch("guide")} fields={[...headlineFields, ["note", "Note below steps", 240]]} /></Card>
    {content.guide.steps.map((step, index) => <Card key={index} title={`Step ${index + 1}`}><Fields
      value={step} fields={[["title", "Heading", 65], ["description", "Description", 250, true]]}
      update={value => patch("guide")({ steps: content.guide.steps.map((item, at) => at === index ? { ...item, ...value } : item) })} />
    </Card>)}
  </>;
  if (panel === "sections") return Object.entries(sectionNames).map(([key, label]) => <Card key={key} title={label}>
    <Fields value={content.sections[key]} fields={headlineFields}
      update={value => patch("sections")({ [key]: { ...content.sections[key], ...value } })} />
  </Card>);
  if (panel === "faq") return <Entries label="Question" entries={content.faq} limit={10} create={() => ({ question: "", answer: "" })}
    update={value => change("faq", value)} render={(value, update) => <Fields value={value} update={update}
      fields={[["question", "Question", 150], ["answer", "Answer", 600, true]]} />} />;
  if (panel === "reviews") return <>
    <Card title="Reviews section"><Fields value={content.reviews} update={patch("reviews")}
      fields={[["title", "Heading", 110], ["description", "Introduction (optional)", 300, true]]} /></Card>
    <Entries label="Review" entries={content.reviews.items} limit={8} create={() => ({ name: "", project: "", quote: "", rating: 5, sample: true })}
      update={items => patch("reviews")({ items })} render={(value, update) => <>
        <Fields value={value} update={update} fields={[["name", "Display name", 60], ["project", "Project and location", 90], ["quote", "Review text", 450, true]]} />
        <label>Rating<select value={value.rating} onChange={event => update({ rating: Number(event.target.value) })}>
          {[5, 4, 3, 2, 1].map(rating => <option key={rating} value={rating}>{rating} / 5</option>)}
        </select></label>
        <label className="admin-website-check"><input type="checkbox" checked={value.sample}
          onChange={event => update({ sample: event.target.checked })} /> Label as a sample review</label>
      </>} />
  </>;
  return <>
    <Card title="Footer copy"><Fields value={content.footer} update={patch("footer")}
      fields={[["title", "Heading above the estimate button", 110], ["description", "Business description below the logo", 450, true], ["note", "Bottom note", 240]]} /></Card>
    <Card title="Footer buttons and links"><Fields value={content.footer.navigation} fields={footerNavigation}
      update={value => patch("footer")({ navigation: { ...content.footer.navigation, ...value } })} /></Card>
    <Card title="Find us"><Fields value={content.footer.findUs} fields={[
      ["title", "Navbar label and footer heading", 24], ["phone", "Public phone with country code", 32, false, "tel"],
      ["email", "Public email", 254, false, "email"], ["address", "Studio address", 350, true], ["mapUrl", "Map link (HTTPS)", 2048, false, "url"],
    ]} update={value => patch("footer")({ findUs: { ...content.footer.findUs, ...value } })} />
      <p className="admin-field-help">Leave any contact field blank to hide it from the site.</p>
    </Card>
  </>;
}

function Feedback({ value }) {
  return value && <p className={"admin-notice" + (value.error ? " admin-error" : "")} role={value.error ? "alert" : "status"}>{value.message}</p>;
}

export async function brandPng(file, { size, maxBytes }) {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 2 * 1024 * 1024) {
    throw new Error("Choose a PNG, JPG or WebP image up to 2 MB.");
  }
  const image = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    for (const limit of size === 64 ? [64] : [128, 96, 64]) {
      const scale = limit / Math.max(image.width, image.height);
      const width = Math.max(1, Math.round(image.width * scale));
      const height = Math.max(1, Math.round(image.height * scale));
      canvas.width = size === 64 ? 64 : width;
      canvas.height = size === 64 ? 64 : height;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Your browser could not prepare the image.");
      context.drawImage(image, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
      const png = canvas.toDataURL("image/png").split(",")[1];
      if (png && png.length <= Math.ceil(maxBytes / 3) * 4) return png;
    }
    throw new Error("This image is too complex at icon size. Try a simpler image.");
  } finally { image.close(); }
}

function BrandImageEditor({ asset, initialVersion }) {
  const settings = imageSettings[asset];
  const [version, setVersion] = useState(initialVersion);
  const [png, setPng] = useState(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);
  async function choose(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setBusy(true);
    setFeedback(null);
    setPng(null);
    try { setPng(await brandPng(file, settings)); }
    catch (error) { setFeedback({ error: true, message: error instanceof DOMException ? "This image could not be opened." : error.message }); }
    finally { setBusy(false); }
  }
  async function save(value) {
    setBusy(true);
    setFeedback(null);
    try {
      const result = await adminRequest(`website/${asset}`, { method: "PUT", body: { png: value } });
      setVersion(result[settings.version]);
      setPng(null);
      setFeedback({ message: value ? `${settings.title} published. Reload the website to see it.` : "Default icon restored." });
    } catch (error) { setFeedback({ error: true, message: error.message }); }
    finally { setBusy(false); }
  }
  const icon = png ? `data:image/png;base64,${png}` : version ? `${settings.path}?v=${version}` : "/site-icon";
  const heading = `website-${asset}-title`;
  return <section className="admin-card admin-policy" aria-labelledby={heading} aria-busy={busy}>
    <h2 id={heading}>{settings.title}</h2>
    <p className="admin-field-help">{settings.description}</p>
    <div className="admin-website-favicon">
      <Image unoptimized src={icon} width={48} height={48} alt={`${settings.title} ${png ? "preview" : "currently shown"}`} />
      <label>Upload an image<input type="file" accept="image/png,image/jpeg,image/webp" onChange={choose} disabled={busy} />
        <small className="admin-field-help">PNG, JPG or WebP, up to 2 MB. Resized to fit {settings.size} × {settings.size} pixels.</small>
      </label>
    </div>
    <Feedback value={feedback} />
    <div className="admin-actions">
      <button type="button" className="admin-button" disabled={busy || !png} onClick={() => save(png)}>Publish {asset}</button>
      {version && <button type="button" className="admin-button admin-secondary" disabled={busy} onClick={() => save(null)}>Restore default icon</button>}
    </div>
  </section>;
}

function WebsiteEditor({ initial }) {
  const initialContent = websiteContent(initial.content);
  const [saved, setSaved] = useState(initialContent);
  const [content, setContent] = useState(initialContent);
  const [panel, setPanel] = useState("brand");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const dirty = JSON.stringify(saved) !== JSON.stringify(content);
  async function publish(event) {
    event.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const result = await adminRequest("website/content", { method: "PUT", body: content });
      setContent(result.content);
      setSaved(result.content);
      setFeedback({ message: "Website content published. Refresh the website to see your changes." });
    } catch (error) { setFeedback({ error: true, message: error.message }); }
    finally { setBusy(false); }
  }

  return <>
    <div className="admin-website-assets">
      <BrandImageEditor asset="logo" initialVersion={initial.logoVersion} />
      <BrandImageEditor asset="favicon" initialVersion={initial.faviconVersion} />
    </div>
    <section className="admin-card admin-policy" aria-labelledby="website-editor-title">
      <div className="admin-card-heading"><h2 id="website-editor-title">Public site editor</h2>
        <Link href="/admin/settings" className="admin-button admin-secondary">Edit contact links</Link>
      </div>
      <div className="admin-actions" aria-label="Content sections" role="group">{panels.map(([id, label]) => <button key={id} type="button"
        className={"admin-button" + (panel === id ? "" : " admin-secondary")} aria-pressed={panel === id}
        onClick={() => setPanel(id)}>{label}</button>)}</div>
      <form className="admin-form" onSubmit={publish} aria-busy={busy}>
        <fieldset className="admin-website-fields" disabled={busy}>
          <legend className="sr-only">{panels.find(([id]) => id === panel)[1]}</legend>
          <EditorPanel panel={panel} content={content} change={(key, value) => setContent(previous => ({ ...previous, [key]: value }))} />
        </fieldset>
        <Feedback value={feedback} />
        <div className="admin-actions"><button type="submit" className="admin-button" disabled={!dirty || busy}>{busy ? "Publishing…" : "Publish website content"}</button>
          {dirty && <button type="button" className="admin-button admin-secondary" disabled={busy} onClick={() => { setContent(saved); setFeedback(null); }}>Discard edits</button>}
        </div>
      </form>
    </section>
  </>;
}

export function AdminWebsite() {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    adminRequest("website/content", { signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) setResult({ data, attempt });
    }).catch(error => {
      if (!controller.signal.aborted) setResult({ error, attempt });
    });
    return () => controller.abort();
  }, [attempt]);
  if (result?.attempt !== attempt) return <p className="admin-list-message" role="status">Loading website settings…</p>;
  if (result.error) return <section className="admin-card">
    <Feedback value={{ error: true, message: result.error.message }} />
    {[401, 403].includes(result.error.status) ? <Link href="/admin/login?next=/admin/settings/website" className="admin-button admin-secondary">Sign in again</Link>
      : <button type="button" className="admin-button admin-secondary" onClick={() => setAttempt(value => value + 1)}>Retry</button>}
  </section>;
  return <WebsiteEditor initial={result.data} />;
}
