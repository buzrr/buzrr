import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import {
  hasSessionTokenCookie,
  sessionFromCookieCache,
  toServerSession,
  usesSecureCookies,
  type ServerSession,
} from "./session-cookie";

export type { ServerSession } from "./session-cookie";

/**
 * Where a session came from: the signed cookie cache (cheap), or Better Auth
 * and the database because that cache was missing or expired. Server
 * components can't set cookies, so a "database" session tells the client to
 * refresh the cache (`/api/session`) for the requests that follow.
 */
export type SessionSource = "cookie" | "database";

export type ResolvedSession = ServerSession & { source: SessionSource };

async function fromCookieCache(h: Headers): Promise<ServerSession | null> {
  // Exactly what Better Auth signs with (lib/auth.ts passes no `secret`).
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) return null;
  return sessionFromCookieCache(h, {
    secret,
    secure: usesSecureCookies(process.env.BETTER_AUTH_URL),
  }).catch(() => null);
}

/**
 * Better Auth's own lookup. Loaded only here: importing it is ~260 ms of CPU
 * on a cold instance, the cost the cookie paths above exist to avoid.
 */
async function fromBetterAuth(
  h: Headers,
): Promise<{ session: ServerSession | null; setCookies: string[] }> {
  const { auth } = await import("./auth");
  const { headers: out, response } = await auth.api.getSession({
    headers: h,
    returnHeaders: true,
  });
  return {
    session: response?.user?.id ? toServerSession(response.user) : null,
    setCookies: out.getSetCookie(),
  };
}

/**
 * The session for a request's headers, plus any Set-Cookie headers Better
 * Auth produced (a refreshed cookie cache). Route handlers should forward
 * them; server components can't, and use `getServerSession` instead.
 *
 * Order: no session token → signed out, with nothing loaded (Better Auth
 * answers the same without a lookup); a valid cookie cache → that; otherwise
 * Better Auth.
 */
export async function resolveSession(
  h: Headers,
): Promise<{ session: ResolvedSession | null; setCookies: string[] }> {
  if (!hasSessionTokenCookie(h)) return { session: null, setCookies: [] };

  const cached = await fromCookieCache(h);
  if (cached)
    return { session: { ...cached, source: "cookie" }, setCookies: [] };

  const { session, setCookies } = await fromBetterAuth(h);
  return {
    session: session ? { ...session, source: "database" } : null,
    setCookies,
  };
}

/**
 * The signed-in user for this request, or null. Use this rather than
 * `auth.api.getSession` for gating pages and routes. `cache()` makes it run
 * once per request however many layouts and pages ask.
 */
export const getServerSession = cache(
  async (): Promise<ResolvedSession | null> => {
    const { session } = await resolveSession(await headers());
    return session;
  },
);
