import { Module } from "@nestjs/common";
import { BillingModule } from "../billing/billing.module";
import { GameEngineModule } from "../game-engine/game-engine.module";
import { GameSessionsModule } from "../game-sessions/game-sessions.module";
import { PublicQuizzesModule } from "../public-quizzes/public-quizzes.module";
import { QuestionsModule } from "../questions/questions.module";
import { QuizzesModule } from "../quizzes/quizzes.module";
import { UsersModule } from "../users/users.module";
import { McpAuthService } from "./mcp-auth.service";
import { McpToolsService } from "./mcp-tools.service";
import { McpConfig } from "./mcp.config";
import { McpController } from "./mcp.controller";
import { OAuthMetadataController } from "./oauth-metadata.controller";

/** The Buzrr MCP server (`/api/mcp`) and its OAuth resource metadata. */
@Module({
  imports: [
    BillingModule,
    GameEngineModule,
    GameSessionsModule,
    PublicQuizzesModule,
    QuestionsModule,
    QuizzesModule,
    UsersModule,
  ],
  controllers: [McpController, OAuthMetadataController],
  providers: [McpConfig, McpAuthService, McpToolsService],
})
export class McpModule {}
