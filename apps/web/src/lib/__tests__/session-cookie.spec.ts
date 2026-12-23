import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { sessionFromCookieCache, usesSecureCookies } from "../session-cookie";

/**
 * Round trip against real Better Auth cookies: a memory-backed instance with
 * the same cookie cache settings as lib/auth.ts signs users up, and the fast
 * path must accept exactly what Better Auth's own getSession accepts.
 */

const SECRET = "test-secret-0123456789-abcdefghijklmnop-XYZ";
const BASE_URL = "http://localhost:3000";
const OPTS = { secret: SECRET, secure: false };

const auth = betterAuth({
  baseURL: BASE_URL,
  secret: SECRET,
  database: memoryAdapter({
    user: [],
    session: [],
    account: [],
    verification: [],
  }),
  emailAndPassword: { enabled: true },
  session: { cookieCache: { enabled: true, maxAge: 30 * 60 } },
  logger: { disabled: true },
});

/** Turn a response's Set-Cookie headers into a request Cookie header. */
function cookieHeader(res: Headers): Headers {
  const pairs = res.getSetCookie().map((c) => c.split(";")[0]!);
  return new Headers({ cookie: pairs.join("; ") });
}

function cookie(headers: Headers, name: string): string {
  const pair = (headers.get("cookie") ?? "")
    .split("; ")
    .find((p) => p.startsWith(`${name}=`));
  if (!pair) throw new Error(`no ${name} cookie`);
  return pair;
}

async function signUp(email: string): Promise<Headers> {
  const { headers } = await auth.api.signUpEmail({
    body: { email, password: "password-1234", name: email.split("@")[0]! },
    returnHeaders: true,
  });
  return cookieHeader(headers);
}

let alice: Headers;
let bob: Headers;

beforeAll(async () => {
  alice = await signUp("alice@example.com");
  bob = await signUp("bob@example.com");
});

afterEach(() => {
  vi.useRealTimers();
});

describe("sessionFromCookieCache", () => {
  it("reads the user Better Auth itself would return", async () => {
    const fast = await sessionFromCookieCache(alice, OPTS);
    const full = await auth.api.getSession({ headers: alice });
    expect(fast).not.toBeNull();
    expect(fast!.user.id).toBe(full!.user.id);
    expect(fast!.user.email).toBe("alice@example.com");
  });

  it("rejects a tampered session_data cookie", async () => {
    const data = cookie(alice, "better-auth.session_data");
    const payload = JSON.parse(
      Buffer.from(data.split("=")[1]!, "base64url").toString(),
    );
    payload.session.user.id = "someone-else";
    const forged = Buffer.from(JSON.stringify(payload)).toString("base64url");
    const headers = new Headers({
      cookie: `${cookie(alice, "better-auth.session_token")}; better-auth.session_data=${forged}`,
    });
    expect(await sessionFromCookieCache(headers, OPTS)).toBeNull();
  });

  it("rejects session_data without a session_token cookie", async () => {
    const headers = new Headers({
      cookie: cookie(alice, "better-auth.session_data"),
    });
    expect(await sessionFromCookieCache(headers, OPTS)).toBeNull();
  });

  it("rejects session_data paired with another session's token", async () => {
    const headers = new Headers({
      cookie: `${cookie(bob, "better-auth.session_token")}; ${cookie(alice, "better-auth.session_data")}`,
    });
    expect(await sessionFromCookieCache(headers, OPTS)).toBeNull();
  });

  it("rejects a cookie signed with another secret", async () => {
    expect(
      await sessionFromCookieCache(alice, {
        ...OPTS,
        secret: `${SECRET}-other`,
      }),
    ).toBeNull();
  });

  it("looks for __Secure- cookies when the site is https", async () => {
    expect(
      await sessionFromCookieCache(alice, { ...OPTS, secure: true }),
    ).toBeNull();
  });

  it("rejects the cache once it expires (30 minutes)", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 31 * 60 * 1000);
    expect(await sessionFromCookieCache(alice, OPTS)).toBeNull();
  });

  it("returns null with no cookies at all", async () => {
    expect(await sessionFromCookieCache(new Headers(), OPTS)).toBeNull();
  });
});

describe("usesSecureCookies", () => {
  it("follows the base URL scheme like Better Auth", () => {
    expect(usesSecureCookies("https://buzrr.example")).toBe(true);
    expect(usesSecureCookies("http://192.168.1.5:3000")).toBe(false);
    expect(usesSecureCookies(undefined)).toBe(false);
  });
});
