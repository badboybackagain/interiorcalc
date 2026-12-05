const approvedOrigin = "https://wasmsnext.nirosha.org";
const safeProviderCode = value => typeof value === "string" && /^[a-z][a-z0-9_]{1,63}$/.test(value) ? value : null;
const validationFields = new Set(["to", "phone", "channels", "mode", "locale"]);
const resendScopes = new Set(["resend_cooldown", "max_sends", "call_in_progress"]);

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
        headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json", ...(body && !(body instanceof FormData) && { "Content-Type": "application/json" }),
          ...(idempotencyKey && { "Idempotency-Key": idempotencyKey }) },
        ...(body && { body: body instanceof FormData ? body : JSON.stringify(body) }),
      });
    } catch {
      throw Object.assign(new Error("WhatsApp gateway request failed"), { status: 502 });
    }
    if (!response.ok) {
      const payload = await response.json().catch(() => null);
      const retryHeader = response.headers?.get("Retry-After");
      const retrySeconds = payload?.error?.details?.retry_after;
      const retryAfter = retryHeader && (/^\d{1,9}$/.test(retryHeader) || Number.isFinite(Date.parse(retryHeader)))
        ? retryHeader : Number.isSafeInteger(retrySeconds) && retrySeconds >= 0 ? String(retrySeconds) : undefined;
      const providerCode = safeProviderCode(payload?.error?.code);
      const providerFields = providerCode === "validation_failed" && payload?.error?.details?.fields &&
        typeof payload.error.details.fields === "object"
        ? Object.keys(payload.error.details.fields).filter(field => validationFields.has(field)).slice(0, 5) : [];
      throw Object.assign(new Error("WhatsApp gateway rejected the request"), {
        status: [401, 402, 403, 404, 409, 410, 422, 429, 503].includes(response.status) ? response.status : 502,
        providerCode, providerFields, retryAfter,
        providerScope: providerCode === "rate_limited" && resendScopes.has(payload?.error?.details?.scope) ? payload.error.details.scope : undefined,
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
    uploadQuotation: (pdf, filename, idempotencyKey) => {
      const body = new FormData();
      body.set("file", new Blob([pdf], { type: "application/pdf" }), filename);
      return request("/whatsapp/media", { method: "POST", body, idempotencyKey });
    },
    sendQuotation: ({ reference, phone, mediaPath, caption }, idempotencyKey) => request("/messages/whatsapp", {
      method: "POST", idempotencyKey, body: { reference, to: phone, wa_account_id: accountId, type: "media", media_path: mediaPath, body: caption },
    }),
    messageStatus: id => {
      if (!/^\d{1,19}$/.test(String(id))) throw new Error("Invalid message ID");
      return request(`/messages/${id}`);
    },
    account: () => request("/me"),
    availableChannels: () => request("/channels/available"),
    whatsappAccount: id => {
      if (!Number.isSafeInteger(id) || id < 1) throw new Error("Invalid WhatsApp account ID");
      return request(`/whatsapp/accounts/${id}`);
    },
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
