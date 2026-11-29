import { getRequest, getRequestIP } from "@tanstack/react-start/server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

// Hourly limits for every AI call. Ask/Deepen/Listen are open to guests; the
// other tools require sign-in, so only their `user` limit is ever reached.
// Guests are counted per IP address (stored only as a hash); signed-in users per account.
export const AI_LIMITS = {
  ask: { guest: 10, user: 60 },
  deepen: { guest: 10, user: 60 },
  tts: { guest: 10, user: 60 },
  notes: { guest: 0, user: 15 },
  notesChat: { guest: 0, user: 60 },
  exam: { guest: 0, user: 20 },
  examGrade: { guest: 0, user: 30 },
  detective: { guest: 0, user: 40 },
  teach: { guest: 0, user: 150 },
} as const;

export type AiFeature = keyof typeof AI_LIMITS;

const WINDOW_SECONDS = 60 * 60;

async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function getSignedInUserId(request: Request): Promise<string | null> {
  const auth = request.headers.get("authorization");
  if (!auth?.startsWith("Bearer ")) return null;
  const token = auth.slice("Bearer ".length);
  if (token.split(".").length !== 3) return null;
  const { data, error } = await supabaseAdmin.auth.getClaims(token);
  if (error || !data?.claims?.sub) return null;
  return data.claims.sub;
}

/**
 * The caller's address as the runtime sees it: Cloudflare's own
 * cf-connecting-ip on Workers (which clients cannot override) and the socket
 * address on Node. Client-sent headers such as X-Forwarded-For are ignored
 * unless TRUST_PROXY=true, because anyone can set them to dodge the guest limit.
 * Turn it on only behind a reverse proxy that overwrites that header.
 */
function getClientIp(): string {
  try {
    return getRequestIP({ xForwardedFor: process.env.TRUST_PROXY === "true" }) ?? "unknown";
  } catch {
    return "unknown";
  }
}

/**
 * Counts one AI call for the current caller and throws a friendly error once
 * they are over the hourly limit. If the quota store itself is unavailable
 * (e.g. the migration has not been applied yet) the call is allowed and the
 * problem is logged, so an infrastructure hiccup never takes the app down.
 */
export async function enforceAiQuota(feature: AiFeature): Promise<void> {
  const request = getRequest();
  let allowed = true;
  let isGuest = true;

  try {
    const userId = request ? await getSignedInUserId(request) : null;
    isGuest = !userId;
    const identity = userId
      ? `user:${userId}`
      : `ip:${await sha256Hex(request ? getClientIp() : "unknown")}`;
    const limit = isGuest ? AI_LIMITS[feature].guest : AI_LIMITS[feature].user;

    const { data, error } = await supabaseAdmin.rpc("consume_ai_quota", {
      p_key: `${feature}:${identity}`,
      p_limit: limit,
      p_window_seconds: WINDOW_SECONDS,
    });
    if (error) throw error;
    allowed = data !== false;
  } catch (err) {
    console.error("[rate-limit] quota check failed; allowing request", err);
    return;
  }

  if (!allowed) {
    const limit = isGuest ? AI_LIMITS[feature].guest : AI_LIMITS[feature].user;
    throw new Error(
      isGuest
        ? `You've reached the guest limit of ${limit} requests an hour. Sign in to keep going, or try again later.`
        : `You've reached the limit of ${limit} requests an hour. Please try again a little later.`,
    );
  }
}
