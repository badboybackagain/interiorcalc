import { randomUUID } from "node:crypto";
import { parseArgs } from "node:util";
import { adminManagement } from "../src/admin-management.js";
import { config, databaseConfigured } from "../src/config.js";
import { createDatabase, query } from "../src/db.js";
import { parseEnquirySubmission } from "../src/enquiries.js";
import { createWasmsNext } from "../src/wasmsnext.js";
import { createWhatsAppSettings } from "../src/whatsapp-settings.js";

const safeCodes = new Set([
  "channel_unavailable", "channel_not_available", "no_channel_available", "saved_sender_unavailable", "otp_channel_not_enabled_by_admin",
  "validation_failed", "missing_ability", "feature_unavailable", "insufficient_credits", "invalid_number", "invalid_recipient", "country_not_allowed",
  "recipient_address_unavailable", "rate_limited", "unauthenticated", "forbidden", "not_found", "no_wa_account", "wa_account_unavailable",
]);
const safeFields = new Set(["to", "phone", "channels", "mode", "locale"]);
const accountStatuses = new Set(["connected", "disconnected", "pairing", "linking", "pending", "banned", "reconnecting", "logged_out", "qr_pending"]);
const shortError = (status, code, fields = []) => [
  status ? `HTTP ${status}` : "Unavailable",
  safeCodes.has(code) ? code : null,
  fields.some(field => safeFields.has(field)) ? `fields: ${fields.filter(field => safeFields.has(field)).join(", ")}` : null,
].filter(Boolean).join(" · ");
const result = (step, detail) => console.log(`${step}: ${detail}`);
const yesNoUnknown = value => typeof value === "boolean" ? value ? "yes" : "no" : "unknown";
const headers = { Accept: "application/json" };
const localRequest = (cfg, path, options = {}) => fetch(`http://127.0.0.1:${cfg.port}/api/v1${path}`, {
  redirect: "error", signal: AbortSignal.timeout(12000), ...options,
});
const optionalJson = response => response.json().catch(() => null);

async function checkProvider(label, read, describe) {
  try {
    const response = await read();
    result(label, describe(response?.data));
    return response?.data;
  } catch (error) {
    result(label, shortError(error.status, error.providerCode, error.providerFields));
    return null;
  }
}

async function runLiveStart(cfg) {
  if (!cfg.localApi) throw new Error("live-start-requires-local-development");
  const body = parseEnquirySubmission({
    selection: { propertyTypeId: "2-bhk", scopeId: "full-home", packageId: "essential", locationId: "pune" },
    contact: { name: "OTP diagnostic test", whatsappNumber: process.env.OTP_TEST_PHONE, consent: true },
  });
  // Reuse the regular customer route and stop after one start request.
  const session = await localRequest(cfg, "/otp/session", { method: "POST" });
  const cookie = session.headers.get("set-cookie")?.split(";", 1)[0];
  if (session.status !== 204 || !cookie) {
    result("Browser session", `HTTP ${session.status}; no OTP start attempted`);
    process.exitCode = 1;
    return;
  }
  const requestBody = { ...body, contact: { name: body.contact.name, whatsappNumber: body.contact.whatsappNumber, consent: true } };
  const response = await localRequest(cfg, "/otp/start", { method: "POST", headers: {
    ...headers, "Content-Type": "application/json", Cookie: cookie, "Idempotency-Key": randomUUID(),
  }, body: JSON.stringify(requestBody) });
  const payload = await optionalJson(response);
  const diagnostics = payload?.error?.diagnostics;
  const problem = payload?.error?.message;
  const rateSource = problem === "Verification limit reached for this phone or network. Wait up to one hour before retrying." ? "app throttle"
    : problem === "WhatsApp verification is temporarily rate-limited. Try again later." ? "WASMSNext throttle" : null;
  const safe = shortError(response.status, diagnostics?.code, Array.isArray(diagnostics?.fields) ? diagnostics.fields : []);
  result("Live OTP start", response.status === 202 && payload?.data?.status === "pending"
    ? "HTTP 202 · provider accepted the start request" : `${safe}${rateSource ? ` · ${rateSource}` : ""}`);
  if (response.status !== 202 || payload?.data?.status !== "pending") process.exitCode = 1;
}

