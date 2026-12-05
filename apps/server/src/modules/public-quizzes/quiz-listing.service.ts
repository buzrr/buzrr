import {
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { ApproveQuiz } from "@buzrr/contract";
import type { Prisma } from "@buzrr/prisma";
import { PrismaService } from "../../prisma/prisma.service";
import { PublicPagesRevalidator } from "./public-pages-revalidator.service";

type Db = Prisma.TransactionClient;

const NOT_FOUND = "Quiz not found";

/**
 * The single owner of `Quiz.listingStatus` — the Explore listing gate
 * (ADR-016). Owner-side transitions take the caller's transaction so they
 * commit with the edit that caused them; admin decisions run their own.
 *
 *   none ──publish──▶ pending ──approve──▶ approved
 *     ▲                 ▲  └──reject──▶ rejected ◀──take down──┘
 *     └──unpublish──────┴── content edit (approved/rejected → pending)
 *
 * Every transition also refreshes `isOfficial` (author is a superadmin).
 * Owner-side transitions return whether the quiz's public pages changed
 * (it was or is `approved`): the caller passes those ids to
 * `PublicPagesRevalidator` once its transaction has committed.
 */
@Injectable()
export class QuizListingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly revalidator: PublicPagesRevalidator,
  ) {}

  /**
   * After commit: refresh the cached public pages of these quizzes. Owner
   * paths call it with the ids their transitions reported (or for a delete,
   * reorder or question delete on a listed quiz).
   */
  publicPagesChanged(...quizIds: string[]): void {
    this.revalidator.quizzesChanged(...quizIds);
  }

  /**
   * The owner flipped `isPublic`. Call only on an actual flip. Republishing
   * a quiz whose content an admin already approved skips the queue.
   */
  async onPublishToggled(
    tx: Db,
    quizId: string,
    isPublic: boolean,
  ): Promise<boolean> {
    const quiz = await tx.quiz.findUnique({
      where: { id: quizId },
      select: {
        listingStatus: true,
        contentVersion: true,
        approvedVersion: true,
        user: { select: { role: true } },
      },
    });
    if (!quiz) return false;
    const isOfficial = quiz.user.role === "superadmin";
    const wasListed = quiz.listingStatus === "approved";

    if (!isPublic) {
      await tx.quiz.update({
        where: { id: quizId },
        data: { listingStatus: "none", isOfficial },
      });
      return wasListed;
    }

    if (quiz.approvedVersion === quiz.contentVersion) {
      await tx.quiz.update({
        where: { id: quizId },
        data: { listingStatus: "approved", listingNote: null, isOfficial },
      });
      return true;
    }
    await tx.quiz.update({
      where: { id: quizId },
      data: {
        listingStatus: "pending",
        listingRequestedAt: new Date(),
        listingNote: null,
        isOfficial,
      },
    });
    return wasListed;
  }

  /**
   * A content edit that needs re-review: a question created or edited, or
   * the title/description changed. Deletes and reorders don't call this.
   * An approved quiz is unlisted until reapproved; editing a rejected one
   * resubmits it.
   */
  async markContentChanged(tx: Db, quizId: string): Promise<boolean> {
    const quiz = await tx.quiz.update({
      where: { id: quizId },
      data: { contentVersion: { increment: 1 } },
      select: { listingStatus: true, user: { select: { role: true } } },
    });
    if (
      quiz.listingStatus === "approved" ||
      quiz.listingStatus === "rejected"
    ) {
      await tx.quiz.update({
        where: { id: quizId },
        data: {
          listingStatus: "pending",
          listingRequestedAt: new Date(),
          isOfficial: quiz.user.role === "superadmin",
        },
      });
    }
    // The pre-edit status: a listed quiz just left Explore.
    return quiz.listingStatus === "approved";
  }

  /**
   * List a quiz in Explore. `version` is the `contentVersion` the admin
   * reviewed: if the owner edited since, nothing changes and it's a 409.
   * Optionally approves the quiz's pending duel questions in the same
   * transaction (pending questions are duel-eligible by construction).
   */
  async approve(
    quizId: string,
    reviewerId: string,
    body: ApproveQuiz,
  ): Promise<{ duelApproved: number }> {
    const result = await this.prisma.db.$transaction(async (tx) => {
      const quiz = await tx.quiz.findUnique({
        where: { id: quizId },
        select: { listingStatus: true, user: { select: { role: true } } },
      });
      if (!quiz) throw new NotFoundException(NOT_FOUND);

      const now = new Date();
      const updated = await tx.quiz.updateMany({
        where: {
          id: quizId,
          listingStatus: { in: ["pending", "rejected"] },
          contentVersion: body.version,
        },
        data: {
          listingStatus: "approved",
          approvedVersion: body.version,
          listingReviewedAt: now,
          listingReviewedById: reviewerId,
          listingNote: null,
          isOfficial: quiz.user.role === "superadmin",
        },
      });
      if (updated.count === 0) {
        throw new ConflictException(
          quiz.listingStatus === "pending" || quiz.listingStatus === "rejected"
            ? "The owner changed this quiz while you were reviewing it. Reload to see the latest version."
            : "This quiz is no longer waiting for review.",
        );
      }
      await tx.quiz.updateMany({
        where: { id: quizId, publishedAt: null },
        data: { publishedAt: now },
      });

      if (!body.approveDuelQuestions) return { duelApproved: 0 };
      // Only rows still pending at the write: a question that changed
      // status meanwhile is left alone, and only what moved is counted.
      const approved = await tx.question.updateManyAndReturn({
        where: { quizId, moderationStatus: "pending" },
        data: { moderationStatus: "approved", reportCount: 0 },
        select: { id: true },
      });
      const ids = approved.map((q) => q.id);
      if (ids.length > 0) {
        await tx.questionReport.deleteMany({
          where: { questionId: { in: ids } },
        });
      }
      return { duelApproved: ids.length };
    });
    this.revalidator.quizzesChanged(quizId);
    return result;
  }

  /**
   * Reject a pending quiz, or take down a listed one, with a note for the
   * owner. Clears `approvedVersion` so republishing can't skip review.
   */
  async reject(quizId: string, reviewerId: string, note: string) {
    const quiz = await this.prisma.db.quiz.findUnique({
      where: { id: quizId },
      select: { user: { select: { role: true } } },
    });
    if (!quiz) throw new NotFoundException(NOT_FOUND);
    const updated = await this.prisma.db.quiz.updateMany({
      where: { id: quizId, listingStatus: { in: ["pending", "approved"] } },
      data: {
        listingStatus: "rejected",
        approvedVersion: null,
        listingNote: note,
        listingReviewedAt: new Date(),
        listingReviewedById: reviewerId,
        isOfficial: quiz.user.role === "superadmin",
      },
    });
    if (updated.count === 0) {
      throw new ConflictException("This quiz is not pending or listed.");
    }
    this.revalidator.quizzesChanged(quizId);
  }
}
