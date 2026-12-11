# Architectural invariants

Rules an agent must understand **before** modifying Buzrr. Each is labeled:

- **[explicit]** — stated in code comments/docs and enforced by implementation
- **[implied]** — consistently implemented, though never stated in one place
- **[inference]** — our reading of intent; verify before relying on it

Violating one of these is an architectural change: do it deliberately, update
the docs, and write an ADR.

## Authority & source of truth

1. **[explicit] The server owns the game loop.** Timing, phase transitions,
   question advancement and scoring are decided only by the engine — the pure
   core in `game-engine/core/` (`step`, `judgeAnswer`), executed by
   `GameEngineService` (comments at the top of both). The gateway relays
   intent; clients render pushed state. The host's only pacing intent is
   `host-next` — the server derives what "next" means from the current phase,
   so no client ever supplies a question index. Client countdowns are
   display-only (`useServerCountdown.ts`).
2. **[explicit] Answer timing is server-measured.** `submitAnswer` computes
   `timeTakenMs` from `meta.qStartAt` and the server receive time alone (see
   [realtime.md § Answer path](realtime.md#answer-path-anti-cheat-properties)).
   Never trust a client clock for scoring, never accept a client-supplied
   elapsed time, and never credit a per-client latency correction: a client
   sets its own ack speed, so an RTT it can inflate buys it both time and
   score. Wire time is covered by `ANSWER_GRACE_MS`, the same flat allowance
   for everyone.
3. **[explicit] Live state in Redis; Postgres = lobby record + final result.**
   (`game-store.service.ts` header comment; migration
   `20260712000003_drop_unused_tables`.) Do not add per-answer or mid-game
   writes to Postgres.
4. **[explicit] `GameResult`+entries are immutable** (schema comment). Entries
   snapshot names/pics because `Player` rows are ephemeral. Append-only.
5. **[implied] All live-game Redis access goes through `GameStoreService`.**
   Matchmaking/invites own their separate keyspaces (`mm:duel:*`,
   `duel:invite:*`); nothing else touches `game:{code}:*` directly.

## Correctness under concurrency & multiple instances

6. **[explicit] Everything must be safe with N server instances.** Broadcasts
   go through the Redis socket.io adapter; per-game transitions require the
   `game:{code}:owner` lock (`ensureOwner`); matchmaking pairs under
   `mm:duel:lock`; invite transitions are Lua-atomic. New timers, broadcasts
   or queue consumers must follow one of these patterns.
7. **[explicit] Game end is single-claimant.** `claimEnded` atomically flips
   phase→`ended`; only the winner persists and cleans up. Any new
   end-of-game side effect belongs inside/behind that claim.
8. **[explicit] First answer wins.** `HSETNX` per (game, question, player),
   with the score added in the same script (`RECORD_ANSWER_SCRIPT`) —
   duplicates must never re-score.
9. **[explicit] Ban beats connect.** The ban set is written before the kick;
   roster registration is atomic with the ban check
   (`REGISTER_PLAYER_SCRIPT`); the HTTP ban writes Redis **before** detaching
   the Postgres membership (`banPlayerFromRoom` comment). Preserve these
   orderings when touching kick/ban/join.
10. **[explicit] Recovery is a first-class path.** Deadlines live in
    `games:deadlines`; boot runs `recoverTimers()`; the sweeper re-fires lost
    deadlines; bot answers are re-armed from meta. Anything time-driven you
    add must either live in that schedule or be explicitly documented as
    lost-on-restart (like disconnect grace timers).
11. **[explicit] Idempotency is the default.** HSETNX meta init, deleteMany
    cleanups, duplicate-report no-op, invite create/claim scripts. Assume any
    handler can run twice.

## Auth boundaries

12. **[explicit] One shared secret, two token types.** Web signs account JWTs
    and the server signs player JWTs with the same `BETTER_AUTH_SECRET`; only
    the `typ: "player"` claim separates them. Every verifier must respect
    `typ` (`jwt.strategy.ts`, `realtime.service.ts`,
    `current-user.decorator.ts`). Never accept a player token where an
    account is required (or vice versa).
13. **[explicit] Roles come from the DB at request time, never from the JWT**
    (`roles.guard.ts` comment — 7-day tokens vs immediate demotion). Web
    layouts re-fetch the role per request too.
14. **[explicit] Superadmin is not grantable via the API**
    (`UpdateUserRoleDto` restricts to `admin|user`; service refuses to touch
    superadmins or yourself).
15. **[implied] Better Auth's tables belong to the web app.** The server only
    reads `Session` for socket cookie fallback and `oauth_consents` for MCP
    requests; all writes go through Better Auth in `apps/web` (or, for
    revoking an app, the web's Connected-apps routes).
16. **[explicit] Duel invite codes are bearer tokens** — 13 chars ≈ 64 bits
    for that reason; game codes may stay short only because the socket gate
    also requires roster membership (`duel-code.ts` comments). Don't shorten
    invite codes or add invite-code-only privileges elsewhere.
17. **[implied] Web-side gates are UX; API guards are the enforcement.** Any
    new privileged behavior needs the server-side guard, not just a layout
    redirect.

## Game-domain rules

18. **[explicit] Correct answers are never sent to clients before reveal** —
    questions leave the server only through their type handler's `toPublic`
    (`toPublicQuestion` in `question-types/registry.ts`); snapshots include
    reveal data only in the `reveal` phase, and a question-phase snapshot
    masks the player's own verdict (`you.isCorrect`/`score`) too, and its
    `totalScore`/`rank` are the standings as of the last reveal, computed
    with every player's open-question points taken out (`buildSnapshot`).
19. **[explicit] Friend-invite duels are unrated** (`rated: false`) so
    ratings can't be farmed; matchmade (including bot) duels are rated. The
    check is `rated !== false` for pre-field compatibility
    (`persistResult` comment).
20. **[explicit] The duel pool only serves `approved` questions that are in
    an `isPublic` quiz or standalone (no quiz)** (`duel-questions.service.ts`),
    and **any edit re-enters moderation** (`questions.service.ts` comment).
    Admin category retagging is the one change that doesn't (ADR-015). Don't
    create bypasses.
21. **[explicit] Bots must be indistinguishable and validated.** Bot answers
    go through the normal `submitAnswer` path; `duel:matched` payloads are
    shape-identical to human matches; `bot_` id prefix keeps them out of User
    lookups. Bots join `connected: true` because they hold no socket —
    required by the early close (`onAnswerRecorded` in `core/machine.ts`).
22. **[explicit] Kicked/banned guests keep their Player identity** — only room
    membership is dropped (service comments; `usePlayerSocket` mirrors this).
    Don't delete Player rows on kick.
23. **[explicit] Room size is capped by the host's plan** —
    `EntitlementsService.maxPlayersFor` = max(plan cap, `hostSizeLimit`
    override) — under a serializable transaction; rejoins bypass the cap and
    a mid-game downgrade never evicts anyone.
24. **[implied] The 6h Redis TTL bounds a game's life** and acts as GC for
    abandoned rooms; every store write renews it; the ban set rides the
    meta's renewal. Don't remove renewals or extend TTLs casually.

## Contracts & compatibility

25. **[explicit] The socket contract is defined once** — in
    `@buzrr/contract` (`packages/contract`), imported by both apps
    ([ADR-013](../adr/013-shared-contract-package.md)). Don't re-declare
    payload types in either app; the hand-kept web mirror was deleted.
26. **[explicit] The socket contract has exactly one version.** The v1 events
    and host-intent aliases, and the legacy `POST /:id/answers` route, were
    removed once nothing consumed them (ADR-002). Both apps ship together,
    so don't reintroduce compat shims or a second event spelling for an old
    client — migrate both sides in the same change instead.
27. **[explicit] Background workers are lazy to protect the Upstash command
    budget** (engine sweeper comment quantifies it; matchmaking mirrors it).
    Don't add unconditional polling loops against Redis.
28. **[implied] The web app talks to the domain only through the Nest API**
    (React Query modules). Direct Prisma from web is limited to the three
    `server-only` auth/role/stats modules — don't widen that exception.
    (`lib/auth.ts`'s `deleteUser.beforeDelete` only _reads_ `subscriptions`;
    `/api/webhooks/dodo` only verifies and forwards — billing writes stay in
    Nest.)
29. **[explicit] DB changes ship as schema + committed migration**
    (CONTRIBUTING.md); local dev may `db push`, production runs
    `migrate deploy`.

## Service boundaries (Buzrr-AI)

30. **[explicit] Alembic owns `ai`; Prisma owns `public`. Neither crosses.**
    `apps/ai/alembic/env.py` enforces its half with `include_object`; Prisma
    reports `schema "public"` on every push/migrate. There are deliberately no
    foreign keys from `ai.*` into `public.users` — `user_id` is a plain text
    column holding the JWT `sub`. Adding one would couple the two migration
    tools and break both. Consequence to remember: deleting a user does **not**
    cascade into the `ai` schema. (ADR-009, [ai.md](ai.md))
31. **[explicit] The AI service never writes to `public`.** Generated questions
    become a real quiz only through `POST /api/quizzes/import` on the Nest
    server, so ownership checks, question `order` and the `moderationStatus`
    default stay in one place (ADR-007). Don't let `apps/ai` reach into quizzes. AI token spend likewise goes through
    Nest (`POST /api/billing/ai-tokens/*`), never a direct write.
32. **[explicit] Buzrr-AI is a third JWT _verifier_, not a third identity.**
    Same `BETTER_AUTH_SECRET`, same claims, and `typ: "player"` is rejected
    (see #12). Never mint a token there, and never add a separate credential.
33. **[implied] `ai:` is the AI service's Redis prefix.** Job queue and rate
    limits live under it; nothing there may touch `game:*`, `games:deadlines`,
    `mm:duel:*` or `duel:invite:*`, and nothing in the engine may touch `ai:*`.
34. **[explicit] Source documents are processing inputs, not assets.** They
    live on ephemeral disk, are deleted on successful ingestion, are kept on
    failure only so retry can re-parse them, and are reaped by an hourly sweep.
    They must never be uploaded to Cloudinary or given a public URL.
35. **[explicit] Every `ai` query is tenant-scoped.** Repository functions take
    `user_id`; missing and not-yours both return 404 (`"Unauthorized or ..."`),
    matching the Nest services so ownership never leaks via a 403/404 split.

## Billing & entitlements (Buzrr Pro)

36. **[explicit] Plans come from the DB at request time, never from the JWT.**
    `EntitlementsService.resolvePlan` reads `subscriptions` on every check
    (same reasoning as #13). Web plan gates and upgrade prompts are UX; every
    limit is enforced in Nest (#17).
37. **[explicit] Only Dodo-verified state writes `subscriptions`.**
    - Writes go through `SubscriptionSyncService.apply` with a Dodo-fetched
      subscription, under the per-subscription advisory lock. Webhook payloads
      are never applied directly, because delivery is unordered.
    - The `billing_events` idempotency claim commits in the same transaction as
      its effects.
    - Users are matched by server-set `metadata.userId`, an existing row, or
      `dodo_customer_id` — never by email, never from the checkout `return_url`.
38. **[explicit] AI tokens are spent only through `reserveAiToken`** — a single
    conditional `UPDATE`, so concurrent requests can't overspend. Refunds need
    the reservation's release token, flip its status at most once, and never
    credit a newer Pro window.
39. **[explicit] `BILLING` off means Pro limits for everyone.** Self-hosted
    instances must keep working without a payment provider; don't make any
    feature depend on a subscription existing.

## Engine core & question types

40. **[explicit] The engine core is pure.** Nothing under
    `game-engine/core/` performs I/O, reads a clock or calls `Math.random`
    directly: time arrives as `now`, randomness as `StepContext.random`, and
    every side effect is returned as an `Effect` for the shell to run. Keep
    atomic operations (first-write answers, Lua claims) in the shell — the
    core decides, the shell commits. ([ADR-012](../adr/012-pure-engine-core-and-pacing.md))
41. **[explicit] Effects run in the order returned.** The realtime
    orderings (the answer window durable before `question-start`, personal
    results before the reveal) are encoded as effect order and asserted in `machine.spec.ts`.
    Reordering effects reorders Redis writes and broadcasts.
42. **[explicit] The engine never branches on question type.** Everything
    type-specific goes through the registry (`question-types/registry.ts`)
    on the server and `components/QuestionTypes` on the web; handlers are
    pure. Both registries are mapped types over the contract's
    `QuestionType`, so a type can't ship half-wired.
    ([ADR-011](../adr/011-pluggable-question-types.md))
43. **[explicit] Stored question content is validated by its type on every
    write** (editor upsert, import) and re-checked on load; rows that fail
    (or whose type this build doesn't know) are skipped from a game, never
    crash it.

## Self-hosting

44. **[explicit] Nothing may require a SaaS account.** Storage, models and
    sign-in each have an offline option (local disk, an OpenAI-compatible
    server, email + password), and `docker compose up` with no `.env` must
    keep working (CI `self-host` job). A new external dependency needs an
    interface with a self-hostable implementation, like `MediaStorage` and
    `TextGenerator`. ([ADR-014](../adr/014-self-hosting-without-saas.md))
45. **[explicit] Stores that serve bytes as-is accept only sniffed raster
    images.** The `local` and `s3` drivers check magic bytes and refuse
    everything else (SVG/HTML could carry script on an origin we control);
    never trust the client's Content-Type or filename.

## Public quiz library

46. **[explicit] Only `approved` quizzes are public, and only
    `QuizListingService` changes `listingStatus`.** Explore, previews, likes
    and hosting someone else's quiz all check `listingStatus = 'approved'`;
    any content edit except a delete/reorder must call `markContentChanged`
    in the same transaction, and admin approval must stay conditional on the
    reviewed `contentVersion`. ([ADR-016](../adr/016-public-quiz-library.md))
47. **[explicit] Hosting is not owner-only; reading a quiz's history is.**
    `createRoom` accepts any approved quiz, so per-quiz sessions/results
    shown to an owner must be filtered by `creatorId`/`hostId`, and nothing a
    host receives before the game may include the quiz's answers.

## MCP server

48. **[explicit] MCP access is OAuth, never the bridge token, and is
    re-checked per request.** `/api/mcp` accepts only Better Auth OAuth
    access tokens (`typ: at+jwt`, `aud` = the MCP resource URL), and each
    request also requires a live `oauth_consents` row for (`sub`, `azp`), so
    a disconnect applies immediately. Don't accept the HS256 bridge JWT
    there, or MCP tokens anywhere else. ([ADR-017](../adr/017-mcp-server-over-oauth.md))
49. **[explicit] MCP tools are wrappers, not a second API.** Each tool calls
    the same service a REST controller or socket intent uses, with the same
    `AuthUser`, so ownership, plan limits, moderation and review rules can't
    diverge. Hosting tools only send host intents to `GameEngineService`
    (invariant #1). The tool and scope catalog lives in `@buzrr/contract`
    (`MCP_TOOLS`, `MCP_SCOPES`), which the server registers from and the docs
    page renders.
