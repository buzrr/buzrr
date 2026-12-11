import { Module } from "@nestjs/common";
import { BillingModule } from "../billing/billing.module";
import { CategoriesModule } from "../categories/categories.module";
import { ModerationModule } from "../moderation/moderation.module";
import { PublicQuizzesModule } from "../public-quizzes/public-quizzes.module";
import { QuestionsController } from "./questions.controller";
import { QuestionsService } from "./questions.service";
import { QuizQuestionsController } from "./quiz-questions.controller";

@Module({
  imports: [
    ModerationModule,
    CategoriesModule,
    BillingModule,
    PublicQuizzesModule,
  ],
  controllers: [QuestionsController, QuizQuestionsController],
  providers: [QuestionsService],
  exports: [QuestionsService],
})
export class QuestionsModule {}
