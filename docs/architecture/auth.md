# Authentication & authorization

Three identity kinds, one shared secret. Auth spans both apps, so changes here
need cross-app thinking.

## Identity kinds

| Identity           | Who                           | Issued by                                                                   | Carried as                                                                           |
| ------------------ | ----------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| **Account (User)** | Hosts, duelists, admins       | Better Auth (Google OAuth and/or local email + password) in the **web** app | Better Auth session cookie (web) → exchanged for a 7d HS256 JWT to call the API      |
| **Player**         | Anonymous classic-mode guests | Nest `POST /api/players` (`players.service.ts`)                             | 7d HS256 JWT with `typ: "player"`, kept in `localStorage` (`playerToken`/`playerId`) |
| **Bot**            | Duel bot opponents            | Server-internal                                                             | No credentials — just a `bot_`-prefixed roster id; never authenticates               |

## The trust chain (web ⇄ server)

1. **Better Auth lives in the web app only.** Config:
   `apps/web/src/lib/auth.ts` (lazy proxy so builds don't need creds); routes:
   `src/app/api/auth/[...all]/route.ts`. Sign-in methods come from env
   (`lib/auth-methods.ts`, exposed to the static login page by
   `src/app/api/auth/methods/route.ts`): Google OAuth when `GOOGLE_CLIENT_ID`/`SECRET`
   are set, local **email + password** when `AUTH_EMAIL_PASSWORD=ON`
   (min 8 chars; `AUTH_EMAIL_SIGNUP=OFF` disables self-registration; no email
   verification or password reset — the self-hosted/offline path has no mail
   server). At least one must be on or auth throws on first use. Session
   cookie has a 30-min signed cookie cache; `deleteUser` enabled (settings
   danger-zone). Server code reads the session through
   `getServerSession()` / `resolveSession()` (`lib/session.ts`), not
   `auth.api.getSession`: no `session_token` cookie → signed out with nothing
   loaded; otherwise it verifies the cookie cache with `better-auth/cookies`
   alone (HMAC, expiry, and the `session_token` cookie naming the same
   session) and loads the full Better Auth only when that cache is missing or
   stale, because importing Better Auth is most of a cold function's CPU.
   The browser reads the session from `GET /api/session` (same path, and it
   forwards Better Auth's refreshed cache cookie) via `useAuthSession()`, not
   `authClient.useSession()` / `/api/auth/get-session`; admin and `/duel`
   seed it from the server through `SessionProvider`, which pings
   `/api/session` once when the server had to fall back, to refresh the
   cookie cache. Consequence: a session
   revoked from another device keeps passing page gates for up to 30 min;
   roles are still read from the DB on every request (`getUserRole`). Better Auth writes `users/accounts/sessions/verification`
   tables via the Prisma adapter.
2. **JWT bridge:** `GET /api/auth/access-token`
   (`src/app/api/auth/access-token/route.ts`) reads the session cookie
   (`getServerSession()`) and
   signs `{ sub: userId, email }` HS256 with **`BETTER_AUTH_SECRET`**, 7d
   expiry (jose). The browser caches it in memory, sharing one in-flight
   request between concurrent callers (`lib/api/get-access-token.ts`), and
   axios attaches it
   (`lib/api/client.ts`).
3. **The Nest server verifies that JWT** with the same secret — passport-jwt
   strategy `apps/server/src/modules/auth/jwt.strategy.ts`. It never talks to
   an identity provider and has no login of its own — which sign-in method
   produced the session is invisible to it. **Web and server `BETTER_AUTH_SECRET`
   must be identical or every API call 401s.**
4. **`apps/ai` verifies the very same JWT** (`apps/ai/src/buzrr_ai/auth.py`,
   PyJWT, HS256, same secret) and rejects `typ: "player"` outright — Knowledge
   Spaces are account-scoped. It is a third _verifier_, not a third identity:
   no new secret, no new login, nothing added to the trust chain. All three
   `BETTER_AUTH_SECRET` values must match ([ai.md](ai.md), ADR-009).

`JwtStrategy.validate` splits on the `typ` claim: `typ === "player"` →
`{ playerId }`, else `{ userId, email }`. Player JWTs are minted by the server
itself (`PlayersService.create`).

## MCP server OAuth

AI agents reach the API through the MCP server (`POST /api/mcp`), and they
sign users in with **OAuth 2.1, a separate trust chain from the HS256 bridge
token**. It adds no new identity kind: a token's `sub` is the user, and its
`azp` is the app acting for them. ADR-017 has the reasoning.

1. **The web app is the authorization server.** In `lib/auth.ts`, Better
   Auth's `jwt` plugin (signing keys in `jwks`; only `/token` disabled) and
   `@better-auth/oauth-provider` run `/api/auth/oauth2/*`. MCP clients
   self-register (RFC 7591, unauthenticated, `authorization_code` +
   `refresh_token` only; a registration whose redirect URIs are all loopback
   `http` is marked `application_type: native` by a `before` hook, or local
   clients like Claude Code and Cursor would be refused as "web" clients). They send the user to `/auth/login`, which resumes
   the flow through `oauthProviderClient` (the login form must not navigate
   when the response is a redirect), then to `/auth/consent`. Discovery
   documents are served from `app/.well-known/*` and
   `app/api/auth/.well-known/openid-configuration` (`lib/oauth-metadata.ts`).
2. **Tokens.** Access tokens are 8-hour EdDSA JWTs (`typ: at+jwt`;
   `accessTokenExpiresIn` in `lib/auth.ts`, longer than the 1-hour default
   because each refresh is a web function call, and safe because the API
   re-checks consent on every request;
   `iss = <BETTER_AUTH_URL>/api/auth`, `aud` = the MCP resource URL, `scope`).
   Refresh tokens are opaque and stored. A token is a JWT only when the
   client sends the RFC 8707 `resource` parameter, which MCP clients must.
   The resource (`lib/mcp.ts` → `MCP_RESOURCE_URL`, default
   `NEXT_PUBLIC_API_URL + /api/mcp`) is seeded as an `oauth_resources` row,
   and new clients are linked to it.
3. **The API verifies** (`modules/mcp/mcp-auth.service.ts`): signature against
   `<issuer>/jwks` (jose remote JWKS, cached 24 h — each fetch is a web
   function call — and refetched at once on an unknown `kid`;
   `MCP_JWKS_URL` overrides the full fetch URL, e.g.
   `http://web:3000/api/auth/jwks` in Compose), `iss`, `aud` = its own resource URL, `typ`, then **a fresh DB
   read that a consent for (`sub`, `azp`) still exists and began no later than
   the token's `iat`**, and the scopes used are the token's intersected with
   the consent's. Like role and plan checks, that makes revocation immediate
   rather than waiting out the token, and reconnecting the same app doesn't
   revive tokens from the earlier grant. A failure is
   a 401 with `WWW-Authenticate: Bearer resource_metadata=…` pointing at
   `/.well-known/oauth-protected-resource/api/mcp` (RFC 9728), which names the
   web issuer. `BETTER_AUTH_SECRET` plays no part in this chain.
4. **Scopes** (`MCP_SCOPES` in `@buzrr/contract`): `buzrr:read`,
   `buzrr:write`, `buzrr:host`, plus the OIDC ones. Each tool needs one;
   tools outside the grant are never registered.
5. **Revocation.** Settings → Connected apps (`app/api/connected-apps/*`, web
   reads and writes the OAuth tables directly, since they're auth data)
   revokes the user's refresh and access tokens for the client and deletes
   the consent, which makes step 3 reject the app at once.
6. **Admin surface locked.** `clientPrivileges` / `resourcePrivileges` allow
   only superadmins (fresh DB role read) to use the plugin's OAuth client and
   resource management endpoints. Without them any signed-in user could.
   Self-registration doesn't pass through them.

## HTTP authorization (server)

- `JwtAuthGuard` is a **global APP_GUARD** (`app.module.ts`) — every HTTP
  route requires a valid JWT unless decorated `@Public()`
  (`common/decorators/public.decorator.ts`). It skips non-HTTP contexts, so
  sockets are _not_ guarded by it (they have their own validation, below).
- Handler-level identity typing via decorators
  (`common/decorators/current-user.decorator.ts`):
  `@CurrentAccountUser()` rejects player tokens, `@CurrentPlayerUser()`
  rejects account tokens. Use them — don't read `request.user` raw.
- **Roles**: `@Roles("admin", "superadmin")` + `RolesGuard`
  (`common/guards/roles.guard.ts`). Deliberately does a **fresh DB read of
  `User.role` per request** — JWTs live 7 days and a demotion must bite
  immediately. Never derive role from the token.
- Public routes (verified): `POST/PATCH/GET /api/players*`, `GET
/api/game-sessions/player-play/:playerId`, `GET /health`, `POST /api/mcp`
  (OAuth bearer, checked by `McpAuthService`), `GET /.well-known/oauth-protected-resource*`,
  and `POST /api/billing/webhooks/dodo` (authenticated by the Dodo webhook
  signature instead of a JWT).
- Ownership checks are per-service (`where: { id, userId }` patterns in
  quizzes/questions/game-sessions services) — resource-level, not just
  authentication.

## Socket authentication (`realtime.service.ts` → `validateConnection`)

Handshake carries `userType` (`player|admin|duel`) + `gameCode` (+
`intent=invite` for invite waiting rooms). Token comes from `auth.token` or an
`Authorization: Bearer` header; **admin and duel sockets may instead present
the Better Auth session cookie** (`better-auth.session_token` /
`__Secure-…`), which the server resolves by looking the token up in the
`Session` table (`resolveAccountUserId`). Rationale (comment in
`useAdminSocket.ts`): the cookie is host-scoped to the web origin and doesn't
reach a cross-origin socket server — so JWT is primary, cookie is fallback.

Per-type checks:

- **player** — JWT must have `typ: "player"`; the Player row must exist and
  its `gameId` must equal the room being joined (set by the HTTP join).
- **admin** — resolved account must be the `GameSession.creatorId`.
- **duel** — any signed-in account; roster membership is enforced later
  against Redis for game connections; queue connections need no code.

Failures disconnect the socket; the client renders a hard "disconnected"
state on `io server disconnect` (`useGameSocket.ts`).

## Web-side gating (server components)

- `/admin/*`: session required (`app/admin/layout.tsx`), role fetched
  per-request and provided via `SessionProvider` context.
- `/admin/(privileged)/*`: role must be admin/superadmin;
  `(privileged)/superadmin/*`: superadmin only. Both re-check on the server —
  client context is for UI only.
- `/duel/*`: per-page `requireDuelSession(callbackURL)` (`lib/duel-session.ts`)
  so login redirects preserve deep links (layouts can't see the pathname).
- These are **UX gates**; the real enforcement is always the API's guards.

## Superadmin & role management

- `PATCH /api/superadmin/users/:id/role` (`admin-users.controller.ts`,
  superadmin-only): promote user→admin / demote admin→user. Cannot change
  yourself; cannot touch superadmins; superadmin is **not grantable** via the
  API (`UpdateUserRoleDto` allows only `admin|user`). The first superadmin was
  bootstrapped in migration `20260714000001` by email.

## Plans, billing webhooks & AI tokens

- **Plan checks hit the DB, like role checks.**
  `EntitlementsService.resolvePlan` reads `subscriptions` on every request.
  Plans never go into the 7-day JWT, so a lapsed subscription takes effect
  immediately. Plan badges and upgrade prompts on the web are UX only.
- **Webhook trust chain.**
  - Dodo signs each event with the endpoint secret
    (`DODO_PAYMENTS_WEBHOOK_KEY`, set on both web and server).
  - The web route verifies it over the raw body, then forwards the untouched
    body and `webhook-*` headers.
  - Nest verifies again. The forward carries no service credential, and a
    request sent straight to the Nest endpoint gets exactly the same check.
  - Standard Webhooks' timestamp tolerance rejects replays; `billing_events`
    makes redelivery idempotent.
- **Grants come from Dodo, keyed by identifiers Buzrr set.** A subscription is
  tied to a user through, in order:
  1. `metadata.userId`, written by Nest when it creates the checkout session
  2. an existing subscription row
  3. `users.dodo_customer_id`

  Never by email. The checkout `return_url` grants nothing.

- **Buzrr-AI spends tokens as the user.** It forwards the caller's bearer JWT
  to `POST /api/billing/ai-tokens/reserve`. Refunds need the reservation's
  release token (stored hashed), which the AI service never returns to the
  browser.

## Rate limiting (adjacent concern)

`apps/ai` rate-limits **per user** instead (embedding/generation cost is
attributable to an account, and a shared NAT shouldn't let one person exhaust
everyone's budget) using the shared Redis under `ai:rl:*`.

`RateLimitGuard` + `RateLimitService` (`common/`): Upstash **REST** client
(separate from the game's ioredis; may point at a different instance), only
active when `RATELIMIT=ON` and Upstash env vars exist. Per-IP sliding windows
by profile: `default` 50/120s, `ai` 3/300s, `report` 10/600s (set via
`@RateLimitProfile()`). Applied selectively (join/create-player, AI generation,
reports, invites…), not globally. `TRUST_PROXY` in `main.ts` makes
`request.ip` honest behind Render/Fly-style proxies.

## Sharp edges

- The access-token route and the player-token flow both sign with the same
  secret — only `typ` separates them. Anything that verifies a JWT must
  respect `typ` (see `RealtimeService` and both decorators).
- The client-side token cache (`get-access-token.ts`) assumes 7d validity and
  refreshes 60s early; sign-out does not proactively clear the server's
  ability to accept a previously minted JWT (tokens are stateless).
- `parse-cors-origin.ts`: unset/empty `WEB_ORIGIN` reflects **all** origins
  (dev convenience). Production must set `WEB_ORIGIN`.
- Local accounts have no recovery path: a forgotten password can only be
  reset by an operator in the database. Keep `AUTH_EMAIL_SIGNUP=OFF` on
  internet-facing self-hosted installs unless open registration is intended.
- The self-host compose file generates `BETTER_AUTH_SECRET` on first boot
  into the `buzrr-secrets` volume and every container reads it from there,
  unless `.env` sets one — deleting that volume logs everyone out and
  invalidates all minted tokens.
