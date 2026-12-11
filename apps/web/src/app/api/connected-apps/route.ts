import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { prisma } from "@buzrr/prisma";
import { auth } from "@/lib/auth";

export const dynamic = "force-dynamic";

export type ConnectedApp = {
  consentId: string;
  name: string;
  uri: string | null;
  icon: string | null;
  scopes: string[];
  connectedAt: string;
};

/** Apps (MCP clients) the signed-in user has granted access to. */
export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const consents = await prisma.oauthConsent.findMany({
    where: { userId: session.user.id },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      scopes: true,
      createdAt: true,
      client: { select: { name: true, uri: true, icon: true } },
    },
  });
  const apps: ConnectedApp[] = consents.map((c) => ({
    consentId: c.id,
    name: c.client.name?.trim() || "Unnamed app",
    uri: c.client.uri,
    icon: c.client.icon,
    scopes: c.scopes,
    connectedAt: c.createdAt.toISOString(),
  }));
  return NextResponse.json({ apps });
}
