import { z } from "zod";

// ---------------------------------------------------------------------------
// Public quiz library (ADR-016): Explore, likes, and admin quiz review.
// Dates travel as ISO strings.
// ---------------------------------------------------------------------------

/** Explore listing gate on a quiz. Listed iff `approved`. */
export const QUIZ_LISTING_STATUSES = [
  "none",
  "pending",
  "approved",
  "rejected",
] as const;
export const quizListingStatusSchema = z.enum(QUIZ_LISTING_STATUSES);

export const PUBLIC_QUIZ_SORTS = ["top", "new"] as const;
export const publicQuizSortSchema = z.enum(PUBLIC_QUIZ_SORTS);

export const PUBLIC_QUIZ_PAGE_SIZE = 12;
export const MAX_PUBLIC_QUIZ_PAGE_SIZE = 30;
export const MAX_PUBLIC_QUIZ_SEARCH = 100;
/** Most ids one `GET /public-quizzes/liked` call may ask about. */
export const MAX_LIKED_LOOKUP_IDS = 50;
export const MAX_LISTING_NOTE = 500;

/** `GET /api/public-quizzes` query. */
export const publicQuizListQuerySchema = z.object({
  sort: publicQuizSortSchema.default("top"),
  q: z.string().trim().max(MAX_PUBLIC_QUIZ_SEARCH).optional(),
  cursor: z.string().max(200).optional(),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(MAX_PUBLIC_QUIZ_PAGE_SIZE)
    .default(PUBLIC_QUIZ_PAGE_SIZE),
});

export const publicQuizAuthorSchema = z.object({
  name: z.string().nullable(),
  image: z.string().nullable(),
});

/** One quiz card in Explore and on the landing page. */
export const publicQuizCardSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  thumbnail: z.string().nullable(),
  likeCount: z.number().int(),
  questionCount: z.number().int(),
  publishedAt: z.string().nullable(),
  isOfficial: z.boolean(),
  /** Lets a signed-in owner's own card hide the like button. */
  authorId: z.string(),
  author: publicQuizAuthorSchema,
});

export const publicQuizPageSchema = z.object({
  items: z.array(publicQuizCardSchema),
  nextCursor: z.string().nullable(),
});

/** `GET /api/public-quizzes/:id` — what a would-be host sees (no questions). */
export const publicQuizPreviewSchema = publicQuizCardSchema;

/** Question lists are paged: a quiz has no question cap. */
export const QUIZ_QUESTIONS_PAGE_SIZE = 20;
export const MAX_QUIZ_QUESTIONS_PAGE_SIZE = 50;

/** `?cursor&limit` for a quiz's question pages. */
export const quizQuestionsQuerySchema = z.object({
  cursor: z.string().max(200).optional(),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(MAX_QUIZ_QUESTIONS_PAGE_SIZE)
    .default(QUIZ_QUESTIONS_PAGE_SIZE),
});

/**
 * `GET /api/public-quizzes/:id/questions` — titles only: never options,
 * answers or type config.
 */
export const publicQuizQuestionSchema = z.object({
  id: z.string(),
  title: z.string(),
  type: z.string(),
  hasMedia: z.boolean(),
});

export const publicQuizQuestionsPageSchema = z.object({
  items: z.array(publicQuizQuestionSchema),
  nextCursor: z.string().nullable(),
});

/** `GET /api/public-quizzes/liked?ids=a,b` — the subset the caller liked. */
export const likedIdsSchema = z.object({ ids: z.array(z.string()) });

/** `PUT` / `DELETE /api/public-quizzes/:id/like`. */
export const likeStateSchema = z.object({
  liked: z.boolean(),
  likeCount: z.number().int(),
});

/** The owner's view of where their quiz stands in review. */
export const quizListingSchema = z.object({
  status: quizListingStatusSchema,
  note: z.string().nullable(),
  reviewedAt: z.string().nullable(),
});

// -- admin quiz review --------------------------------------------------------

export const QUIZ_REVIEW_STATUSES = [
  "pending",
  "approved",
  "rejected",
] as const;
export const quizReviewStatusSchema = z.enum(QUIZ_REVIEW_STATUSES);

