import "server-only";
import { unstable_cache } from "next/cache";
import { prisma } from "@buzrr/prisma";

export const PLATFORM_STATS_REVALIDATE_SECONDS = 3600;

export interface PlatformStats {
  /** Finished classic games plus finished duels; null if the query failed. */
  quizzesPlayed: number | null;
  /** Guest identities plus distinct signed-in duel players; null on failure. */
  playersJoined: number | null;
  /**
   * Estimate: questions × players over finished games. Individual answers are
   * not kept after a game, so unanswered questions are counted too.
   */
  questionsAnswered: number | null;
}

// Each query throws on failure so unstable_cache never stores the error; the
// caller turns a failure into null and the stat is hidden.
const countQuizzesPlayed = unstable_cache(
  // Only finished games are persisted, so every row is a completed game.
  () => prisma.gameResult.count(),
  ["platform-stats", "quizzes-played"],
  { revalidate: PLATFORM_STATS_REVALIDATE_SECONDS },
);

const countPlayersJoined = unstable_cache(
  async () => {
    // Player rows are classic-mode guest identities (never deleted, reused
    // across rooms). Signed-in duel players have no Player row, so they are
    // counted once each from their duel result entries.
    const [guests, [duelists]] = await Promise.all([
      prisma.player.count(),
      prisma.$queryRaw<[{ n: number }]>`
        SELECT COUNT(DISTINCT e."userId")::int AS n
        FROM "GameResultEntry" e
        JOIN "GameResult" r ON r.id = e."gameResultId"
        WHERE r.mode = 'duel' AND e."userId" IS NOT NULL`,
    ]);
    return guests + duelists.n;
  },
  ["platform-stats", "players-joined"],
  { revalidate: PLATFORM_STATS_REVALIDATE_SECONDS },
);

const countQuestionsAnswered = unstable_cache(
  async () => {
    // float8, not bigint: Prisma returns bigint as BigInt, which unstable_cache
    // cannot serialise.
    const [row] = await prisma.$queryRaw<[{ n: number }]>`
      SELECT COALESCE(SUM("questionCount"::float8 * "playerCount"), 0) AS n
      FROM "GameResult"`;
    return row.n;
  },
  ["platform-stats", "questions-answered"],
  { revalidate: PLATFORM_STATS_REVALIDATE_SECONDS },
);

export async function getPlatformStats(): Promise<PlatformStats> {
  const [quizzesPlayed, playersJoined, questionsAnswered] = await Promise.all([
    countQuizzesPlayed().catch(() => null),
    countPlayersJoined().catch(() => null),
    countQuestionsAnswered().catch(() => null),
  ]);
  return { quizzesPlayed, playersJoined, questionsAnswered };
}

/**
 * Rounds down for display: exact below 100, otherwise two significant figures
 * (2,437 → 2,400; 15,820 → 15,000). Returns null for a missing or zero count so
 * the caller hides the stat.
 */
export function roundDownStat(n: number | null): number | null {
  if (n === null || n <= 0) return null;
  if (n < 100) return Math.floor(n);
  const step = 10 ** (Math.floor(Math.log10(n)) - 1);
  return Math.floor(n / step) * step;
}

/** `roundDownStat` as display text with a "+" (2,437 → "2,400+"). */
export function formatRoundedStat(n: number | null): string | null {
  const rounded = roundDownStat(n);
  return rounded === null ? null : `${rounded.toLocaleString("en-US")}+`;
}
