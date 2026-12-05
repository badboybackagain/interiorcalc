import { expect, test } from "vitest";
import { createWhatsAppSettings } from "../src/whatsapp-settings.js";

const key = Buffer.alloc(32, 7).toString("base64");
const initial = { key: "whatsapp-integration", value: null };
function management() {
  const store = { ...initial };
  return { store, api: {
    read: async (_sql, params) => ({ rows: params[0] === store.key && store.value ? [{ value: store.value }] : [] }),
    change: callback => callback({ query: async (sql, params) => {
      if (sql.includes('INSERT INTO interior_calculator."AppSetting"')) { store.key = params[0]; store.value = params[1]; }
      return { rowCount: 1 };
    } }),
  } };
}

test("stores access token encrypted and returns only public configuration status", async () => {
  const db = management();
  const settings = createWhatsAppSettings({ management: db.api, encryptionKey: key, audit: async () => {} });
  const saved = await settings.save({ gatewayUrl: "https://wasmsnext.nirosha.org", waAccountId: 12, accessToken: "secret-token" }, "admin-id");
  expect(saved).toMatchObject({ configured: true, gatewayUrl: "https://wasmsnext.nirosha.org", waAccountId: 12, hasAccessToken: true });
  expect(JSON.stringify(saved)).not.toContain("secret-token");
  expect(JSON.stringify(db.store.value)).not.toContain("secret-token");
  expect(await settings.credentials()).toMatchObject({ token: "secret-token", waAccountId: 12 });
  expect(await settings.publicConfig()).toMatchObject({ configured: true, hasAccessToken: true });
});

test("fails closed when encryption key is missing or malformed", async () => {
  expect(() => createWhatsAppSettings({ management: management().api, encryptionKey: "bad" })).toThrow();
});

test("does not report a saved token as usable when the backend encryption key changes", async () => {
  const db = management();
  const first = createWhatsAppSettings({ management: db.api, encryptionKey: key });
  await first.save({ gatewayUrl: "https://wasmsnext.nirosha.org", waAccountId: 12, accessToken: "secret-token" }, "admin-id");
  const rotated = createWhatsAppSettings({ management: db.api, encryptionKey: Buffer.alloc(32, 8).toString("base64") });
  expect(await rotated.publicConfig()).toMatchObject({ configured: false, hasAccessToken: false });
  await expect(rotated.credentials()).rejects.toMatchObject({ status: 503 });
});
