import { adminNavigation, whatsappPage } from "./admin-navigation.js";
import { normalizeWhatsAppNumber } from "./estimator-workflow.js";

export const adminCookie = "ic_admin_session";
const cookieToken = /^[A-Za-z0-9._-]{1,3800}$/;
const paths = new Set([...adminNavigation.map(item => item.href).filter(Boolean), whatsappPage]);
export const loginTarget = value => paths.has(value) ? value : "/admin";

const apiOrigin = () => (process.env.ADMIN_API_BASE_URL || process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:5000/api/v1").replace(/\/$/, "");

export function adminUpstream(path, { method = "GET", body, token } = {}) {
  const base = new URL(apiOrigin());
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname);
  if (base.protocol !== "https:" && !(local && base.protocol === "http:")) throw new Error("Invalid admin API address");
  return fetch(base.href + path, {
    method, body, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(12000),
    headers: { Accept: "application/json", ...(body && { "Content-Type": "application/json" }),
      ...(token && { Authorization: "Bearer " + token }) },
  });
}

export async function checkAdminSession(token) {
  if (!cookieToken.test(token ?? "")) return "signed_out";
  try {
    const response = await adminUpstream("/admin/session", { token });
    if (response.status === 401 || response.status === 403) return "signed_out";
    if (!response.ok) return "unavailable";
    const payload = await response.json();
    return payload?.data?.authorized === true ? "authorized" : "unavailable";
  } catch { return "unavailable"; }
}

