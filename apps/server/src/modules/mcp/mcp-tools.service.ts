import {
  ForbiddenException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type {
  CallToolResult,
  ToolAnnotations,
} from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import {
  DEFAULT_TIME_OUT,
  MAX_PUBLIC_QUIZ_PAGE_SIZE,
  MAX_POLL_OPTIONS,
  MAX_PUBLIC_QUIZ_SEARCH,
  MAX_WORDS,
  MCP_TOOLS,
  MIN_POLL_OPTIONS,
  QUESTION_TYPES,
  READ_TIME_OPTIONS,
  questionDefinitionSchema,
  type McpToolName,
  type StateSyncPayload,
} from "@buzrr/contract";
import type { AuthUser } from "../../common/decorators/current-user.decorator";
import { PrismaService } from "../../prisma/prisma.service";
import { EntitlementsService } from "../billing/entitlements.service";
import { GameEngineService } from "../game-engine/game-engine.service";
import { GameSessionsService } from "../game-sessions/game-sessions.service";
import { PublicQuizzesService } from "../public-quizzes/public-quizzes.service";
import { QuestionsService } from "../questions/questions.service";
import { QuizzesService } from "../quizzes/quizzes.service";
import { UsersService } from "../users/users.service";
import type { McpCaller } from "./mcp-auth.service";
import { McpConfig } from "./mcp.config";

const SERVER_INSTRUCTIONS = `Buzrr is a live quiz platform. Through these tools you can manage the signed-in user's quizzes and profile, and host live games for them.

Typical flows:
- Build a quiz: call list_question_types once, then create_quiz with the questions (or generate_quiz_with_ai). Use add_questions to extend it later.
- Host a game: create_game_room, then give the user the host-screen link to open on the screen players watch, and the join link or code for players. When players have joined (get_room_status), start_game, then next_step to move through the questions. end_game closes the room.

Quizzes are private until published. Publishing (update_quiz with isPublic) submits the quiz for review before it appears in Explore. Ask before deleting anything.`;

const QUESTION_TYPE_GUIDE = `Every question has: type, title (the question text, up to 2000 characters), timeOut (seconds to answer, at least 5, default ${DEFAULT_TIME_OUT}), options ([{ title, isCorrect }]) and config (an object; defaults apply when omitted).

- multiple_choice: 2–6 options. Exactly one isCorrect: true, unless config.multiSelect is true (then one or more). Keep options short (1–5 words). Scored.
- true_false: a statement. Give no options and set config.answer to true or false. Scored.
- poll: ${MIN_POLL_OPTIONS}–${MAX_POLL_OPTIONS} options, none correct (isCorrect: false). config.multiSelect (default false) lets players pick several. Not scored; results show live.
- word_cloud: no options. config.maxAnswers (1–${MAX_WORDS}, default ${MAX_WORDS}), config.maxLength (20 or 40), config.multipleSubmissions (default false). Not scored.
- rating: no options. config.scale ("5", "10" or "stars"), config.lowLabel and config.highLabel (labels for the ends). Not scored.
- open_text: no options. config.maxLength (100, 200 or 500), config.allowAnonymous (default true), config.multipleSubmissions (default false). Not scored.

Only multiple_choice and true_false questions score points and count toward the leaderboard.`;

type ToolResult = CallToolResult;

const READ_ONLY: ToolAnnotations = { readOnlyHint: true, openWorldHint: false };
const WRITES: ToolAnnotations = {
  readOnlyHint: false,
  destructiveHint: false,
  openWorldHint: false,
};
const DESTRUCTIVE: ToolAnnotations = {
  readOnlyHint: false,
  destructiveHint: true,
  openWorldHint: false,
};

const id = (what: string) =>
  z.string().min(1).max(64).describe(`The ${what} id`);
const questionList = z
  .array(questionDefinitionSchema)
  .min(1)
  .max(100)
  .describe(
    "Questions, in order. Call list_question_types for how to write each type.",
  );

function json(data: unknown): ToolResult {
  return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
}

function fail(message: string): ToolResult {
  return { isError: true, content: [{ type: "text", text: message }] };
}

/** The message of a Nest HTTP error, the way the REST API would send it. */
function errorMessage(err: HttpException): string {
  const body = err.getResponse();
  if (typeof body === "string") return body;
  const message = (body as { message?: unknown }).message;
  if (Array.isArray(message)) return message.join("; ");
  return typeof message === "string" ? message : err.message;
}

/**
 * Builds one MCP server per request for the calling user (stateless, so any
 * API instance can serve any call). Tools are thin wrappers over the same
 * services the REST controllers use, so ownership checks, plan limits,
 * moderation and review rules apply unchanged; hosting tools send the same
 * intents as the host's socket (`start-game`, `host-next`), and the game
 * engine stays the only thing that moves a game.
 */
@Injectable()
export class McpToolsService {
  private readonly logger = new Logger(McpToolsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: McpConfig,
    private readonly quizzes: QuizzesService,
    private readonly questions: QuestionsService,
    private readonly gameSessions: GameSessionsService,
    private readonly engine: GameEngineService,
    private readonly publicQuizzes: PublicQuizzesService,
    private readonly entitlements: EntitlementsService,
    private readonly users: UsersService,
  ) {}

  build(caller: McpCaller): McpServer {
    const server = new McpServer(
      { name: "buzrr", title: "Buzrr", version: "1.0.0" },
      { instructions: SERVER_INSTRUCTIONS },
    );
    const user: AuthUser = { userId: caller.userId };
    const web = this.config.webUrl();

    // Only the tools this grant allows are listed at all.
    const register = <Shape extends z.ZodRawShape>(
      name: McpToolName,
      annotations: ToolAnnotations,
      inputSchema: Shape,
      run: (args: z.infer<z.ZodObject<Shape>>) => Promise<unknown>,
    ) => {
      const tool = MCP_TOOLS[name];
      if (!caller.scopes.has(tool.scope)) return;
      server.registerTool(
        name,
        {
          title: tool.title,
          description: tool.description,
          inputSchema,
          annotations: { title: tool.title, ...annotations },
        },
        // The SDK has already validated `args` against `inputSchema`.
        (async (args: z.infer<z.ZodObject<Shape>>) => {
          try {
            const result = await run(args);
            return isToolResult(result) ? result : json(result);
          } catch (err) {
            if (err instanceof HttpException) return fail(errorMessage(err));
            this.logger.error(`MCP tool ${name} failed`, err);
            return fail("Something went wrong on Buzrr's side. Try again.");
          }
        }) as never,
      );
    };

    // -- buzrr:read -------------------------------------------------------------

    register("get_profile", READ_ONLY, {}, async () => {
      const [profile, entitlements, stats] = await Promise.all([
        this.prisma.db.user.findUnique({
          where: { id: caller.userId },
          select: {
            name: true,
            email: true,
            image: true,
            role: true,
            eloRating: true,
            duelsPlayed: true,
            createdAt: true,
          },
        }),
        this.entitlements.getEntitlements(caller.userId),
        this.users.stats(caller.userId),
      ]);
      if (!profile) throw new NotFoundException("User not found");
      return {
        ...profile,
        plan: entitlements.plan,
        limits: entitlements.limits,
        usage: entitlements.usage,
        stats,
      };
    });

    register(
      "list_quizzes",
      READ_ONLY,
      {
        cursor: z
          .string()
          .max(64)
          .optional()
          .describe("nextCursor from the previous page"),
        limit: z.number().int().min(1).max(50).default(20),
      },
      async ({ cursor, limit }) => {
        const page = await this.quizzes.findPageForUser(user, {
          cursor,
          limit,
        });
        return {
          quizzes: page.items.map((q) => ({
            id: q.id,
            title: q.title,
            description: q.description,
            isPublic: q.isPublic,
            listingStatus: q.listingStatus,
            questionCount: q._count.questions,
            timesHosted: q._count.gameResults,
            createdAt: q.createdAt,
          })),
          total: page.total,
          nextCursor: page.nextCursor,
        };
      },
    );

    register(
      "get_quiz",
      READ_ONLY,
      { quizId: id("quiz") },
      async ({ quizId }) => {
        const [quiz, { questions }, timesHosted] = await Promise.all([
          this.quizzes.findOneForUser(user, quizId),
          this.questions.findAllForQuiz(user, quizId),
          this.prisma.db.gameResult.count({
            where: { quizId, hostId: caller.userId },
          }),
        ]);
        return {
          id: quiz.id,
          title: quiz.title,
          description: quiz.description,
          isPublic: quiz.isPublic,
          listingStatus: quiz.listingStatus,
          listingNote: quiz.listingNote,
          timesHosted,
          questions: questions.map((q) => ({
            id: q.id,
            order: q.order,
            type: q.type,
            title: q.title,
            timeOut: q.timeOut,
            options: q.options.map((o) => ({
              title: o.title,
              isCorrect: o.isCorrect,
            })),
            config: q.config,
            hasImage: Boolean(q.media),
          })),
        };
      },
    );

    register("list_question_types", READ_ONLY, {}, async () => ({
      content: [
        {
          type: "text",
          text: `${QUESTION_TYPE_GUIDE}\n\nTypes: ${QUESTION_TYPES.join(", ")}`,
        },
      ],
    }));

    register(
      "search_explore",
      READ_ONLY,
      {
        query: z
          .string()
          .trim()
          .max(MAX_PUBLIC_QUIZ_SEARCH)
          .optional()
          .describe("Words to look for in quiz titles"),
        sort: z.enum(["top", "new"]).default("top"),
        cursor: z.string().max(200).optional(),
        limit: z
          .number()
          .int()
          .min(1)
          .max(MAX_PUBLIC_QUIZ_PAGE_SIZE)
          .default(12),
      },
      async ({ query, sort, cursor, limit }) => {
        const page = await this.publicQuizzes.list({
          q: query || undefined,
          sort,
          cursor,
          limit,
        });
        return {
          quizzes: page.items.map((q) => ({
            ...q,
            url: `${web}/explore/${q.id}`,
          })),
          nextCursor: page.nextCursor,
        };
      },
    );

    register(
      "list_game_history",
      READ_ONLY,
      { limit: z.number().int().min(1).max(50).default(20) },
      async ({ limit }) => {
        const results = await this.gameSessions.getHistory(user);
        return {
          games: results.slice(0, limit).map((r) => ({
            resultId: r.id,
            quizTitle: r.quizTitle,
            mode: r.mode,
            players: r.playerCount,
            endedAt: r.endedAt,
          })),
        };
      },
    );

    register(
      "get_game_result",
      READ_ONLY,
      { resultId: id("game result") },
      async ({ resultId }) => {
        const result = await this.gameSessions.getResult(user, resultId);
        return {
          resultId: result.id,
          quizTitle: result.quizTitle,
          mode: result.mode,
          endedAt: result.endedAt,
          standings: result.entries.map((e) => ({
            rank: e.rank,
            name: e.playerName,
            score: e.score,
            correctCount: e.correctCount,
          })),
        };
      },
    );

    // -- buzrr:write ------------------------------------------------------------

    register(
      "create_quiz",
      WRITES,
      {
        title: z.string().trim().min(1).max(200),
        description: z.string().max(1000).optional(),
        questions: questionList.optional(),
      },
      async ({ title, description, questions }) => {
        const created = questions?.length
          ? await this.quizzes.importQuestions(user, {
              title,
              description,
              questions,
            })
          : {
              ...(await this.quizzes.create(user, { title, description })),
              questionCount: 0,
            };
        return { ...created, editUrl: `${web}/admin/quiz/${created.quizId}` };
      },
    );

    register(
      "generate_quiz_with_ai",
      WRITES,
      {
        title: z.string().trim().min(1).max(200),
        topic: z
          .string()
          .trim()
          .min(3)
          .max(1000)
          .describe("What the quiz is about, as you'd describe it to a writer"),
        questionCount: z.number().int().min(1).max(30).default(10),
        secondsPerQuestion: z.number().int().min(5).max(120).default(20),
      },
      async ({ title, topic, questionCount, secondsPerQuestion }) => {
        const { quizId } = await this.quizzes.createWithAi(user, {
          title,
          description: topic,
          questions: questionCount,
          time: secondsPerQuestion,
        });
        return { quizId, editUrl: `${web}/admin/quiz/${quizId}` };
      },
    );

    register(
      "update_quiz",
      WRITES,
      {
        quizId: id("quiz"),
        title: z.string().trim().min(1).max(200).optional(),
        description: z
          .string()
          .max(1000)
          .optional()
          .describe("An empty string clears it"),
        isPublic: z
          .boolean()
          .optional()
          .describe(
            "true submits the quiz for review before it is listed in Explore; false unlists it",
          ),
      },
      async ({ quizId, title, description, isPublic }) => {
        const quiz = await this.quizzes.update(user, quizId, {
          title,
          description,
          isPublic,
        });
        if (!quiz) throw new NotFoundException("Quiz not found");
        return {
          id: quiz.id,
          title: quiz.title,
          description: quiz.description,
          isPublic: quiz.isPublic,
          listingStatus: quiz.listingStatus,
        };
      },
    );

    register(
      "add_questions",
      WRITES,
      { quizId: id("quiz"), questions: questionList },
      ({ quizId, questions }) =>
        this.questions.appendQuestions(user, quizId, questions),
    );

    register(
      "delete_question",
      DESTRUCTIVE,
      { questionId: id("question") },
      async ({ questionId }) => {
        await this.questions.delete(user, questionId);
        return { deleted: true };
      },
    );

    register(
      "delete_quiz",
      DESTRUCTIVE,
      { quizId: id("quiz") },
      async ({ quizId }) => {
        await this.quizzes.delete(user, quizId);
        return { deleted: true };
      },
    );

    register(
      "update_profile",
      { ...WRITES, idempotentHint: true },
      { name: z.string().trim().min(1).max(50).describe("New display name") },
      async ({ name }) => {
        const updated = await this.prisma.db.user.update({
          where: { id: caller.userId },
          data: { name },
          select: { name: true },
        });
        return updated;
      },
    );

    // -- buzrr:host -------------------------------------------------------------

    register(
      "create_game_room",
      WRITES,
      {
        quizId: id("quiz (yours, or one from search_explore)"),
        readTimeSec: z
          .union(READ_TIME_OPTIONS.map((n) => z.literal(n)) as never)
          .optional()
          .describe(
            `Seconds players read each question before answers open: ${READ_TIME_OPTIONS.join(", ")} (0 = together)`,
          ),
        reactions: z
          .boolean()
          .optional()
          .describe("Let players send emoji reactions on result screens"),
      },
      async ({ quizId, readTimeSec, reactions }) => {
        const { id: roomId } = await this.gameSessions.createRoom(user, {
          quizId,
          readTimeSec: readTimeSec as
            | (typeof READ_TIME_OPTIONS)[number]
            | undefined,
          reactions,
        });
        const room = await this.ownedRoom(caller.userId, roomId);
        return {
          roomId,
          joinCode: room.gameCode,
          joinUrl: `${web}/join/${room.gameCode}`,
          hostScreenUrl: `${web}/admin/play/${roomId}`,
          next: "Open hostScreenUrl on the screen players will watch (it must stay open), share joinUrl or the code, then call start_game once players have joined.",
        };
      },
    );

    register(
      "get_room_status",
      READ_ONLY,
      { roomId: id("room") },
      async ({ roomId }) => {
        const room = await this.ownedRoom(caller.userId, roomId);
        const snapshot = await this.engine.getSnapshot(room.gameCode);
        return this.describeRoom(room, roomId, snapshot);
      },
    );

    register(
      "start_game",
      WRITES,
      { roomId: id("room") },
      async ({ roomId }) => {
        const room = await this.ownedRoom(caller.userId, roomId);
        const snapshot = await this.engine.getSnapshot(room.gameCode);
        if (!snapshot) {
          return fail(
            `Open the host screen first (${web}/admin/play/${roomId}): it is what players watch, and the game starts from there.`,
          );
        }
        if (snapshot.phase !== "lobby") {
          return fail(
            `This game has already started (phase: ${snapshot.phase}).`,
          );
        }
        if (snapshot.players.length === 0) {
          return fail(
            `No players have joined yet. Share ${web}/join/${room.gameCode} (code ${room.gameCode}) and try again.`,
          );
        }
        if (!(await this.engine.startGame(room.gameCode))) {
          return fail(
            "Buzrr couldn't start this game. The quiz may have no playable questions, or, if it's someone else's public quiz, it may no longer be listed in Explore.",
          );
        }
        return this.describeRoom(
          room,
          roomId,
          await this.engine.getSnapshot(room.gameCode),
        );
      },
    );

    register(
      "next_step",
      WRITES,
      { roomId: id("room") },
      async ({ roomId }) => {
        const room = await this.ownedRoom(caller.userId, roomId);
        const before = await this.engine.getSnapshot(room.gameCode);
        if (!before || before.phase === "lobby") {
          return fail("The game hasn't started yet. Call start_game first.");
        }
        if (before.phase === "ended") {
          return fail("This game has ended.");
        }
        await this.engine.hostNext(room.gameCode);
        const after = await this.engine.getSnapshot(room.gameCode);
        // Moving on from the final leaderboard ends the game and closes the
        // room, so there's no snapshot left to describe.
        if (!after) {
          return {
            roomId,
            quizTitle: room.quiz.title,
            phase: "ended",
            hint: "The game is over. Call list_game_history for the results.",
          };
        }
        return this.describeRoom(room, roomId, after);
      },
    );

    register(
      "end_game",
      DESTRUCTIVE,
      { roomId: id("room") },
      async ({ roomId }) => {
        await this.gameSessions.endRoom(user, roomId);
        return { ended: true };
      },
    );

    return server;
  }

  private async ownedRoom(userId: string, roomId: string) {
    const room = await this.prisma.db.gameSession.findUnique({
      where: { id: roomId },
      select: {
        gameCode: true,
        creatorId: true,
        quiz: { select: { title: true } },
      },
    });
    if (!room) {
      throw new NotFoundException(
        "Room not found. It may have ended; create a new one.",
      );
    }
    if (room.creatorId !== userId) throw new ForbiddenException("Unauthorized");
    return room;
  }

  private describeRoom(
    room: { gameCode: string; quiz: { title: string } },
    roomId: string,
    snapshot: StateSyncPayload | null,
  ) {
    const web = this.config.webUrl();
    const base = {
      roomId,
      quizTitle: room.quiz.title,
      joinCode: room.gameCode,
      joinUrl: `${web}/join/${room.gameCode}`,
      hostScreenUrl: `${web}/admin/play/${roomId}`,
    };
    if (!snapshot) {
      return {
        ...base,
        phase: "waiting_for_host_screen",
        hint: "Open hostScreenUrl to open the lobby.",
      };
    }
    return {
      ...base,
      phase: snapshot.phase,
      question:
        snapshot.qCount > 0
          ? {
              number: snapshot.qIndex + 1,
              of: snapshot.qCount,
              title: snapshot.question?.title,
              answered: snapshot.answeredCount,
              secondsLeft:
                snapshot.remainingMs !== undefined
                  ? Math.max(0, Math.round(snapshot.remainingMs / 1000))
                  : undefined,
            }
          : undefined,
      players: snapshot.players.map((p) => ({
        name: p.name,
        connected: p.connected,
      })),
      leaderboard: snapshot.leaderboard?.slice(0, 10).map((e) => ({
        rank: e.rank,
        name: e.name,
        score: e.score,
      })),
    };
  }
}

function isToolResult(value: unknown): value is ToolResult {
  return (
    typeof value === "object" &&
    value !== null &&
    "content" in value &&
    Array.isArray((value as { content: unknown }).content)
  );
}
