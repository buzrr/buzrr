import { getCookieCache, getSessionCookie } from "better-auth/cookies";

/** The fields server code reads from a session. */
export interface ServerSession {
  user: {
    id: string;
    email: string;
    name: string;
    image?: string | null;
    /** ISO date the account was created. */
    createdAt: string;
  };
}

/**
 * Whether the request carries a session token at all. Without one Better Auth
 * answers "signed out" without a lookup (cookie cache on), so callers can too,
 * without loading it.
 */
export function hasSessionTokenCookie(headers: Headers): boolean {
  return getSessionCookie(headers) !== null;
}

/** The serialisable session shape from a Better Auth user. */
export function toServerSession(user: {
  id: string;
  email: string;
  name: string;
  image?: string | null;
  createdAt: Date | string;
}): ServerSession {
  const { id, email, name, image, createdAt } = user;
  return {
    user: {
      id,
      email,
      name,
      image,
      createdAt: new Date(createdAt).toISOString(),
    },
  };
}

/**
 * Reads the session from Better Auth's signed cookie cache (`session_data`)
 * without loading Better Auth itself: `better-auth/cookies` costs ~40 ms of
 * CPU to import against ~260 ms for `better-auth` and its plugins, which a
 * cold serverless instance pays on every gated page.
 *
 * Accepts no more than Better Auth's own `getSession` does: the cookie's HMAC
 * (over `secret`) and expiry must verify, and the `session_token` cookie must
 * be present and name the same session. `null` means "not proven here", not
 * "signed out": callers fall back to the full `auth.api.getSession`.
 */
export async function sessionFromCookieCache(
  headers: Headers,
  { secret, secure }: { secret: string; secure: boolean },
): Promise<ServerSession | null> {
  const signedToken = getSessionCookie(headers);
  if (!signedToken) return null;

  const cached = await getCookieCache(headers, { secret, isSecure: secure });
  if (!cached) return null;

  // The token cookie is `<token>.<signature>`, URL-encoded.
  let raw = signedToken;
  try {
    raw = decodeURIComponent(signedToken);
  } catch {
    return null;
  }
  const dot = raw.lastIndexOf(".");
  const token = dot > 0 ? raw.slice(0, dot) : "";
  if (!token || cached.session.token !== token) return null;

  if (!cached.user.id) return null;
  return toServerSession(cached.user);
}

/** Better Auth's rule: secure (`__Secure-`) cookies when the base URL is https. */
export function usesSecureCookies(baseURL: string | undefined): boolean {
  return (baseURL ?? "http://localhost:3000").startsWith("https://");
}
