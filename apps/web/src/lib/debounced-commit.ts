/**
 * Debounced, optimistic commits of a value (a like, a public toggle).
 *
 * Each `set` shows the new value at once and restarts the timer. When it
 * fires, only the *final* value is sent, and only if it differs from what
 * the server last confirmed — five rapid clicks are at most one request, an
 * even number of clicks is none. One request is in flight at a time; a change
 * made meanwhile is sent after it settles. A failed commit reverts to the
 * last confirmed value.
 *
 * Framework-free so it can be tested with fake timers; `useDebouncedToggle`
 * wraps it for React.
 */
export class DebouncedCommit<T> {
  private confirmed: T;
  private desired: T;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private inFlight = false;

  constructor(
    initial: T,
    private readonly opts: {
      commit: (value: T) => Promise<unknown>;
      delayMs: number;
      /** The value to show changed (optimistic set, or a revert). */
      onChange: (value: T) => void;
      onError?: (err: unknown) => void;
    },
  ) {
    this.confirmed = initial;
    this.desired = initial;
  }

  get value(): T {
    return this.desired;
  }

  /** Nothing queued or in flight. */
  get idle(): boolean {
    return this.timer === null && !this.inFlight;
  }

  set(value: T): void {
    this.desired = value;
    this.opts.onChange(value);
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.flush();
    }, this.opts.delayMs);
  }

  /**
   * Adopt a fresh server value. While a change is pending only the baseline
   * moves (so the flush compares against what the server now holds); the
   * shown value waits until nothing is pending.
   */
  sync(serverValue: T): void {
    this.confirmed = serverValue;
    if (!this.idle) return;
    if (this.desired !== serverValue) {
      this.desired = serverValue;
      this.opts.onChange(serverValue);
    }
  }

  /** Send now (e.g. on unmount) instead of waiting for the timer. */
  async flush(): Promise<void> {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.inFlight) return; // re-checked when the request settles
    const target = this.desired;
    if (target === this.confirmed) return;

    this.inFlight = true;
    try {
      await this.opts.commit(target);
      this.confirmed = target;
    } catch (err) {
      this.desired = this.confirmed;
      this.opts.onChange(this.confirmed);
      this.opts.onError?.(err);
    } finally {
      this.inFlight = false;
    }
    // Changed while the request was out, and no timer will pick it up.
    if (this.desired !== this.confirmed && this.timer === null) {
      await this.flush();
    }
  }
}
