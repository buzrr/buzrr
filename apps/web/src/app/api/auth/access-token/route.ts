import { NextResponse } from "next/server";
import { SignJWT } from "jose";
import { resolveSession } from "@/lib/session";

export async function GET(request: Request) {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) {
    return NextResponse.json(
      {
        error:
          "Server misconfiguration - missing BETTER_AUTH_SECRET environment variable",
      },
      { status: 500 },
    );
  }

  // Forward a refreshed cookie cache (if Better Auth made one) so the next
  // session reads take the cheap path.
  const { session, setCookies } = await resolveSession(request.headers);
  const subject = session?.user?.id;

  if (!subject) {
    return withCookies(
      NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
      setCookies,
    );
  }

  const token = await new SignJWT({
    sub: subject,
    email: session.user.email,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(new TextEncoder().encode(secret));

  return withCookies(NextResponse.json({ token }), setCookies);
}

function withCookies(response: NextResponse, cookies: string[]): NextResponse {
  for (const cookie of cookies) response.headers.append("Set-Cookie", cookie);
  return response;
}
