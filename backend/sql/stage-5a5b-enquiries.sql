BEGIN;

CREATE TABLE interior_calculator."Enquiry" (
  id uuid PRIMARY KEY,
  "idempotencyKey" uuid NOT NULL UNIQUE,
  "requestHash" text NOT NULL CHECK ("requestHash" ~ '^[0-9a-f]{64}$'),
  "customerName" text NOT NULL CHECK (char_length("customerName") BETWEEN 1 AND 120),
  "whatsappNumber" text NOT NULL CHECK ("whatsappNumber" ~ '^\+[1-9][0-9]{7,14}$'),
  locality text CHECK (locality IS NULL OR char_length(locality) BETWEEN 1 AND 160),
  "contactConsent" boolean NOT NULL CHECK ("contactConsent"),
  "consentVersion" text NOT NULL,
  source text NOT NULL,
  demo boolean NOT NULL,
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'closed')),
  snapshot jsonb NOT NULL CHECK ((
    jsonb_typeof(snapshot) = 'object' AND snapshot #>> '{result,status}' = 'calculated'
    AND jsonb_typeof(snapshot #> '{result,minimum}') = 'string'
    AND jsonb_typeof(snapshot #> '{result,maximum}') = 'string'
  ) IS TRUE),
  "createdAt" timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE interior_calculator."EnquiryDelivery" (
  "enquiryId" uuid PRIMARY KEY REFERENCES interior_calculator."Enquiry"(id) ON DELETE RESTRICT,
  status text NOT NULL CHECK (status IN ('not_configured', 'pending', 'processing', 'accepted', 'failed')),
  attempts smallint NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  "nextAttemptAt" timestamptz,
  "claimId" uuid,
  "leaseExpiresAt" timestamptz,
  "lastAttemptAt" timestamptz,
  "acceptedAt" timestamptz,
  "lastHttpStatus" smallint CHECK ("lastHttpStatus" BETWEEN 100 AND 599),
  "lastError" text CHECK ("lastError" IN ('timeout', 'network_error', 'http_error', 'payload_error', 'attempts_exhausted')),
  CHECK ((status = 'processing' AND "claimId" IS NOT NULL AND "leaseExpiresAt" IS NOT NULL)
    OR (status <> 'processing' AND "claimId" IS NULL AND "leaseExpiresAt" IS NULL)),
  CHECK ((status = 'accepted') = ("acceptedAt" IS NOT NULL)),
  CHECK (status <> 'pending' OR "nextAttemptAt" IS NOT NULL),
  CHECK (status IN ('pending', 'failed') OR "nextAttemptAt" IS NULL),
  CHECK (status <> 'not_configured' OR attempts = 0)
);

CREATE INDEX "Enquiry_createdAt_idx" ON interior_calculator."Enquiry" ("createdAt" DESC, id DESC);
CREATE INDEX "EnquiryDelivery_due_idx" ON interior_calculator."EnquiryDelivery" ("nextAttemptAt", "enquiryId")
  WHERE status IN ('pending', 'failed') AND "nextAttemptAt" IS NOT NULL;
CREATE INDEX "EnquiryDelivery_lease_idx" ON interior_calculator."EnquiryDelivery" ("leaseExpiresAt", "enquiryId")
  WHERE status = 'processing';

CREATE FUNCTION interior_calculator.protect_enquiry_snapshot() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $function$
BEGIN
  IF (to_jsonb(NEW) - 'status') IS DISTINCT FROM (to_jsonb(OLD) - 'status') THEN
    RAISE EXCEPTION 'Enquiry contact and estimate snapshot are immutable';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE TRIGGER "Enquiry_snapshot_immutable" BEFORE UPDATE ON interior_calculator."Enquiry"
  FOR EACH ROW EXECUTE FUNCTION interior_calculator.protect_enquiry_snapshot();

ALTER TABLE interior_calculator."Enquiry" ENABLE ROW LEVEL SECURITY;
ALTER TABLE interior_calculator."EnquiryDelivery" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE interior_calculator."Enquiry", interior_calculator."EnquiryDelivery" FROM PUBLIC;

COMMIT;
