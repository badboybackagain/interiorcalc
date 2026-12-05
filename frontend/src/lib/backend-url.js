/** Resolve an upstream backend API URL, preferring the Vercel service binding. */
export function backendUrl(path, env = process.env) {
  if (env.BACKEND_URL) {
    const url = new URL("/api/v1" + path, env.BACKEND_URL);
    if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("Invalid backend service URL");
    return url.href;
  }
  const configured = env.ADMIN_API_BASE_URL ||
    (env.NEXT_PUBLIC_API_BASE_URL?.startsWith("http") ? env.NEXT_PUBLIC_API_BASE_URL : null) ||
    "http://localhost:5000/api/v1";
  const base = new URL(configured.replace(/\/$/, ""));
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname);
  if (base.protocol !== "https:" && !(local && base.protocol === "http:")) throw new Error("Invalid admin API address");
  return base.href + path;
}
