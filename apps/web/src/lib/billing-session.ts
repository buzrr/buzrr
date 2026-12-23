import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/session";

/**
 * Server-side gate for the billing pages. Per page (like `requireDuelSession`)
 * so the login redirect returns the user to the exact billing step they were on.
 */
export async function requireBillingSession(callbackURL: string) {
  const session = await getServerSession();
  if (!session?.user?.id) {
    redirect(`/auth/login?callbackURL=${encodeURIComponent(callbackURL)}`);
  }
  return session;
}
