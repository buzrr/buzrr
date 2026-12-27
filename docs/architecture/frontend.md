# Frontend (Next.js web app)

`apps/web` — Next.js 16 (App Router) + React 19, Tailwind v4 (+ some MUI,
mainly `@mui/x-charts`), Redux Toolkit + redux-persist, TanStack React Query,
socket.io-client. Default toolchain is the Next CLI; a parallel vinext/Vite
setup exists (see [infrastructure.md](infrastructure.md#vinext)).

## Route map (`src/app/`)

| Route group                                                                                                                                                                                                    | Audience                  | Gate                                                          |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- | ------------------------------------------------------------- |
| `/` landing, `/pricing`, `/support` (`/docs` redirects to `/integrations`)                                                                                                                                     | public                    | —                                                             |
| `/auth/login`, `/auth/consent` (OAuth consent for MCP clients)                                                                                                                                                 | public                    | —                                                             |
| `(marketing)` — `/alternatives[/*]`, `/compare/*`, `/use-cases[/*]`, `/open-source-quiz-platform`, `/self-hosted-quiz`, `/integrations`, `/integrations/mcp` (tools/scopes rendered from `@buzrr/contract`)    | public (SEO)              | — (static, SSG)                                               |
| `/admin/(mains)` — quiz list, history, profile, settings                                                                                                                                                       | host (account)            | session in `admin/layout.tsx` (+ role via `SessionProvider`)  |
| `/admin/(quiz)/quiz/*` — quiz detail/create, post-game leaderboard                                                                                                                                             | host                      | same                                                          |
| `/admin/(gameplay)/play/[roomId]` (lobby) & `/game/[roomId]` (live host screen)                                                                                                                                | host                      | session per page                                              |
| `/admin/(mains)/ai`, `/admin/ai/[spaceId]` — AI Knowledge Spaces                                                                                                                                               | host (account)            | same; nav entry hidden unless `NEXT_PUBLIC_AI_API_URL` is set |
| `/explore`, `/explore/[quizId]` — public quiz library + preview (server-rendered from `lib/public-quizzes.ts`, then React Query)                                                                               | public (SEO)              | —                                                             |
| `/admin/(mains)/explore[/quizId]` — same library inside the shell; `?host=1` opens the host modal (the sign-in return target of "Host")                                                                        | host (account)            | session in `admin/layout.tsx`                                 |
| `/admin/(privileged)/moderation` — **Review Hub**: Quizzes (Explore listing queue, default tab) · `/questions` (duel questions by status) · `/upload` · `/categories`; old `/duel-portal/*` URLs redirect here | admin+superadmin          | role re-check in `(privileged)/layout.tsx`                    |
| `/admin/(privileged)/superadmin/admins`                                                                                                                                                                        | superadmin                | nested layout re-check                                        |
| `/player`, `/player/joinRoom/[playerId]`, `/player/play/[playerId]`                                                                                                                                            | anonymous guests          | none (player identity in localStorage)                        |
| `/join/[gameCode]`                                                                                                                                                                                             | guests via shared link/QR | none                                                          |
| `/duel`, `/duel/game/[gameCode]`, `/duel/invite/[code]`, `/duel/profile`                                                                                                                                       | account                   | per-page `requireDuelSession`                                 |
| `/billing/checkout` (pay page), `/billing/success` (Dodo `return_url`)                                                                                                                                         | account                   | per-page `requireBillingSession(callbackURL)`                 |
| `/admin/(mains)/billing` — plan, usage, portal                                                                                                                                                                 | host (account)            | session in `admin/layout.tsx`                                 |

Server components handle session/role gating and param unwrapping; nearly all
real UI is in `"use client"` components under `src/components/` (`Admin/`,
`Player/`, `Duel/`, `Landing/`, shared `ui/`). The root layout wires
ReduxProvider → QueryProvider → Vercel Analytics and the SEO metadata.

Classic-mode navigation sequences (duel flow: [duels.md](duels.md#client-side-flow-web)):

- **Host**: `/admin` (quiz list) → quiz detail → host → `POST /game-sessions`
  → `/admin/play/[roomId]` (lobby; `roomId` = GameSession id) → start-game →
  `/admin/game/[roomId]` (live; the final leaderboard renders here in place —
  no auto-navigation on game over). The durable result is reached later from
  history/quiz-detail links to `/admin/quiz/leaderboard/[GameResult id]`.
- **Guest**: `/player` (create profile → localStorage identity) →
  `/player/joinRoom/[playerId]` (enter code, `POST /join`) →
  `/player/play/[playerId]` (everything in-game renders here; no route change
  per phase). Kicked/banned → back to joinRoom keeping identity; session
  ended → identity cleared, back to `/player`.
- **Link/QR join**: `/join/[gameCode]` pre-fills the code, reuses the same
  setup components.

## State model — three layers, don't mix them

1. **Server-owned live game state → `game` Redux slice**
   (`src/state/game/gameSlice.ts`). Written _only_ by socket events via
   `useGameSocket`; blacklisted from redux-persist (comment: "Live game state
   is server-owned and resynced on connect; never persist it"). Components
   read phase/question/deadline/leaderboard/you/connection from here.
2. **Fetched domain data → React Query** (`src/lib/modules/<domain>/`), one
   `api.ts` (axios fns + types) and one `hooks.ts` per backend domain, cache
   keys centralized in `lib/modules/query-keys.ts`. Results are
   `staleTime: Infinity` (immutable); the duel-invite query polls every 3s.
3. **UI prefs / rosters → small persisted Redux slices** (`state/admin/*`,
   `pageThemeSlice`, `hideQuestionsSlice`) — persisted via redux-persist
   (`state/store.ts`, version 2 with a legacy-key migration).

Guest identity is _localStorage_, not Redux: `playerId` + `playerToken`,
tied to the device and kept across games — game end, kick/ban and leave all
send the player back to `/player/joinRoom/[playerId]` (only `gameId` is nulled
server-side). It is cleared only by `lib/player-session.ts` when the identity
is invalid (missing token, mismatched id, profile gone).

## API access layer (`src/lib/api/`)

- `ai-client.ts` — `getAiApiClient()` for the Buzrr-AI service
  (`NEXT_PUBLIC_AI_API_URL` + `/api/ai`). Different origin, **same** token — it
  reuses `fetchApiAccessToken` because that service verifies the identical JWT.
  `isAiConfigured()` gates the sidebar entry. See [ai.md](ai.md).
- `client.ts` — axios instances against `NEXT_PUBLIC_API_URL` (or
  `NEXT_PUBLIC_SOCKET_URL`) + `/api`:
  `getAuthApiClient()` (account JWT interceptor), `createPlayerAuthedApiClient()`
  (localStorage `playerToken`), `getPublicApiClient()`.
- `get-access-token.ts` — in-memory cache of the 7d JWT from
  `/api/auth/access-token` (see [auth.md](auth.md)); concurrent callers share
  one in-flight request. Deliberately not persisted to web storage (XSS).
- `errors.ts` — `getApiErrorMessage` for toasts; `getPlanLimitError` spots
  `code: "PLAN_LIMIT"` refusals (from Nest or Buzrr-AI) so callers open
  `Billing/UpgradePrompt` (`usePlanLimitPrompt`) instead of toasting.

## Socket hooks (`src/hooks/`)

- `useGameSocket` — the core. Owns the socket lifecycle for
  `userType=admin|player|duel`, dispatches every server event into the `game`
  slice, maps connection states (including hard-fail on `io server
disconnect`), emits `request-sync` on connect as a safety net and when the
  page becomes visible again (`resyncOnReturn`), and exposes a
  `bind` callback for role-specific listeners. New socket events get wired
  here. Payload types come from `@buzrr/contract` (the same package the
  server compiles against — ADR-013); `src/types/socket.ts` holds only the
  client-side `GameSocket` / `ConnectionStatus` types.
- `useAdminSocket` — wraps it for hosts: fetches the JWT first (cookie
  fallback), maintains the lobby roster slice, surfaces
  kick/game-started/game-over callbacks.
- `usePlayerSocket` — wraps it for guests: player token from localStorage;
  handles being kicked/banned (keep identity, leave room) and session end
  (clear identity).
- `useDuelQueue` / `useDuelInvite` — standalone duel sockets (queue /
  invite waiting room), navigation on `duel:matched`
  ([duels.md](duels.md#client-side-flow-web)).
- `useServerCountdown` — display-only countdown to the slice's local-clock
  `deadline` (derived from the server's `remainingMs`); never triggers
  transitions.

## Gameplay screens (who renders what)

- Host live screen: `Admin/AdminGameLobbyClient` → `Admin/Game/*`
  (`GameLobby`, `QuestionScreen`, `QuesResult`, `Leaderboard`) —
  drives the game exclusively via `start-game` / `host-next` emits. Host and
  guest in-game screens share the top bar, option keys and panel styles in
  `components/Game/GameUI.tsx`; the host screen and the desktop
  guest/duel screen show a `TimerRing`; mobile guest/duel shows a compact
  `TimerBar`.
- Guest screen: `Player/PlayPageClient` → `Player/GamePage` →
  `Player/GameScreens/*` (`Question` submits with ack + rollback toast,
  `Result`, `WaitGameStart` with the canvas bubble mini-game in `Game.tsx`,
  `Leaderboard`).
- Duel screen: `Duel/DuelGameClient` (score bar, countdown with category and
  streak chip, reuses `GameScreens/Question`/`Result`, rating + daily-streak
  result panel, `DuelAudio`). Duel home: `CategoryPicker`, `DuelProfileCard`,
  `StreakButton` (calendar popover); duel-only icons/helpers in
  `Duel/duelUi.tsx`, the `flame` colour token in `globals.css`.
- **Question-type renderers** (`components/QuestionTypes/`): the screens
  above never draw a question themselves. They call `AnswerInput` (guest
  input, `Question`/`QuesAndResult`), `HostPrompt` (host `QuestionScreen`),
  `RevealBreakdown` + `revealStats` (host `QuesResult`) and
  `describeAnswer` / `correctAnswers` (guest `Result`), which dispatch on
  `question.type` to one renderer per type (`MultipleChoice`, `TrueFalse`,
  `Poll`, `WordCloud`, `Rating`, `OpenText`; shared results views in
  `Visuals.tsx`). For unscored types the host `QuestionScreen` passes the
  slice's `liveSummary` (from `live-summary`) into `HostPrompt`, and the
  guest `Result` shows "Response received" instead of right/wrong. The
  registry is a mapped type over the contract's `QuestionType`, so a type
  without a renderer fails `check-types`. Answers are type-shaped values
  (`QuestionAnswer`), sent as `submit-answer { qIndex, answer }`; the reveal
  is `reveal.summary`. See [ADR-011](../adr/011-pluggable-question-types.md).
- Join flows: `Player/Setup/*` (create profile → join by code) and
  `JoinViaLinkClient` for `/join/[gameCode]` links/QR (`lib/join-link.ts`
  builds the URLs from `NEXT_PUBLIC_APP_URL`).

## Styling & UI conventions

- **Design tokens live in `src/app/globals.css`** (Tailwind v4 `@theme`
  block): the named palette used everywhere — `light-bg`/`dark-bg`,
  `lprimary`/`dprimary` (the brand purples), `card-light`/`card-dark` (+
  hover), `off-white`/`off-dark`, `red-light`/`red-dark`, `gray`,
  `accent`/`accent-deep` (violet fills that carry white text at AA) and
  `muted-dark` (secondary text in dark mode). Dark mode layers obsidian
  canvas (`dark-bg`) → slate-navy surface (`dark`) → raised card
  (`card-dark`); `dprimary` is the text-safe violet for that canvas — plus a
  `medium` (860px) breakpoint and custom animation utilities
  (`animate-pop`, `animate-pop-in`, `animate-fade-up`, `animate-float`,
  `animate-shake`; all disabled under `prefers-reduced-motion`). Use these
  tokens, not raw hex.
- **Dark mode is class-based**: `@custom-variant dark` keyed on a `.dark`
  class that `ThemeToggle`/`ThemeIconToggle` set on `<html>` (persisted via
  `pageThemeSlice`). Every surface styles both modes by hand
  (`bg-light-bg dark:bg-dark-bg`, `text-dark dark:text-white`) — new UI must
  too.
- **Shared primitives** in `src/components/ui/` (`Button` with variants,
  `TextInput`, `IconButton`, `Switch`, `Skeleton`, `RouteLoader`, plus `Card`
  /`CardHeader`/`EmptyState`, `Badge` and `Progress` — the first three were
  promoted out of the local `SettingsCard`/`StatusPill` patterns) and shared
  chrome components (`Modal`, `ConfirmationModal`, `ClientImage` — which
  takes `src` + `darksrc` for theme-aware images like the logo). MUI appears
  only in spots (notably `@mui/x-charts` for the host result chart).
- **Feedback**: toasts via react-toastify — a `ToastViewport` must be mounted
  in the layout (admin and player layouts have one) and API errors go through
  `getApiErrorMessage`. Connection state UI: `ConnectionBanner` /
  `ConnectionStatusPill` reading `game.connection`.

## SEO & marketing pages

- `app/(marketing)/*` are static server components (SSG via
  `generateStaticParams`, `dynamicParams = false`) built from typed content in
  `src/data/marketing/` (`product.ts` = verified Buzrr facts with code refs,
  `competitors.ts` = sourced competitor facts, `use-cases.ts`, `pages.ts` =
  the registry that drives `sitemap.ts` and the `/og/[image]` social cards).
  Shared UI is `components/Marketing/*` — no client JS.
- `lib/seo/`: `site.ts` (canonical origin **https://www.buzrr.in**; the apex
  redirects to www), `buildPageMetadata` (self-canonical + full OG/Twitter —
  child `openGraph` replaces the parent's, so always use it), JSON-LD builders
  (no ratings; FAQPage only next to a visible `FaqList`), `last-modified.ts`
  (sitemap `lastModified` from git, omitted without full history),
  `public-routes.ts`.
- The root layout sets **no canonical** on purpose (it would be inherited by
  every page). App areas are noindexed three ways: layout `robots` metadata,
  `X-Robots-Tag` headers in `next.config.ts`, and `robots.ts` disallows for
  `/api/`, `/admin`, `/billing`.
- **`ReduxProvider` and SSR:** `PersistGate loading={null}` renders nothing on
  the server, so gated pages ship an empty `<body>`. Paths in
  `isPublicContentPath` render immediately instead (default theme until
  rehydration). A new public page that should be crawlable must be added
  there; app routes must not be.

## Debounced toggles and the reapproval notice

- Likes and the quiz page's Public switch use `useDebouncedToggle`
  (`hooks/`), a React wrapper over the framework-free `DebouncedCommit`
  (`lib/debounced-commit.ts`, unit-tested): optimistic, 400 ms, only the
  final value is sent and only if it differs from the last confirmed one,
  one request in flight, revert + toast on failure, flush on unmount. The
  like API sets state (`PUT`/`DELETE`), never toggles, which is what makes
  this safe.
- Content-edit entry points on the quiz page (add question, edit question,
  edit title/description) go through `useReapprovalGate()`
  (`Admin/Quiz/ReapprovalGate.tsx`): for a quiz in or through review it first
  explains the edit sends the quiz back for review — once per quiz per
  browser session (`sessionStorage`). Deleting a question isn't gated.
- Client components read the session with `useAuthSession()`
  (`hooks/useAuthSession.ts`, React Query over `GET /api/session`), never
  `authClient.useSession()`/`getSession()`: those call
  `/api/auth/get-session`, which loads all of Better Auth per call, and
  better-auth's hook imports its own React and throws during SSR. After
  signing in client-side, `clearSessionQuery`; after a profile edit,
  `refreshSessionQuery`.

## Direct DB access from web — the exception, not the rule

Only two `server-only` modules touch Prisma directly: `lib/auth.ts` (Better
Auth adapter, plus a read-only `subscriptions` check in `deleteUser.beforeDelete`, and the superadmin check for OAuth admin endpoints) and `lib/get-current-role.ts` (role for layout gates). The Connected-apps route handlers (`app/api/connected-apps/*`) also read and write the OAuth tables, which are auth data the web owns ([auth.md § MCP](auth.md#mcp-server-oauth)). (The
third `server-only` module, `lib/github-stats.ts`, calls the GitHub REST API
for landing-page stats, 1h revalidate — no DB.) `lib/platform-stats.ts` and
`lib/public-quizzes.ts` are read-only, cached (`unstable_cache`) landing/SEO
reads; the latter mirrors `public-quizzes.service.ts` (same contract shapes and
cursor; the preview's first question page is SSR'd as `initialData`; every
cache is tagged `public-quizzes`, expired by the API's signed ping to
`app/api/revalidate/public-quizzes/route.ts`, which also revalidates `/`,
`/explore`, `/explore/[id]` and the sitemap), so keep
the two in step. Everything else must go
through the Nest API. Client components
import Prisma **types** only via `src/types/db.ts` (type-only re-export, keeps
the Prisma runtime out of the client bundle).

## Gotchas

- Long lists are cursor-paged **and** virtualized: page-scrolling lists use
  `hooks/useWindowListVirtualizer.ts` (+ `useLoadMoreOnScroll` sentinel) —
  duel history, quizzes, Explore, the Review Hub quiz queue, a public quiz's
  question titles; a list inside a modal (Review Hub quiz questions) uses
  `useVirtualizer` on its own scroll box and fetches the next page when the
  last row renders. Rows are absolutely positioned with `top`, not
  `transform`. Quiz/review detail endpoints never embed all questions — use
  the `/:id/questions` pages.
- `next.config.ts`: `output: "standalone"` (the self-host image runs
  `apps/web/server.js` from it), `serverExternalPackages` for
  prisma/pg/better-auth, `transpilePackages: ["@buzrr/prisma",
"@buzrr/contract"]`, remote images allowed from any https host plus the
  exact http origin of `NEXT_PUBLIC_API_URL` / `MEDIA_ORIGIN` (self-hosted
  local uploads); `NEXT_IMAGE_UNOPTIMIZED=1` bypasses the optimizer (the
  Docker build sets it — inside the container the API's public URL isn't
  reachable). `NEXT_IMAGE_ALLOW_LOCAL_IP=1` is the explicit opt-in for the
  optimizer to fetch private/loopback IPs; while on, `remotePatterns` is only
  those self-hosted origins (no https wildcard), so it can't be used as an
  SSRF path to internal hosts.
- `/auth/login` is static; `LoginForm` fetches the enabled sign-in methods
  from `GET /api/auth/methods` (`lib/auth-methods.ts` — Google when its
  credentials are set, email + password with `AUTH_EMAIL_PASSWORD=ON`), which
  reads runtime env so one image serves any configuration and is CDN-cached
  for 5 minutes (`s-maxage=300`) so it isn't a function call per visit, short
  enough that a self-host behind a caching proxy sees setting changes soon. Google-only installs
  still auto-redirect.
- Vercel function cost: keep public pages static (no `headers()`/session reads
  in the server component — `/pricing` reads region and session in the
  browser), and admin navbar links use `prefetch={false}` since every admin
  route renders per request. Gate pages and routes with `getServerSession()`
  (`lib/session.ts`), never a static `import { auth }`: on a cold instance
  that import alone costs ~260 ms of CPU, and the cookie-cache fast path
  skips it ([auth.md](auth.md)). A dynamic-segment page is only ISR if it
  exports `generateStaticParams` (`/explore/[quizId]` returns `[]`); without
  it `revalidate` is ignored and every hit renders. A page's effective
  `revalidate` is the shortest of its own and its `unstable_cache` calls. Client session reads go through `useAuthSession()` (see above), and
  server-gated layouts seed it via `SessionProvider` so they make no
  session request.
- Two sources of "players in the room" exist for hosts: the REST lobby
  snapshot (React Query) and the live roster (`playersSlice` fed by
  `useAdminSocket`, plus `game.players` from sync). When touching rosters,
  check all three stay coherent.
- Mid-game, the live `game` slice is the only truth. The REST lobby payload
  describes the _room_, not the play state — don't reach for it to answer
  "which question are we on?", and don't reintroduce a mirror of that in
  `playersSlice`, which now holds the roster and nothing else.
- **New Redux slices are persisted by default** — the redux-persist config
  blacklists only `game`. Anything server-derived or per-session you add must
  be blacklisted too, or it resurrects on reload.
- **Most REST payload types are hand-written mirrors**, not imports (only
  bodies defined in `@buzrr/contract`, like the quiz import, are shared): each
  `lib/modules/<domain>/api.ts` re-declares the server's response shapes
  (e.g. `GameResult`, `AdminLobbyPayload`). Changing a server response means
  updating the mirror by hand — nothing will error until runtime.
- Naming traps: the lobby roster slice registers as `state.player` (file
  `state/admin/playersSlice.ts`) — distinct from the live `state.game.players`;
  and `/admin/quiz/leaderboard/[roomId]`'s param is actually a **GameResult
  id** (`LeaderboardView` feeds it to `useResultQuery`), not a room id.
- Admin route-group chrome: `(mains)` and `(privileged)` wrap children in
  `AdminShell` (navbar shell); `(gameplay)` and `(quiz)` don't — pick the
  group accordingly when adding an admin page.
- `app/api/webhooks/dodo/route.ts` is the only non-auth web API route. It
  verifies the Dodo signature and forwards the raw body to the Nest API
  ([backend.md](backend.md#billing--entitlements-srcmodulesbilling)); it never
  writes billing state itself.
- Plan and usage data (`useEntitlementsQuery`, key `billing.me`) must be
  invalidated by any mutation that spends or frees an allowance: quiz
  create/delete/import and AI generation. `/pricing` prices are display-only
  (`GET /api/billing/pricing`, quoted by Dodo's checkout preview, with
  `lib/pricing.ts` fallbacks; INR for India, USD elsewhere — region from the edge
  country header on `/billing/checkout`, the browser timezone/locale via
  `usePriceRegion` on the static `/pricing` page); Dodo decides the
  charged amount from the billing country.
