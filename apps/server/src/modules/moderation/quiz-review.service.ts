import { Injectable, NotFoundException } from "@nestjs/common";
import type {
  QuizQuestionsQuery,
  QuizReviewDetail,
  QuizReviewItem,
  QuizReviewListQuery,
  QuizReviewPage,
  QuizReviewQuestionsPage,
} from "@buzrr/contract";
import { Prisma } from "@buzrr/prisma";
import { PrismaService } from "../../prisma/prisma.service";
import {
  encodeQuestionCursor,
  QUESTION_ORDER,
  questionsAfter,
} from "../public-quizzes/question-cursor";

const ITEM_SELECT = {
  id: true,
  title: true,
  listingStatus: true,
  approvedVersion: true,
  isOfficial: true,
  likeCount: true,
  listingRequestedAt: true,
  listingReviewedAt: true,
  listingNote: true,
  user: { select: { name: true, email: true } },
} satisfies Prisma.QuizSelect;

type ItemRow = Prisma.QuizGetPayload<{ select: typeof ITEM_SELECT }>;

type QuestionStats = {
  total: number;
  newCount: number;
  editedCount: number;
  duelPending: number;
};

const NO_QUESTIONS: QuestionStats = {
  total: 0,
  newCount: 0,
  editedCount: 0,
  duelPending: 0,
};

/** A true / false question's key lives in `config.answer`, not in options. */
function trueFalseAnswer(type: string, config: unknown): boolean | null {
  if (type !== "true_false" || !config || typeof config !== "object") {
    return null;
  }
  const answer = (config as { answer?: unknown }).answer;
  return typeof answer === "boolean" ? answer : null;
}

/** New/edited since the last listing decision; nothing is flagged on a first review. */
function changeOf(
  question: { createdAt: Date; contentUpdatedAt: Date },
  reviewedAt: Date | null,
): "new" | "edited" | null {
  if (!reviewedAt) return null;
  if (question.createdAt > reviewedAt) return "new";
  if (question.contentUpdatedAt > reviewedAt) return "edited";
  return null;
}

function toItem(row: ItemRow, stats: QuestionStats): QuizReviewItem {
  return {
    id: row.id,
    title: row.title,
    status: row.listingStatus,
    owner: { name: row.user.name, email: row.user.email },
    questionCount: stats.total,
    isReReview: row.approvedVersion !== null,
    newQuestions: stats.newCount,
    editedQuestions: stats.editedCount,
    duelPending: stats.duelPending,
    isOfficial: row.isOfficial,
    likeCount: row.likeCount,
    requestedAt: row.listingRequestedAt?.toISOString() ?? null,
    reviewedAt: row.listingReviewedAt?.toISOString() ?? null,
    note: row.listingNote,
  };
}

