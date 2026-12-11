import { Controller, Get, Req, Res } from "@nestjs/common";
import type { Request, Response } from "express";
import { MCP_OIDC_SCOPES, MCP_SCOPE_NAMES } from "@buzrr/contract";
import { Public } from "../../common/decorators/public.decorator";
import { McpConfig } from "./mcp.config";

/**
 * OAuth 2.0 Protected Resource Metadata (RFC 9728) for the MCP endpoint. An
 * MCP client that gets a 401 from /api/mcp reads this to learn which
 * authorization server (the web app's Better Auth) issues its tokens.
 *
 * Served outside the `/api` prefix (main.ts excludes `.well-known`), at both
 * the path-suffixed URL the spec defines and the bare one some clients try.
 */
@Public()
@Controller(".well-known")
export class OAuthMetadataController {
  constructor(private readonly config: McpConfig) {}

  @Get(["oauth-protected-resource", "oauth-protected-resource/api/mcp"])
  protectedResource(@Req() req: Request, @Res() res: Response): void {
    res
      .set("Access-Control-Allow-Origin", "*")
      .set("Cache-Control", "public, max-age=3600")
      .json({
        resource: this.config.resourceUrl(req),
        authorization_servers: [this.config.issuer()],
        scopes_supported: [...MCP_OIDC_SCOPES, ...MCP_SCOPE_NAMES],
        bearer_methods_supported: ["header"],
        resource_name: "Buzrr",
        resource_documentation: `${this.config.webUrl()}/integrations/mcp`,
      });
  }
}
