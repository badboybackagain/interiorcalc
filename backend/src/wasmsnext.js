const approvedOrigin = "https://wasmsnext.nirosha.org";
const safeProviderCode = value => typeof value === "string" && /^[a-z][a-z0-9_]{1,63}$/.test(value) ? value : null;
const validationFields = new Set(["to", "phone", "channels", "mode", "locale"]);

function endpoint(baseUrl, path) {
  const url = new URL(baseUrl ?? approvedOrigin);
  if (url.protocol !== "https:" || url.origin !== approvedOrigin || url.username || url.password || url.search || url.hash || url.pathname !== "/") {
    throw new Error("WhatsApp gateway must use the approved HTTPS origin");
  }
  return approvedOrigin + "/api/v1" + path;
}

export function createWasmsNext({ baseUrl = approvedOrigin, accessToken, accountId, fetchImpl = fetch, timeoutMs = 10000 }) {
  if (!accessToken) throw new Error("WhatsApp gateway is not configured");
  endpoint(baseUrl, "");
  const request = async (path, { method = "GET", body, idempotencyKey } = {}) => {
    const url = endpoint(baseUrl, path);
    let response;
    try {
      response = await fetchImpl(url, {
        method, redirect: "error", signal: AbortSignal.timeout(timeoutMs),
        headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json", ...(body && { "Content-Type": "application/json" }),
          ...(idempotencyKey && { "Idempotency-Key": idempotencyKey }) },
        ...(body && { body: JSON.stringify(body) }),
      });
    } catch {
      throw Object.assign(new Error("WhatsApp gateway request failed"), { status: 502 });
    }
    if (!response.ok) {
      const payload = await response.json().catch(() => null);
      const providerCode = safeProviderCode(payload?.error?.code);
      const providerFields = providerCode === "validation_failed" && payload?.error?.details?.fields &&
        typeof payload.error.details.fields === "object"
        ? Object.keys(payload.error.details.fields).filter(field => validationFields.has(field)).slice(0, 5) : [];
      throw Object.assign(new Error("WhatsApp gateway rejected the request"), {
        status: [401, 402, 403, 404, 409, 410, 422, 429, 503].includes(response.status) ? response.status : 502,
        providerCode, providerFields,
      });
    }
    if (response.status === 204) return {};
    try { return await response.json(); }
    catch { throw Object.assign(new Error("WhatsApp gateway returned an invalid response"), { status: 502 }); }
  };
  const reference = value => {
    if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,40}$/.test(value)) throw new Error("Invalid verification reference");
    return encodeURIComponent(value);
  };
  return Object.freeze({
    start: (phone, idempotencyKey) => request("/otp/verifications", { method: "POST", idempotencyKey,
      body: { mode: "send", to: phone, channels: ["wa"] } }),
    check: (ref, code, idempotencyKey) => request(`/otp/verifications/${reference(ref)}/check`, { method: "POST", idempotencyKey, body: { code } }),
    resend: (ref, idempotencyKey) => request(`/otp/verifications/${reference(ref)}/resend`, { method: "POST", idempotencyKey }),
    status: ref => request(`/otp/verifications/${reference(ref)}`),
    cancel: ref => request(`/otp/verifications/${reference(ref)}/cancel`, { method: "POST" }),
    testMessage: (phone, body) => request("/messages/whatsapp", { method: "POST", body: {
      to: phone, type: "text", body, wa_account_id: accountId,
    } }),
  });
}
