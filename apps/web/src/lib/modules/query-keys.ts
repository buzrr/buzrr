import type {
  ModerationListStatus,
  PublicQuizSort,
  QuizReviewStatus,
} from "@buzrr/contract";

export const queryKeys = {
  questions: (quizId: string) => ["questions", quizId] as const,
  leaderboard: (gameCode: string) => ["leaderboard", gameCode] as const,
  quizzes: {
    all: ["quizzes"] as const,
    list: ["quizzes", "list"] as const,
    detail: (quizId: string) => ["quizzes", "detail", quizId] as const,
  },
  players: {
    detail: (playerId: string) => ["players", "detail", playerId] as const,
  },
  gameSessions: {
    lobby: (roomId: string) => ["gameSessions", "lobby", roomId] as const,
    history: ["gameSessions", "history"] as const,
    result: (resultId: string) => ["gameSessions", "result", resultId] as const,
    playerPlay: (playerId: string) =>
      ["gameSessions", "playerPlay", playerId] as const,
  },
  users: {
    myStats: ["users", "me", "stats"] as const,
  },
  billing: {
    me: ["billing", "me"] as const,
    pricing: (region: string) => ["billing", "pricing", region] as const,
  },
  ai: {
    spaces: ["ai", "spaces"] as const,
    space: (spaceId: string) => ["ai", "spaces", spaceId] as const,
    spaceStatus: (spaceId: string) =>
      ["ai", "spaces", spaceId, "status"] as const,
    runs: (spaceId: string) => ["ai", "spaces", spaceId, "runs"] as const,
    run: (runId: string) => ["ai", "runs", runId] as const,
  },
  moderation: {
    all: ["moderation"] as const,
    queue: (status: ModerationListStatus) =>
      ["moderation", "queue", status] as const,
    counts: ["moderation", "counts"] as const,
    quizzes: (status: QuizReviewStatus, q: string) =>
      ["moderation", "quizzes", status, q] as const,
    quiz: (quizId: string) => ["moderation", "quiz", quizId] as const,
    quizQuestions: (quizId: string) =>
      ["moderation", "quiz", quizId, "questions"] as const,
  },
  publicQuizzes: {
    all: ["publicQuizzes"] as const,
    lists: ["publicQuizzes", "list"] as const,
    list: (sort: PublicQuizSort, q: string) =>
      ["publicQuizzes", "list", sort, q] as const,
    preview: (quizId: string) => ["publicQuizzes", "preview", quizId] as const,
    questions: (quizId: string) =>
      ["publicQuizzes", "questions", quizId] as const,
    liked: (viewerId: string, ids: string) =>
      ["publicQuizzes", "liked", viewerId, ids] as const,
  },
  categories: {
    all: ["categories"] as const,
  },
  admins: {
    lists: ["admins", "list"] as const,
    list: (search: string) => ["admins", "list", search] as const,
  },
};
