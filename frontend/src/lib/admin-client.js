export async function adminRequest(action, { method = "GET", body, signal } = {}) {
  const response = await fetch("/admin/api/" + action, {
    method, cache: "no-store", credentials: "same-origin", signal,
    ...(body && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  if (response.status === 204) return;
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const problem = new Error(payload?.error?.message ?? "The dashboard could not complete your request.");
    problem.status = response.status;
    throw problem;
  }
  return payload?.data;
}
