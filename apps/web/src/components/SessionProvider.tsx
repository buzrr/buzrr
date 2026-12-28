"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { Role } from "@/types/db";
import { SESSION_QUERY_KEY } from "@/hooks/useAuthSession";
import type { ServerSession } from "@/lib/session-cookie";

const RoleContext = createContext<Role>("user");

/** Current account's DB role, computed fresh per request in `admin/layout.tsx`. */
export function useCurrentRole(): Role {
  return useContext(RoleContext);
}

/**
 * Hands a server-known session to the client: seeds `useAuthSession` so
 * pages that already gated on the server make no session request.
 *
 * `refreshCookie`: the server had to ask Better Auth (its signed cookie
 * cache was missing or expired) and, being a server component, couldn't
 * store a fresh one. One `/api/session` call does, so later requests take the
 * cheap cookie path again.
 */
export default function SessionProvider({
  role,
  session,
  refreshCookie = false,
  children,
}: {
  role?: Role;
  session?: ServerSession | null;
  refreshCookie?: boolean;
  children: React.ReactNode;
}) {
  const queryClient = useQueryClient();
  // Before children render (and on the server too), so they read the seed.
  useState(() => {
    if (session !== undefined) {
      queryClient.setQueryData(SESSION_QUERY_KEY, session);
    }
  });

  useEffect(() => {
    if (!refreshCookie) return;
    void fetch("/api/session", { credentials: "include" }).catch(() => {});
  }, [refreshCookie]);

  return (
    <RoleContext.Provider value={role ?? "user"}>
      {children}
    </RoleContext.Provider>
  );
}
