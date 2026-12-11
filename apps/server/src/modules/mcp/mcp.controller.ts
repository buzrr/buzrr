import {
  Controller,
  Delete,
  Get,
  HttpException,
  Logger,
  Post,
  Req,
  Res,
} from "@nestjs/common";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { Request, Response } from "express";
import { MCP_SCOPE_NAMES } from "@buzrr/contract";
import { Public } from "../../common/decorators/public.decorator";
import { RateLimitService } from "../../common/services/rate-limit.service";
import { McpAuthError, McpAuthService } from "./mcp-auth.service";
import { McpToolsService } from "./mcp-tools.service";
import { McpConfig } from "./mcp.config";

/**
 * The Buzrr MCP server: Streamable HTTP at `/api/mcp`, stateless (a fresh
 * server and transport per POST, no session id), so it works unchanged with
 * N API instances behind a load balancer.
 *
 * `@Public()` opts out of the global HS256 JwtAuthGuard only: this endpoint
 * takes OAuth access tokens instead, verified by McpAuthService.
 */
@Public()
@Controller("mcp")
export class McpController {
  private readonly logger = new Logger(McpController.name);

  constructor(
    private readonly auth: McpAuthService,
    private readonly tools: McpToolsService,
    private readonly config: McpConfig,
    private readonly rateLimit: RateLimitService,
  ) {}

  @Post()
  async handle(@Req() req: Request, @Res() res: Response): Promise<void> {
    let caller;
    try {
      caller = await this.auth.authenticate(
        req.headers.authorization,
        this.config.resourceUrl(req),
      );
    } catch (err) {
      if (err instanceof McpAuthError) {
        this.challenge(req, res, err);
        return;
      }
      throw err;
    }

    try {
      await this.rateLimit.limitOrThrow(`mcp:${caller.userId}`, "mcp");
    } catch (err) {
      if (err instanceof HttpException) {
        res.status(err.getStatus()).json(rpcError(err.message));
        return;
      }
      throw err;
    }

    const server = this.tools.build(caller);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    res.on("close", () => {
      void transport.close();
      void server.close();
    });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (err) {
      this.logger.error("MCP request failed", err);
      if (!res.headersSent) {
        res.status(500).json(rpcError("Internal server error"));
      }
    }
  }

  // Stateless: no server-initiated stream to open and no session to end.
  @Get()
  stream(@Res() res: Response): void {
    res.status(405).set("Allow", "POST").json(rpcError("Method not allowed"));
  }

  @Delete()
  endSession(@Res() res: Response): void {
    res.status(405).set("Allow", "POST").json(rpcError("Method not allowed"));
  }

  /**
   * RFC 6750 / RFC 9728 challenge: tells the MCP client where to find this
   * resource's metadata, and through it the authorization server to sign in at.
   */
  private challenge(req: Request, res: Response, err: McpAuthError): void {
    const params = [
      `resource_metadata="${this.config.resourceMetadataUrl(req)}"`,
      `scope="${MCP_SCOPE_NAMES.join(" ")}"`,
    ];
    if (err.reason === "invalid_token") {
      params.unshift(`error="invalid_token"`);
      params.push(`error_description="${err.message.replace(/"/g, "'")}"`);
    }
    res
      .status(401)
      .set("WWW-Authenticate", `Bearer ${params.join(", ")}`)
      .json(rpcError(err.message));
  }
}

function rpcError(message: string) {
  return { jsonrpc: "2.0", error: { code: -32000, message }, id: null };
}
