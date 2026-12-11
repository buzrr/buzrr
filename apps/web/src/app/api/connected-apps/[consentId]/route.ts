import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { prisma } from "@buzrr/prisma";
import { auth } from "@/lib/auth";

export const dynamic = "force-dynamic";

/**
 * Disconnect an app: drop the user's consent and revoke every token it holds
 * for them. Refresh tokens stop working at once; the API's /api/mcp checks the
 * consent on each request, so an unexpired access token stops working too.
 */
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ consentId: string }> },
) {
  // Cookies are SameSite=Lax, which already keeps cross-site DELETEs out;
  // this makes the same-origin requirement explicit.
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const session = await auth.api.getSession({ headers: await headers() });
  const userId = session?.user?.id;
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { consentId } = await params;
  const consent = await prisma.oauthConsent.findFirst({
    where: { id: consentId, userId },
    select: { clientId: true },
  });
  if (!consent) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const now = new Date();
  const where = { userId, clientId: consent.clientId, revoked: null };
  await prisma.$transaction([
    prisma.oauthRefreshToken.updateMany({ where, data: { revoked: now } }),
    prisma.oauthAccessToken.updateMany({ where, data: { revoked: now } }),
    prisma.oauthConsent.deleteMany({
      where: { userId, clientId: consent.clientId },
    }),
  ]);
  return new NextResponse(null, { status: 204 });
}
