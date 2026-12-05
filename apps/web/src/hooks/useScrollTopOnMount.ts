"use client";

import { useLayoutEffect } from "react";

/**
 * Start the page at the top. Next.js only scrolls a new route into view if
 * its first element is off-screen, so a page under a shared layout (and a
 * window-scrolled virtual list) can otherwise open part-way down.
 */
export function useScrollTopOnMount() {
  useLayoutEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, []);
}
