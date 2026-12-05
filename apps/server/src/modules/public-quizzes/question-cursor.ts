import { BadRequestException } from "@nestjs/common";
import type { Prisma } from "@buzrr/prisma";

/**
 * Keyset paging for a quiz's questions in play order (order, createdAt, id).
 * The cursor carries the last row's sort values rather than its id, so a page
 * still continues when that question is deleted meanwhile. The web app's
 * server-rendered first page (`apps/web/src/lib/public-quizzes.ts`) encodes
 * the same shape — keep them in step.
 */
export const QUESTION_ORDER = [
  { order: "asc" },
  { createdAt: "asc" },
  { id: "asc" },
] satisfies Prisma.QuestionOrderByWithRelationInput[];

export function encodeQuestionCursor(row: {
  order: number;
  createdAt: Date;
  id: string;
}): string {
  return Buffer.from(
    JSON.stringify({
      o: row.order,
      c: row.createdAt.toISOString(),
      id: row.id,
    }),
  ).toString("base64url");
}

export function questionsAfter(raw: string): Prisma.QuestionWhereInput {
  let c: Record<string, unknown> | null = null;
  try {
    const parsed: unknown = JSON.parse(
      Buffer.from(raw, "base64url").toString("utf8"),
    );
    if (parsed && typeof parsed === "object") {
      c = parsed as Record<string, unknown>;
    }
  } catch {
    // fall through
  }
  const at = typeof c?.c === "string" ? new Date(c.c) : null;
  if (
    !c ||
    typeof c.o !== "number" ||
    !Number.isInteger(c.o) ||
    c.o < -2_147_483_648 ||
    c.o > 2_147_483_647 ||
    !at ||
    Number.isNaN(at.getTime()) ||
    typeof c.id !== "string"
  ) {
    throw new BadRequestException("Invalid cursor");
  }
  return {
    OR: [
      { order: { gt: c.o } },
      { order: c.o, createdAt: { gt: at } },
      { order: c.o, createdAt: at, id: { gt: c.id } },
    ],
  };
}
