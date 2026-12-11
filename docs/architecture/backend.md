# Backend (NestJS) — modules, REST surface, conventions

`apps/server` is one NestJS 11 process: Express HTTP under global prefix
`/api` + Socket.IO on the same port. Realtime specifics live in
[realtime.md](realtime.md); auth/guards in [auth.md](auth.md). This file
covers everything else.

## Bootstrap (`src/main.ts`)

Order matters: `NestFactory.create` with `rawBody: true` (Dodo webhook
signatures are over the exact bytes) → shutdown hooks → `TRUST_PROXY` handling → `RedisIoAdapter` →
CORS (`WEB_ORIGIN` via `parseCorsOrigin`, credentials on) → global prefix
`api` (excluding `health`) → global `ValidationPipe({ transform: true,
whitelist: true, forbidNonWhitelisted: false })` → global
`AllExceptionsFilter` (HttpExceptions pass through with status; everything
else becomes a logged 500) → with `STORAGE_DRIVER=local`, static serving of
`/uploads/*` from the upload directory (`nosniff`, immutable caching). Port:
`API_PORT` ?? `PORT` ?? 3001.

## Module map (`src/app.module.ts`)

Global modules: `ConfigModule`, `RedisModule` (3 ioredis clients),
`CommonModule` (guards/services), `PrismaModule`. Feature modules:

