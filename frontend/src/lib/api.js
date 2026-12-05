const base = (process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:5000/api/v1").replace(/\/$/, "");
export const apiUrl = path => base + path;

export class ApiError extends Error {
  constructor(message, status, diagnostics, retryAfter) {
    super(message);
    this.status = status;
    this.code = diagnostics?.code;
    this.scope = diagnostics?.scope;
    this.fields = diagnostics?.fields ?? [];
    this.retryAfter = retryAfter;
  }
}

export async function api(path, { body, signal, idempotencyKey, method, token } = {}) {
  const response = await fetch(base + path, {
    signal, cache: "no-store", credentials: "include", method: method ?? (body ? "POST" : "GET"),
    headers: { ...(body && { "Content-Type": "application/json" }), ...(idempotencyKey && { "Idempotency-Key": idempotencyKey }),
      ...(token && { Authorization: "Bearer " + token }) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(payload.error?.message ?? "The calculator service is unavailable.", response.status,
    payload.error?.diagnostics, response.headers.get("Retry-After"));
  return payload.data;
}
