"use client";

import { useState } from "react";
import { adminRequest } from "@/lib/admin-client";

export function AdminLogin({ destination, serviceUnavailable }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(serviceUnavailable ? "The admin service is temporarily unavailable. Try again shortly." : "");
  async function signIn(event) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    setBusy(true);
    setError("");
    try {
      await adminRequest("login", { method: "POST", body: { email: fields.get("email")?.trim(), password: fields.get("password") } });
      form.reset();
      window.location.replace(destination);
    } catch (cause) {
      setError(cause.message);
      setBusy(false);
    }
  }
  return <form className="admin-form" onSubmit={signIn} aria-busy={busy}>
    <label>Email <input name="email" type="email" autoComplete="username" maxLength={254} required /></label>
    <label>Password <input name="password" type="password" autoComplete="current-password" maxLength={1024} required /></label>
    {error && <p className="admin-notice admin-error" role="alert">{error}</p>}
    <button className="admin-button" type="submit" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
  </form>;
}

export function AdminLogout() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function signOut() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await adminRequest("logout", { method: "POST" });
      window.location.replace("/admin/login");
    } catch {
      setError("Could not sign out. Try again.");
      setBusy(false);
    }
  }
  return <div>
    <button type="button" className="admin-button admin-secondary" onClick={signOut} disabled={busy}>{busy ? "Signing out…" : "Sign out"}</button>
    {error && <p className="admin-inline-error" role="alert">{error}</p>}
  </div>;
}
