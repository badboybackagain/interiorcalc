import assert from "node:assert/strict";
import test from "node:test";
import { canContinue, changeSelection, estimateForm, formatEstimateAmount, reconcileSelection, resolveSelections,
  migrateEstimatorDraft, otpAction, otpInput, canResendOtp, scopeGaps, submissionIntent, transitionDirection, validateContact,
  estimatorSubmissionProblem, providerRetryAt } from "../src/lib/estimator-workflow.js";

const options = {
  properties: [
    { id: "2-bhk", sector: "residential", scopes: [{ id: "full-home" }, { id: "specific-rooms", requiresRoomSelection: true }],
      rooms: [{ id: "living" }, { id: "primary" }] },
    { id: "office", sector: "commercial", scopes: [{ id: "full-space" }, { id: "specific-areas", requiresRoomSelection: true }],
      rooms: [{ id: "reception" }, { id: "open-work-area", coverageGap: "Workstations are not priced." }] },
  ],
  packages: [{ id: "essential" }, { id: "luxury" }],
  locations: [{ id: "pune" }, { id: "mumbai" }],
};
const selected = { propertyTypeId: "2-bhk", scopeId: "specific-rooms", roomIds: ["living", "primary"], packageId: "essential", locationId: "pune" };
const contact = { name: " Asha Example ", whatsappNumber: "+91 98765 43210", locality: " Sample locality ", consent: true };

test("a new property clears its old scope and rooms, while valid independent choices survive", () => {
  const office = changeSelection(selected, "propertyTypeId", "office");
  assert.deepEqual(office, { ...selected, propertyTypeId: "office", scopeId: "", roomIds: [] });
  assert.equal(resolveSelections(options, { ...selected, propertyTypeId: "office" }).scope, undefined);
  assert.deepEqual(reconcileSelection(options, { ...selected, packageId: "discontinued", roomIds: ["primary", "removed", "primary"] }),
    { ...selected, packageId: "", roomIds: ["primary"] });
});

test("specific scopes need rooms and commercial gaps prevent continuing", () => {
  assert.equal(canContinue(2, resolveSelections(options, { ...selected, roomIds: [] })), false);
  assert.equal(canContinue(2, resolveSelections(options, selected)), true);
  const office = { ...selected, propertyTypeId: "office", scopeId: "full-space", roomIds: [] };
  assert.deepEqual(scopeGaps(resolveSelections(options, office)), ["Workstations are not priced."]);
  assert.equal(canContinue(2, resolveSelections(options, office)), false);
  assert.equal(canContinue(2, resolveSelections(options, { ...office, scopeId: "specific-areas", roomIds: ["reception"] })), true);
});

test("the browser enforces the enquiry contract maximum of 24 specific rooms", () => {
  const rooms = Array.from({ length: 25 }, (_, index) => ({ id: "room-" + index }));
  const expanded = { ...options, properties: [{ ...options.properties[0], rooms }] };
  const selection = { ...selected, roomIds: rooms.map(room => room.id) };
  assert.equal(canContinue(2, resolveSelections(expanded, selection)), false);
  assert.equal(reconcileSelection(expanded, selection).roomIds.length, 24);
});

test("only a complete backend selection and valid explicit contact consent can form an enquiry", () => {
  assert.deepEqual(validateContact(contact), {});
  const errors = validateContact({ name: "123", whatsappNumber: "12345", locality: "a\nb", consent: false });
  assert.deepEqual(Object.keys(errors).sort(), ["consent", "locality", "name", "whatsappNumber"]);
  assert.equal(estimateForm(options, { ...selected, roomIds: [] }, contact), null);
  assert.deepEqual(estimateForm(options, { ...selected, scopeId: "full-home" }, contact), {
    selection: { propertyTypeId: "2-bhk", scopeId: "full-home", packageId: "essential", locationId: "pune" },
    contact: { name: "Asha Example", whatsappNumber: "+919876543210", locality: "Sample locality", consent: true },
  });
});

test("a retry uses the same key for the same normalized submission, and edited details get a new key", () => {
  let minted = 0;
  const generate = () => "test-key-" + ++minted;
  const pending = new Map();
  const first = submissionIntent(pending, estimateForm(options, selected, contact), generate);
  const equivalent = estimateForm(options, { ...selected, roomIds: ["primary", "living"] },
    { ...contact, whatsappNumber: "9876543210" });
  assert.equal(submissionIntent(pending, equivalent, generate), first);
  assert.equal(submissionIntent(pending, estimateForm(options, selected, { ...contact, name: "Other Name" }), generate).key, "test-key-2");
  assert.equal(submissionIntent(pending, equivalent, generate), first);
});

test("server amounts preserve two paise digits when needed and use Indian rupee grouping", () => {
  assert.equal(formatEstimateAmount("186235.20", "INR"), "₹1,86,235.20");
  assert.equal(formatEstimateAmount("101088.00", "INR"), "₹1,01,088");
});

test("step transitions follow navigation direction for forward and reverse movement", () => {
  assert.equal(transitionDirection(1, 2), "forward");
  assert.equal(transitionDirection(4, 2), "backward");
});

test("the old draft migration clears its preselected location but keeps other choices", () => {
  const migrated = migrateEstimatorDraft({ selection: selected });
  assert.deepEqual(migrated.selection, { ...selected, locationId: "" });
});

test("OTP contact flow moves from send to verify to reveal and restarts after expiry or number change", () => {
  assert.equal(otpAction(null, false), "send");
  assert.equal(otpAction({ status: "pending" }, false), "verify");
  assert.equal(otpAction({ status: "approved" }, false), "reveal");
  assert.equal(otpAction({ status: "pending" }, true), "send");
  assert.equal(otpAction(null, false), "send");
});