const endpoints = {
  login: { POST: "/admin/login" },
  logout: { POST: null },
  whatsapp: { GET: "/admin/integrations/whatsapp", PUT: "/admin/integrations/whatsapp" },
  "whatsapp/test": { POST: "/admin/integrations/whatsapp/test" },
};
const paging = ["limit", "offset"];
const fixedManagement = {
  "quotation/settings": ["GET", "PUT"],
  "quotation/logo": ["PUT"],
  "quotation/preview": ["GET", "POST"],
  "website/content": ["GET", "PUT"],
  "website/favicon": ["PUT"],
  "website/logo": ["PUT"],
  "estimator/contact": ["GET", "PUT"],
  "estimator/reference-prices": ["GET", "PUT"],
  "estimator/configuration": ["GET", "PUT"],
  "estimator/preview": ["POST"],
  "estimator/price-book": ["GET", "POST"],
  "estimator/price-book/preview": ["POST"],
  "estimator/price-book/measurements": ["PUT"],
  "estimator/price-book/activate": ["PUT"],
  "estimator/fixed-prices": ["GET", "PUT"],
  "estimator/fixed-prices/activate": ["PUT"],
  "estimator/fixed-prices/preview": ["POST"],
  enquiries: ["GET"],
  rates: ["GET", "POST"],
  recipes: ["GET", "POST"],
  audit: ["GET"],
};
const catalogueResources = new Set(["material-categories", "brands", "materials", "variants", "roles", "work-categories", "services", "offers"]);
const validId = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
function managementRoute(action, method) {
  const parts = action.split("/");
  const [area, id, operation, variant] = parts;
  if (Object.hasOwn(fixedManagement, action) && fixedManagement[action].includes(method)) {
    const query = action === "enquiries" ? [...paging, "status", "deliveryStatus"] :
      action === "quotation/preview" && method === "GET" ? ["template"] :
      ["rates", "recipes", "audit"].includes(action) && method === "GET" ? paging : [];
    return { path: "/admin/" + action, query };
  }
  const read = method === "GET";
  let query = [];
  let matched = false;
  if (area === "catalogue" && catalogueResources.has(id)) {
    matched = (parts.length === 2 && (read || method === "POST")) || (parts.length === 3 && validId.test(operation) && method === "PATCH");
    if (read) query = paging;
  } else if (area === "enquiries" && uuid.test(id ?? "")) {
    matched = (parts.length === 2 && (read || method === "PATCH")) ||
      (parts.length === 3 && operation === "quotation-test" && method === "POST") ||
      (parts.length === 3 && operation === "quotation-editor" && (read || method === "PUT")) ||
      (parts.length === 4 && operation === "quotation-editor" &&
        ((variant === "preview" && method === "POST") || (variant === "pdf" && read)));
    if (parts.length === 4 && operation === "quotation-editor" && variant === "pdf" && read) query = ["revision"];
  } else if (area === "rates" && parts.length === 3 && validId.test(id ?? "")) {
    matched = (operation === "revisions" && (read || method === "POST")) ||
      (operation === "affected" && read) || (["publish", "retire"].includes(operation) && method === "POST");
    if (read && operation === "revisions") query = paging;
  } else if (area === "recipes" && parts.length === 3 && validId.test(id ?? "")) {
    matched = operation === "drafts" && method === "POST";
  } else if (area === "material-roles" && validId.test(id ?? "") && operation === "variants") {
    matched = (parts.length === 3 && read) || (parts.length === 4 && validId.test(variant) && method === "PUT");
    if (read) query = paging;
  }
  return matched ? { path: "/admin/" + parts.map(encodeURIComponent).join("/"), query } : null;
}
const noStore = { "Cache-Control": "no-store" };
const error = (status, message, headers = {}) => Response.json({ error: { message } }, { status, headers: { ...noStore, ...headers } });
const cookie = (value, lifetime, secure) =>
  `${adminCookie}=${value}; Max-Age=${lifetime}; Path=/admin; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;

async function boundedBody(request, limit) {
  if (Number(request.headers.get("content-length")) > limit) return null;
  if (!request.body) return "";
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let body = "";
  let length = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return body + decoder.decode();
      length += value.byteLength;
      if (length > limit) {
        await reader.cancel();
        return null;
      }
      body += decoder.decode(value, { stream: true });
    }
  } finally { reader.releaseLock(); }
}

function safeSettings(settings) {
  const result = settings?.lastTest;
  const gatewayUrl = "https://wasmsnext.nirosha.org";
  const lastTest = ["accepted", "failed"].includes(result?.status)
    ? { status: result.status, at: Number.isFinite(Date.parse(result.at)) ? new Date(result.at).toISOString() : null,
      error: result.status === "failed" ? "The gateway could not accept the test message." : null }
    : null;
  return { configured: settings?.configured === true, hasAccessToken: settings?.hasAccessToken === true, gatewayUrl,
    waAccountId: Number.isSafeInteger(settings?.waAccountId) && settings.waAccountId > 0 ? settings.waAccountId : null, lastTest };
}

export function createAdminHandler({ upstream = adminUpstream, now = () => Math.floor(Date.now() / 1000) } = {}) {
  return async function handle(request, action) {
    const method = request.method;
    const builtin = Object.hasOwn(endpoints, action) && Object.hasOwn(endpoints[action], method);
    const operation = builtin ? { path: endpoints[action][method], query: [] } : managementRoute(action, method);
    if (!operation) return error(404, "Admin action not found.");
    const url = new URL(request.url);
    const secure = url.protocol === "https:";
    const dropCookie = { "Set-Cookie": cookie("", 0, secure) };
    if (method !== "GET" && request.headers.get("origin") !== url.origin) return error(403, "This request must come from the dashboard.");
    if (action === "logout") return new Response(null, { status: 204, headers: { ...noStore, ...dropCookie } });

    const token = (request.headers.get("cookie") ?? "").split(";").map(field => field.trim())
      .find(field => field.startsWith(adminCookie + "="))?.slice(adminCookie.length + 1);
    if (action !== "login" && !cookieToken.test(token ?? "")) return error(401, "Sign in to continue.");
    if ([...url.searchParams.keys()].some(key => !operation.query.includes(key) || url.searchParams.getAll(key).length !== 1)) {
      return error(400, "An unsupported filter was provided.");
    }
    let body;
    if (method !== "GET") {
      try {
        const limit = builtin ? 8192 : 48 * 1024;
        body = await boundedBody(request, limit);
        if (body === null) return error(413, "The submitted details are too long.");
        const input = JSON.parse(body);
        if (!input || typeof input !== "object" || Array.isArray(input)) return error(400, "Check the submitted details.");
        if (action === "whatsapp/test") {
          if (input.authorized !== true) return error(400, "Confirm that you are authorized to message this number.");
          const phone = normalizeWhatsAppNumber(input.phone);
          if (!phone) return error(422, "Enter a valid Indian mobile number or include the country code for an international number.");
          body = JSON.stringify({ phone, message: input.message });
        }
      } catch { return error(400, "Check the submitted details."); }
    }
    try {
      const query = url.searchParams.toString();
      const response = await upstream(operation.path + (query ? "?" + query : ""), { method, body, token: action === "login" ? undefined : token });
      if (response.status === 401 || response.status === 403) {
        const message = action !== "login" ? "Your admin session ended. Sign in again." :
          response.status === 403 ? "This account does not have Super Admin access." : "Check your email and password.";
        return error(response.status, message, action === "login" ? {} : dropCookie);
      }
      if (!response.ok) {
        if (!builtin && [400, 409, 422].includes(response.status)) {
          const detail = (await response.json().catch(() => null))?.error;
          const issues = Array.isArray(detail?.issues) ? detail.issues.slice(0, 3)
            .map(issue => (Array.isArray(issue.path) ? issue.path.join(".") + ": " : "") + String(issue.message ?? "").slice(0, 180)) : [];
          const message = issues.length ? issues.join(" · ") : String(detail?.message || "Check the submitted details.").slice(0, 400);
          return error(response.status, message);
        }
        if (response.status === 400 || response.status === 422) {
          const message = action === "whatsapp" ? "Check the gateway address, numeric account ID, and access token." : "Check the submitted details.";
          return error(response.status, message);
        }
        if (response.status === 409) return error(409, "Configuration changed or is missing. Reload settings and try again.");
        if (response.status === 404) return error(404, "The requested record was not found.");
        if (response.status === 429) return error(429, "Too many requests. Wait before trying again.");
        return error(503, action === "whatsapp/test" ? "The gateway could not accept the test message." : "The admin service is temporarily unavailable.");
      }
      const payload = await response.json();
      if (action === "login") {
        const { accessToken, expiresAt } = payload.data ?? {};
        if (!cookieToken.test(accessToken ?? "") || !Number.isSafeInteger(expiresAt)) return error(503, "The sign-in response was incomplete.");
        const age = Math.min(3600, expiresAt - now());
        if (age <= 0) return error(401, "The sign-in session expired. Try again.");
        return Response.json({ data: { expiresAt: now() + age } }, { headers: { ...noStore, "Set-Cookie": cookie(accessToken, age, secure) } });
      }
      return Response.json({ data: builtin ? safeSettings(payload.data) : payload.data }, { status: response.status, headers: noStore });
    } catch { return error(503, "The admin service is temporarily unavailable."); }
  };
}
