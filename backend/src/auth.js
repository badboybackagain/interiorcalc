import { createClient } from "@supabase/supabase-js";
import { httpError } from "./repository.js";

export function authentication(cfg) {
  let verificationAuth;
  const newAuth = () => {
    if (!cfg.supabaseUrl || !cfg.supabaseKey) throw httpError(503, "Authentication is unavailable");
    return createClient(cfg.supabaseUrl, cfg.supabaseKey, { auth: {
      persistSession: false, autoRefreshToken: false, detectSessionInUrl: false,
    } }).auth;
  };
  const identity = async function identity(req, required = false) {
    const token = /^Bearer ([^\s]+)$/i.exec(req.get("authorization") ?? "")?.[1];
    if (!token && !required && !req.get("authorization")) return null;
    if (!token) throw httpError(401, "A valid bearer token is required");
    verificationAuth ??= newAuth();
    const { data, error } = await verificationAuth.getUser(token);
    if (error || !data.user) throw httpError(401, "A valid bearer token is required");
    return data.user.id;
  };
  identity.signInWithPassword = async (email, password) => {
    let result;
    try { result = await newAuth().signInWithPassword({ email, password }); }
    catch { throw httpError(503, "Authentication is unavailable"); }
    const { data, error } = result;
    if (error || !data.user || !data.session) throw httpError(401, "Email or password is incorrect");
    return { userId: data.user.id, accessToken: data.session.access_token, expiresAt: data.session.expires_at };
  };
  return identity;
}
