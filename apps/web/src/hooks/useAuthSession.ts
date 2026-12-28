"use client";

import { useEffect } from "react";
import {
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { getGlobalBroadcastChannel } from "better-auth/client";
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
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: SESSION_QUERY_KEY,
    queryFn: fetchSession,
    staleTime: Infinity,
  });
  useEffect(() => watchOtherTabs(queryClient), [queryClient]);
  return { data: query.data ?? null, isPending: query.isPending };
}

/**
 * Cross-tab sync over Better Auth's own channel (a `localStorage` message,
 * seen by every other tab as a `storage` event). Better Auth only wires that
 * channel up while its session atom is mounted, which `authClient.useSession()`
 * did and this hook doesn't — so both halves live here: one shared listener
 * that re-reads the session when another tab changes it, and
 * `announceSessionChange` for this tab's own changes.
 */
let watchers = 0;
let stopWatching: (() => void) | null = null;

/** Exported for tests; components use `useAuthSession`. */
export function watchOtherTabs(queryClient: QueryClient): () => void {
  if (watchers++ === 0) {
    const channel = getGlobalBroadcastChannel();
    const teardown = channel.setup();
    const unsubscribe = channel.subscribe(() => {
      void refreshSessionQuery(queryClient);
    });
    stopWatching = () => {
      unsubscribe();
      teardown();
    };
  }
  return () => {
    if (--watchers === 0) {
      stopWatching?.();
      stopWatching = null;
    }
  };
}

/**
 * Tell other tabs the session changed (sign-in, sign-out, profile edit), in
 * the message format Better Auth's own clients listen for.
 */
export function announceSessionChange(
  // Better Auth's trigger names; a sign-in is announced as "getSession".
  trigger: "signout" | "updateUser" | "getSession",
): void {
  getGlobalBroadcastChannel().post({
    event: "session",
    data: { trigger },
    clientId: Math.random().toString(36).substring(7),
  });
}

/** Drop the cached session, e.g. right after signing in. */
export function clearSessionQuery(queryClient: QueryClient): void {
  queryClient.removeQueries({ queryKey: SESSION_QUERY_KEY });
}

/** Re-read the session, e.g. after the profile changed. */
export function refreshSessionQuery(queryClient: QueryClient): Promise<void> {
  return queryClient.invalidateQueries({ queryKey: SESSION_QUERY_KEY });
}