test("OTP entry accepts pasted digits only and resend waits for cooldown", () => {
  assert.equal(otpInput("code: 123 456"), "123456");
  assert.equal(otpInput("123456789012"), "1234567890");
  assert.equal(canResendOtp({ status: "pending" }, 1, false), false);
  assert.equal(canResendOtp({ status: "pending" }, 0, false), true);
  assert.equal(canResendOtp({ status: "expired" }, 0, true), false);
});

test("contact step gives safe, useful guidance for WASMS OTP errors", () => {
  assert.match(estimatorSubmissionProblem({ status: 502 }), /managed WhatsApp OTP.*sender/i);
  assert.match(estimatorSubmissionProblem({ status: 502 }), /device ID only selects administrator test messages/i);
  assert.match(estimatorSubmissionProblem({ status: 503, message: "WASMSNext rejected the saved access token" }), /replace it/i);
  assert.match(estimatorSubmissionProblem({ status: 503, message: "WASMSNext OTP access is not enabled for this workspace" }), /OTP feature and WhatsApp sender/i);
  assert.match(estimatorSubmissionProblem({ status: 503, message: "WASMSNext has no active WhatsApp OTP channel or sender in this workspace" }), /number passed validation.*no WhatsApp OTP channel or sender is active/i);
  assert.match(estimatorSubmissionProblem({ status: 503, code: "no_channel_available" }), /no active managed WhatsApp OTP sender\/channel.*admin device ID does not route customer OTP/i);
  assert.match(estimatorSubmissionProblem({ status: 422, code: "validation_failed", fields: ["channels"] }), /rejected the requested WhatsApp OTP channel/i);
  assert.match(estimatorSubmissionProblem({ status: 422, code: "validation_failed", fields: ["phone"] }), /rejected the recipient number.*international format/i);
  assert.match(estimatorSubmissionProblem({ status: 422, code: "otp_channel_not_enabled_by_admin" }), /provider code: otp_channel_not_enabled_by_admin/i);
  assert.match(estimatorSubmissionProblem({ status: 422 }), /HTTP 422 without a safe diagnostic code/i);
  assert.match(estimatorSubmissionProblem({ status: 429, code: "rate_limited", scope: "max_sends" }), /use the last code or request a new one/i);
  assert.match(estimatorSubmissionProblem({ status: 429, code: "rate_limited", scope: "call_in_progress" }), /wait for the verification call/i);
  assert.match(estimatorSubmissionProblem({ status: 429, message: "WhatsApp verification is temporarily rate-limited. Try again later." }), /WASMSNext is rate-limiting/i);
  assert.doesNotMatch(estimatorSubmissionProblem({ status: 503, message: "WASMSNext rejected the saved access token" }), /token value/i);
});

test("OTP delay comes from the provider's relative or absolute Retry-After value", () => {
  const now = Date.parse("2026-12-05T12:00:00Z");
  assert.equal(providerRetryAt("137", now), now + 137000);
  assert.equal(providerRetryAt("Sat, 05 Dec 2026 12:02:00 GMT", now), now + 120000);
  assert.equal(providerRetryAt(null, now), 0);
  assert.equal(providerRetryAt("Fri, 04 Dec 2026 12:00:00 GMT", now), 0);
});

test("deployment configuration errors explain why WhatsApp verification cannot start", () => {
  assert.match(estimatorSubmissionProblem({ status: 403, message: "Origin is not allowed" }), /unavailable on this site address/);
  assert.match(estimatorSubmissionProblem({ status: 503, message: "Enquiry submission is unavailable" }), /Online enquiries are temporarily unavailable/);
});

test("fixed-price coverage prevents advancing to contact for unpriced combinations", () => {
  const fixed = structuredClone(options);
  fixed.properties[0].priceCoverage = { pune: { essential: { "specific-rooms": ["living"], "full-home": false } } };
  const selection = { propertyTypeId: "2-bhk", scopeId: "specific-rooms", packageId: "essential", locationId: "pune" };
  assert.equal(canContinue(4, resolveSelections(fixed, { ...selection, roomIds: ["living"] })), true);
  assert.equal(canContinue(3, resolveSelections(fixed, { ...selection, roomIds: ["primary"] })), true);
  assert.equal(canContinue(4, resolveSelections(fixed, { ...selection, roomIds: ["living", "primary"] })), false);
  assert.equal(canContinue(4, resolveSelections(fixed, { ...selection, scopeId: "full-home" })), false);
});
test("only eligible room items and their quantities are submitted", () => {
  const selection = { propertyTypeId: "1-bhk", scopeId: "specific-rooms", roomIds: ["bedroom"], packageId: "essential", locationId: "pune",
    items: [{ id: "option:tv", quantity: 1 }, { id: "option:wardrobe", quantity: 2 }] };
  const options = { properties: [{ id: "1-bhk", sector: "residential", rooms: [{ id: "hall" }, { id: "bedroom" }],
    scopes: [{ id: "specific-rooms", requiresRoomSelection: true }],
    items: [{ id: "option:tv", roomId: "hall", maxQuantity: 1 }, { id: "option:wardrobe", roomId: "bedroom", maxQuantity: 2 }],
    pricedItems: { pune: { essential: ["option:wardrobe"] } },
  }], packages: [{ id: "essential" }], locations: [{ id: "pune" }] };
  const contact = { name: "Sample Customer", whatsappNumber: "+12025550123", locality: "", consent: true };
  assert.deepEqual(estimateForm(options, selection, contact).selection.items, [{ id: "option:wardrobe", quantity: 2 }]);
  assert.equal(canContinue(2, resolveSelections(options, { ...selection, items: [{ id: "option:wardrobe", quantity: 3 }] })), false);
});
