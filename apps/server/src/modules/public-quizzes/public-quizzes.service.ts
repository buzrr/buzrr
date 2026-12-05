import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  MAX_LIKED_LOOKUP_IDS,
  type LikeState,
  type PublicQuizCard,
  type PublicQuizListQuery,
  type PublicQuizPage,
  type PublicQuizPreview,
  type PublicQuizQuestionsPage,
  type QuizQuestionsQuery,
} from "@buzrr/contract";
import type { Prisma } from "@buzrr/prisma";
import { PrismaService } from "../../prisma/prisma.service";
import {
  encodeQuestionCursor,
  QUESTION_ORDER,
  questionsAfter,
} from "./question-cursor";

const NOT_FOUND = "Quiz not found";

const CARD_SELECT = {
  id: true,
  title: true,
  description: true,
  thumbnail: true,
  likeCount: true,
  publishedAt: true,
  isOfficial: true,
  userId: true,
  user: { select: { name: true, image: true } },
  _count: { select: { questions: true } },
} satisfies Prisma.QuizSelect;

type CardRow = Prisma.QuizGetPayload<{ select: typeof CARD_SELECT }>;

function toCard(row: CardRow): PublicQuizCard {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    thumbnail: row.thumbnail,
    likeCount: row.likeCount,
    questionCount: row._count.questions,
    publishedAt: row.publishedAt?.toISOString() ?? null,
    isOfficial: row.isOfficial,
    authorId: row.userId,
    author: { name: row.user.name, image: row.user.image },
  };
}

/** Top: (isOfficial, likeCount, id). New: (publishedAt, id). */
type TopCursor = { o: boolean; v: number; id: string };
type NewCursor = { v: string; id: string };

function encodeCursor(value: TopCursor | NewCursor): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function decodeCursor(raw: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(
      Buffer.from(raw, "base64url").toString("utf8"),
    );
    if (parsed && typeof parsed === "object") {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // fall through
  }
  throw new BadRequestException("Invalid cursor");
}

/** Keyset continuation for the Top sort: official first, then likes. */
function topAfter(raw: string): Prisma.QuizWhereInput {
  const c = decodeCursor(raw);
  if (
    typeof c.o !== "boolean" ||
    // `likeCount` is a Postgres int: anything else would fail the query.
    typeof c.v !== "number" ||
    !Number.isInteger(c.v) ||
    c.v < -2_147_483_648 ||
    c.v > 2_147_483_647 ||
    typeof c.id !== "string"
  ) {
    throw new BadRequestException("Invalid cursor");
  }
  return {
    OR: [
      ...(c.o ? [{ isOfficial: false }] : []),
      { isOfficial: c.o, likeCount: { lt: c.v } },
      { isOfficial: c.o, likeCount: c.v, id: { lt: c.id } },
    ],
  };
}

function newAfter(raw: string): Prisma.QuizWhereInput {
  const c = decodeCursor(raw);
  const at = typeof c.v === "string" ? new Date(c.v) : null;
  if (!at || Number.isNaN(at.getTime()) || typeof c.id !== "string") {
    throw new BadRequestException("Invalid cursor");
  }
  return {
    OR: [{ publishedAt: { lt: at } }, { publishedAt: at, id: { lt: c.id } }],
  };
}

/**
 * Explore: the approved public quiz library, and likes (ADR-016). Lists are
 * keyset scans over the `Quiz_listingStatus_*` indexes and don't depend on
 * who asks; per-user liked state is a separate lookup.
 */
@Injectable()
export class PublicQuizzesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: PublicQuizListQuery): Promise<PublicQuizPage> {
    const where: Prisma.QuizWhereInput = {
      listingStatus: "approved",
      questions: { some: {} },
      ...(query.q ? { title: { contains: query.q, mode: "insensitive" } } : {}),
    };
    const isTop = query.sort === "top";
    const after = query.cursor
      ? isTop
        ? topAfter(query.cursor)
        : newAfter(query.cursor)
      : null;

    const rows = await this.prisma.db.quiz.findMany({
      where: after ? { AND: [where, after] } : where,
      orderBy: isTop
        ? [{ isOfficial: "desc" }, { likeCount: "desc" }, { id: "desc" }]
        : [{ publishedAt: "desc" }, { id: "desc" }],
      take: query.limit + 1,
      select: CARD_SELECT,
    });