/** Review Hub "Quizzes" tab: the Explore listing queue. Decisions live in QuizListingService. */
@Injectable()
export class QuizReviewService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Question counts for a page of quizzes in one grouped query, instead of
   * loading every question of every quiz on the page. "New"/"edited" are
   * relative to each quiz's last listing decision; pending questions are
   * duel-eligible by construction (see questions.service).
   */
  private async questionStats(
    quizIds: string[],
  ): Promise<Map<string, QuestionStats>> {
    if (quizIds.length === 0) return new Map();
    const rows = await this.prisma.db.$queryRaw<
      {
        quizId: string;
        total: number;
        newCount: number;
        editedCount: number;
        duelPending: number;
      }[]
    >`
      SELECT q."quizId",
        COUNT(*)::int AS "total",
        COUNT(*) FILTER (
          WHERE z."listingReviewedAt" IS NOT NULL
            AND q."createdAt" > z."listingReviewedAt")::int AS "newCount",
        COUNT(*) FILTER (
          WHERE z."listingReviewedAt" IS NOT NULL
            AND q."createdAt" <= z."listingReviewedAt"
            AND q."contentUpdatedAt" > z."listingReviewedAt")::int AS "editedCount",
        COUNT(*) FILTER (WHERE q."moderationStatus" = 'pending')::int AS "duelPending"
      FROM "Question" q
      JOIN "Quiz" z ON z."id" = q."quizId"
      WHERE q."quizId" IN (${Prisma.join(quizIds)})
      GROUP BY q."quizId"`;
    return new Map(rows.map(({ quizId, ...stats }) => [quizId, stats]));
  }

  /** Pending is a FIFO queue; decided tabs are most recently reviewed first. */
  async list(query: QuizReviewListQuery): Promise<QuizReviewPage> {
    const orderBy: Prisma.QuizOrderByWithRelationInput[] =
      query.status === "pending"
        ? [{ listingRequestedAt: "asc" }, { id: "asc" }]
        : [{ listingReviewedAt: "desc" }, { id: "desc" }];
    const rows = await this.prisma.db.quiz.findMany({
      where: {
        listingStatus: query.status,
        ...(query.q
          ? { title: { contains: query.q, mode: "insensitive" } }
          : {}),
      },
      orderBy,
      take: query.limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      select: ITEM_SELECT,
    });
    const hasMore = rows.length > query.limit;
    const page = hasMore ? rows.slice(0, query.limit) : rows;
    const stats = await this.questionStats(page.map((r) => r.id));
    return {
      items: page.map((row) => toItem(row, stats.get(row.id) ?? NO_QUESTIONS)),
      nextCursor: hasMore ? page[page.length - 1]!.id : null,
    };
  }

  /** The quiz being reviewed; its questions come from `questions()`. */
  async detail(quizId: string): Promise<QuizReviewDetail> {
    const row = await this.prisma.db.quiz.findUnique({
      where: { id: quizId },
      select: {
        ...ITEM_SELECT,
        description: true,
        thumbnail: true,
        contentVersion: true,
      },
    });
    if (!row) throw new NotFoundException("Quiz not found");
    const stats = await this.questionStats([row.id]);
    return {
      ...toItem(row, stats.get(row.id) ?? NO_QUESTIONS),
      description: row.description,
      thumbnail: row.thumbnail,
      contentVersion: row.contentVersion,
    };
  }

  /** One page of the quiz's questions in play order, answers included. */
  async questions(
    quizId: string,
    query: QuizQuestionsQuery,
  ): Promise<QuizReviewQuestionsPage> {
    const quiz = await this.prisma.db.quiz.findUnique({
      where: { id: quizId },
      // Read before the questions: if an edit lands in between, this page
      // carries the older version and approving it is a 409, never a pass.
      select: { listingReviewedAt: true, contentVersion: true },
    });
    if (!quiz) throw new NotFoundException("Quiz not found");
    const rows = await this.prisma.db.question.findMany({
      where: query.cursor
        ? { AND: [{ quizId }, questionsAfter(query.cursor)] }
        : { quizId },
      orderBy: QUESTION_ORDER,
      take: query.limit + 1,
      select: {
        order: true,
        config: true,
        id: true,
        title: true,
        type: true,
        media: true,
        mediaType: true,
        createdAt: true,
        contentUpdatedAt: true,
        moderationStatus: true,
        options: {
          orderBy: { createdAt: "asc" },
          select: { id: true, title: true, isCorrect: true },
        },
      },
    });
    const hasMore = rows.length > query.limit;
    const page = hasMore ? rows.slice(0, query.limit) : rows;
    return {
      items: page.map((q) => ({
        id: q.id,
        title: q.title,
        type: q.type,
        media: q.media,
        mediaType: q.mediaType,
        changed: changeOf(q, quiz.listingReviewedAt),
        moderationStatus: q.moderationStatus,
        answer: trueFalseAnswer(q.type, q.config),
        options: q.options,
      })),
      nextCursor: hasMore ? encodeQuestionCursor(page[page.length - 1]!) : null,
      contentVersion: quiz.contentVersion,
    };
  }
}
