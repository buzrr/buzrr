"use client";

import { useCallback, useSyncExternalStore } from "react";
import { authClient } from "@/lib/auth-client";

type SessionState = ReturnType<typeof authClient.useSession>;

/** Before hydration nobody is known to be signed in — and nobody signed out. */
const SERVER_SNAPSHOT = {
  data: null,
  isPending: true,
  error: null,
} as unknown as SessionState;

/**
 * `authClient.useSession()` for pages that are server-rendered (the public
 * /explore routes). better-auth's hook imports its own copy of React, which
 * throws during SSR; this reads the same session store through ours, and
 * renders "pending" on the server.
 */
export function useAuthSession(): SessionState {
  const atom = authClient.$store.atoms.session;
  const subscribe = useCallback(
    (onChange: () => void) => atom.listen(() => onChange()),
    [atom],
  );
  return useSyncExternalStore(
    subscribe,
    () => atom.get() as SessionState,
    () => SERVER_SNAPSHOT,
  );
}
