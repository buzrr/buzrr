# ADR-017: MCP server on the API, signed in with OAuth from Better Auth

**Status:** Accepted (migration `20261211000001_oauth_provider_for_mcp`)

## Context

We wanted users to manage quizzes, their profile and live games from AI
assistants and agents (Claude, ChatGPT, Cursor, VS Code, …). The common
protocol for that is MCP. Remote MCP clients authenticate users with OAuth 2.1:
they discover the authorization server from the resource (RFC 9728),
register themselves (RFC 7591), and ask for a token for one resource
(RFC 8707). Buzrr had no OAuth server. Its API only accepts a 7-day HS256
token the web app mints from a session cookie. Handing that token, or an API
key, to third-party apps would give each one full, long-lived access with no
per-app consent or revocation.

## Decision

1. **The MCP endpoint lives in the Nest API** (`modules/mcp`, `POST
/api/mcp`), not in the web app. The API already owns every domain read and
   write, so tools wrap the existing services and keep their rules. It uses
   the SDK's Streamable HTTP transport in **stateless** mode (a new server
   per request, no session id), so it needs no sticky sessions or shared
   state across instances.
2. **The web app becomes the OAuth authorization server**, through Better
   Auth's `jwt` plugin and `@better-auth/oauth-provider` (pinned to Better
   Auth's version). Sign-in and consent reuse `/auth/login` plus a new
   `/auth/consent`. Dynamic client registration is open, because MCP clients
   can't be registered in advance. Only user-delegated grants are allowed.
   The plugin's client and resource admin endpoints are restricted to
   superadmins.
3. **Access tokens are JWTs verified with JWKS, not a shared secret.** The
   API checks signature, issuer, audience (its own `/api/mcp` URL) and
   `typ: at+jwt`, so MCP tokens can't be replayed against the REST API, and
   bridge tokens can't be used on MCP. `BETTER_AUTH_SECRET` stays out of
   this chain.
4. **Revocation is checked per request.** Besides the 1-hour expiry, every
   MCP request reads the user's consent for that client. "Disconnect" in
   Settings deletes it and revokes stored tokens, which takes effect
   immediately. That matches how roles and plans are read fresh (invariants
   #5, #13).
5. **Three coarse scopes** (`buzrr:read`, `buzrr:write`, `buzrr:host`). A
   tool is registered only when its scope was granted. The tool and scope
   catalog lives in `@buzrr/contract`, so the server and the public docs page
   (`/integrations/mcp`) can't disagree.
6. **Hosting stays server-authoritative.** Hosting tools send the same intents
   as the host socket (`startGame`, `hostNext`, `endRoom`) and need the host
   screen to be open. An agent can pace a game; it can't run one headless or
   touch timing or scoring.

## Consequences

- The web app's Better Auth config, and eight new tables, now carry an OAuth
  provider. Upgrading Better Auth means upgrading the plugin in lockstep and
  re-running `auth generate` to diff the schema. Yarn installs a second,
  identical copy of `@better-auth/core` for the plugin. That is harmless at
  runtime (Better Auth keeps its state on `globalThis`), but its types don't
  unify, so the plugin is cast in `lib/auth.ts`.
- `MCP_RESOURCE_URL` must be the same on web and API in production, or every
  token is rejected for the wrong audience.
- Web-hosted MCP clients (claude.ai, ChatGPT) connect from the vendors'
  servers, so they need a public HTTPS API. Local clients can use a
  localhost install, so self-hosting needs no SaaS (invariant #44).
- Each MCP call costs one consent lookup and a JWT verification. JWKS is
  cached in process.
- Agents act with the user's full rights within the granted scopes,
  including deletes. We rely on clients' confirmation prompts and mark
  destructive tools with `destructiveHint`.
- Questions with images can't be created through MCP yet (text only).

## Evidence

`apps/web/src/lib/auth.ts`, `lib/mcp.ts`, `lib/oauth-metadata.ts`,
`app/auth/consent/`, `app/api/connected-apps/`, `app/.well-known/`;
`apps/server/src/modules/mcp/`; `packages/contract/src/mcp.ts`;
`packages/prisma/schema.prisma` (OAuth models) and the migration above.
