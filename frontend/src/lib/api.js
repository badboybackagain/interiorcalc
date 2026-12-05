const base = (process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:5000/api/v1").replace(/\/$/, "");

export class ApiError extends Error {
  constructor(message, status, diagnostics) {
    super(message);
    this.status = status;
    this.code = diagnostics?.code;
    this.fields = diagnostics?.fields ?? [];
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
    payload.error?.diagnostics);
  return payload.data;
}
