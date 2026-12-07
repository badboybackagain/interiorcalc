export const initialSelection = () => ({ propertyTypeId: "", scopeId: "", roomIds: [], packageId: "", locationId: "" });
export const initialContact = () => ({ name: "", whatsappNumber: "", locality: "", consent: false });
export const roomSelectionLimit = 24;
export const transitionDirection = (from, to) => to < from ? "backward" : "forward";
export function otpAction(verification, expired) {
  if (!verification || expired || !["pending", "approved"].includes(verification.status)) return "send";
  return verification.status === "approved" ? "reveal" : "verify";
}
export const otpInput = value => String(value).replace(/\D/g, "").slice(0, 10);
export const canResendOtp = (verification, seconds, expired) => Boolean(verification?.status === "pending" && !expired && seconds === 0);
export function providerRetryAt(retryAfter, now = Date.now()) {
  if (!retryAfter) return 0;
  const next = /^\d+$/.test(retryAfter) ? now + Number(retryAfter) * 1000 : Date.parse(retryAfter);
  return Number.isFinite(next) && next > now ? next : 0;
}
export function estimatorSubmissionProblem(error) {
  if (error.status === 403 && error.message === "Origin is not allowed") {
    return "WhatsApp verification is unavailable on this site address. Please contact the studio for an estimate.";
  }
  if (error.status === 503 && error.message === "Enquiry submission is unavailable") {
    return "Online enquiries are temporarily unavailable. Please contact the studio for an estimate.";
  }
  if (error.status === 422 && error.message === "An estimate is unavailable for these selections") {
    return "Pricing is unavailable for this selection. Choose a different scope, package or location.";
  }
  if (error.code === "verification_binding_changed") return "Your verification session changed. Request a new code to continue.";
  if (error.scope === "max_sends") return "The provider has reached its resend limit. Use the last code or request a new one.";
  if (error.scope === "call_in_progress") return "Wait for the verification call to finish before requesting another code.";
  if (error.status === 429 && error.code) return "The verification provider has limited this request. Please wait before trying again.";
  if (error.code === "validation_failed") {
    if (error.fields?.includes("channels")) return "WASMSNext rejected the requested WhatsApp OTP channel. Check that the managed WhatsApp channel and sender are enabled in its workspace settings.";
    if (error.fields?.some(field => ["to", "phone"].includes(field))) return "WASMSNext rejected the recipient number. The app sent it in international format; confirm that the number and country are allowed for OTP.";
    return "WASMSNext marked the OTP request invalid. Its safe diagnostic code is validation_failed.";
  }
  if (["channel_unavailable", "channel_not_available", "no_channel_available", "saved_sender_unavailable"].includes(error.code)) {
    return "WASMSNext reports no active managed WhatsApp OTP sender/channel. Enable it in WASMSNext workspace settings; the admin device ID does not route customer OTP.";
  }
  if (["invalid_number", "invalid_recipient", "country_not_allowed", "recipient_address_unavailable"].includes(error.code)) {
    return "WASMSNext rejected the recipient. Confirm its number and country are allowed for WhatsApp OTP.";
  }
  if (error.code) return `WASMSNext rejected the OTP request (provider code: ${error.code}). Check the managed OTP channel and sender in workspace settings.`;
  const gatewayMessages = {
    "WASMSNext rejected the saved access token": "WASMSNext rejected the saved API token. Replace it in Admin → Settings → Integrations → WhatsApp.",
    "WASMSNext OTP access is not enabled for this workspace": "WASMSNext is reachable, but managed OTP access is not enabled for this workspace. Enable the OTP feature and WhatsApp sender in its workspace settings.",
    "WASMSNext requires available workspace credits for OTP": "The WASMSNext workspace needs available credits before it can send a verification code.",
    "WASMSNext has no active WhatsApp OTP channel or sender in this workspace": "The number passed validation, but WASMSNext reports that no WhatsApp OTP channel or sender is active. Enable managed WhatsApp OTP and its sender in WASMSNext workspace settings. The dashboard device ID is not used for customer OTP.",
    "WASMSNext rejected the WhatsApp recipient": "WASMSNext rejected the recipient. Confirm the country code and that this number is allowed for WhatsApp OTP in your workspace.",
    "WASMSNext OTP service is temporarily unavailable": "WASMSNext is temporarily unavailable. Please try again later.",
    "WhatsApp verification is temporarily rate-limited. Try again later.": "WASMSNext is rate-limiting OTP delivery. Wait before trying again.",
  };
  if (gatewayMessages[error.message]) return gatewayMessages[error.message];
  if (error.status === 422) return "WASMSNext returned HTTP 422 without a safe diagnostic code. The request matches the documented OTP fields; check recipient eligibility and the managed OTP channel in workspace settings.";
  if (error.status === 409) return "These details conflict with an earlier submission. Start over to request a new estimate.";
  if (error.status === 400) return "Check your contact details and consent, then try again.";
  if (error.status === 429) return "Too many attempts. Wait a moment, then try again.";
  if (error.status === 410) return "This code has expired. Send a new code to continue.";
  if (error.status === 503) return "WhatsApp verification is temporarily unavailable. Please try again later.";
  if (error.status === 502) return "WASMSNext could not start verification. Check that managed WhatsApp OTP and a sender are enabled in its workspace settings. The saved device ID only selects administrator test messages.";
  return "We couldn’t confirm your enquiry. Your details are still here, so you can retry.";
}
export const migrateEstimatorDraft = persisted => ({
  ...persisted,
  selection: { ...persisted?.selection, locationId: "" },
});

