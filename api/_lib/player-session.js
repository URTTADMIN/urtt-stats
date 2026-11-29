import { createClient } from "@supabase/supabase-js";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

const COOKIE_NAME = "urtt_player_session";
const SESSION_SECONDS = 60 * 60 * 24 * 14;
const OWNER_EMAIL = "kolti@urtt.fr";

export function createPlayerServiceClient() {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error("Player API server credentials are not configured");
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function sessionSecret() {
  const secret = process.env.PLAYER_SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error("PLAYER_SESSION_SECRET must contain at least 32 characters");
  return secret;
}

function sign(value) {
  return createHmac("sha256", sessionSecret()).update(value).digest("base64url");
}

export function issuePlayerSession(accountId) {
  const payload = Buffer.from(JSON.stringify({
    sub: String(accountId),
    exp: Math.floor(Date.now() / 1000) + SESSION_SECONDS,
  })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function getPlayerSessionId(request) {
  const cookies = String(request.headers.cookie || "").split(";").map((part) => part.trim());
  const raw = cookies.find((part) => part.startsWith(`${COOKIE_NAME}=`))?.slice(COOKIE_NAME.length + 1) || "";
  const [payload, signature] = raw.split(".");
  if (!payload || !signature) return "";
  try {
    const expected = Buffer.from(sign(payload));
    const actual = Buffer.from(signature);
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return "";
    const session = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!session.sub || !Number.isFinite(session.exp) || session.exp <= Date.now() / 1000) return "";
    return String(session.sub);
  } catch {
    return "";
  }
}

export function setPlayerSessionCookie(response, accountId) {
  response.setHeader("Set-Cookie", `${COOKIE_NAME}=${issuePlayerSession(accountId)}; Path=/api; Max-Age=${SESSION_SECONDS}; HttpOnly; Secure; SameSite=Strict`);
}

export function clearPlayerSessionCookie(response) {
  response.setHeader("Set-Cookie", `${COOKIE_NAME}=; Path=/api; Max-Age=0; HttpOnly; Secure; SameSite=Strict`);
}

export function isSameOrigin(request) {
  const origin = request.headers.origin;
  if (!origin) return false;
  try {
    return new URL(origin).host === request.headers.host;
  } catch {
    return false;
  }
}

export function profileColumns(includeCollection) {
  return [
    "id", "pseudo", "discord_name", "unlocked_easter_eggs", "created_at", "last_seen_at",
    ...(includeCollection ? ["card_collection", "card_pack_stock"] : []),
  ].join(",");
}

export function hashLoginKey(value) {
  return createHash("sha256").update(String(value || "")).digest("hex");
}

export async function checkLoginThrottle(supabase, pseudo, request) {
  const ip = String(request.headers["x-forwarded-for"] || request.socket?.remoteAddress || "unknown").split(",")[0].trim();
  const ipHash = hashLoginKey(ip);
  const pseudoHash = hashLoginKey(String(pseudo || "").trim().toLowerCase());
  const since = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const { count, error } = await supabase
    .from("player_auth_attempts")
    .select("id", { count: "exact", head: true })
    .eq("ip_hash", ipHash)
    .eq("pseudo_hash", pseudoHash)
    .eq("succeeded", false)
    .gte("attempted_at", since);
  if (error) throw error;
  return { allowed: (count || 0) < 8, ipHash, pseudoHash };
}

export async function recordLoginAttempt(supabase, throttle, succeeded) {
  const { error } = await supabase.from("player_auth_attempts").insert({
    pseudo_hash: throttle.pseudoHash,
    ip_hash: throttle.ipHash,
    succeeded: Boolean(succeeded),
  });
  if (error) throw error;
}

export function hasOwnerEmail(user) {
  return String(user?.email || "").trim().toLowerCase() === OWNER_EMAIL;
}
