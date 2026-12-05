import test from "node:test";
import assert from "node:assert/strict";
import { adminCookie, createAdminHandler, loginTarget } from "../src/lib/admin-session.js";

const site = "https://admin.example.test";
const token = "synthetic.access.token";
const session = adminCookie + "=" + token;
const api = (data, status = 200) => Response.json({ data }, { status });
const fixedNow = 1_800_000_000;
function request(action, { method = "GET", origin = site, cookie, body } = {}) {
  return new Request(site + "/admin/api/" + action, { method,
    headers: { ...(origin && { Origin: origin }), ...(cookie && { Cookie: cookie }), ...(body && { "Content-Type": "application/json" }) },
    body: body && JSON.stringify(body) });
}

test("login stores a scoped HttpOnly cookie and only returns its expiry", async () => {
  const handler = createAdminHandler({ now: () => fixedNow, upstream: async () => api({ accessToken: token, expiresAt: fixedNow + 120 }) });
  const response = await handler(request("login", { method: "POST", body: { email: "example@example.test", password: "synthetic" } }), "login");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("Set-Cookie"), /Path=\/admin.*HttpOnly.*SameSite=Lax.*Secure/i);
  assert.match(response.headers.get("Set-Cookie"), /Max-Age=120/);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.deepEqual(await response.json(), { data: { expiresAt: fixedNow + 120 } });
});

test("expired and invalid login sessions never produce a cookie", async () => {
  for (const upstream of [async () => api({ accessToken: token, expiresAt: fixedNow - 1 }), async () => api(null, 403)]) {
    const handler = createAdminHandler({ now: () => fixedNow, upstream });
    const response = await handler(request("login", { method: "POST", body: { email: "example@example.test", password: "synthetic" } }), "login");
    assert.ok(!response.ok);
    assert.equal(response.headers.get("Set-Cookie"), null);
  }
});

test("protected settings require a cookie, reject foreign origins, and redact upstream credential fields", async () => {
  const calls = [];
  const handler = createAdminHandler({ upstream: async (...args) => {
    calls.push(args);
    return api({ configured: true, hasAccessToken: true, waAccountId: 12, gatewayUrl: "https://wasmsnext.nirosha.org", token: "discard", accessToken: "discard" });
  } });
  assert.equal((await handler(request("whatsapp"), "whatsapp")).status, 401);
  assert.equal((await handler(request("whatsapp", { method: "PUT", origin: "https://untrusted.example", cookie: session, body: {} }), "whatsapp")).status, 403);
  assert.equal(calls.length, 0);
  const result = await handler(request("whatsapp", { cookie: session }), "whatsapp");
  assert.equal(calls[0][1].token, token);
  assert.deepEqual(await result.json(), { data: { configured: true, hasAccessToken: true, waAccountId: 12,
    gatewayUrl: "https://wasmsnext.nirosha.org", lastTest: null } });
});

test("logout clears the session and starts a new login after upstream rejection", async () => {
  const handler = createAdminHandler({ upstream: async () => api(null, 401) });
  const rejected = await handler(request("whatsapp", { cookie: session }), "whatsapp");
  assert.equal(rejected.status, 401);
  assert.match(rejected.headers.get("Set-Cookie"), /Max-Age=0/);
  const logout = await handler(request("logout", { method: "POST", cookie: session }), "logout");
  assert.equal(logout.status, 204);
  assert.match(logout.headers.get("Set-Cookie"), /Max-Age=0/);
});

test("WhatsApp test sends require explicit recipient authorization and forward only the expected fields", async () => {
  let forwarded;
  const handler = createAdminHandler({ upstream: async (path, options) => {
    forwarded = [path, JSON.parse(options.body)];
    return api({ configured: true, lastTest: { status: "accepted", at: "2026-12-04T10:00:00Z", error: "untrusted" } }, 202);
  } });
  const details = { phone: "+12025550170", message: "Synthetic local test" };
  const send = body => handler(request("whatsapp/test", { method: "POST", cookie: session, body }), "whatsapp/test");
  assert.equal((await send(details)).status, 400);
  assert.equal(forwarded, undefined);
  const accepted = await send({ ...details, authorized: true, extra: "omit" });
  assert.equal(accepted.status, 202);
  assert.deepEqual(forwarded, ["/admin/integrations/whatsapp/test", details]);
  assert.deepEqual((await accepted.json()).data.lastTest, { status: "accepted", at: "2026-12-04T10:00:00.000Z", error: null });
});

test("WhatsApp test accepts formatted Indian mobile numbers and rejects invalid numbers before forwarding", async () => {
  const phones = [];
  const handler = createAdminHandler({ upstream: async (_path, options) => {
    phones.push(JSON.parse(options.body).phone);
    return api({ configured: true }, 202);
  } });
  const send = phone => handler(request("whatsapp/test", { method: "POST", cookie: session,
    body: { phone, message: "Synthetic local test", authorized: true } }), "whatsapp/test");
  assert.equal((await send("98765 43210")).status, 202);
  assert.equal((await send("+91 98765-43210")).status, 202);
  assert.equal((await send("+1 (202) 555-0170")).status, 202);
  assert.equal((await send("1234567890")).status, 422);
  assert.deepEqual(phones, ["+919876543210", "+919876543210", "+12025550170"]);
});

