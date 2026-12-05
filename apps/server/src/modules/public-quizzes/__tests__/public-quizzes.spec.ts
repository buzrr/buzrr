import { randomUUID } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from "@nestjs/common";
import { prisma } from "@buzrr/prisma";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { TextGenerator } from "../../../common/llm/text-generator";
import type { MediaStorage } from "../../../common/storage/media-storage";
import type { EntitlementsService } from "../../billing/entitlements.service";
import {
  requireDatabase,
  prismaService,
} from "../../billing/__tests__/helpers";
import { CategoriesService } from "../../categories/categories.service";
import type { GameEngineService } from "../../game-engine/game-engine.service";
import { GameSessionsService } from "../../game-sessions/game-sessions.service";
import { QuizReviewService } from "../../moderation/quiz-review.service";
import { QuestionsService } from "../../questions/questions.service";
import { QuizzesService } from "../../quizzes/quizzes.service";
import { PublicQuizzesController } from "../public-quizzes.controller";
import { PublicQuizzesService } from "../public-quizzes.service";
import { QuizListingService } from "../quiz-listing.service";
import type { PublicPagesRevalidator } from "../public-pages-revalidator.service";

/** Quiz ids the web app would be told to refresh (never actually sent). */
const pinged: string[] = [];
const listing = new QuizListingService(prismaService, {
  quizzesChanged: (...ids: string[]) => pinged.push(...ids),
} as unknown as PublicPagesRevalidator);
const explore = new PublicQuizzesService(prismaService);
const review = new QuizReviewService(prismaService);
const quizzes = new QuizzesService(
  prismaService,
  {} as TextGenerator,
  {} as EntitlementsService,
  listing,
);
const questions = new QuestionsService(
  prismaService,
  {} as MediaStorage,
  new CategoriesService(prismaService),
  // No image in play, so the Pro gate is never consulted.
  {} as EntitlementsService,
  listing,
);
const sessions = new GameSessionsService(
  prismaService,
  {} as GameEngineService,
  {
    maxPlayersFor: async () => 50,
    resolvePlan: async () => "free",
  } as unknown as EntitlementsService,
);

const run = `pq-${randomUUID().slice(0, 8)}`;
const users: Record<"owner" | "fan" | "fan2" | "admin" | "boss", string> = {
  owner: "",
  fan: "",
  fan2: "",
  admin: "",
  boss: "",
};
const as = (key: keyof typeof users) => ({ userId: users[key] }) as never;

const MCQ = {
  option1: "Paris",
  option2: "Rome",
  option3: "Berlin",
  option4: "Madrid",
  choose_option: "a",
};

async function addQuestion(quizId: string, title = "Capital of France?") {
  await questions.upsertFromMultipart(
    as("owner"),
    quizId,
    { title, ...MCQ },
    undefined,
  );
}

/** A private quiz with one question, owned by `who`. */
async function makeQuiz(who: keyof typeof users = "owner", title = "quiz") {
  const quiz = await prisma.quiz.create({
    data: { title: `${run} ${title}`, userId: users[who] },
    select: { id: true },
  });
  await prisma.question.create({
    data: {
      title: "Seed question",
      quizId: quiz.id,
      createdById: users[who],
      options: {
        create: [
          { title: "A", isCorrect: true },
          { title: "B", isCorrect: false },
        ],
      },
    },
  });
  return quiz.id;
}

async function state(quizId: string) {
  return prisma.quiz.findUniqueOrThrow({
    where: { id: quizId },
    select: {
      listingStatus: true,
      contentVersion: true,
      approvedVersion: true,
      likeCount: true,
      isOfficial: true,
      publishedAt: true,
    },
  });
}

/** Publish as the owner, then approve as an admin. */
async function listQuiz(quizId: string, owner: keyof typeof users = "owner") {
  await quizzes.update(as(owner), quizId, { isPublic: true });
  const { contentVersion } = await state(quizId);
  await listing.approve(quizId, users.admin, {
    version: contentVersion,
    approveDuelQuestions: false,
  });
}

