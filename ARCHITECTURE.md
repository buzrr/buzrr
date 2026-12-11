# Buzrr architecture

How Buzrr is put together and why the interesting parts are the way they are.
Start here if you're about to change gameplay, timing, or where state lives.

**The code is the source of truth.** If this file disagrees with the
implementation, the implementation wins — fix the file.

- [Monorepo shape](#monorepo-shape)
- [The server owns the game loop](#the-server-owns-the-game-loop)
- [Who owns the clock](#who-owns-the-clock)
- [Where state lives](#where-state-lives)
- [Going deeper](#going-deeper)

## Monorepo shape

Buzrr is a [Turborepo](https://turbo.build/repo) monorepo with two apps (plus an optional AI service), a shared Prisma package and a shared contract package.

```mermaid
flowchart LR
    B([Browser]) -- HTTP/SSR --> W["apps/web<br/>Next.js + Better Auth"]
    B -- WebSocket / REST --> S["apps/server<br/>NestJS + Socket.IO"]
    W --> PG[("PostgreSQL")]
    S --> PG
    S -- live game state --> R[("Redis")]
    W -. shared schema .-> P["@buzrr/prisma"]
    S -. shared schema .-> P
    W -. shared contract .-> C["@buzrr/contract"]
    S -. shared contract .-> C
```

| Package                                          | Description                                                                                     |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| [`apps/web`](apps/web)                           | Next.js 16 app (React 19, MUI, Redux Toolkit, TanStack Query). Hosts the Better Auth endpoints. |
| [`apps/server`](apps/server)                     | NestJS 11 API + Socket.IO gateway. Owns the realtime game loop.                                 |
| [`apps/ai`](apps/ai)                             | Python 3.12 + FastAPI + arq. Knowledge Spaces, document RAG, question generation. Optional.     |
| [`@buzrr/prisma`](packages/prisma)               | Prisma schema, migrations and the shared generated client.                                      |
| [`@buzrr/contract`](packages/contract)           | Zod schemas for the socket contract and question shapes — the one definition both apps import.  |
| `@repo/eslint-config`, `@repo/typescript-config` | Shared lint/tsconfig presets.                                                                   |

**Tech stack:** TypeScript · Next.js · NestJS · Socket.IO · Prisma · PostgreSQL · Redis · Better Auth · zod · Turborepo · Yarn 4 · Docker · Python · FastAPI · pgvector. Pluggable providers: Gemini or any OpenAI-compatible model (Ollama, vLLM, …); Cloudinary, S3-compatible or local-disk storage.

The web app owns authentication and almost nothing else: every domain read and
write goes through the Nest server, which is the only process that touches
gameplay state.

AI agents get the same rules through the **MCP server** at `/api/mcp` on the
Nest server. Users connect an agent by signing in with OAuth, which the web
app's Better Auth provides ([ADR-017](docs/adr/017-mcp-server-over-oauth.md)).

## The server owns the game loop

Clients never decide anything about a game. They send **intent** — `start-game`,
`host-next`, `submit-answer` — and render the state the server pushes back. Every
phase transition, every deadline and every point scored is computed in
[`apps/server/src/modules/game-engine/`](apps/server/src/modules/game-engine).

```mermaid
stateDiagram-v2
    [*] --> lobby
    lobby --> starting: start-game
    starting --> question: 3.2s countdown
    question --> reveal: deadline hit / everyone answered
    reveal --> question: next question
    reveal --> final: last question
    final --> ended: end-game-session
    ended --> [*]
```

Both game modes run this same machine. Classic rooms are **host-paced**
(`reveal` waits for the host to advance) and are backed by a `GameSession` lobby
row; duels are **hostless**, exist only in Redis, and auto-advance after a 4s
reveal. "How the game moves forward" is a **pacing strategy** the machine
consults, so a third mode (self-paced, planned) is a new strategy rather than
branches through the engine.

The machine is a **pure function** — `step(state, event, now) → (newState,
effects)` in `game-engine/core/` — with no Redis, sockets or timers in it.
`GameEngineService` is the thin shell that loads state, runs the returned
effects in order, and owns the atomic bits (first-write answers, the
single end-of-game claim). The rules of the game are therefore plain unit
tests.

The engine also doesn't know what a question _is_. Each **question type** is a
pure handler (check the config, check and score an answer, strip the answer
key before sending, summarise the reveal) plus a web renderer; the engine only
calls the handler. Multiple choice is the one type today.

Because the server measures time, answers can't be spoofed by a fast client:
score comes from the server's own clock (for multiple choice, 1000 points at
_t=0_ decaying to 100 at the time limit), nothing that gives the answer away is
sent until the question closes, and answers are first-write-wins per player per
question.

The socket contract has exactly one version — the server emits and accepts
precisely what the current client speaks — and exactly one definition, the
zod schemas in `@buzrr/contract` that both apps compile against.
Compatibility aliases for older clients are deliberately not kept; both apps
deploy from this repo, so a contract change migrates both sides at once.

## Who owns the clock

This is the part that constrains everything else. A game's timer must fire
exactly once even though **N server instances** are running, any of which may
crash mid-question.

- **Deadlines live in Redis**, not in a process. Every pending transition is a
  member of one sorted set (`games:deadlines`, score = fire-at epoch ms), so a
  game's schedule survives the process that created it.
- **A per-game owner lock decides who fires it.** Before acting on a deadline an
  instance must hold `game:{code}:owner` (`SET NX PX 20s`, renewed by a Lua
  compare-and-extend). Losers return silently — so a timer that fires on three
  instances still advances the game once.
- **In-process timers are a fast path, not the source of truth.** `setTimeout`
  gives millisecond precision; a **15s sweeper** re-fires any deadline that came
  due without being handled — the backstop for a crashed instance or a lost
  timer. The sweeper starts lazily and stops once no deadlines remain (an
  unconditional poll would cost ~350K Upstash commands/month at zero users).
- **Restarts recover.** On boot the engine reads the deadline set, fires what is
  overdue, re-arms what isn't, and re-schedules any bot answer that was already
  committed before the restart.
- **Host-paced phases park their deadline** at the TTL horizon rather than
  dropping it, which keeps the room visible to the sweeper that ends games whose
  host has been gone for 5 minutes.

The server sends time left as a duration (`remainingMs`), which clients turn
into a countdown on their own clock; the countdown never drives a transition.
The answer window is durable in Redis before `question-start` is broadcast, so
an answer sent the moment the question appears cannot outrun it; a flat 300ms
grace past the deadline lets in-time answers arrive, scored as if they landed
on the deadline. No client-measured latency feeds scoring. A reconnecting client emits `request-sync` and gets a
full `state-sync` snapshot (phase, question, time left, roster, its own answer)
instead of replaying missed events.

## Where state lives

|              | Redis                                                                                          | PostgreSQL                                                                |
| ------------ | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| **Holds**    | Everything live: phase, questions, per-question answers, scores, roster, owner lock, deadlines | The lobby record (`GameSession`) and the immutable `GameResult` + entries |
| **Lifetime** | Deleted when the game ends                                                                     | Permanent (the room row is torn down; the result is kept)                 |

Nothing per-answer or mid-game is ever written to Postgres — a finished game is
persisted once, in a transaction that also applies the duel ELO update. Redis is
therefore a hard dependency: the server does not boot without it.

Socket.IO runs the **Redis adapter**, so broadcasts reach players on any
instance, and each player also joins a private `player:{id}` room used for
personal results.

## Going deeper

This file is the orientation layer. The full reference lives in
[`docs/architecture/`](docs/architecture/):

| Topic                                                    | Doc                                                      |
| -------------------------------------------------------- | -------------------------------------------------------- |
| Engine internals, socket contract, reconnect, kick/ban   | [realtime.md](docs/architecture/realtime.md)             |
| Postgres models, Redis keyspace, schema-change workflow  | [data.md](docs/architecture/data.md)                     |
| Matchmaking, duel invites, bots, ELO                     | [duels.md](docs/architecture/duels.md)                   |
| REST surface, Nest modules, validation, rate limiting    | [backend.md](docs/architecture/backend.md)               |
| Pages, components, Redux/React-Query state, socket hooks | [frontend.md](docs/architecture/frontend.md)             |
| Login, JWTs, socket auth, roles, guards                  | [auth.md](docs/architecture/auth.md)                     |
| Env vars, deployment, CI, Docker, external services      | [infrastructure.md](docs/architecture/infrastructure.md) |
| Running your own instance (`docker compose up`, offline) | [self-hosting.md](docs/self-hosting.md)                  |
| Rules you must not break                                 | [invariants.md](docs/architecture/invariants.md)         |
| Knowledge Spaces, ingestion, RAG, the Python service     | [ai.md](docs/architecture/ai.md)                         |
| Why it's built this way                                  | [`docs/adr/`](docs/adr/)                                 |

Working on this codebase with an AI agent? [AGENTS.md](AGENTS.md) is the entry
point, and [docs/CONTEXT.md](docs/CONTEXT.md) describes the current state.
