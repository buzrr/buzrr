"use client";

import { useModerationCountsQuery } from "@/lib/modules/moderation/hooks";

/** Sidebar badge: everything waiting in the Review Hub. Admin roles only. */
export default function ReviewHubNavBadge() {
  const counts = useModerationCountsQuery();
  const total =
    (counts.data?.quizzesPending ?? 0) + (counts.data?.pending ?? 0);
  if (total === 0) return null;
  return (
    <span
      className="ml-auto rounded-full bg-[#ef7f4d] px-1.5 text-xs font-bold tabular-nums text-white"
      aria-label={`${total} waiting for review`}
    >
      {total > 99 ? "99+" : total}
    </span>
  );
}
