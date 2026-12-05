import { expect, test } from "vitest";
import { config } from "../src/config.js";

test("OTP start throttling can be disabled only for local development", () => {
  expect(config({ APP_ENV: "development" }).otpStartRateLimitEnabled).toBe(true);
  expect(config({ APP_ENV: "development", OTP_START_RATE_LIMIT_ENABLED: "false" }).otpStartRateLimitEnabled).toBe(false);
  expect(config({ APP_ENV: "production", OTP_START_RATE_LIMIT_ENABLED: "false" }).otpStartRateLimitEnabled).toBe(true);
  expect(config({ APP_ENV: "development", VERCEL: "1", OTP_START_RATE_LIMIT_ENABLED: "false" }).otpStartRateLimitEnabled).toBe(true);
});