/** `GET /api/moderation/quizzes` query. */
export const quizReviewListQuerySchema = z.object({
  status: quizReviewStatusSchema.default("pending"),
  q: z.string().trim().max(MAX_PUBLIC_QUIZ_SEARCH).optional(),
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const quizReviewItemSchema = z.object({
  id: z.string(),
  title: z.string(),
  status: quizListingStatusSchema,
  owner: z.object({ name: z.string().nullable(), email: z.string() }),
  questionCount: z.number().int(),
  /** It was approved before; this review covers edits. */
  isReReview: z.boolean(),
  newQuestions: z.number().int(),
  editedQuestions: z.number().int(),
  /** Scored questions waiting for duel review in this quiz. */
  duelPending: z.number().int(),
  isOfficial: z.boolean(),
  likeCount: z.number().int(),
  requestedAt: z.string().nullable(),
  reviewedAt: z.string().nullable(),
  note: z.string().nullable(),
});

export const quizReviewPageSchema = z.object({
  items: z.array(quizReviewItemSchema),
  nextCursor: z.string().nullable(),
});

/** `GET /api/moderation/quizzes/:id` — the quiz; its questions are paged. */
export const quizReviewDetailSchema = quizReviewItemSchema.extend({
  description: z.string().nullable(),
  thumbnail: z.string().nullable(),
  contentVersion: z.number().int(),
});

/** `GET /api/moderation/quizzes/:id/questions` — answers included. */
export const quizReviewQuestionSchema = z.object({
  id: z.string(),
  title: z.string(),
  type: z.string(),
  media: z.string().nullable(),
  mediaType: z.string().nullable(),
  /** New/edited since the quiz's last listing decision. */
  changed: z.enum(["new", "edited"]).nullable(),
  moderationStatus: z.string(),
  /** A true / false question's key (`config.answer`); null for other types. */
  answer: z.boolean().nullable(),
  options: z.array(
    z.object({ id: z.string(), title: z.string(), isCorrect: z.boolean() }),
  ),
});

export const quizReviewQuestionsPageSchema = z.object({
  items: z.array(quizReviewQuestionSchema),
  nextCursor: z.string().nullable(),
  /** The quiz's `contentVersion` when this page was read. */
  contentVersion: z.number().int(),
});

/** `PATCH /api/moderation/quizzes/:id/approve`. */
export const approveQuizSchema = z.object({
  /** The `contentVersion` the admin reviewed; a mismatch is a 409. */
  version: z.number().int().min(0),
  /** Also approve the quiz's pending, duel-eligible questions. */
  approveDuelQuestions: z.boolean().default(true),
});

/** `PATCH /api/moderation/quizzes/:id/reject` — reject or take down. */
export const rejectQuizSchema = z.object({
  note: z.string().trim().min(1).max(MAX_LISTING_NOTE),
});

export type QuizListingStatus = z.infer<typeof quizListingStatusSchema>;
export type PublicQuizSort = z.infer<typeof publicQuizSortSchema>;
export type PublicQuizListQuery = z.output<typeof publicQuizListQuerySchema>;
export type PublicQuizCard = z.infer<typeof publicQuizCardSchema>;
export type PublicQuizPage = z.infer<typeof publicQuizPageSchema>;
export type PublicQuizPreview = z.infer<typeof publicQuizPreviewSchema>;
export type QuizQuestionsQuery = z.output<typeof quizQuestionsQuerySchema>;
export type PublicQuizQuestion = z.infer<typeof publicQuizQuestionSchema>;
export type PublicQuizQuestionsPage = z.infer<
  typeof publicQuizQuestionsPageSchema
>;
export type QuizReviewQuestion = z.infer<typeof quizReviewQuestionSchema>;
export type QuizReviewQuestionsPage = z.infer<
  typeof quizReviewQuestionsPageSchema
>;
export type LikedIds = z.infer<typeof likedIdsSchema>;
export type LikeState = z.infer<typeof likeStateSchema>;
export type QuizListing = z.infer<typeof quizListingSchema>;
export type QuizReviewStatus = z.infer<typeof quizReviewStatusSchema>;
export type QuizReviewListQuery = z.output<typeof quizReviewListQuerySchema>;
export type QuizReviewItem = z.infer<typeof quizReviewItemSchema>;
export type QuizReviewPage = z.infer<typeof quizReviewPageSchema>;
export type QuizReviewDetail = z.infer<typeof quizReviewDetailSchema>;
export type ApproveQuiz = z.output<typeof approveQuizSchema>;
export type ApproveQuizBody = z.input<typeof approveQuizSchema>;
export type RejectQuiz = z.infer<typeof rejectQuizSchema>;
