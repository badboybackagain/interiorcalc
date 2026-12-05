import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { httpError } from "./repository.js";

const lifetime = 1800;
const signature = (secret, payload) => createHmac("sha256", secret).update("estimator-session-v1:" + payload).digest("base64url");
export const estimatorSessionAge = lifetime;

export function issueEstimatorSession(secret, nonce = randomBytes(32).toString("base64url")) {
  if (!secret) throw httpError(503, "Verification session is unavailable");
  const payload = `${nonce}.${Math.floor(Date.now() / 1000) + lifetime}`;
  return `${payload}.${signature(secret, payload)}`;
}

export function readEstimatorSession(cookie, secret) {
  if (!secret || !/^[\w-]{43}\.\d{10,12}\.[\w-]{43}$/.test(cookie ?? "")) return null;
  const [nonce, expiry, tag] = cookie.split(".");
  if (Number(expiry) <= Math.floor(Date.now() / 1000)) return null;
  return timingSafeEqual(Buffer.from(tag), Buffer.from(signature(secret, `${nonce}.${expiry}`))) ? nonce : null;
}

export function rejectFilledTrap(body, logger) {
  if (!Object.hasOwn(body ?? {}, "website")) return body;
  const { website, ...submission } = body;
  if (website !== "") {
    logger.info({ event: "estimator_submission_rejected" });
    throw httpError(400, "Could not process this request.");
  }
  return submission;
}
