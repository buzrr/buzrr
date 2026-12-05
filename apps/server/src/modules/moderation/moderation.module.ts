import { Module } from "@nestjs/common";
import { CategoriesModule } from "../categories/categories.module";
import { PublicQuizzesModule } from "../public-quizzes/public-quizzes.module";
import { ModerationController } from "./moderation.controller";
import { ModerationService } from "./moderation.service";
import { QuizModerationController } from "./quiz-moderation.controller";
import { QuizReviewService } from "./quiz-review.service";

@Module({
  imports: [CategoriesModule, PublicQuizzesModule],
  controllers: [ModerationController, QuizModerationController],
  providers: [ModerationService, QuizReviewService],
  exports: [ModerationService],
})
export class ModerationModule {}
