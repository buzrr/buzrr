import { beforeEach, describe, expect, it, vi } from "vitest";
import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";

/**
 * resolveSession's three paths, against real Better Auth cookies. `./auth`
 * (the full Better Auth instance) is mocked so each test can tell whether
 * it was loaded at all — not loading it is the point of the fast paths.
 */

const SECRET = "test-secret-0123456789-abcdefghijklmnop-XYZ";

vi.mock("server-only", () => ({}));

const realAuth = betterAuth({
  baseURL: "http://localhost:3000",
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

const loads = vi.hoisted(() => ({ count: 0 }));
vi.mock("../auth", () => {
  loads.count += 1;
  return { auth: realAuth };
});

function cookieHeader(res: Headers): Headers {
  const pairs = res.getSetCookie().map((c) => c.split(";")[0]!);
  return new Headers({ cookie: pairs.join("; ") });
}

async function signedIn(email: string): Promise<Headers> {
  const { headers } = await realAuth.api.signUpEmail({
    body: { email, password: "password-1234", name: "Tester" },
    returnHeaders: true,
  });
  return cookieHeader(headers);
}

beforeEach(() => {
  vi.resetModules();
  loads.count = 0;
  process.env.BETTER_AUTH_SECRET = SECRET;
  process.env.BETTER_AUTH_URL = "http://localhost:3000";
});

async function resolve(h: Headers) {
  const { resolveSession } = await import("../session");
  return resolveSession(h);
}

describe("resolveSession", () => {
  it("answers signed out without loading Better Auth when there's no session token", async () => {
    const result = await resolve(new Headers({ cookie: "theme=dark" }));
    expect(result).toEqual({ session: null, setCookies: [] });
    expect(loads.count).toBe(0);
  });

  it("serves a valid cookie cache without loading Better Auth", async () => {
    const h = await signedIn("fast@example.com");
    const { session, setCookies } = await resolve(h);
    expect(session?.user.email).toBe("fast@example.com");
    expect(session?.source).toBe("cookie");
    expect(typeof session?.user.createdAt).toBe("string");
    expect(setCookies).toEqual([]);
    expect(loads.count).toBe(0);
  });

  it("falls back to Better Auth without a cache, and returns its refreshed cookie", async () => {
    const all = await signedIn("slow@example.com");
    // Keep only the session token: the cookie cache has "expired".
    const tokenOnly = new Headers({
      cookie: all
        .get("cookie")!
        .split("; ")
        .filter((p) => p.startsWith("better-auth.session_token="))
        .join("; "),
    });
    const { session, setCookies } = await resolve(tokenOnly);
    expect(loads.count).toBe(1);
    expect(session?.user.email).toBe("slow@example.com");
    expect(session?.source).toBe("database");
    expect(
      setCookies.some((c) => c.startsWith("better-auth.session_data=")),
    ).toBe(true);
  });

  it("treats a bogus session token as signed out", async () => {
    const { session } = await resolve(
      new Headers({ cookie: "better-auth.session_token=forged.value" }),
    );
    expect(session).toBeNull();
  });
});
