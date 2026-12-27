import DuelClient from "@/components/Duel/DuelClient";
import SessionProvider from "@/components/SessionProvider";
import { requireDuelSession } from "@/lib/duel-session";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; auto?: string }>;
}) {
  const session = await requireDuelSession("/duel");
  const { category, auto } = await searchParams;
  return (
    <SessionProvider
      session={{ user: session.user }}
      refreshCookie={session.source === "database"}
    >
      <DuelClient
        initialCategoryId={category || null}
        autoStart={auto === "1"}
      />
    </SessionProvider>
  );
}
