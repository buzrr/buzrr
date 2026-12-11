import { Module } from "@nestjs/common";
import { BillingModule } from "../billing/billing.module";
import { PublicQuizzesModule } from "../public-quizzes/public-quizzes.module";
import { QuizzesController } from "./quizzes.controller";
import { QuizzesService } from "./quizzes.service";

@Module({
  imports: [BillingModule, PublicQuizzesModule],
  controllers: [QuizzesController],
  providers: [QuizzesService],
  exports: [QuizzesService],
})
export class QuizzesModule {}