    const hasMore = rows.length > query.limit;
    const page = hasMore ? rows.slice(0, query.limit) : rows;
    const last = page[page.length - 1];
    let nextCursor: string | null = null;
    if (hasMore && last) {
      nextCursor = isTop
        ? encodeCursor({ o: last.isOfficial, v: last.likeCount, id: last.id })
        : encodeCursor({
            v: (last.publishedAt ?? new Date(0)).toISOString(),
            id: last.id,
          });
    }
    return { items: page.map(toCard), nextCursor };
  }

  /** What a would-be host sees; questions come from `questions()`. */
  async preview(quizId: string): Promise<PublicQuizPreview> {
    const row = await this.prisma.db.quiz.findFirst({
      where: { id: quizId, listingStatus: "approved" },
      select: CARD_SELECT,
    });
    if (!row) throw new NotFoundException(NOT_FOUND);
    return toCard(row);
  }

  /**
   * One page of a listed quiz's questions in play order: titles only, never
   * options, answers or type config.
   */
  async questions(
    quizId: string,
    query: QuizQuestionsQuery,
  ): Promise<PublicQuizQuestionsPage> {
    const quiz = await this.prisma.db.quiz.findFirst({
      where: { id: quizId, listingStatus: "approved" },
      select: { id: true },
    });
    if (!quiz) throw new NotFoundException(NOT_FOUND);
    const rows = await this.prisma.db.question.findMany({
      where: query.cursor
        ? { AND: [{ quizId }, questionsAfter(query.cursor)] }
        : { quizId },
      orderBy: QUESTION_ORDER,
      take: query.limit + 1,
      select: {
        id: true,
        title: true,
        type: true,
        media: true,
        order: true,
        createdAt: true,
      },
    });
    const hasMore = rows.length > query.limit;
    const page = hasMore ? rows.slice(0, query.limit) : rows;
    return {
      items: page.map((q) => ({
        id: q.id,
        title: q.title,
        type: q.type,
        hasMedia: Boolean(q.media),
      })),
      nextCursor: hasMore ? encodeQuestionCursor(page[page.length - 1]!) : null,
    };
  }

  /** Which of `ids` the user liked (one PK lookup). */
  async likedIds(userId: string, ids: string[]): Promise<{ ids: string[] }> {
    const unique = [...new Set(ids)].slice(0, MAX_LIKED_LOOKUP_IDS);
    if (unique.length === 0) return { ids: [] };
    const rows = await this.prisma.db.quizLike.findMany({
      where: { userId, quizId: { in: unique } },
      select: { quizId: true },
    });
    return { ids: rows.map((r) => r.quizId) };
  }

  /**
   * Idempotent: the (quizId, userId) PK absorbs repeats and races, and the
   * counter moves only when a row was actually inserted.
   */
  async like(userId: string, quizId: string): Promise<LikeState> {
    return this.prisma.db.$transaction(async (tx) => {
      const quiz = await tx.quiz.findUnique({
        where: { id: quizId },
        select: { listingStatus: true, userId: true },
      });
      if (!quiz || quiz.listingStatus !== "approved") {
        throw new NotFoundException(NOT_FOUND);
      }
      if (quiz.userId === userId) {
        throw new BadRequestException("You can't like your own quiz");
      }
      const inserted = await tx.quizLike.createMany({
        data: [{ quizId, userId }],
        skipDuplicates: true,
      });
      const { likeCount } =
        inserted.count > 0
          ? await tx.quiz.update({
              where: { id: quizId },
              data: { likeCount: { increment: 1 } },
              select: { likeCount: true },
            })
          : await tx.quiz.findUniqueOrThrow({
              where: { id: quizId },
              select: { likeCount: true },
            });
      return { liked: true, likeCount };
    });
  }

  /** Idempotent; works whatever the listing status, so a like can always be withdrawn. */
  async unlike(userId: string, quizId: string): Promise<LikeState> {
    return this.prisma.db.$transaction(async (tx) => {
      const quiz = await tx.quiz.findUnique({
        where: { id: quizId },
        select: { id: true },
      });
      if (!quiz) throw new NotFoundException(NOT_FOUND);
      const deleted = await tx.quizLike.deleteMany({
        where: { quizId, userId },
      });
      const { likeCount } =
        deleted.count > 0
          ? await tx.quiz.update({
              where: { id: quizId },
              data: { likeCount: { decrement: 1 } },
              select: { likeCount: true },
            })
          : await tx.quiz.findUniqueOrThrow({
              where: { id: quizId },
              select: { likeCount: true },
            });
      return { liked: false, likeCount };
    });
  }
}
