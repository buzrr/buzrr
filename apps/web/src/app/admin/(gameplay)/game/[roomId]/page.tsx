import AdminGameLobbyClient from "@/components/Admin/AdminGameLobbyClient";
import { getServerSession } from "@/lib/session";
import { redirect } from "next/navigation";

export default async function Page({
  params,
}: {
  params: Promise<{ roomId: string }>;
}) {
  const { roomId } = await params;
  const session = await getServerSession();

  if (!session?.user?.id) redirect("/auth/login");

  return <AdminGameLobbyClient roomId={roomId} userId={session.user.id} />;
}
