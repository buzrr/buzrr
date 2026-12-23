import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/session";

/**
 * Server-side gate for the account-only duel routes. Called per page rather
 * than from `app/duel/layout.tsx` because App Router layouts get no pathname,
 * so a layout-level gate can only redirect to one hardcoded destination — which
 * drops deep links like an invite URL after login.
 */
export async function requireDuelSession(callbackURL: string) {
  const session = await getServerSession();
  if (!session?.user?.id) {
    redirect(`/auth/login?callbackURL=${encodeURIComponent(callbackURL)}`);
  }
  return session;
}
