import "server-only";
import { unstable_cache } from "next/cache";
import { prisma, type Prisma } from "@buzrr/prisma";
import {
  PUBLIC_QUIZ_PAGE_SIZE,
  QUIZ_QUESTIONS_PAGE_SIZE,
  type PublicQuizCard,
  type PublicQuizPage,
  type PublicQuizPreview,
  type PublicQuizQuestionsPage,
} from "@buzrr/contract";

/**
 * Server-rendered reads of the public quiz library (landing shelf, public
 * /explore pages, sitemap), straight from Postgres like `platform-stats.ts`.
 * Shapes match the Nest API's (`@buzrr/contract`), so the client can take
 * over from here. Mirrors `public-quizzes.service.ts` — keep them in step.
 */

/**
 * Every cache below carries this tag; the API pings
 * `/api/revalidate/public-quizzes` when a listing changes, which expires it.
 */
export const PUBLIC_QUIZZES_CACHE_TAG = "public-quizzes";

const REVALIDATE_SECONDS = 300;
const LANDING_REVALIDATE_SECONDS = 3600;
/**
 * The /explore first page: listing changes expire it by tag and like counts
 * are fetched live, so this is only a backstop. Must not be lower than the
 * page's own `revalidate` (the shortest one in a page wins).
 */
const EXPLORE_REVALIDATE_SECONDS = 3600;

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

const LISTED = {
  listingStatus: "approved",
  questions: { some: {} },
} satisfies Prisma.QuizWhereInput;

const TOP_ORDER = [
  { isOfficial: "desc" },
  { likeCount: "desc" },
  { id: "desc" },
] satisfies Prisma.QuizOrderByWithRelationInput[];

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

/** Same cursor encoding as the API, so the client can fetch page 2. */
function topCursor(row: CardRow): string {
  return Buffer.from(
    JSON.stringify({ o: row.isOfficial, v: row.likeCount, id: row.id }),
  ).toString("base64url");
}

/**
 * Same keyset cursor as the API's question pages (`question-cursor.ts`):
 * the last row's (order, createdAt, id).
 */
function questionCursor(row: {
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

/** First page of Explore's default view (Top, no search). */
export const getExploreFirstPage = unstable_cache(
  async (): Promise<PublicQuizPage> => {
    const rows = await prisma.quiz.findMany({
      where: LISTED,
      orderBy: TOP_ORDER,
      take: PUBLIC_QUIZ_PAGE_SIZE + 1,
      select: CARD_SELECT,
    });
    const hasMore = rows.length > PUBLIC_QUIZ_PAGE_SIZE;
    const page = hasMore ? rows.slice(0, PUBLIC_QUIZ_PAGE_SIZE) : rows;
    return {
      items: page.map(toCard),
      nextCursor: hasMore ? topCursor(page[page.length - 1]!) : null,
    };
  },
  ["public-quizzes", "explore-first-page"],
  { revalidate: EXPLORE_REVALIDATE_SECONDS, tags: [PUBLIC_QUIZZES_CACHE_TAG] },
);

/**
 * Landing shelf: the top `limit` quizzes (official first, then likes), only
 * counting quizzes that are official or liked. Null on failure (hidden).
 */
export const getTopPublicQuizzes = unstable_cache(
  async (limit: number): Promise<PublicQuizCard[]> => {
    const rows = await prisma.quiz.findMany({
      where: {
        ...LISTED,
        OR: [{ isOfficial: true }, { likeCount: { gt: 0 } }],
      },
      orderBy: TOP_ORDER,
      take: limit,
      select: CARD_SELECT,
    });
    return rows.map(toCard);
  },
  ["public-quizzes", "landing-top"],
  { revalidate: LANDING_REVALIDATE_SECONDS, tags: [PUBLIC_QUIZZES_CACHE_TAG] },
);

/** A listed quiz's public preview; null if it isn't listed. */
export const getPublicQuizPreview = unstable_cache(
  async (quizId: string): Promise<PublicQuizPreview | null> => {
    const row = await prisma.quiz.findFirst({
      where: { id: quizId, listingStatus: "approved" },
      select: CARD_SELECT,
    });
    return row ? toCard(row) : null;
  },
  ["public-quizzes", "preview"],
  { revalidate: REVALIDATE_SECONDS, tags: [PUBLIC_QUIZZES_CACHE_TAG] },
);

/**
 * First page of a listed quiz's question titles (same order and cursor as
 * `GET /public-quizzes/:id/questions`, so the client fetches the rest).
 */
export const getPublicQuizQuestionsFirstPage = unstable_cache(
  async (quizId: string): Promise<PublicQuizQuestionsPage> => {
    const rows = await prisma.question.findMany({
      where: { quizId, quiz: { listingStatus: "approved" } },
      orderBy: [{ order: "asc" }, { createdAt: "asc" }, { id: "asc" }],
      take: QUIZ_QUESTIONS_PAGE_SIZE + 1,
      select: {
        id: true,
        title: true,
        type: true,
        media: true,
        order: true,
        createdAt: true,
      },
    });
    const hasMore = rows.length > QUIZ_QUESTIONS_PAGE_SIZE;
    const page = hasMore ? rows.slice(0, QUIZ_QUESTIONS_PAGE_SIZE) : rows;
    return {
      items: page.map((q) => ({
        id: q.id,
        title: q.title,
        type: q.type,
        hasMedia: Boolean(q.media),
      })),
      nextCursor: hasMore ? questionCursor(page[page.length - 1]!) : null,
    };
  },
  ["public-quizzes", "questions-first-page"],
  { revalidate: REVALIDATE_SECONDS, tags: [PUBLIC_QUIZZES_CACHE_TAG] },
);

/** Listed quiz ids for the sitemap (most liked first, capped). */
export const getListedQuizIds = unstable_cache(
  async (limit: number) =>
    prisma.quiz.findMany({
      where: LISTED,
      orderBy: TOP_ORDER,
      take: limit,
      // Last approval, not `updatedAt` (which likes and counters bump): every
      // change a listed page shows goes through review first.
      select: { id: true, listingReviewedAt: true, publishedAt: true },
    }),
  ["public-quizzes", "sitemap"],
  { revalidate: LANDING_REVALIDATE_SECONDS, tags: [PUBLIC_QUIZZES_CACHE_TAG] },
);