/** Every Explore item for this run, walking the cursor. */
async function collect(sort: "top" | "new", limit = 2): Promise<string[]> {
  const ids: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await explore.list({ sort, q: run, cursor, limit });
    ids.push(...page.items.map((i) => i.id));
    cursor = page.nextCursor ?? undefined;
  } while (cursor);
  return ids;
}

describe("public quiz library", () => {
  let dbUp = false;

  beforeAll(async () => {
    dbUp = await requireDatabase();
    if (!dbUp) return;
    for (const key of Object.keys(users) as (keyof typeof users)[]) {
      const row = await prisma.user.create({
        data: {
          email: `${run}-${key}@example.test`,
          name: key,
          role:
            key === "boss" ? "superadmin" : key === "admin" ? "admin" : "user",
        },
        select: { id: true },
      });
      users[key] = row.id;
    }
  });

  beforeEach((ctx) => {
    if (!dbUp) ctx.skip();
  });

  afterAll(async () => {
    if (!dbUp) return;
    const ids = Object.values(users);
    await prisma.gameSession.deleteMany({ where: { creatorId: { in: ids } } });
    await prisma.question.deleteMany({ where: { createdById: { in: ids } } });
    await prisma.quiz.deleteMany({ where: { userId: { in: ids } } });
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
  });

  describe("listing state machine", () => {
    it("publishing queues the quiz; approval lists it", async () => {
      const id = await makeQuiz();
      await quizzes.update(as("owner"), id, { isPublic: true });
      expect((await state(id)).listingStatus).toBe("pending");
      await expect(explore.preview(id)).rejects.toBeInstanceOf(
        NotFoundException,
      );

      const { contentVersion } = await state(id);
      await listing.approve(id, users.admin, {
        version: contentVersion,
        approveDuelQuestions: false,
      });
      const after = await state(id);
      expect(after.listingStatus).toBe("approved");
      expect(after.publishedAt).not.toBeNull();
      expect((await explore.preview(id)).id).toBe(id);
    });

    it("a question edit or new question sends a listed quiz back to review", async () => {
      const id = await makeQuiz();
      await listQuiz(id);
      const before = await state(id);
      await addQuestion(id);
      const after = await state(id);
      expect(after.listingStatus).toBe("pending");
      expect(after.contentVersion).toBe(before.contentVersion + 1);

      const detail = await review.detail(id);
      expect(detail.isReReview).toBe(true);
      expect(detail.newQuestions).toBe(1);
      const page = await review.questions(id, { limit: 50 });
      expect(page.items.filter((q) => q.changed === "new")).toHaveLength(1);
    });

    it("a title change needs review; deleting a question doesn't", async () => {
      const id = await makeQuiz();
      await addQuestion(id, "Second");
      await listQuiz(id);
      const q = await prisma.question.findFirstOrThrow({
        where: { quizId: id, title: "Second" },
        select: { id: true },
      });
      await questions.delete(as("owner"), q.id);
      expect((await state(id)).listingStatus).toBe("approved");

      await quizzes.update(as("owner"), id, { title: `${run} renamed` });
      expect((await state(id)).listingStatus).toBe("pending");
    });

    it("republishing unchanged content skips the queue", async () => {
      const id = await makeQuiz();
      await listQuiz(id);
      await quizzes.update(as("owner"), id, { isPublic: false });
      expect((await state(id)).listingStatus).toBe("none");
      await quizzes.update(as("owner"), id, { isPublic: true });
      expect((await state(id)).listingStatus).toBe("approved");
    });

    it("approving a stale version is a conflict", async () => {
      const id = await makeQuiz();
      await quizzes.update(as("owner"), id, { isPublic: true });
      const { contentVersion } = await state(id);
      await addQuestion(id);
      await expect(
        listing.approve(id, users.admin, {
          version: contentVersion,
          approveDuelQuestions: false,
        }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect((await state(id)).listingStatus).toBe("pending");
    });

    it("a takedown can't be undone by republishing; editing resubmits it", async () => {
      const id = await makeQuiz();
      await listQuiz(id);
      await listing.reject(id, users.admin, "Offensive title");
      expect((await state(id)).listingStatus).toBe("rejected");
      await quizzes.update(as("owner"), id, { isPublic: false });
      await quizzes.update(as("owner"), id, { isPublic: true });
      expect((await state(id)).listingStatus).toBe("pending");
    });

    it("approval can also approve the quiz's pending duel questions", async () => {
      const id = await makeQuiz();
      await quizzes.update(as("owner"), id, { isPublic: true });
      await addQuestion(id); // pending (duel-eligible MCQ in a public quiz)
      const { contentVersion } = await state(id);
      const result = await listing.approve(id, users.admin, {
        version: contentVersion,
        approveDuelQuestions: true,
      });
      expect(result.duelApproved).toBeGreaterThan(0);
      const pending = await prisma.question.count({
        where: { quizId: id, moderationStatus: "pending" },
      });
      expect(pending).toBe(0);
    });
  });

  describe("likes", () => {
    it("are idempotent and race-safe", async () => {
      const id = await makeQuiz();
      await listQuiz(id);
      await Promise.all([
        explore.like(users.fan, id),
        explore.like(users.fan, id),
        explore.like(users.fan2, id),
        explore.like(users.fan2, id),
      ]);
      expect((await state(id)).likeCount).toBe(2);
      await explore.unlike(users.fan, id);
      const final = await explore.unlike(users.fan, id);
      expect(final).toEqual({ liked: false, likeCount: 1 });
      expect(await explore.likedIds(users.fan2, [id, "nope"])).toEqual({
        ids: [id],
      });
    });

    it("rejects owners and unlisted quizzes", async () => {
      const id = await makeQuiz();
      await expect(explore.like(users.fan, id)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      await listQuiz(id);
      await expect(explore.like(users.owner, id)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });
  });

  describe("Explore", () => {
    it("pins superadmin quizzes in Top, pages without duplicates, and leaks no answers", async () => {
      const official = await makeQuiz("boss", "official");
      await listQuiz(official, "boss");
      expect((await state(official)).isOfficial).toBe(true);

      const popular = await makeQuiz("owner", "popular");
      await listQuiz(popular);
      await prisma.quiz.update({
        where: { id: popular },
        data: { likeCount: 100 },
      });
      const mid = await makeQuiz("owner", "mid");
      await listQuiz(mid);
      await prisma.quiz.update({ where: { id: mid }, data: { likeCount: 5 } });

      const top = await collect("top");
      expect(new Set(top).size).toBe(top.length);
      // Other tests in this run list quizzes too: all three must be present,
      // in this order (an absent id would make an indexOf comparison pass).
      expect(top.filter((id) => [official, popular, mid].includes(id))).toEqual(
        [official, popular, mid],
      );
      expect(top[0]).toBe(official);

      const fresh = await collect("new");
      expect(new Set(fresh)).toEqual(new Set(top));
      expect(fresh[0]).not.toBe(official); // New ignores pinning

      const preview = await explore.preview(official);
      expect(JSON.stringify(preview)).not.toContain("questions");
      const titles = await explore.questions(official, { limit: 50 });
      expect(titles.items.map((q) => q.title)).toEqual(["Seed question"]);
      expect(JSON.stringify(titles)).not.toContain("isCorrect");
    });
  });

  describe("question pages", () => {
    it("page in play order without gaps or repeats, and hide unlisted quizzes", async () => {
      const id = await makeQuiz();
      for (let i = 2; i <= 5; i++) await addQuestion(id, `Q${i}`);
      await listQuiz(id);
      const seen: string[] = [];
      let cursor: string | undefined;
      do {
        const page = await explore.questions(id, { cursor, limit: 2 });
        seen.push(...page.items.map((q) => q.title));
        cursor = page.nextCursor ?? undefined;
      } while (cursor);
      expect(seen).toEqual(["Seed question", "Q2", "Q3", "Q4", "Q5"]);

      // The cursor survives its anchor question being deleted.
      const first = await explore.questions(id, { limit: 2 });
      await questions.delete(as("owner"), first.items[1]!.id);
      const rest = await explore.questions(id, {
        cursor: first.nextCursor!,
        limit: 10,
      });
      expect(rest.items.map((q) => q.title)).toEqual(["Q3", "Q4", "Q5"]);

      const reviewPage = await review.questions(id, { limit: 3 });
      expect(reviewPage.items).toHaveLength(3);
      expect(reviewPage.items[0]!.options.some((o) => o.isCorrect)).toBe(true);
      expect(reviewPage.nextCursor).not.toBeNull();

      const priv = await makeQuiz();
      await expect(
        explore.questions(priv, { limit: 10 }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe("hosting and owner privacy", () => {
    it("anyone can host an approved quiz, nobody else a private one", async () => {
      const priv = await makeQuiz();
      await expect(
        sessions.createRoom(as("fan"), { quizId: priv }),
      ).rejects.toBeInstanceOf(NotFoundException);

      const pub = await makeQuiz();
      await listQuiz(pub);
      const room = await sessions.createRoom(as("fan"), { quizId: pub });
      expect(room.id).toBeTruthy();

      const ownerView = await quizzes.findOneForUser(as("owner"), pub);
      expect(ownerView.gameSessions).toHaveLength(0);
    });

    it("a non-owner host's lobby carries the title only, never answers", async () => {
      const pub = await makeQuiz();
      await listQuiz(pub);
      const room = await sessions.createRoom(as("fan"), { quizId: pub });
      const lobby = await sessions.getAdminLobby(as("fan"), room.id);
      expect(lobby.quiz).toEqual({ id: pub, title: expect.any(String) });
    });
  });

  describe("liked lookup input", () => {
    it("accepts repeated or array ids and ignores non-strings", async () => {
      const id = await makeQuiz();
      await listQuiz(id);
      await explore.like(users.fan, id);
      const controller = new PublicQuizzesController(explore);
      const user = { userId: users.fan } as never;
      await expect(controller.liked(user, ["x", id])).resolves.toEqual({
        ids: [id],
      });
      await expect(controller.liked(user, `x,${id}`)).resolves.toEqual({
        ids: [id],
      });
      await expect(controller.liked(user, { a: id })).resolves.toEqual({
        ids: [],
      });
    });
  });

  describe("public page refresh", () => {
    beforeEach(() => {
      pinged.length = 0;
    });

    it("pings after approve and take-down", async () => {
      const id = await makeQuiz();
      await listQuiz(id);
      expect(pinged).toContain(id);
      pinged.length = 0;
      await listing.reject(id, users.admin, "spam");
      expect(pinged).toEqual([id]);
    });

    it("pings when a listed quiz is edited, unpublished, reordered or deleted", async () => {
      const id = await makeQuiz();
      await listQuiz(id);
      pinged.length = 0;

      await addQuestion(id, "Edited into review");
      expect(pinged).toEqual([id]);

      // Now pending: further edits don't touch any public page.
      pinged.length = 0;
      await addQuestion(id, "Another");
      await quizzes.update(as("owner"), id, { title: `${run} renamed` });
      expect(pinged).toEqual([]);

      const listed = await makeQuiz();
      await listQuiz(listed);
      pinged.length = 0;
      await quizzes.update(as("owner"), listed, { isPublic: false });
      expect(pinged).toEqual([listed]);

      const gone = await makeQuiz();
      await listQuiz(gone);
      pinged.length = 0;
      await quizzes.delete(as("owner"), gone);
      expect(pinged).toEqual([gone]);
    });

    it("concurrent publish/unpublish never leaves a public quiz unqueued", async () => {
      const id = await makeQuiz();
      await quizzes.update(as("owner"), id, { isPublic: true });
      for (let i = 0; i < 5; i++) {
        await Promise.all([
          quizzes.update(as("owner"), id, { isPublic: false }),
          quizzes.update(as("owner"), id, { isPublic: true }),
        ]);
        const row = await prisma.quiz.findUniqueOrThrow({
          where: { id },
          select: { isPublic: true, listingStatus: true },
        });
        expect(row.listingStatus === "none").toBe(!row.isPublic);
      }
    });
  });
});
