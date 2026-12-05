import { createHmac } from "node:crypto";
import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

/** Domain-separates this HMAC from every other use of the shared secret. */
const SIGNING_CONTEXT = "buzrr:revalidate:public-quizzes:v1";
/** Coalesce bursts (bulk edits, a reorder of many rows) into one ping. */
const FLUSH_DELAY_MS = 500;
const TIMEOUT_MS = 5_000;

/** Signature the web route checks: HMAC-SHA256(secret, context + body). */
export function signRevalidation(secret: string, body: string): string {
  return createHmac("sha256", secret)
    .update(`${SIGNING_CONTEXT}\n${body}`)
    .digest("hex");
}

/**
 * The public Explore pages (`/`, `/explore`, `/explore/[id]`, sitemap) are
 * cached by the web app (`unstable_cache` + ISR). When a listed quiz stops
 * being listed or its public content changes, ping the web app so a takedown
 * or unpublish is visible at once rather than when the caches expire.
 *
 * Call only after the change has committed. Best effort and fire-and-forget:
 * a failed ping just leaves the time-based expiry (≤ a few minutes) in charge.
 * Signed with `BETTER_AUTH_SECRET`, which web and server already share.
 */
@Injectable()
export class PublicPagesRevalidator {
  private readonly logger = new Logger(PublicPagesRevalidator.name);
  private readonly url: string | null;
  private readonly secret: string;
  private pending = new Set<string>();
  private timer: NodeJS.Timeout | null = null;

  constructor(config: ConfigService) {
    // Where the web app is reachable from here: an internal URL if set (e.g.
    // `http://web:3000` in docker compose), else the public web origin
    // (`WEB_ORIGIN` may be a comma-separated CORS list: take the first).
    const base = (
      config.get<string>("WEB_INTERNAL_URL")?.trim() ||
      config.get<string>("WEB_ORIGIN")?.split(",")[0]?.trim() ||
      config.get<string>("APP_URL")?.trim() ||
      ""
    ).replace(/\/$/, "");
    this.secret = config.get<string>("BETTER_AUTH_SECRET")?.trim() ?? "";
    this.url =
      base && this.secret ? `${base}/api/revalidate/public-quizzes` : null;
  }

  /** Queue the quizzes whose public pages changed; flushed shortly after. */
  quizzesChanged(...quizIds: string[]): void {
    if (!this.url || quizIds.length === 0) return;
    for (const id of quizIds) this.pending.add(id);
    this.timer ??= setTimeout(() => void this.flush(), FLUSH_DELAY_MS);
    this.timer.unref?.();
  }

  private async flush(): Promise<void> {
    this.timer = null;
    const quizIds = [...this.pending];
    this.pending = new Set();
    if (!this.url || quizIds.length === 0) return;
    const body = JSON.stringify({ quizIds });
    try {
      const res = await fetch(this.url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-buzrr-signature": signRevalidation(this.secret, body),
        },
        body,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) {
        this.logger.warn(`Revalidation ping failed: HTTP ${res.status}`);
      }
    } catch (err) {
      this.logger.warn(
        `Revalidation ping failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
}
