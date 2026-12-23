import "server-only";
import { cache } from "react";
import { prisma } from "@buzrr/prisma";
import type { Role } from "@/types/db";

/**
 * Always read from the database (a demotion applies at once), but only once
 * per request: nested admin layouts each ask.
 */
export const getUserRole = cache(async (userId: string): Promise<Role> => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true },
  });
  return user?.role ?? "user";
});