export function changeSelection(selection, field, value) {
  if (selection[field] === value) return selection;
  if (field === "propertyTypeId") return { ...selection, propertyTypeId: value, scopeId: "", roomIds: [], ...(selection.items && { items: [] }) };
  if (field === "scopeId") return { ...selection, scopeId: value, roomIds: [], ...(selection.items && { items: [] }) };
  return { ...selection, [field]: value };
}

export function roomItemsForScope(items, scope, roomIds) {
  if (!scope) return [];
  if (scope.requiresRoomSelection || scope.specific) return items.filter(item => roomIds.includes(item.roomId));
  return scope.id === "kitchen-wardrobes" ? items.filter(item => item.kitchenWardrobes) : items;
}

export function resolveSelections(options, selection) {
  const property = options.properties?.find(item => item.id === selection.propertyTypeId);
  const scope = property?.scopes.find(item => item.id === selection.scopeId);
  const requested = new Set(Array.isArray(selection.roomIds) ? selection.roomIds : []);
  const rooms = scope?.requiresRoomSelection ? property.rooms.filter(room => requested.has(room.id)) : [];
  const tier = options.packages?.find(item => item.id === selection.packageId);
  const location = options.locations?.find(item => item.id === selection.locationId);
  const roomItems = property?.items && roomItemsForScope(property.items, scope, rooms.map(room => room.id));
  const quantities = new Map((Array.isArray(selection.items) ? selection.items : [])
    .filter(item => item && Number.isInteger(item.quantity)).map(({ id, quantity }) => [id, quantity]));
  const selectedItems = roomItems?.flatMap(({ id, maxQuantity }) => {
    const quantity = quantities.get(id);
    return quantity >= 1 && quantity <= maxQuantity ? [{ id, quantity }] : [];
  });
  const pricedItems = property?.pricedItems?.[location?.id]?.[tier?.id];
  const coverage = property?.priceCoverage?.[location?.id]?.[tier?.id]?.[scope?.id];
  const priceAvailable = roomItems && location && tier ? selectedItems.every(item => pricedItems?.includes(item.id))
    : Array.isArray(coverage) ? rooms.length > 0 && rooms.every(room => coverage.includes(room.id)) : coverage;
  return { property, scope, rooms, tier, location, priceAvailable, roomItems, selectedItems, pricedItems };
}

