import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Query,
  UseGuards,
} from "@nestjs/common";
import {
  approveQuizSchema,
  quizQuestionsQuerySchema,
  quizReviewListQuerySchema,
  rejectQuizSchema,
  type ApproveQuiz,
  type QuizQuestionsQuery,
  type QuizReviewListQuery,
  type RejectQuiz,
} from "@buzrr/contract";
import {
  CurrentAccountUser,
  type AuthUser,
} from "../../common/decorators/current-user.decorator";
import { Roles } from "../../common/decorators/roles.decorator";
import { RolesGuard } from "../../common/guards/roles.guard";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { QuizListingService } from "../public-quizzes/quiz-listing.service";
import { QuizReviewService } from "./quiz-review.service";

/** Review Hub: approve quizzes for the Explore library (ADR-016). */
@Controller("moderation/quizzes")
@UseGuards(RolesGuard)
@Roles("admin", "superadmin")
export class QuizModerationController {
  constructor(
    private readonly review: QuizReviewService,
    private readonly listing: QuizListingService,
  ) {}

  @Get()
  list(
    @Query(new ZodValidationPipe(quizReviewListQuerySchema))
    query: QuizReviewListQuery,
  ) {
    return this.review.list(query);
  }

  @Get(":id")
  detail(@Param("id") id: string) {
    return this.review.detail(id);
  }

  @Get(":id/questions")
  questions(
    @Param("id") id: string,
    @Query(new ZodValidationPipe(quizQuestionsQuerySchema))
    query: QuizQuestionsQuery,
  ) {
    return this.review.questions(id, query);
  }

  @Patch(":id/approve")
  approve(
    @CurrentAccountUser() user: AuthUser,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(approveQuizSchema)) body: ApproveQuiz,
  ) {
    return this.listing.approve(id, user.userId, body);
  }

  @Patch(":id/reject")
  @HttpCode(HttpStatus.NO_CONTENT)
  reject(
    @CurrentAccountUser() user: AuthUser,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(rejectQuizSchema)) body: RejectQuiz,
  ) {
    return this.listing.reject(id, user.userId, body.note);
  }
}
