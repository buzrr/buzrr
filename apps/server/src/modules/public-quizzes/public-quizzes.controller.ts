import {
  Controller,
  Delete,
  Get,
  Param,
  Put,
  Query,
  UseGuards,
} from "@nestjs/common";
import {
  publicQuizListQuerySchema,
  quizQuestionsQuerySchema,
  type PublicQuizListQuery,
  type QuizQuestionsQuery,
} from "@buzrr/contract";
import {
  CurrentAccountUser,
  type AuthUser,
} from "../../common/decorators/current-user.decorator";
import { Public } from "../../common/decorators/public.decorator";
import { RateLimitGuard } from "../../common/guards/rate-limit.guard";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { PublicQuizzesService } from "./public-quizzes.service";

@Controller("public-quizzes")
export class PublicQuizzesController {
  constructor(private readonly publicQuizzes: PublicQuizzesService) {}

  @Public()
  @UseGuards(RateLimitGuard)
  @Get()
  list(
    @Query(new ZodValidationPipe(publicQuizListQuerySchema))
    query: PublicQuizListQuery,
  ) {
    return this.publicQuizzes.list(query);
  }

  /** `?ids=a,b,c` — declared before `:id` so "liked" never matches an id. */
  @Get("liked")
  liked(@CurrentAccountUser() user: AuthUser, @Query("ids") ids?: unknown) {
    // Express may parse `?ids=a&ids=b` / `ids[]=` into an array or object:
    // take strings only, never assume one.
    const raw = typeof ids === "string" ? [ids] : Array.isArray(ids) ? ids : [];
    const list = raw
      .filter((part): part is string => typeof part === "string")
      .join(",")
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean);
    return this.publicQuizzes.likedIds(user.userId, list);
  }

  @Public()
  @UseGuards(RateLimitGuard)
  @Get(":id")
  preview(@Param("id") id: string) {
    return this.publicQuizzes.preview(id);
  }

  @Public()
  @UseGuards(RateLimitGuard)
  @Get(":id/questions")
  questions(
    @Param("id") id: string,
    @Query(new ZodValidationPipe(quizQuestionsQuerySchema))
    query: QuizQuestionsQuery,
  ) {
    return this.publicQuizzes.questions(id, query);
  }

  @UseGuards(RateLimitGuard)
  @Put(":id/like")
  like(@CurrentAccountUser() user: AuthUser, @Param("id") id: string) {
    return this.publicQuizzes.like(user.userId, id);
  }

  @UseGuards(RateLimitGuard)
  @Delete(":id/like")
  unlike(@CurrentAccountUser() user: AuthUser, @Param("id") id: string) {
    return this.publicQuizzes.unlike(user.userId, id);
  }
}
