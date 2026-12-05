import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { audit } from "./admin-audit.js";
import { httpError } from "./repository.js";

const keyName = "whatsapp-integration";
const settingInput = z.strictObject({
  gatewayUrl: z.string().url().refine(value => value === "https://wasmsnext.nirosha.org", "Use the approved WASMSNext gateway"),
  waAccountId: z.coerce.number().int().positive(),
  accessToken: z.string().min(1).max(4096).optional(),
});

function keyBytes(value) {
  if (!value) return null;
  const key = /^[a-f0-9]{64}$/i.test(value) ? Buffer.from(value, "hex") : Buffer.from(value, "base64");
  if (key.length !== 32) throw new Error("WhatsApp settings encryption key must be 32 bytes");
  return key;
}

function encrypt(value, key) {
  if (!key) throw httpError(503, "WhatsApp settings encryption is unavailable");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return { version: 1, iv: iv.toString("base64"), tag: cipher.getAuthTag().toString("base64"), ciphertext: ciphertext.toString("base64") };
}

function decrypt(envelope, key) {
  if (!key || envelope?.version !== 1) throw httpError(503, "WhatsApp integration is not configured");
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(envelope.iv, "base64"));
    decipher.setAuthTag(Buffer.from(envelope.tag, "base64"));
    return Buffer.concat([decipher.update(Buffer.from(envelope.ciphertext, "base64")), decipher.final()]).toString("utf8");
  } catch { throw httpError(503, "WhatsApp integration is not configured"); }
}

export function createWhatsAppSettings({ management, encryptionKey, now = () => new Date() }) {
  const key = keyBytes(encryptionKey);
  async function stored() {
    const { rows } = await management.read('SELECT value FROM interior_calculator."AppSetting" WHERE key=$1', [keyName]);
    return rows[0]?.value ?? null;
  }
  function publicView(value) {
    let hasAccessToken = Boolean(value?.token?.ciphertext && key);
    if (hasAccessToken) {
      try { decrypt(value.token, key); } catch { hasAccessToken = false; }
    }
    return { configured: hasAccessToken, gatewayUrl: value?.gatewayUrl ?? "https://wasmsnext.nirosha.org",
      waAccountId: value?.waAccountId ?? null, hasAccessToken, lastTest: value?.lastTest ?? null };
  }
  async function unpack() {
    const value = await stored();
    if (!value) return null;
    return { ...value, token: decrypt(value.token, key) };
  }
  return Object.freeze({
    publicConfig: async () => publicView(await stored()),
    credentials: unpack,
    save: async (input, actorId) => {
      const parsed = settingInput.parse(input);
      const current = await stored();
      const token = parsed.accessToken || (current?.token ? decrypt(current.token, key) : null);
      if (!token) throw httpError(422, "Enter a WASMSNext access token");
      const value = { gatewayUrl: parsed.gatewayUrl, waAccountId: parsed.waAccountId,
        token: encrypt(token, key), revision: randomUUID(), lastTest: null };
      await management.change(async tx => {
        await tx.query('INSERT INTO interior_calculator."AppSetting" (key,value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value', [keyName, value]);
        await audit(tx, actorId, "WHATSAPP_INTEGRATION_UPDATED", keyName, { gatewayUrl: value.gatewayUrl, waAccountId: value.waAccountId, tokenReplaced: Boolean(parsed.accessToken) });
      });
      return publicView(value);
    },
    recordTest: async (success, tested, actorId) => {
      const lastTest = { status: success ? "accepted" : "failed", at: now().toISOString(), error: success ? null : "Gateway test failed" };
      return management.change(async tx => {
        const { rows: [updated] } = await tx.query(`UPDATE interior_calculator."AppSetting" SET value=jsonb_set(value,'{lastTest}',$2)
          WHERE key=$1 AND value->>'revision'=$3 RETURNING value`, [keyName, lastTest, tested.revision]);
        if (!updated) throw httpError(409, "WhatsApp settings changed during the test");
        await audit(tx, actorId, "WHATSAPP_INTEGRATION_TESTED", keyName, lastTest);
        return publicView(updated.value);
      });
    },
  });
}
