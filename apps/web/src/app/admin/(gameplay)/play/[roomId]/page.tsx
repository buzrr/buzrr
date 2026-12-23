import AdminPlayClient from "@/components/Admin/AdminPlayClient";
import { getServerSession } from "@/lib/session";
import { redirect } from "next/navigation";

export default async function Play({
  params,
}: {
  params: Promise<{ roomId: string }>;
}) {
  const { roomId } = await params;
  const session = await getServerSession();

  if (!session?.user?.id) redirect("/auth/login");

  return <AdminPlayClient roomId={roomId} userId={session.user.id} />;
}