async function main({ send = false, reference } = {}) {
  const cfg = config();
  result("Mode", send ? "one live OTP start requested" : "read-only; no message will be sent");
  result("OTP policy", "managed by WASMSNext");
  try {
    const health = await localRequest(cfg, "/health");
    result("Local API", `HTTP ${health.status}`);
  } catch {
    result("Local API", "unreachable; start the backend for a live start test");
  }
  if (!databaseConfigured(cfg.databaseUrl)) throw new Error("database-url-missing");
  const pool = createDatabase(cfg.databaseUrl);
  try {
    const { rows: [storage] } = await query(pool, `SELECT to_regclass('interior_calculator."WhatsAppOtpSession"') IS NOT NULL AS sessions`);
    result("Supabase OTP sessions", yesNoUnknown(storage.sessions));
    if (storage.sessions) {
      const { rows } = await query(pool, `SELECT status, count(*)::int AS total FROM interior_calculator."WhatsAppOtpSession"
        WHERE "createdAt" > now()-interval '7 days' GROUP BY status ORDER BY status`);
      result("OTP sessions in the past 7 days", rows.length ? rows.map(row => `${row.status}=${row.total}`).join(", ") : "none");
    }
    const settings = createWhatsAppSettings({ management: adminManagement(cfg, () => pool), encryptionKey: cfg.whatsappSettingsEncryptionKey });
    const credentials = await settings.credentials();
    if (!credentials) throw new Error("wasms-settings-missing");
    result("Saved WASMSNext settings", "token decrypts successfully");
    const gateway = createWasmsNext({ baseUrl: credentials.gatewayUrl, accessToken: credentials.token });
    const [account, channels] = await Promise.all([
      checkProvider("WASMSNext account", gateway.account, data => {
        const abilities = data?.token?.abilities;
        const hasOtp = Array.isArray(abilities) ? abilities.includes("otp.send") || abilities.includes("*") : null;
        const balance = data?.credits?.balance;
        const hasAbility = name => Array.isArray(abilities) ? abilities.includes(name) || abilities.includes("*") : null;
        return `HTTP 200 · otp.send ${yesNoUnknown(hasOtp)} · wa.send ${yesNoUnknown(hasAbility("wa.send"))} · wa.read ${yesNoUnknown(hasAbility("wa.read"))} · OTP plan flag ${yesNoUnknown(data?.plan?.features?.otp)} · positive credits ${yesNoUnknown(typeof balance === "number" ? balance > 0 : null)}`;
      }),
      checkProvider("WASMSNext channel availability", gateway.availableChannels, data => {
        const otp = Array.isArray(data?.otp?.channels) ? data.otp.channels.filter(channel => ["wa", "waba", "sms"].includes(channel)) : null;
        const savedAccountAdvertised = Array.isArray(data?.wa?.accounts) ? data.wa.accounts.some(record => record.id === credentials.waAccountId) : null;
        return `HTTP 200 · managed OTP channels: ${otp ? otp.join(", ") || "none" : "not listed"} · saved device in general messaging routes ${yesNoUnknown(savedAccountAdvertised)}`;
      }),
    ]);
    if (Number.isSafeInteger(credentials.waAccountId) && credentials.waAccountId > 0) {
      await checkProvider("WASMSNext saved device (general messaging)", () => gateway.whatsappAccount(credentials.waAccountId), data =>
        `HTTP 200 · status ${accountStatuses.has(data?.status) ? data.status : "unknown"} · enabled ${yesNoUnknown(data?.is_enabled)}`);
    }
    if (reference) {
      await checkProvider("Existing OTP reference", () => gateway.status(reference), data => {
        const status = ["pending", "approved", "expired", "canceled", "max_attempts_reached", "failed"].includes(data?.status) ? data.status : "unknown";
        return `HTTP 200 · status ${status}`;
      });
    }
    const abilities = account?.token?.abilities;
    if (Array.isArray(abilities) && !abilities.includes("otp.send") && !abilities.includes("*")) {
      result("Finding", "The saved token is missing the documented otp.send ability.");
    }
    const otpChannels = Array.isArray(channels?.otp?.channels) ? channels.otp.channels : null;
    if (otpChannels && !otpChannels.includes("wa")) {
      result("Finding", "WASMSNext does not list wa for managed OTP with this token/workspace. Confirm the managed WhatsApp channel, sender, and plan in WASMSNext.");
    } else if (otpChannels?.includes("wa")) {
      result("Finding", "The provider advertises wa for managed OTP, but that does not confirm the selected sender can deliver. Check the exact start response.");
    } else if (channels) {
      result("Finding", "The provider did not advertise managed OTP in its channel response. Check OTP permissions and workspace configuration.");
    } else {
      result("Finding", "Channel readiness could not be checked. The channel lookup requires account.view and its failure alone does not prove OTP is disabled.");
    }
    if (send) await runLiveStart(cfg);
  } finally {
    await pool.end();
  }
}

try {
  const { values } = parseArgs({ options: { send: { type: "boolean" }, reference: { type: "string" } } });
  if (values.reference && !/^[A-Za-z0-9_-]{1,40}$/.test(values.reference)) throw new Error("invalid-reference");
  if (values.send && !process.env.OTP_TEST_PHONE?.trim()) throw new Error("test-phone-missing");
  await main(values);
} catch (error) {
  const hints = {
    "database-url-missing": "Configure the backend database URL before running the diagnostic.",
    "wasms-settings-missing": "Save a WASMSNext token in Super Admin → Integrations first.",
    "test-phone-missing": "Set OTP_TEST_PHONE to your authorized test number before using --send.",
    "invalid-reference": "Pass only a WASMSNext verification reference to --reference.",
    "live-start-requires-local-development": "Live starts from this script require local development.",
  };
  const sqlCode = /^[0-9A-Z]{5}$/.test(error?.code ?? "") ? ` (SQLSTATE ${error.code})` : "";
  console.error(hints[error?.message] ?? (error?.name === "ZodError" ? "The supplied test phone number is invalid."
    : `Diagnostic stopped. Check database connectivity, OTP storage permissions and the saved encryption key${sqlCode}.`));
  process.exitCode = 1;
}
