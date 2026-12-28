import { Injectable, Logger } from "@nestjs/common";
import { createRemoteJWKSet, errors, jwtVerify, type JWTPayload } from "jose";
import { MCP_SCOPE_NAMES, type McpScope } from "@buzrr/contract";
import { PrismaService } from "../../prisma/prisma.service";
import { McpConfig } from "./mcp.config";

export type McpCaller = {
  userId: string;
  /** The OAuth client (MCP app) acting for the user. */
  clientId: string;
  scopes: Set<McpScope>;
};

export class McpAuthError extends Error {
  constructor(
    readonly reason: "missing_token" | "invalid_token",
    message: string,
  ) {
    super(message);
  }
}

/**
 * The token from an `Authorization: Bearer <token>` header, or null. Plain
 * string handling, not a regex: the header is attacker-controlled.
 */
function bearerToken(header: string | undefined): string | null {
  if (!header) return null;
  const space = header.indexOf(" ");
  if (space === -1 || header.slice(0, space).toLowerCase() !== "bearer") {
    return null;
  }
  const token = header.slice(space + 1).trim();
  return token || null;
}

type AccessTokenClaims = JWTPayload & { azp?: string; scope?: string };

/**
 * Verifies MCP bearer tokens: 8-hour JWTs the web app's Better Auth OAuth
 * provider signs (`typ: at+jwt`), checked against its JWKS — a different
 * trust chain from the 7-day HS256 bridge token the rest of the API takes.
 *
 * Like role and plan checks, access is re-read from the database on every
 * request: the user's consent for this client must still exist and predate
 * the token, so "Disconnect" in Settings cuts an app off at once, for good.
 */
const JWKS_CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class McpAuthService {
  private readonly logger = new Logger(McpAuthService.name);
  private jwks: ReturnType<typeof createRemoteJWKSet> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: McpConfig,
  ) {}

  private keySet() {
    // jose refetches at once on an unknown `kid` (key rotation), so the keys
    // can be held for a day: each fetch is a web function call that loads
    // all of Better Auth, and jose's 10-minute default meant one after every
    // quiet spell.
    this.jwks ??= createRemoteJWKSet(new URL(this.config.jwksUrl()), {
      cacheMaxAge: JWKS_CACHE_MAX_AGE_MS,
    });
    return this.jwks;
  }

  async authenticate(
    authorization: string | undefined,
    resource: string,
  ): Promise<McpCaller> {
    const token = bearerToken(authorization);
    if (!token) {
      throw new McpAuthError("missing_token", "Sign in to Buzrr to continue");
    }
    let claims: AccessTokenClaims;
    try {
      ({ payload: claims } = await jwtVerify<AccessTokenClaims>(
        token,
        this.keySet(),
        {
          issuer: this.config.issuer(),
          audience: resource,
          typ: "at+jwt",
          requiredClaims: ["sub", "azp", "exp", "iat"],
        },
      ));
    } catch (err) {
      if (!(err instanceof errors.JOSEError)) {
        this.logger.error("MCP token verification failed", err);
      }
      throw new McpAuthError(
        "invalid_token",
        "The access token is invalid or expired",
      );
    }

    const userId = claims.sub!;
    const clientId = claims.azp!;
    const consent = await this.prisma.db.oauthConsent.findFirst({
      where: { userId, clientId },
      select: { createdAt: true, scopes: true },
    });
    // Disconnecting deletes the consent; connecting again creates a new one.
    // A token issued before the current consent began belongs to the old,
    // revoked grant, so reconnecting never revives it. (`iat` has second
    // precision, hence the floor.)
    if (
      !consent ||
      claims.iat! < Math.floor(consent.createdAt.getTime() / 1000)
    ) {
      throw new McpAuthError(
        "invalid_token",
        "This app was disconnected from Buzrr",
      );
    }

    // Only scopes both the token carries and the consent still allows.
    const allowed = new Set(consent.scopes);
    const granted = new Set(
      (claims.scope ?? "").split(" ").filter((s) => allowed.has(s)),
    );
    const scopes = new Set(MCP_SCOPE_NAMES.filter((s) => granted.has(s)));
    return { userId, clientId, scopes };
  }
}
