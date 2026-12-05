import { expect, test } from "vitest";
import { config } from "../src/config.js";

test("production firewall configuration is independent of provider OTP policy", () => {
  const cfg = config({ APP_ENV: "production", OTP_START_RATE_LIMIT_ENABLED: "false", ENQUIRY_FIREWALL_CONFIGURED: "true" });
  expect(cfg).not.toHaveProperty("otpStartRateLimitEnabled");
  expect(cfg).toMatchObject({ localApi: false, enquiryFirewallConfigured: true });
});