test("login returns only to known dashboard pages", () => {
  assert.equal(loginTarget("/admin/settings/integrations/whatsapp"), "/admin/settings/integrations/whatsapp");
  for (const value of ["//unsafe.test", "/admin/api/logout", "/admin/login", ["/admin"], "https://unsafe.test"]) {
    assert.equal(loginTarget(value), "/admin");
  }
});

test("management requests accept only named paths and forward supported filters", async () => {
  const calls = [];
  const handler = createAdminHandler({ upstream: async (...args) => {
    calls.push(args);
    return api([{ id: "enquiry-fixture" }]);
  } });
  const result = await handler(request("enquiries?status=new&limit=25", { cookie: session }), "enquiries");
  assert.equal(result.status, 200);
  assert.deepEqual(await result.json(), { data: [{ id: "enquiry-fixture" }] });
  assert.equal(calls[0][0], "/admin/enquiries?status=new&limit=25");
  assert.equal((await handler(request("enquiries?arbitrary=true", { cookie: session }), "enquiries")).status, 400);
  assert.equal((await handler(request("catalogue/offers", { cookie: session }), "catalogue/offers/../audit")).status, 404);
  assert.equal((await handler(request("projects", { cookie: session }), "projects")).status, 404);
  assert.equal(calls.length, 1);
});

test("the quotation price book forwards authenticated rate edits and both preview modes", async () => {
  const calls = [];
  const handler = createAdminHandler({ upstream: async (path, options) => {
    calls.push([path, options.method, options.token]);
    return api({});
  } });
  const actions = ["estimator/price-book", "estimator/preview", "estimator/price-book/preview"];
  for (const action of actions) {
    const send = (cookie, origin) => handler(request(action, { method: "POST", cookie, origin, body: {} }), action);
    assert.equal((await send(undefined, site)).status, 401);
    assert.equal((await send(session, "https://untrusted.example")).status, 403);
    assert.equal((await send(session, site)).status, 200);
  }
  assert.deepEqual(calls, actions.map(action => ["/admin/" + action, "POST", token]));
});

test("only authorized dashboard origins can update catalogue records", async () => {
  const calls = [];
  const handler = createAdminHandler({ upstream: async (path, options) => {
    calls.push([path, options.method, JSON.parse(options.body)]);
    return api({ name: "Updated item" });
  } });
  const action = "catalogue/services/example:service";
  const send = (origin, cookie) => handler(request(action, { method: "PATCH", origin, cookie, body: { name: "Updated item" } }), action);
  assert.equal((await send(site, undefined)).status, 401);
  assert.equal((await send("https://untrusted.example", session)).status, 403);
  assert.equal((await send(site, session)).status, 200);
  assert.deepEqual(calls, [["/admin/catalogue/services/example%3Aservice", "PATCH", { name: "Updated item" }]]);
});

test("the local quotation test forwards only from an authenticated admin origin", async () => {
  const calls = [];
  const handler = createAdminHandler({ upstream: async (path, options) => {
    calls.push([path, options.method, JSON.parse(options.body)]);
    return api({ status: "pending_upload" }, 202);
  } });
  const action = "enquiries/e8140735-4d7b-4d29-840b-c77ee8311545/quotation-test";
  const body = { authorized: true, phone: "+12025550123" };
  const send = (origin, cookie) => handler(request(action, { method: "POST", origin, cookie, body }), action);
  assert.equal((await send(site, undefined)).status, 401);
  assert.equal((await send("https://untrusted.example", session)).status, 403);
  assert.equal((await send(site, session)).status, 202);
  assert.deepEqual(calls, [["/admin/" + action, "POST", body]]);
});

test("quotation editing, template previews and downloads are allowlisted behind the admin session", async () => {
  const calls = [];
  const handler = createAdminHandler({ upstream: async (path, options) => {
    calls.push([path, options.method, options.token]);
    return api({});
  } });
  const editor = "enquiries/e8140735-4d7b-4d29-840b-c77ee8311545/quotation-editor";
  const send = (action, method = "GET", cookie = session, origin = site) =>
    handler(request(action, { method, cookie, origin, ...(method !== "GET" && { body: {} }) }), action.split("?")[0]);
  assert.equal((await send(editor, "GET", "")).status, 401);
  assert.equal((await send(editor, "PUT", session, "https://untrusted.example")).status, 403);
  assert.equal((await send(editor + "/pdf?unexpected=1")).status, 400);
  assert.equal((await send(editor + "/pdf", "PUT")).status, 404);
  for (const [path, method] of [["quotation/preview", "GET"], ["quotation/preview", "POST"], [editor, "GET"], [editor, "PUT"],
    [editor + "/preview", "POST"], [editor + "/pdf?revision=0", "GET"]]) {
    assert.equal((await send(path, method)).status, 200);
    assert.deepEqual(calls.at(-1), ["/admin/" + path, method, token]);
  }
});

test("management writes allow the backend request size and cap oversized bodies before forwarding", async () => {
  let calls = 0;
  const handler = createAdminHandler({ upstream: async () => { calls++; return api({ ok: true }); } });
  const send = (action, length) => handler(request(action, { method: "POST", cookie: session, body: { fixture: "x".repeat(length) } }), action);
  assert.equal((await send("recipes", 12000)).status, 200);
  assert.equal((await send("recipes", 50000)).status, 413);
  assert.equal((await send("whatsapp/test", 10000)).status, 413);
  assert.equal(calls, 1);
});
