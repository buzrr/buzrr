"use client";

import clsx from "clsx";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ModerationCounts } from "@buzrr/contract";
import { useModerationCountsQuery } from "@/lib/modules/moderation/hooks";

const TABS: readonly {
  href: string;
  label: string;
  count?: keyof ModerationCounts;
}[] = [
  { href: "/admin/moderation", label: "Quizzes", count: "quizzesPending" },
  {
    href: "/admin/moderation/questions",
    label: "Duel questions",
    count: "pending",
  },
  { href: "/admin/moderation/upload", label: "Bulk upload" },
  { href: "/admin/moderation/categories", label: "Categories" },
];

/** Review Hub sections, each with its pending count. */
export default function ReviewHubTabs() {
  const pathname = usePathname();
  const counts = useModerationCountsQuery();
  return (
    <nav
      aria-label="Review Hub sections"
      className="mt-3 flex gap-1 overflow-x-auto border-b border-gray"
    >
      {TABS.map((tab) => {
        const active = pathname === tab.href;
        const count = tab.count ? counts.data?.[tab.count] : undefined;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={clsx(
              "-mb-px flex items-center gap-2 whitespace-nowrap border-b-2 px-3 py-2 text-sm font-semibold transition-colors",
              active
                ? "border-lprimary dark:border-dprimary text-lprimary dark:text-dprimary"
                : "border-transparent text-off-dark dark:text-off-white hover:text-dark dark:hover:text-white",
            )}
          >
            {tab.label}
            {count ? (
              <span
                className="rounded-full bg-lprimary/10 dark:bg-white/10 px-1.5 text-xs tabular-nums"
                aria-label={`${count} pending`}
              >
                {count}
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
