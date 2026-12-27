"use client";

import { useQuery, type QueryClient } from "@tanstack/react-query";
import type { ServerSession } from "@/lib/session-cookie";

/** React Query key for the signed-in user (`null` = signed out). */
export const SESSION_QUERY_KEY = ["auth", "session"] as const;

export type ClientSession = ServerSession | null;

async function fetchSession(): Promise<ClientSession> {
  const res = await fetch("/api/session", { credentials: "include" });
  // A failed lookup must be retried, not read as "signed out".
  if (!res.ok) throw new Error(`Session lookup failed (${res.status})`);
  return (await res.json()) as ClientSession;
}

/**
 * The signed-in user for client components, from `/api/session` — which,
 * unlike Better Auth's `/api/auth/get-session`, doesn't load Better Auth on
 * every call (see `app/api/session/route.ts`). Pages that already know the
 * session on the server seed it through `SessionProvider`, so they make no
 * request at all.
 *
 * Fetched once per page load: sign-in, sign-out and profile edits update it
 * explicitly (`clearSessionQuery` / `refreshSessionQuery`). Safe in
 * prerendered pages (it renders "pending" on the server), unlike
 * `authClient.useSession()`, whose React copy breaks prerendering.
 */
export function useAuthSession(): {
  data: ClientSession;
  isPending: boolean;
} {
  const query = useQuery({
    queryKey: SESSION_QUERY_KEY,
    queryFn: fetchSession,
    staleTime: Infinity,
  });
  return { data: query.data ?? null, isPending: query.isPending };
}

/** Drop the cached session, e.g. right after signing in. */
export function clearSessionQuery(queryClient: QueryClient): void {
  queryClient.removeQueries({ queryKey: SESSION_QUERY_KEY });
}

/** Re-read the session, e.g. after the profile changed. */
export function refreshSessionQuery(queryClient: QueryClient): Promise<void> {
  return queryClient.invalidateQueries({ queryKey: SESSION_QUERY_KEY });
}
