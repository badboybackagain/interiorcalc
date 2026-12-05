-- Apply separately after the named NOINHERIT, NOBYPASSRLS runtime role has been provisioned.
-- If the operator uses another runtime role name, replace the quoted role throughout.
GRANT USAGE ON SCHEMA interior_calculator TO "interior_calculator_runtime";

GRANT SELECT, INSERT ON interior_calculator."Enquiry" TO "interior_calculator_runtime";
GRANT UPDATE (status) ON interior_calculator."Enquiry" TO "interior_calculator_runtime";

GRANT SELECT, INSERT ON interior_calculator."EnquiryDelivery" TO "interior_calculator_runtime";
GRANT UPDATE (
  status, attempts, "nextAttemptAt", "claimId", "leaseExpiresAt", "lastAttemptAt",
  "acceptedAt", "lastHttpStatus", "lastError"
) ON interior_calculator."EnquiryDelivery" TO "interior_calculator_runtime";

CREATE POLICY enquiry_runtime_access ON interior_calculator."Enquiry"
  TO "interior_calculator_runtime" USING (true) WITH CHECK (true);
CREATE POLICY enquiry_delivery_runtime_access ON interior_calculator."EnquiryDelivery"
  TO "interior_calculator_runtime" USING (true) WITH CHECK (true);