| Module           | Controller routes (all under `/api`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Depends on                                                                     |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `health`         | `GET /health` (no prefix) — pings Postgres + Redis with 2s timeouts; 503 if either is down                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Prisma, REDIS                                                                  |
| `players`        | `POST /players` (mint guest + player JWT), `PATCH /players/name`, `GET /players/:id`, `PATCH /players/:id/clear-game` — all `@Public()` + rate-limited                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | own JwtModule                                                                  |
| `game-sessions`  | `POST /game-sessions` (create room), `POST /join`, `GET /player-play/:playerId` (public), `GET /history`, `GET /results/:resultId`, `GET /results/:resultId/report` (Pro), `GET /:roomId/lobby`, `GET /:roomId/report` (Pro, the report saved for a room still on its final leaderboard), `POST /:roomId/end`, `DELETE /:roomId/players/:playerId` (kick), `POST /:roomId/players/:playerId/ban`                                                                                                                                                                                                                                                                                                                                                                                                                                                   | GameEngine, Billing                                                            |
| `quizzes`        | CRUD `/quizzes`, `POST /quizzes/ai` (`TextGenerator`; `ai` rate profile; spends an AI token), `POST /quizzes/import` (batch import from Buzrr-AI; body = contract `importQuizSchema`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | TextGenerator, question types, Billing                                         |
| `questions`      | `POST /questions` (standalone/bulk, no quiz; admin-only; body = contract `createStandaloneQuestionsSchema`), `PATCH /questions/reorder`, `DELETE /questions/:id`, `POST /questions/:id/report`; plus `QuizQuestionsController`: `GET/POST /quizzes/:quizId/questions` (multipart upsert; media via `MediaStorage`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | MediaStorage, question types, Moderation                                       |
| `public-quizzes` | `GET /public-quizzes?sort=top\|new&q&cursor&limit` and `GET /public-quizzes/:id` (card only) and `GET /public-quizzes/:id/questions?cursor&limit` (question titles, cursor-paged by id; never options/answers) — all `@Public()` + rate-limited, approved quizzes only, `GET /public-quizzes/liked?ids=` (≤50), `PUT`/`DELETE /public-quizzes/:id/like` (idempotent set-state). Exports `QuizListingService`, the only writer of `Quiz.listingStatus`                                                                                                                                                                                                                                                                                                                                                                                              | —                                                                              |
| `moderation`     | `GET /moderation/quizzes?status=pending\|approved\|rejected&q&cursor`, `GET /moderation/quizzes/:id` (header + `contentVersion`), `GET /moderation/quizzes/:id/questions?cursor&limit` (paged, answers included, new/edited flags), `PATCH .../:id/approve` (`{ version, approveDuelQuestions }`; 409 on a stale version) · `.../:id/reject` (`{ note }`; also takes down a listed quiz) — `QuizModerationController`. `GET /moderation/questions?status=pending\|approved\|unapproved`, `GET .../counts` (also `quizzesPending`), `PATCH .../approve` · `.../unapprove` · `.../pending` · `.../categories` (bulk, `{ ids }` ≤100; skipped ids reported back), `PATCH .../:id/approve`, `PATCH .../:id/unapprove`, `PATCH .../:id/pending` (back to review), `PATCH .../:id/categories` (retag; no re-moderation) — `@Roles("admin","superadmin")` | Categories, PublicQuizzes                                                      |
| `categories`     | `GET /categories` (any account — the list with question counts), `POST`/`PATCH`/`DELETE /categories[/:id]` (`@Roles("admin","superadmin")`; delete cascades tags + per-category ratings); `CategoriesService.assertExist` validates `categoryIds` on admin writes. **Only admins tag questions** (standalone create + moderation endpoints); quiz question saves and `POST /quizzes/import` ignore `categoryIds`                                                                                                                                                                                                                                                                                                                                                                                                                                   | —                                                                              |
| `admin-users`    | `GET /superadmin/users`, `PATCH /superadmin/users/:id/role` — `@Roles("superadmin")`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | —                                                                              |
| `users`          | `GET /users/me/stats` (aggregates over GameResultEntry; `UsersService`, shared with `mcp`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | prisma                                                                         |
| `billing`        | `GET /billing/me`, `POST /billing/checkout`, `POST /billing/portal`, `POST /billing/sync` (`report` rate profile), `POST /billing/ai-tokens/reserve` + `/release` (called by Buzrr-AI with the caller's JWT), `POST /billing/webhooks/dodo` (`@Public()`, Dodo signature) — see [Billing](#billing--entitlements-srcmodulesbilling)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Dodo SDK                                                                       |
| `duel`           | see [duels.md](duels.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | GameEngine                                                                     |
| `mcp`            | `POST /mcp` — the **MCP server** (Streamable HTTP, stateless: one `McpServer` + transport per request; `GET`/`DELETE` → 405). `@Public()`: it takes OAuth access tokens, not the HS256 bridge JWT (see [auth.md § MCP](auth.md#mcp-server-oauth)). Tools in `mcp-tools.service.ts`, one per `MCP_TOOLS` entry in `@buzrr/contract`, wrapping the services below; `mcp` rate profile keyed by user. Also `GET /.well-known/oauth-protected-resource[/api/mcp]` (no prefix; RFC 9728)                                                                                                                                                                                                                                                                                                                                                                | quizzes, questions, game-sessions, game-engine, public-quizzes, billing, users |
| `realtime`       | (gateway, no HTTP)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | GameEngine, Duel                                                               |
| `game-engine`    | (no HTTP) — pure core in `core/`, shell in `game-engine.service.ts` ([realtime.md](realtime.md))                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Redis store, Prisma                                                            |
| `question-types` | (no HTTP, no Nest module) — pure handler per type + `registry.ts`; used by the engine, `questions`, `quizzes`, the duel pool ([ADR-011](../adr/011-pluggable-question-types.md))                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | `@buzrr/contract`                                                              |

Conventions: controllers are thin; ownership/authz and business rules live in
services; DTO validation via class-validator (`dto/` folders), or — for
bodies defined in `@buzrr/contract` — `@Body(new ZodValidationPipe(schema))`
(`common/pipes/zod-validation.pipe.ts`; the global `ValidationPipe` skips
such plain-typed params). Errors are thrown as Nest `HttpException`s from
services.

## Quiz & question authoring

- `quizzes.service.ts` — plain CRUD with `userId` ownership checks. Every
  quiz-creating path (`create`, `importQuestions`, `createWithAi`) calls
  `EntitlementsService.assertQuizCapacity` inside its insert transaction.
  `update()` runs in a transaction: flipping `isPublic: true` also moves every
  duel-eligible `draft` question to `pending` (submits them for moderation)
  and every other draft to `unapproved`; already-decided ones are untouched.
  An actual `isPublic` flip, and a changed title/description, also go through
  `QuizListingService` (Explore listing, [ADR-016](../adr/016-public-quiz-library.md)).
  `findOneForUser` and the list's play count show only the owner's own
  sessions/results — others may host a listed quiz.
- **Explore listing** (`public-quizzes/quiz-listing.service.ts`): publish →
  `pending` (or straight to `approved` if `approvedVersion === contentVersion`);
  unpublish → `none`; content edit → `contentVersion++` and `approved`/`rejected`
  → `pending` (unlisted until reapproved); admin approve is a conditional update
  on `contentVersion` (409 if the owner edited meanwhile) and can approve the
  quiz's pending duel questions in the same transaction; reject/take-down clears
  `approvedVersion`. Every transition refreshes `isOfficial` from the author's role
  (and a DB trigger does on role changes, see [data.md](data.md)). Owner-side
  transitions return whether a public page changed (the quiz was or is
  `approved`); after commit the caller hands those ids to
  `PublicPagesRevalidator` (via `listing.publicPagesChanged`), which POSTs a
  signed ping (HMAC over `BETTER_AUTH_SECRET`) to the web app's
  `/api/revalidate/public-quizzes`. Approve/reject, question delete/reorder and
  quiz delete on a listed quiz ping too. Target: `WEB_INTERNAL_URL`, else the
  first `WEB_ORIGIN`; best effort (the web caches still expire in ≤ 5 min / 1 h).
- `quizzes.service.ts` `update` reads the quiz under `SELECT … FOR UPDATE` in
  its transaction, so concurrent publish/unpublish PATCHes can't both decide
  the listing transition from the same stale row.
- The host lobby (`GET /game-sessions/:roomId/lobby`) returns the quiz's
  `{ id, title }` only: the host may not own it, so no answers before the
  game. The player context omits the listing review fields.
- `createRoom` accepts the host's own quiz **or any `approved` one**; nothing
  downstream reads the quiz owner (host checks use `creatorId`), and hosting
  someone else's quiz doesn't count toward `maxQuizzes`.
- `questions.service.ts` — the multipart upsert (`upsertFromMultipart`) is the
  single write path for questions from the UI (create and edit). Fields:
  `type` (default `multiple_choice`), optional `config` (JSON), and options
  as either an `options` JSON array of `{ title, isCorrect }` or the original
  legacy `option1..4` + `choose_option` a–d fields (the editor now sends the
  JSON form; types without options send `[]`). Options + config go
  through the type's `validateDefinition` (its `QuestionDefinitionError`
  becomes a 400). Optional file → `MediaStorage.upload`; replacing media
  removes the old object (drivers ignore URLs they didn't issue). Order maintenance: `reorder` is
  insert-at-position with shift-by-one `updateMany`s; `delete` closes the gap.
  **Any edit resets `moderationStatus` (public → `pending`, or `unapproved`
  when the type's `duelEligible` says duels can't play it), zeroes
  `reportCount`, and deletes existing reports** — approval never survives a
  content change. Create/edit also stamps `contentUpdatedAt` and calls
  `QuizListingService.markContentChanged` in the same transaction.
- `POST /quizzes/import` (`importQuestions`): the contract's `importQuizSchema`
  fixes the envelope; each question (no `type` → multiple choice) is checked
  by its type's handler, and a failure names the question (`Question 3: …`).
- `POST /quizzes/ai` (`createWithAi`): prompt → the configured
  `TextGenerator.generateJson` (Gemini `responseSchema`, or OpenAI-compatible
  `response_format: json_schema`) with a JSON Schema derived from the zod
  `aiQuizOutputSchema` (`question`, `correctAnswer`, three `wrongAnswers`);
  the reply is re-validated with the same schema, blank/duplicate-option
  questions are dropped, options shuffled. The prompt asks for short options
  (≈1–5 words, ≤60 chars) so players can read them in time. Timeouts → 503,
  other failures or off-schema output → 502, under-generation → 400,
  no model configured → 400. Whole quiz insert is one transaction. Reserves
  one AI token before generating; any failure refunds it.

## Moderation

`moderation.service.ts` — the gate feeding the duel pool
([duels.md](duels.md#question-pool)):

- States: `draft` (private) → `pending` (public, awaiting review) →
  `approved` | `unapproved`. Only `approved` questions in public quizzes — or
  **standalone** questions (no quiz), which skip `draft` and start `pending`
  — enter the duel pool. The queue labels standalone rows "Standalone ·
  author" (`createdBy`).
- Ownership of a question is `Question.createdById` (falling back to
  `quiz.userId` for rows without one); standalone creation is admin-only
  because plan limits count quizzes, not questions.
- Only **duel-eligible** questions are reviewed: single-answer multiple choice
  and true / false (`isDuelEligible` in the question-type registry). Others
  in a public quiz go straight to `unapproved` (so they never fill the queue),
  `approve` refuses them with a 400, and the duel pool SQL filters on type
  and, for multiple choice, a single correct option as a last guard (true /
  false has no options; its key is `config.answer`).
- The admin list is one tab per status (`?status=`, default `pending`;
  `draft` is never listed), cursor-paginated: pending oldest first,
  unapproved most-reported first (auto-unapproved questions surface there),
  approved newest first. `GET .../counts` feeds the tab badges.
- Bulk approve / unapprove / retag (`transitionDecisions`,
  `bulkSetCategories`) are set-based and never fail the batch on a bad id:
  missing ids and (for approve / pending) non-duel-eligible questions come back in
  `skipped`. Retag modes: `add` (skips a question that would pass 5
  categories), `remove`, `replace`. The single-id endpoints call the same
  code and keep their 404 / 400.
- `reportQuestion` (any account, `report` rate profile): only `approved`
  questions are reportable; one report per user enforced by the DB unique
  constraint (duplicate → idempotent no-op); the 6th **distinct** reporter
  (`reportCount > 5`) auto-unapproves. Approve/unapprove resets count and
  deletes reports.

## Classic room administration (HTTP mirror of socket controls)

`game-sessions.service.ts` — read alongside the socket paths in
[realtime.md](realtime.md#kick--ban-semantics):

- `join`: banned-check first, then a **serializable transaction** so
  concurrent joins can't overshoot the host's plan cap (`maxPlayersFor`: 50 Free / 250 Pro, or a
  higher `hostSizeLimit` override); rejoining the
  same room bypasses the cap.
- `endRoom` / `removePlayerFromRoom` / `banPlayerFromRoom`: host-only; they
  drive the engine (broadcasts included) and then reconcile Postgres. Ban
  order (Redis ban **before** Postgres detach) is deliberate — a join between
  the two would otherwise readmit the player. A detached-but-not-cleaned
  player is still kickable so retries can finish a partial failure.
- `getResult`: hosted results visible to the host; hostless (duel) results
  only to participants.

Answers have **no REST surface** — `submit-answer` over the socket (with an
ack) is the only way in, because scoring needs the server-measured time
between the question opening and the answer landing.

## MCP server (`src/modules/mcp/`)

AI agents (Claude, ChatGPT, Cursor, …) call `POST /api/mcp`. Each request is
authenticated (`McpAuthService`), rate-limited per user, and served by a fresh
`McpServer` built for that caller (`McpToolsService.build`). Only tools whose
scope the token carries are registered, so `tools/list` shows what the grant
allows. Points worth knowing:

- **Tools are thin wrappers over the REST services**, so ownership, plan
  limits, moderation status and Explore re-review apply unchanged. Two new
  service methods exist for it: `QuestionsService.appendQuestions` (batch,
  text-only, same rules as the editor's create) and `UsersService.stats`.
  Tool errors are Nest `HttpException` messages returned as `isError` results,
  not protocol errors.
- **The catalog is in `@buzrr/contract` (`MCP_TOOLS`, `MCP_SCOPES`).** Names,
  titles, descriptions and scopes come from there; the web's
  `/integrations/mcp` page renders the same list. Add a tool there first.
- **Hosting tools send host intents, nothing more.** `start_game` and
  `next_step` call `GameEngineService.startGame` / `hostNext`, exactly what
  the host socket's `start-game` / `host-next` do. They need the live session,
  which exists once the host screen (`/admin/play/[roomId]`) has connected;
  before that `start_game` returns an "open the host screen" error. The lobby
  follows a remote start through the `game-started` broadcast.

## Billing & entitlements (`src/modules/billing/`)

Buzrr Pro — see [ADR-010](../adr/010-billing-and-entitlements.md). It is off
unless `BILLING=ON` (`billing.config.ts`); when off, every account gets Pro
limits and billing routes return 503.

- **`plans.ts`** — the only table of limits:
  - Free: 50 players, 10 quizzes, 3 lifetime AI generations.
  - Pro: 250 players, unlimited quizzes, 10 AI generations per rolling week,
    question images, session reports.
- **`entitlements.service.ts`** — the single authority, exported to the
  quizzes, questions and game-sessions modules:
  - `resolvePlan` reads `subscriptions` (and the user's role) on every
    call, never the JWT. A `superadmin` is always Pro. Otherwise Pro
    means `active` with `currentPeriodEnd` no more than `RENEWAL_GRACE_MS`
    (48h, `plans.ts`) in the past, or `cancelled` (at period end or
    immediately) while `currentPeriodEnd` is still in the future.
  - `assertQuizCapacity(tx, userId)` locks the user row
    (`SELECT … FOR UPDATE`), then counts. Call it inside the transaction that
    creates the quiz.
  - `maxPlayersFor(userId, tx)` returns `max(plan cap, hostSizeLimit)`.
  - `reserveAiToken` / `releaseAiToken`: each spend is one conditional
    `UPDATE`. A refund needs the reservation's release token, is idempotent,
    and never lands in a newer Pro window.
  - `assertPro(userId, feature)` refuses a Pro-only feature on Free:
    `image_upload` (a new question image in `QuestionsService`; keeping an
    existing one stays free) and `session_report` (the report endpoints).
  - Refusals are `403 { code: "PLAN_LIMIT", limit: "quizzes" | "ai_tokens" |
"image_upload" | "session_report", max?, resetsAt? }`; the web client's
    upgrade prompt keys on that body.
- **`billing.service.ts`**:
  - Hosted checkout. `metadata.userId` is set server-side; a live subscription
    returns 409 `ALREADY_SUBSCRIBED`.
  - Customer portal.
  - `syncForUser` — the success-page fallback that pulls this account's
    subscriptions straight from Dodo.
- **`pricing.service.ts`** — `GET /billing/pricing` (`@Public()`) quotes Pro
  through Dodo's **checkout preview** for the region's billing country (`IN`,
  or `US` for everyone else), so the localized price, any product-level
  discount and the promotion named by `DODO_PROMO_DISCOUNT_CODE` come out
  exactly as checkout will charge them (cached 5 min; `FALLBACK_PRO_PRICE` if
  Dodo is unreachable). `POST /billing/discounts/validate` (`report` rate
  profile) checks a customer-typed code the same way; checkout sends that code
  or the promotion as `discount_codes`, retrying at full price if Dodo refuses
  the promotion for that customer.
- **Webhooks.** `apps/web`'s `/api/webhooks/dodo` verifies the event and
  forwards the raw body to `billing-webhook.controller.ts` (`@Public()`, reads
  `req.rawBody`). `BillingWebhookService.handle` then:
  1. Re-verifies the signature (401 on failure).
  2. Ignores event types it doesn't handle.
  3. In one transaction: inserts the `billing_events` claim (a duplicate is a
     no-op), takes the advisory lock, calls `subscriptions.retrieve`, runs
     `SubscriptionSyncService.apply`, and upserts `payments`.

  If Dodo is unreachable it returns 503, so Dodo redelivers. Refunds and lost
  disputes are only logged for review; access follows the subscription status.

- **`billing-reconcile.service.ts`** — the safety net for missed webhooks.
  With `BILLING=ON`, each instance runs a pass ~60s after boot and then every
  12h. A pass runs only if it claims `billing:reconcile:lock` (`SET NX PX 11h`).
  It re-syncs (`SubscriptionSyncService.resync`: lock → fetch → apply), one at
  a time and at most 200 per pass:
  - `active` rows whose `currentPeriodEnd` has passed;
  - `on_hold` / `past_due` rows not synced for 12h.

  Dodo's state confirms the payment: a failed renewal leaves `active`, a paid
  one moves `next_billing_date`. A row Dodo still calls `active` past the 48h
  grace is already Free via `isProSubscription`; the job logs a warning.

- **Tests:** `__tests__/` (vitest, real Postgres), run with
  `yarn workspace server test`.

## Cross-cutting services (`src/common/`)

- `MediaStorage` (`storage/`) — where question images go: `cloudinary`, `s3`
  (any S3-compatible store; built-in SigV4 signer) or `local` (API disk,
  served at `/uploads`), or `none`. Chosen by `STORAGE_DRIVER`; unset =
  Cloudinary if `CLOUDINARY_CLOUD_NAME` is set, else `none` — never a silent
  fall back to disk. `none` rejects uploads with 503 "Media upload is currently unavailable"; it is
  also bound when `CLOUDINARY_*` or `S3_BUCKET`/`S3_ACCESS_KEY_ID`/
  `S3_SECRET_ACCESS_KEY` are incomplete. `s3`/`local` accept only
  magic-byte-sniffed PNG/JPEG/GIF/WebP/AVIF (no SVG — they serve bytes as-is).
  Only an unknown `STORAGE_DRIVER` fails at boot.
- `TextGenerator` (`llm/`) — prompt in, text out: `GeminiGenerator` or
  `OpenAICompatibleGenerator` (plain `fetch` to `/chat/completions`). Chosen
  by `LLM_PROVIDER` / `LLM_BASE_URL`; `configured` is false with nothing set,
  and AI generation then answers 400 instead of failing at boot.
- `RateLimitService`/Guard — see [auth.md](auth.md#rate-limiting-adjacent-concern).
- Utils: `compute-score.ts` (1000→100 decay), `elo.ts`, `duel-bot.ts`,
  `parse-cors-origin.ts`.

## Adding an endpoint (the house pattern)

1. Body validation: a schema in `@buzrr/contract` + `ZodValidationPipe` when
   the web client also needs the shape, otherwise a class-validator DTO in the
   module's `dto/`.
2. Controller method — pick identity decorator (`@CurrentAccountUser()` /
   `@CurrentPlayerUser()`), add `@Public()`/`@Roles()`/`@UseGuards(RateLimitGuard)`
   as needed.
3. Service does ownership checks + Prisma work; throw Nest HttpExceptions.
4. Mirror it in the web client: `apps/web/src/lib/modules/<domain>/api.ts` +
   `hooks.ts`, key in `query-keys.ts` ([frontend.md](frontend.md)). Only the
   bodies defined in `@buzrr/contract` are shared; other response types there
   are **hand-written mirrors** — when you change one of those, update the
   mirror or nothing fails until runtime.
