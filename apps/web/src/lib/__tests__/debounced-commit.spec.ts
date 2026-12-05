import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DebouncedCommit } from "../debounced-commit";

function setup(initial = false) {
  const sent: boolean[] = [];
  const shown: boolean[] = [];
  let fail = false;
  let release: (() => void) | null = null;
  let hold = false;
  const errors: unknown[] = [];
  const committer = new DebouncedCommit(initial, {
    delayMs: 400,
    commit: async (v) => {
      sent.push(v);
      if (hold) await new Promise<void>((r) => (release = r));
      if (fail) throw new Error("boom");
    },
    onChange: (v) => shown.push(v),
    onError: (e) => errors.push(e),
  });
  return {
    committer,
    sent,
    shown,
    errors,
    failNext: () => (fail = true),
    holdNext: () => (hold = true),
    release: () => {
      hold = false;
      release?.();
    },
  };
}

describe("DebouncedCommit", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("sends only the final value of a burst", async () => {
    const t = setup();
    for (let i = 0; i < 5; i++) t.committer.set(!t.committer.value);
    expect(t.committer.value).toBe(true); // optimistic
    await vi.advanceTimersByTimeAsync(400);
    expect(t.sent).toEqual([true]);
  });

  it("sends nothing when a burst ends where it started", async () => {
    const t = setup();
    for (let i = 0; i < 4; i++) t.committer.set(!t.committer.value);
    await vi.advanceTimersByTimeAsync(1000);
    expect(t.sent).toEqual([]);
  });

  it("restarts the wait on each change", async () => {
    const t = setup();
    t.committer.set(true);
    await vi.advanceTimersByTimeAsync(300);
    t.committer.set(false);
    t.committer.set(true);
    await vi.advanceTimersByTimeAsync(300);
    expect(t.sent).toEqual([]);
    await vi.advanceTimersByTimeAsync(100);
    expect(t.sent).toEqual([true]);
  });

  it("reverts to the confirmed value on failure", async () => {
    const t = setup();
    t.failNext();
    t.committer.set(true);
    await vi.advanceTimersByTimeAsync(400);
    expect(t.committer.value).toBe(false);
    expect(t.shown.at(-1)).toBe(false);
    expect(t.errors).toHaveLength(1);
  });

  it("queues a change made while a request is in flight", async () => {
    const t = setup();
    t.holdNext();
    t.committer.set(true);
    await vi.advanceTimersByTimeAsync(400);
    expect(t.sent).toEqual([true]);
    t.committer.set(false);
    await vi.advanceTimersByTimeAsync(400); // timer fires while in flight
    expect(t.sent).toEqual([true]);
    t.release();
    await vi.advanceTimersByTimeAsync(0);
    expect(t.sent).toEqual([true, false]);
  });

  it("flush sends a pending change immediately", async () => {
    const t = setup();
    t.committer.set(true);
    await t.committer.flush();
    expect(t.sent).toEqual([true]);
  });

  it("adopts server values only when idle", async () => {
    const t = setup();
    t.committer.sync(true);
    expect(t.committer.value).toBe(true);
    t.committer.set(false);
    t.committer.sync(true); // pending: ignored
    expect(t.committer.value).toBe(false);
    await vi.advanceTimersByTimeAsync(400);
    expect(t.sent).toEqual([false]);
  });
});
