import { createHmac, timingSafeEqual } from "node:crypto";
import { revalidatePath, revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { PUBLIC_QUIZZES_CACHE_TAG } from "@/lib/public-quizzes";

/**
 * Called by the Nest API (`PublicPagesRevalidator`) after a listed quiz is
 * taken down, unpublished, edited back into review, deleted, approved, or
 * has questions deleted/reordered — so the cached public Explore pages
 * update at once instead of when `unstable_cache`/ISR expire.
 *
 * Signed with HMAC-SHA256 over `BETTER_AUTH_SECRET` (already shared by web
 * and server); the context string must match the server's.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SIGNING_CONTEXT = "buzrr:revalidate:public-quizzes:v1";
const MAX_IDS = 200;

function validSignature(body: string, signature: string | null): boolean {
  const secret = process.env.BETTER_AUTH_SECRET?.trim();
  if (!secret || !signature) return false;
  const expected = createHmac("sha256", secret)
    .update(`${SIGNING_CONTEXT}\n${body}`)
    .digest();
  const given = Buffer.from(signature, "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export async function POST(request: Request) {
  const body = await request.text();
  if (!validSignature(body, request.headers.get("x-buzrr-signature"))) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  let quizIds: string[] = [];
  try {
    const parsed = JSON.parse(body) as { quizIds?: unknown };
    if (Array.isArray(parsed.quizIds)) {
      quizIds = parsed.quizIds
        .filter((id): id is string => typeof id === "string")
        .slice(0, MAX_IDS);
    }
  } catch {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }

  // Expire now (not stale-while-revalidate): a takedown must not be served
  // even once more.
  revalidateTag(PUBLIC_QUIZZES_CACHE_TAG, { expire: 0 });
  revalidatePath("/");
  revalidatePath("/explore");
  revalidatePath("/sitemap.xml");
  for (const id of quizIds) {
    revalidatePath(`/explore/${encodeURIComponent(id)}`);
  }
  return NextResponse.json({ revalidated: quizIds.length });
}
