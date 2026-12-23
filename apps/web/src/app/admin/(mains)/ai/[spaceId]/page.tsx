import { redirect } from "next/navigation";
import SpaceWorkspaceClient from "@/components/Admin/AI/SpaceWorkspaceClient";
import { getServerSession } from "@/lib/session";

export default async function KnowledgeSpacePage({
  params,
}: {
  params: Promise<{ spaceId: string }>;
}) {
  const { spaceId } = await params;
  const session = await getServerSession();
  if (!session?.user?.id) redirect("/auth/login");

  return <SpaceWorkspaceClient spaceId={spaceId} />;
}
