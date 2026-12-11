import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { Request } from "express";
import { MCP_ENDPOINT_PATH } from "@buzrr/contract";

const trimSlash = (url: string) => url.trim().replace(/\/+$/, "");

/**
 * Where the MCP server's OAuth pieces live. The web app is the authorization
 * server (Better Auth, issuer `<web>/api/auth`); this API is the protected
 * resource, identified by its own `/api/mcp` URL.
 */
@Injectable()
export class McpConfig {
  constructor(private readonly config: ConfigService) {}

  /** The web app's public origin: Better Auth's base URL. */
  webUrl(): string {
    const explicit = this.config.get<string>("BETTER_AUTH_URL")?.trim();
    if (explicit) return trimSlash(explicit);
    const origins = this.config.get<string>("WEB_ORIGIN") ?? "";
    const first = origins
      .split(",")
      .map((o) => o.trim())
      .find((o) => /^https?:\/\//.test(o));
    return trimSlash(first ?? "http://localhost:3000");
  }

  /** `iss` of every access token, and the base of the JWKS URL. */
  issuer(): string {
    return `${this.webUrl()}/api/auth`;
  }

  /**
   * Where this API fetches the token-signing keys. `MCP_JWKS_URL` sets it
   * when the API reaches the web app at an internal address (in Docker
   * Compose, `http://web:3000/api/auth/jwks`); the issuer stays the public URL.
   */
  jwksUrl(): string {
    const explicit = this.config.get<string>("MCP_JWKS_URL")?.trim();
    if (explicit) return explicit;
    return `${this.issuer()}/jwks`;
  }

  /**
   * This server's resource identifier — the `aud` its tokens must carry.
   * `MCP_RESOURCE_URL` pins it (it must match the web app's); otherwise it is
   * this request's own URL, which is right once TRUST_PROXY lets Express see
   * the public scheme and host.
   */
  resourceUrl(request: Request): string {
    const explicit = this.config.get<string>("MCP_RESOURCE_URL")?.trim();
    if (explicit) return trimSlash(explicit);
    return `${request.protocol}://${request.get("host")}${MCP_ENDPOINT_PATH}`;
  }

  /** RFC 9728 metadata URL for this resource (path-suffixed form). */
  resourceMetadataUrl(request: Request): string {
    const resource = new URL(this.resourceUrl(request));
    return `${resource.origin}/.well-known/oauth-protected-resource${resource.pathname}`;
  }
}
