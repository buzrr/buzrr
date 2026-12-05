-- Public quiz library (ADR-016): Explore listing gate on Quiz, likes,
-- superadmin pinning, and Question.contentUpdatedAt for "edited since review".
-- CreateEnum
CREATE TYPE "QuizListingStatus" AS ENUM ('none', 'pending', 'approved', 'rejected');

-- AlterTable
ALTER TABLE "Quiz" ADD COLUMN     "approvedVersion" INTEGER,
ADD COLUMN     "contentVersion" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "isOfficial" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "likeCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "listingNote" TEXT,
ADD COLUMN     "listingRequestedAt" TIMESTAMP(3),
ADD COLUMN     "listingReviewedAt" TIMESTAMP(3),
ADD COLUMN     "listingReviewedById" TEXT,
ADD COLUMN     "listingStatus" "QuizListingStatus" NOT NULL DEFAULT 'none',
ADD COLUMN     "publishedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Question" ADD COLUMN     "contentUpdatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateTable
CREATE TABLE "QuizLike" (
    "quizId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QuizLike_pkey" PRIMARY KEY ("quizId","userId")
);

-- CreateIndex
CREATE INDEX "QuizLike_userId_createdAt_idx" ON "QuizLike"("userId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "Quiz_listingStatus_isOfficial_likeCount_id_idx" ON "Quiz"("listingStatus", "isOfficial" DESC, "likeCount" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "Quiz_listingStatus_publishedAt_id_idx" ON "Quiz"("listingStatus", "publishedAt" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "Quiz_listingStatus_listingRequestedAt_id_idx" ON "Quiz"("listingStatus", "listingRequestedAt", "id");

-- AddForeignKey
ALTER TABLE "Quiz" ADD CONSTRAINT "Quiz_listingReviewedById_fkey" FOREIGN KEY ("listingReviewedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuizLike" ADD CONSTRAINT "QuizLike_quizId_fkey" FOREIGN KEY ("quizId") REFERENCES "Quiz"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuizLike" ADD CONSTRAINT "QuizLike_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Backfill: quizzes already public enter the review queue; nothing is listed
-- unreviewed. Superadmin-authored quizzes are pinned.
UPDATE "Quiz"
SET "listingStatus" = 'pending', "listingRequestedAt" = "updatedAt"
WHERE "isPublic" = true;

UPDATE "Quiz" q
SET "isOfficial" = true
FROM "users" u
WHERE q."userId" = u."id" AND u."role" = 'superadmin';

UPDATE "Question" SET "contentUpdatedAt" = "createdAt";

-- Keep "Quiz"."isOfficial" (author is a superadmin) in step with role
-- changes. Superadmin is granted/revoked only by hand in SQL (never via the
-- API), so a trigger is the one place that sees every change. Prisma's
-- `@updatedAt` is client-side, so this doesn't touch "Quiz"."updatedAt".
CREATE OR REPLACE FUNCTION "sync_quiz_is_official"() RETURNS trigger AS $$
BEGIN
  UPDATE "Quiz"
  SET "isOfficial" = (NEW."role" = 'superadmin')
  WHERE "userId" = NEW."id"
    AND "isOfficial" IS DISTINCT FROM (NEW."role" = 'superadmin');
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "users_role_sync_quiz_is_official"
AFTER UPDATE OF "role" ON "users"
FOR EACH ROW
WHEN (OLD."role" IS DISTINCT FROM NEW."role")
EXECUTE FUNCTION "sync_quiz_is_official"();
