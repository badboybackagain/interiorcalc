-- Review and approve before applying to shared Supabase. No historical backfill.
BEGIN;

CREATE TABLE IF NOT EXISTS interior_calculator."CustomerQuotation" (
  "enquiryId" uuid PRIMARY KEY REFERENCES interior_calculator."Enquiry"(id),
  reference varchar(80) NOT NULL UNIQUE,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  branding jsonb NOT NULL,
  pdf bytea,
  "mediaPath" varchar(2048),
  "messageId" bigint,
  "sendStartedAt" timestamptz,
  "uploadStartedAt" timestamptz,
  "gatewayBinding" char(64),
  "deliveryEnabled" boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'pending_generation' CHECK (status IN (
    'pending_generation','generated','pending_upload','uploaded','pending_delivery','accepted','delivered','failed','unknown','not_configured')),
  "nextAttemptAt" timestamptz DEFAULT now(),
  lease uuid,
  "lastError" varchar(80)
);

CREATE INDEX IF NOT EXISTS "CustomerQuotation_due_idx"
  ON interior_calculator."CustomerQuotation" ("nextAttemptAt") WHERE "nextAttemptAt" IS NOT NULL;

ALTER TABLE interior_calculator."CustomerQuotation" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON interior_calculator."CustomerQuotation" FROM PUBLIC;

DO $$
DECLARE
  browser_role text;
BEGIN
  FOR browser_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
    EXECUTE format('REVOKE ALL ON interior_calculator."CustomerQuotation" FROM %I', browser_role);
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='interior_calculator_runtime') THEN
    EXECUTE 'GRANT SELECT, INSERT, UPDATE ON interior_calculator."CustomerQuotation" TO interior_calculator_runtime';
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='interior_calculator'
      AND tablename='CustomerQuotation' AND policyname='customer_quotation_runtime_access') THEN
      EXECUTE 'CREATE POLICY customer_quotation_runtime_access ON interior_calculator."CustomerQuotation" TO interior_calculator_runtime USING (true) WITH CHECK (true)';
    END IF;
  END IF;
END $$;

COMMIT;