export function reconcileSelection(options, selection) {
  const { property, scope, rooms, tier, location, selectedItems } = resolveSelections(options, selection ?? {});
  return {
    propertyTypeId: property?.id ?? "", scopeId: scope?.id ?? "", roomIds: rooms.slice(0, roomSelectionLimit).map(room => room.id),
    packageId: tier?.id ?? "", locationId: location?.id ?? "", ...(selectedItems && { items: selectedItems }),
  };
}

export function scopeGaps({ property, scope, rooms }) {
  if (property?.sector !== "commercial" || !scope) return [];
  const coverage = scope.requiresRoomSelection ? rooms : property.rooms;
  return [...new Set(coverage.map(room => room.coverageGap).filter(Boolean))];
}

export function canContinue(step, model) {
  if (!model.property) return false;
  if (step === 1) return true;
  if (!model.scope || (model.scope.requiresRoomSelection && (!model.rooms.length || model.rooms.length > roomSelectionLimit)) ||
      scopeGaps(model).length || (model.roomItems && !model.selectedItems.length)) return false;
  if (step === 2) return true;
  if (!model.tier) return false;
  return step === 3 || (Boolean(model.location) && model.priceAvailable !== false);
}

const normalizeText = value => value.normalize("NFC").trim().replace(/\s+/gu, " ");
const localMobile = /^[6-9][0-9]{9}$/;
const indianMobile = /^\+91[6-9][0-9]{9}$/;
const international = /^\+[1-9][0-9]{7,14}$/;

export function normalizeWhatsAppNumber(value) {
  if (typeof value !== "string" || value.trim().length > 32) return null;
  const phone = value.trim().replace(/[ ()-]/g, "");
  if (localMobile.test(phone)) return "+91" + phone;
  if (indianMobile.test(phone) || (!phone.startsWith("+91") && international.test(phone))) return phone;
  return null;
}

export function validateContact({ name, whatsappNumber, locality, consent }) {
  const errors = {};
  if (!/\p{L}/u.test(name) || name.length > 120 || /\p{Cc}/u.test(name)) errors.name = "Enter your name.";
  if (!normalizeWhatsAppNumber(whatsappNumber)) {
    errors.whatsappNumber = "Enter a valid mobile number, with a country code if outside India.";
  }
  if (locality.length > 160 || /\p{Cc}/u.test(locality)) errors.locality = "Enter a locality on a single line.";
  if (consent !== true) errors.consent = "Give consent to continue.";
  return errors;
}

export function estimateForm(options, selection, contact) {
  const model = resolveSelections(options, selection);
  if (!canContinue(5, model) || Object.keys(validateContact(contact)).length) return null;
  const phone = normalizeWhatsAppNumber(contact.whatsappNumber);
  return {
    selection: { propertyTypeId: model.property.id, scopeId: model.scope.id, packageId: model.tier.id, locationId: model.location.id,
      ...(model.scope.requiresRoomSelection ? { roomIds: model.rooms.map(room => room.id).sort() } : {}),
      ...(model.selectedItems && { items: model.selectedItems }) },
    contact: { name: normalizeText(contact.name), whatsappNumber: phone,
      locality: normalizeText(contact.locality), consent: true },
  };
}

export function submissionIntent(pending, body, createKey = () => crypto.randomUUID()) {
  const payload = JSON.stringify(body);
  if (!pending.has(payload)) pending.set(payload, { key: createKey() });
  return pending.get(payload);
}

export function formatEstimateAmount(amount, currency) {
  const fraction = String(amount).split(".")[1] ?? "";
  return new Intl.NumberFormat("en-IN", { style: "currency", currency,
    minimumFractionDigits: /[1-9]/.test(fraction) ? 2 : 0, maximumFractionDigits: 2 }).format(amount);
}
