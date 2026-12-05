"use client";

import { useEffect, useState } from "react";
import { adminRequest } from "@/lib/admin-client";
import { whatsappPage } from "@/lib/admin-navigation";
import { normalizeWhatsAppNumber } from "@/lib/estimator-workflow";

const gateway = "https://wasmsnext.nirosha.org";
function returnToLogin(error) {
  if (error.status !== 401 && error.status !== 403) return false;
  window.location.replace("/admin/login?next=" + encodeURIComponent(whatsappPage));
  return true;
}

export function AdminWhatsAppSettings() {
  const [current, setCurrent] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [gatewayUrl, setGatewayUrl] = useState(gateway);
  const [accountId, setAccountId] = useState("");
  const [changingToken, setChangingToken] = useState(false);
  const [token, setToken] = useState("");
  const [phone, setPhone] = useState("");
  const [phoneError, setPhoneError] = useState("");
  const [message, setMessage] = useState("InteriorCalculator WhatsApp connection test.");
  const [authorized, setAuthorized] = useState(false);
  const [busy, setBusy] = useState("");
  const [feedback, setFeedback] = useState(null);
  const showToken = changingToken || !current?.hasAccessToken;
  const dirty = gatewayUrl.trim() !== current?.gatewayUrl || Number(accountId) !== (current?.waAccountId ?? 0) || Boolean(token);

  useEffect(() => {
    const controller = new AbortController();
    adminRequest("whatsapp", { signal: controller.signal }).then(settings => {
      setCurrent(settings);
      setGatewayUrl(settings.gatewayUrl);
      setAccountId(settings.waAccountId ? String(settings.waAccountId) : "");
    }).catch(error => {
      if (!controller.signal.aborted && !returnToLogin(error)) setFeedback({ failed: true, text: error.message });
    });
    return () => controller.abort();
  }, [attempt]);

  async function save(event) {
    event.preventDefault();
    if (busy) return;
    setBusy("save");
    setFeedback(null);
    try {
      const settings = await adminRequest("whatsapp", { method: "PUT", body: {
        gatewayUrl: gatewayUrl.trim(), waAccountId: Number(accountId), ...(token && { accessToken: token.trim() }),
      } });
      setCurrent(settings);
      setGatewayUrl(settings.gatewayUrl);
      setAccountId(String(settings.waAccountId));
      setToken("");
      setChangingToken(false);
      setFeedback({ text: "WhatsApp settings saved. The saved token is hidden." });
    } catch (error) {
      if (!returnToLogin(error)) setFeedback({ failed: true, text: error.message });
    } finally { setBusy(""); }
  }

  async function testGateway(event) {
    event.preventDefault();
    if (busy || !authorized || dirty || !current?.configured) return;
    const normalizedPhone = normalizeWhatsAppNumber(phone);
    if (!normalizedPhone) {
      setPhoneError("Enter a valid Indian mobile number or include the country code for an international number.");
      event.currentTarget.elements.namedItem("phone")?.focus();
      return;
    }
    setBusy("test");
    setFeedback(null);
    try {
      const result = await adminRequest("whatsapp/test", { method: "POST", body: { phone: normalizedPhone, message: message.trim(), authorized } });
      setCurrent(result);
      setFeedback({ text: "The gateway accepted the test message. Check that it arrives on the test phone." });
    } catch (error) {
      if (returnToLogin(error)) return;
      setFeedback({ failed: true, text: error.message });
      const latest = await adminRequest("whatsapp").catch(() => null);
      if (latest) setCurrent(latest);
    } finally {
      setAuthorized(false);
      setBusy("");
    }
  }

  if (!current) return <section className="admin-card" aria-label="WhatsApp settings">
    {feedback ? <>
      <p className="admin-notice admin-error" role="alert">{feedback.text}</p>
      <button className="admin-button admin-secondary" type="button" onClick={() => { setFeedback(null); setAttempt(value => value + 1); }}>Retry</button>
    </> : <p role="status">Loading WhatsApp settings…</p>}
  </section>;

  return <>
    {feedback && <p className={"admin-notice" + (feedback.failed ? " admin-error" : "")} role={feedback.failed ? "alert" : "status"}>{feedback.text}</p>}
    <div className="admin-settings-grid">
      <section className="admin-card" aria-labelledby="gateway-settings">
        <div className="admin-card-heading"><h2 id="gateway-settings">Connection settings</h2>
          <span className="admin-status" data-configured={current.configured}>{current.configured ? "Configured" : "Not configured"}</span>
        </div>
        <form className="admin-form" onSubmit={save} aria-busy={busy === "save"}>
          <label>Gateway address<input name="gateway" type="url" required value={gatewayUrl} onChange={event => setGatewayUrl(event.target.value)} disabled={Boolean(busy)} /></label>
          <label>WhatsApp account / device ID<input name="account" type="number" min="1" max={Number.MAX_SAFE_INTEGER} step="1" required inputMode="numeric"
            value={accountId} onChange={event => setAccountId(event.target.value)} disabled={Boolean(busy)} aria-describedby="account-help" /></label>
          <p className="admin-field-help" id="account-help">This ID selects the account for administrator test messages.</p>
          {current.hasAccessToken && <div className="admin-token-row">
            <span><strong>Access token</strong><small>Saved securely</small></span>
            <button type="button" className="admin-button admin-secondary" disabled={Boolean(busy)}
              onClick={() => { setChangingToken(value => !value); setToken(""); }}>{changingToken ? "Keep saved token" : "Replace token"}</button>
          </div>}
          {showToken && <label>{current.hasAccessToken ? "New access token" : "Access token"}
            <input name="wasms-token" type="password" autoComplete="off" required maxLength={4096} value={token}
              onChange={event => setToken(event.target.value)} disabled={Boolean(busy)} /></label>}
          <button className="admin-button" type="submit" disabled={Boolean(busy)}>{busy === "save" ? "Saving…" : "Save settings"}</button>
        </form>
      </section>
      <section className="admin-card" aria-labelledby="gateway-test">
        <div className="admin-card-heading"><h2 id="gateway-test">Test message</h2></div>
        <form className="admin-form" onSubmit={testGateway} aria-busy={busy === "test"}>
          <label>Test WhatsApp number<input name="phone" type="tel" autoComplete="off" required maxLength={32} placeholder="98765 43210"
            value={phone} disabled={Boolean(busy)} aria-invalid={Boolean(phoneError)} aria-describedby={phoneError ? "phone-help phone-error" : "phone-help"}
            onChange={event => { setPhone(event.target.value); setPhoneError(""); setAuthorized(false); }} /></label>
          <p className="admin-field-help" id="phone-help">For Indian mobile numbers, +91 is optional. Include the country code for other countries.</p>
          {phoneError && <p className="admin-notice admin-error" id="phone-error" role="alert">{phoneError}</p>}
          <label>Message<textarea name="message" required maxLength={240} rows={2} value={message} disabled={Boolean(busy)}
            onChange={event => { setMessage(event.target.value); setAuthorized(false); }} /></label>
          <label className="admin-consent"><input type="checkbox" required checked={authorized} disabled={Boolean(busy)}
            onChange={event => setAuthorized(event.target.checked)} />I’m authorized to send one test message to this number.</label>
          <button className="admin-button" type="submit" disabled={Boolean(busy) || !current.configured || !authorized || dirty}>
            {busy === "test" ? "Sending…" : "Send test message"}
          </button>
          {(!current.configured || dirty) && <p className="admin-field-help">Save the connection settings before sending a test.</p>}
          <p className="admin-last-test">
            <strong>Last test</strong>
            {!current.lastTest ? "No test recorded" : <>
              {current.lastTest.status === "accepted" ? "Accepted by gateway" : "Failed"}
              {current.lastTest.at && <time dateTime={current.lastTest.at}>{new Date(current.lastTest.at).toLocaleString()}</time>}
              {current.lastTest.error && <span>{current.lastTest.error}</span>}
            </>}
          </p>
        </form>
      </section>
    </div>
    <p className="admin-notice">Managed OTP uses the sender configured in your WASMSNext workspace. A test message checks the account selected above. Customer OTP delivery needs its own test.</p>
  </>;
}
