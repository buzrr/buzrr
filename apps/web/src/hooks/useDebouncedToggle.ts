"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { DebouncedCommit } from "@/lib/debounced-commit";

/** How long a toggle waits for more clicks before it commits. */
export const TOGGLE_DEBOUNCE_MS = 400;

/**
 * An optimistic, debounced boolean (see `DebouncedCommit`). `serverValue` is
 * adopted whenever nothing is pending; `commit` receives only the final value.
 * A pending change is sent on unmount rather than dropped.
 */
export function useDebouncedToggle(opts: {
  serverValue: boolean;
  commit: (value: boolean) => Promise<unknown>;
  onError?: (err: unknown) => void;
  delayMs?: number;
}) {
  const [value, setValue] = useState(opts.serverValue);
  const commitRef = useRef(opts.commit);
  const onErrorRef = useRef(opts.onError);
  const serverRef = useRef(opts.serverValue);
  const delayMs = opts.delayMs ?? TOGGLE_DEBOUNCE_MS;
  const committerRef = useRef<DebouncedCommit<boolean> | null>(null);

  useEffect(() => {
    commitRef.current = opts.commit;
    onErrorRef.current = opts.onError;
  });

  // Created after mount (refs only read in callbacks); flushed on unmount.
  useEffect(() => {
    const committer = new DebouncedCommit<boolean>(serverRef.current, {
      commit: (v) => commitRef.current(v),
      delayMs,
      onChange: setValue,
      onError: (err) => onErrorRef.current?.(err),
    });
    committerRef.current = committer;
    return () => {
      committerRef.current = null;
      void committer.flush();
    };
  }, [delayMs]);

  useEffect(() => {
    serverRef.current = opts.serverValue;
    committerRef.current?.sync(opts.serverValue);
  }, [opts.serverValue]);

  const set = useCallback((next: boolean) => {
    committerRef.current?.set(next);
  }, []);
  const toggle = useCallback(() => {
    const committer = committerRef.current;
    if (committer) committer.set(!committer.value);
  }, []);

  return { value, set, toggle };
}
