import "server-only";
import { betterAuth, type BetterAuthPlugin } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { jwt } from "better-auth/plugins";
import { oauthProvider } from "@better-auth/oauth-provider";
import { prisma } from "@buzrr/prisma";
import { MCP_OIDC_SCOPES, MCP_SCOPE_NAMES } from "@buzrr/contract";
import { getAuthMethods } from "./auth-methods";
import { mcpResourceUrl } from "./mcp";

type Auth = ReturnType<typeof betterAuth>;

let _auth: Auth | undefined;

function getAuth(): Auth {
  if (_auth) return _auth;

  const methods = getAuthMethods();
  if (!methods.google && !methods.emailPassword) {
    throw new Error(
      "No sign-in method configured: set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET, or AUTH_EMAIL_PASSWORD=ON for local accounts",
    );
  }

  const mcpResource = mcpResourceUrl();
  const oauthScopes = [...MCP_OIDC_SCOPES, ...MCP_SCOPE_NAMES];

  _auth = betterAuth({
    baseURL: process.env.BETTER_AUTH_URL ?? "http://localhost:3000",
    trustedOrigins: process.env.TRUSTED_ORIGINS?.split(",") ?? [],
    database: prismaAdapter(prisma, { provider: "postgresql" }),
    // The jwt plugin's own session-token endpoint isn't used: it is here only
    // to sign OAuth access tokens. The API's 7-day HS256 bridge token
    // (api/auth/access-token) is unchanged.
    disabledPaths: ["/token"],
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== "/oauth2/register") return;
        return { context: { body: asLoopbackNativeClient(ctx.body) } };
      }),
    },
    plugins: [
      jwt({ disableSettingJwtHeader: true }),
      // OAuth 2.1 authorization server for MCP clients (Claude, ChatGPT,
      // Cursor, …). They self-register (RFC 7591), send the user through
      // /auth/login and /auth/consent, and get an 8-hour JWT access token
      // whose audience is the API's /api/mcp endpoint, which verifies it
      // against /api/auth/jwks. See docs/architecture/auth.md § MCP.
      oauthProvider({
        loginPage: "/auth/login",
        consentPage: "/auth/consent",
        scopes: oauthScopes,
        resources: [
          {
            identifier: mcpResource,
            name: "Buzrr MCP server",
            allowedScopes: oauthScopes,
          },
        ],
        // MCP clients can't be pre-registered: each install registers itself.
        allowDynamicClientRegistration: true,
        allowUnauthenticatedClientRegistration: true,
        clientRegistrationDefaultScopes: oauthScopes,
        clientRegistrationDefaultResources: [mcpResource],
        // User-delegated grants only: no machine (client_credentials) tokens.
        grantTypes: ["authorization_code", "refresh_token"],
        // 8 hours, not the 1-hour default: every refresh is a web function
        // call that loads all of Better Auth. Revocation doesn't wait for
        // expiry — the API re-checks the user's consent on every MCP request.
        accessTokenExpiresIn: 8 * 60 * 60,
        // Without these hooks any signed-in user could manage every OAuth
        // client and resource through /oauth2/* and /admin/oauth2/*. Only a
        // superadmin may; self-registration above doesn't pass through them.
        clientPrivileges: ({ user }) => isSuperadmin(user?.id),
        resourcePrivileges: ({ user }) => isSuperadmin(user?.id),
        // Yarn installs a second, identical copy of @better-auth/core for
        // this peer-dependent plugin, so its types don't unify with
        // better-auth's. Runtime state is shared through globalThis by design.
      }) as unknown as BetterAuthPlugin,
    ],
    socialProviders: methods.google
      ? {
          google: {
            clientId: process.env.GOOGLE_CLIENT_ID!,
            clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
          },
        }
      : {},
    // Local accounts for installs with no Google (or no internet). No email
    // verification: an offline server has no way to send mail.
    emailAndPassword: {
      enabled: methods.emailPassword,
      disableSignUp: !methods.emailSignUp,
      minPasswordLength: 8,
    },
    session: {
      // Pages and routes read this cookie without loading Better Auth
      // (lib/session.ts), so it is the session check on most requests. A
      // session revoked elsewhere keeps working here for up to this long;
      // roles are still read from the database every request.
      cookieCache: { enabled: true, maxAge: 30 * 60 },
    },
    user: {
      // Powers the settings danger-zone "Delete profile" flow; related rows
      // (quizzes, sessions, accounts, …) go with the user via FK cascades.
      deleteUser: {
        enabled: true,
        // A subscription that will still renew would keep billing an account
        // that no longer exists, so it has to be cancelled first. Read-only
        // check; billing writes stay in the API.
        beforeDelete: async (user) => {
          const renewing = await prisma.subscription.count({
            where: {
              userId: user.id,
              status: { in: ["active", "on_hold", "past_due", "paused"] },
              cancelAtPeriodEnd: false,
            },
          });
          if (renewing > 0) {
            throw new APIError("BAD_REQUEST", {
              message:
                "Cancel your Buzrr Pro subscription from Plan & Billing before deleting your profile.",
            });
          }
          // The FK cascade would drop this user's likes without touching the
          // quizzes' `likeCount`. One statement removes each like and
          // decrements its quiz: a row a concurrent unlike already deleted
          // isn't returned here, so no like is ever counted off twice.
          await prisma.$executeRaw`
            WITH gone AS (
              DELETE FROM "QuizLike" WHERE "userId" = ${user.id}
              RETURNING "quizId"
            )
            UPDATE "Quiz" q SET "likeCount" = GREATEST(q."likeCount" - 1, 0)
            FROM gone WHERE q."id" = gone."quizId"`;
        },
      },
    },
  }) as unknown as Auth;

  return _auth!;
}

/**
 * RFC 7591 defaults `application_type` to "web", which the OAuth provider
 * only lets use https, non-loopback redirects. Local MCP clients (Claude
 * Code, Cursor, VS Code, mcp-remote, MCP Inspector) register an
 * `http://localhost:<port>/callback` redirect without naming a type, so
 * treat a registration whose redirects are all loopback http as the native
 * app it is (RFC 8252 §7.3). Anything else is left to the plugin's checks.
 */
function asLoopbackNativeClient(body: unknown): unknown {
  if (typeof body !== "object" || body === null) return body;
  const registration = body as {
    application_type?: unknown;
    redirect_uris?: unknown;
  };
  const uris = registration.redirect_uris;
  if (
    registration.application_type !== undefined ||
    !Array.isArray(uris) ||
    uris.length === 0
  ) {
    return body;
  }
  const allLoopback = uris.every((uri) => {
    if (typeof uri !== "string") return false;
    try {
      const url = new URL(uri);
      return (
        url.protocol === "http:" &&
        ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
      );
    } catch {
      return false;
    }
  });
  return allLoopback ? { ...registration, application_type: "native" } : body;
}

async function isSuperadmin(userId: string | undefined): Promise<boolean> {
  if (!userId) return false;
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true },
  });
  return user?.role === "superadmin";
}

export const auth = new Proxy({} as Auth, {
  get(_target, prop) {
    return getAuth()[prop as keyof Auth];
  },
  has(_target, prop) {
    return prop in getAuth();
  },
});
