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

type AccessTokenClaims = JWTPayload & { azp?: string; scope?: string };

/**
 * Verifies MCP bearer tokens: 1-hour JWTs the web app's Better Auth OAuth
 * provider signs (`typ: at+jwt`), checked against its JWKS — a different
 * trust chain from the 7-day HS256 bridge token the rest of the API takes.
 *
 * Like role and plan checks, access is re-read from the database on every
 * request: the user's consent for this client must still exist, so
 * "Disconnect" in Settings cuts an app off at once.
 */
@Injectable()
export class McpAuthService {
  private readonly logger = new Logger(McpAuthService.name);
  private jwks: ReturnType<typeof createRemoteJWKSet> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: McpConfig,
  ) {}

  private keySet() {
    // jose caches keys and refetches on an unknown `kid` (key rotation).
    this.jwks ??= createRemoteJWKSet(new URL(this.config.jwksUrl()));
    return this.jwks;
  }

  async authenticate(
    authorization: string | undefined,
    resource: string,
  ): Promise<McpCaller> {
    const match = /^Bearer\s+(.+)$/i.exec(authorization ?? "");
    if (!match) {
      throw new McpAuthError("missing_token", "Sign in to Buzrr to continue");
    }
    let claims: AccessTokenClaims;
    try {
      ({ payload: claims } = await jwtVerify<AccessTokenClaims>(
        match[1]!.trim(),
        this.keySet(),
        {
          issuer: this.config.issuer(),
          audience: resource,
          typ: "at+jwt",
          requiredClaims: ["sub", "azp", "exp"],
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
      select: { id: true },
    });
    if (!consent) {
      throw new McpAuthError(
        "invalid_token",
        "This app was disconnected from Buzrr",
      );
    }

    const granted = new Set((claims.scope ?? "").split(" "));
    const scopes = new Set(MCP_SCOPE_NAMES.filter((s) => granted.has(s)));
    return { userId, clientId, scopes };
  }
}
