import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import {
  sessionFromCookieCache,
  usesSecureCookies,
  type ServerSession,
} from "./session-cookie";

export type { ServerSession } from "./session-cookie";

/**
 * The signed-in user for this request, or null. Use this rather than
 * `auth.api.getSession` for gating pages and routes.
 *
 * Tries the signed cookie cache first, so a cold instance doesn't import
 * Better Auth just to read a session (see `session-cookie.ts`); only when the
 * cache is missing or expired does it load `./auth` and ask Better Auth,
 * which may hit the database. `cache()` makes it run once per request however
 * many layouts and pages ask.
 */
export const getServerSession = cache(
  async (): Promise<ServerSession | null> => {
    const requestHeaders = await headers();
    // Exactly what Better Auth signs with (lib/auth.ts passes no `secret`).
    const secret = process.env.BETTER_AUTH_SECRET;
    if (secret) {
      const fast = await sessionFromCookieCache(requestHeaders, {
        secret,
        secure: usesSecureCookies(process.env.BETTER_AUTH_URL),
      }).catch(() => null);
      if (fast) return fast;
    }

    // Loaded only on this path: importing it is the cost being avoided.
    const { auth } = await import("./auth");
    const session = await auth.api.getSession({ headers: requestHeaders });
    if (!session?.user?.id) return null;
    const { id, email, name, image } = session.user;
    return { user: { id, email, name, image } };
  },
);
