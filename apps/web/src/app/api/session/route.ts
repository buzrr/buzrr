import { NextResponse } from "next/server";
import { resolveSession } from "@/lib/session";

/**
 * The browser's session read (`useAuthSession`), in place of Better Auth's
 * `/api/auth/get-session`: that one loads all of Better Auth on every call,
 * this one only when the signed cookie cache is missing or expired — and
 * then forwards the refreshed cache cookie, so the next reads are cheap
 * again. A visitor with no session token is answered without loading
 * anything.
 *
 * Body: `{ user }` or `null`. A failed lookup is a 5xx, never a `null`, so
 * the client retries instead of treating the user as signed out.
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { session, setCookies } = await resolveSession(request.headers);
  const response = NextResponse.json(session ? { user: session.user } : null, {
    headers: { "Cache-Control": "private, no-store" },
  });
  for (const cookie of setCookies) {
    response.headers.append("Set-Cookie", cookie);
  }
  return response;
}
