import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import {
  SESSION_QUERY_KEY,
  announceSessionChange,
  watchOtherTabs,
} from "../useAuthSession";

/**
 * Cross-tab session sync over Better Auth's real channel. Node has no
 * window, so a minimal one stands in: `announceSessionChange` writes the
 * message to localStorage, and the test delivers it as the `storage` event
 * a second tab would receive.
 */

const CHANNEL_KEY = "better-auth.message";
let store: Map<string, string>;

beforeEach(() => {
  store = new Map();
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("localStorage", {
    setItem: (k: string, v: string) => store.set(k, v),
    getItem: (k: string) => store.get(k) ?? null,
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** What another tab sees after this one called `announceSessionChange`. */
function deliverToOtherTab(): void {
  const event = Object.assign(new Event("storage"), {
    key: CHANNEL_KEY,
    newValue: store.get(CHANNEL_KEY) ?? null,
  });
  window.dispatchEvent(event);
}

function spyClient() {
  const client = new QueryClient();
  const invalidate = vi
    .spyOn(client, "invalidateQueries")
    .mockResolvedValue(undefined);
  return { client, invalidate };
}

describe("cross-tab session sync", () => {
  it.each(["signout", "updateUser", "getSession"] as const)(
    "re-reads the session when another tab announces %s",
    (trigger) => {
      const { client, invalidate } = spyClient();
      const stop = watchOtherTabs(client);
      announceSessionChange(trigger);
      deliverToOtherTab();
      expect(invalidate).toHaveBeenCalledWith({ queryKey: SESSION_QUERY_KEY });
      stop();
    },
  );

  it("writes Better Auth's message format", () => {
    announceSessionChange("signout");
    const message = JSON.parse(store.get(CHANNEL_KEY)!);
    expect(message).toMatchObject({
      event: "session",
      data: { trigger: "signout" },
    });
  });

  it("shares one listener across components and stops with the last", () => {
    const { client, invalidate } = spyClient();
    const stopA = watchOtherTabs(client);
    const stopB = watchOtherTabs(client);

    announceSessionChange("signout");
    deliverToOtherTab();
    expect(invalidate).toHaveBeenCalledTimes(1);

    stopA();
    announceSessionChange("updateUser");
    deliverToOtherTab();
    expect(invalidate).toHaveBeenCalledTimes(2);

    stopB();
    announceSessionChange("signout");
    deliverToOtherTab();
    expect(invalidate).toHaveBeenCalledTimes(2);
  });

  it("ignores unrelated storage keys", () => {
    const { client, invalidate } = spyClient();
    const stop = watchOtherTabs(client);
    window.dispatchEvent(
      Object.assign(new Event("storage"), { key: "theme", newValue: "dark" }),
    );
    expect(invalidate).not.toHaveBeenCalled();
    stop();
  });
});
