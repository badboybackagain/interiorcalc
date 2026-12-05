-- Additive Stage 5A.5E OTP state. Review before applying to shared Supabase.
BEGIN;

CREATE TABLE IF NOT EXISTS interior_calculator."WhatsAppOtpSession" (
  id uuid PRIMARY KEY,
  "idempotencyKey" uuid NOT NULL,
  "providerReference" varchar(40) UNIQUE,
  "sessionHash" char(64) NOT NULL,
  "phoneHash" char(64) NOT NULL,
  "requestHash" char(64) NOT NULL,
  status text NOT NULL CHECK (status IN ('starting','pending','approved','consumed','expired','canceled','failed','locked')),
  "expiresAt" timestamptz,
  "nextResendAt" timestamptz,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  resends integer NOT NULL DEFAULT 0 CHECK (resends BETWEEN 0 AND 3),
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "verifiedAt" timestamptz,
  "consumedAt" timestamptz,
  CONSTRAINT "WhatsAppOtpSession_idempotency_unique" UNIQUE ("idempotencyKey")
);

CREATE INDEX IF NOT EXISTS "WhatsAppOtpSession_session_recent_idx"
  ON interior_calculator."WhatsAppOtpSession" ("sessionHash", "createdAt" DESC);

CREATE TABLE IF NOT EXISTS interior_calculator."WhatsAppOtpRateLimit" (
  kind text NOT NULL CHECK (kind IN ('ip','phone')),
  "keyHash" char(64) NOT NULL,
  "windowStartedAt" timestamptz NOT NULL,
  attempts integer NOT NULL CHECK (attempts >= 0),
  PRIMARY KEY (kind, "keyHash")
);

ALTER TABLE interior_calculator."WhatsAppOtpSession" ENABLE ROW LEVEL SECURITY;
ALTER TABLE interior_calculator."WhatsAppOtpRateLimit" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON interior_calculator."WhatsAppOtpSession", interior_calculator."WhatsAppOtpRateLimit" FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN
    EXECUTE 'REVOKE ALL ON interior_calculator."WhatsAppOtpSession", interior_calculator."WhatsAppOtpRateLimit" FROM anon';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN
    EXECUTE 'REVOKE ALL ON interior_calculator."WhatsAppOtpSession", interior_calculator."WhatsAppOtpRateLimit" FROM authenticated';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='interior_calculator_runtime') THEN
    EXECUTE 'GRANT SELECT, INSERT, UPDATE ON interior_calculator."WhatsAppOtpSession" TO interior_calculator_runtime';
    EXECUTE 'GRANT SELECT, INSERT, UPDATE ON interior_calculator."WhatsAppOtpRateLimit" TO interior_calculator_runtime';
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='interior_calculator' AND tablename='WhatsAppOtpSession'
      AND policyname='whatsapp_otp_runtime_access') THEN
      EXECUTE 'CREATE POLICY whatsapp_otp_runtime_access ON interior_calculator."WhatsAppOtpSession" TO interior_calculator_runtime USING (true) WITH CHECK (true)';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='interior_calculator' AND tablename='WhatsAppOtpRateLimit'
      AND policyname='whatsapp_otp_rate_runtime_access') THEN
      EXECUTE 'CREATE POLICY whatsapp_otp_rate_runtime_access ON interior_calculator."WhatsAppOtpRateLimit" TO interior_calculator_runtime USING (true) WITH CHECK (true)';
    END IF;
  END IF;
END $$;

COMMIT;
