import { Module } from "@nestjs/common";
import { PublicPagesRevalidator } from "./public-pages-revalidator.service";
import { PublicQuizzesController } from "./public-quizzes.controller";
import { PublicQuizzesService } from "./public-quizzes.service";
import { QuizListingService } from "./quiz-listing.service";

@Module({
  controllers: [PublicQuizzesController],
  providers: [PublicQuizzesService, QuizListingService, PublicPagesRevalidator],
  exports: [PublicQuizzesService, QuizListingService, PublicPagesRevalidator],
})
export class PublicQuizzesModule {}
