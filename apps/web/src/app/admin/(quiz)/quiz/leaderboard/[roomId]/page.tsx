import QuizLeaderboardClient from "@/components/Admin/Quiz/QuizLeaderboardClient";
import { getServerSession } from "@/lib/session";
import { redirect } from "next/navigation";

export default async function QuizLeaderboard({
  params,
}: {
  params: Promise<{ roomId: string }>;
}) {
  const { roomId } = await params;
  const session = await getServerSession();

  if (!session?.user) redirect("/auth/login");

  return <QuizLeaderboardClient roomId={roomId} />;
}
