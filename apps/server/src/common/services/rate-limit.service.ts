import {
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import type { RateLimitProfile } from "../decorators/rate-limit-profile.decorator";

/**
 * Uses Upstash's HTTP client, not the ioredis connection the game engine
 * relies on — this only ever does one-off REST calls, so it doesn't need a
 * persistent TCP connection (and may point at a different Redis instance).
 */
@Injectable()
export class RateLimitService {
  private readonly logger = new Logger(RateLimitService.name);
  private readonly defaultLimit: Ratelimit | null;
  private readonly aiLimit: Ratelimit | null;
  private readonly reportLimit: Ratelimit | null;
  private readonly mcpLimit: Ratelimit | null;

  constructor(private readonly config: ConfigService) {
    const url = config.get<string>("UPSTASH_REDIS_REST_URL");
    const token = config.get<string>("UPSTASH_REDIS_REST_TOKEN");
    if (!url || !token) {
      this.defaultLimit = null;
      this.aiLimit = null;
      this.reportLimit = null;
      this.mcpLimit = null;
      return;
    }
    const redis = new Redis({ url, token });
    this.defaultLimit = new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(50, "120s"),
    });
    this.aiLimit = new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(3, "300s"),
    });
    this.reportLimit = new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(10, "600s"),
    });
    // Per user, not per IP: MCP calls come from the AI vendors' servers, so
    // many users share a few IPs. An agent chains several calls per turn.
    this.mcpLimit = new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(120, "60s"),
      prefix: "ratelimit:mcp",
    });
  }

  isEnabled(): boolean {
    return this.config.get<string>("RATELIMIT") === "ON";
  }

  async limitOrThrow(
    identifier: string,
    profile: RateLimitProfile = "default",
  ): Promise<void> {
    if (!this.isEnabled()) return;
    const limiter =
      profile === "ai"
        ? this.aiLimit
        : profile === "report"
          ? this.reportLimit
          : profile === "mcp"
            ? this.mcpLimit
            : this.defaultLimit;
    if (!limiter) {
      throw new ServiceUnavailableException(
        "Rate limiting is ON but Upstash is not configured",
      );
    }
    try {
      const { success } = await limiter.limit(identifier);
      if (!success) {
        throw new HttpException(
          "Rate limit reached wait for some time and try again.",
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    } catch (err) {
      if (err instanceof HttpException) {
        throw err;
      }
      this.logger.error("Rate limit upstream error", err);
      throw new HttpException(
        "Rate limit service unavailable, please try again later.",
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
  }
}
