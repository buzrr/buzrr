"use client";

import { useEffect, useRef, useState } from "react";

const DURATION_MS = 1600;

const format = (n: number) => `${n.toLocaleString("en-US")}+`;

/**
 * Counts from 0 up to `value` the first time it scrolls into view.
 *
 * The server renders the final value, so the HTML (crawlers, no-JS) always
 * carries the real number. After hydration it resets to 0 only if it is still
 * off screen, so nothing visibly jumps. Already visible or reduced motion:
 * the final value stays put. Screen readers get only the final value.
 */
export default function CountUp({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  // Animation progress 0–1; null when idle, so the current `value` is shown
  // as is and a changed value applies even when the animation is skipped.
  const [progress, setProgress] = useState<number | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const rect = el.getBoundingClientRect();
    if (rect.top < window.innerHeight && rect.bottom > 0) return;

    setProgress(0);
    let frame = 0;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        const start = performance.now();
        const tick = (now: number) => {
          const t = Math.min((now - start) / DURATION_MS, 1);
          const eased = 1 - (1 - t) ** 3;
          setProgress(t < 1 ? eased : null);
          if (t < 1) frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
      },
      { threshold: 0.5 },
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      setProgress(null);
    };
  }, [value]);

  return (
    <>
      <span ref={ref} aria-hidden className="tabular-nums">
        {format(progress === null ? value : Math.round(value * progress))}
      </span>
      <span className="sr-only">{format(value)}</span>
    </>
  );
}
