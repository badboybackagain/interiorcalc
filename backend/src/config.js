import "dotenv/config";

function frontendOrigins(env) {
  const origins = (env.FRONTEND_URL ?? (env.VERCEL ? "" : "http://localhost:3000")).split(",");
  if (env.VERCEL === "1") {
    const hosts = env.VERCEL_ENV === "production" ? [env.VERCEL_PROJECT_PRODUCTION_URL, env.VERCEL_URL]
      : [env.VERCEL_URL, env.VERCEL_BRANCH_URL];
    origins.push(...hosts.filter(Boolean).map(host => `https://${host}`));
  }
  return [...new Set(origins.flatMap(value => {
    const url = URL.parse(value.trim());
    return url && ["https:", "http:"].includes(url.protocol) && !url.username && !url.password ? [url.origin] : [];
  }))];
}

export function config(env = process.env) {
  const deployment = env.APP_ENV === "production" || env.VERCEL_ENV === "production";
  const localApi = env.APP_ENV === "development" && !env.VERCEL;
  const allowDemo = env.APP_ENV === "development" && env.ALLOW_DEMO_PRICING === "true" && !deployment &&
    (env.NODE_ENV !== "production" || env.VERCEL_ENV === "preview");
  return {
    allowDemo, deployment, localApi,
    port: Number(env.PORT || 5000),
    trustProxyHops: env.TRUST_PROXY_HOPS === "1" ? 1 : 0,
    allowedOrigins: frontendOrigins(env),
    superAdminUserId: env.SUPER_ADMIN_USER_ID,
    supabaseUrl: env.SUPABASE_URL, supabaseKey: env.SUPABASE_PUBLISHABLE_KEY,
    whatsappSettingsEncryptionKey: env.WHATSAPP_SETTINGS_ENCRYPTION_KEY,
    databaseUrl: env.DATABASE_URL, directUrl: env.DIRECT_URL,
    firewallConfigured: env.PREVIEW_FIREWALL_CONFIGURED === "true",
    enquiryFirewallConfigured: env.ENQUIRY_FIREWALL_CONFIGURED === "true",
    leadWebhook: {
      enabled: env.N8N_LEAD_WEBHOOK_ENABLED === "true" && env.APP_ENV !== "development",
      url: env.N8N_LEAD_WEBHOOK_URL, secret: env.N8N_WEBHOOK_SECRET,
      authHeader: env.N8N_WEBHOOK_AUTH_HEADER, timeoutMs: env.N8N_WEBHOOK_TIMEOUT_MS,
    },
    deliveryWorkerSecret: env.N8N_DELIVERY_WORKER_SECRET,
    quotationWorkerSecret: env.QUOTATION_WORKER_SECRET,
    cronSecret: env.CRON_SECRET,
  };
}

export function databaseConfigured(url) {
  return Boolean(url && !url.includes("[YOUR-PASSWORD]"));
}

