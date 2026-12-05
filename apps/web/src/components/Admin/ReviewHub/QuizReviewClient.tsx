"use client";

import clsx from "clsx";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { LuBadgeCheck, LuHeart, LuSearch } from "react-icons/lu";
import type { QuizReviewItem, QuizReviewStatus } from "@buzrr/contract";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/Card";
import Skeleton from "@/components/ui/Skeleton";
import { useLoadMoreOnScroll } from "@/hooks/useLoadMoreOnScroll";
import { useWindowListVirtualizer } from "@/hooks/useWindowListVirtualizer";
import {
  useModerationCountsQuery,
  useQuizReviewsQuery,
} from "@/lib/modules/moderation/hooks";
import QuizReviewModal from "./QuizReviewModal";

const STATUS_TABS: { status: QuizReviewStatus; label: string }[] = [
  { status: "pending", label: "Pending" },
  { status: "approved", label: "Listed" },
  { status: "rejected", label: "Rejected" },
];

const EMPTY_TEXT: Record<QuizReviewStatus, string> = {
  pending: "No quizzes waiting for review.",
  approved: "No quizzes listed in Explore yet.",
  rejected: "No rejected quizzes.",
};

function relativeTime(iso: string | null) {
  if (!iso) return "";
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (mins < 60) return `${Math.max(1, mins)}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

/** "Q3 edited, 2 new" — what a re-review covers. */
export function changeSummary(item: QuizReviewItem) {
  const parts: string[] = [];
  if (item.newQuestions) parts.push(`${item.newQuestions} new`);
  if (item.editedQuestions) parts.push(`${item.editedQuestions} edited`);
  return parts.length
    ? `${parts.join(", ")} since last review`
    : "Title or description changed";
}

function QuizRow({
  item,
  onOpen,
}: {
  item: QuizReviewItem;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="w-full text-left rounded-2xl border p-4 bg-light-bg dark:bg-card-dark border-lprimary/15 dark:border-white/5 hover:border-lprimary dark:hover:border-dprimary transition-colors cursor-pointer"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-bold text-dark dark:text-white break-words">
          {item.title}
        </span>
        {item.isOfficial && (
          <Badge tone="info">
            <LuBadgeCheck size={12} aria-hidden /> Official
          </Badge>
        )}
        {item.status === "pending" && item.isReReview && (
          <Badge tone="warning">Re-review</Badge>
        )}
        <span className="ml-auto text-xs text-off-dark dark:text-muted-dark">
          {relativeTime(
            item.status === "pending" ? item.requestedAt : item.reviewedAt,
          )}
        </span>
      </div>
      <p className="mt-1 text-sm text-off-dark dark:text-muted-dark">
        {item.owner.name || item.owner.email} · {item.questionCount} question
        {item.questionCount === 1 ? "" : "s"}
        {item.duelPending > 0 && ` · ${item.duelPending} duel-eligible pending`}
        {item.status === "approved" && (
          <span className="inline-flex items-center gap-1 ml-2">
            <LuHeart size={12} aria-hidden /> {item.likeCount}
          </span>
        )}
      </p>
      {item.status === "pending" && item.isReReview && (
        <p className="mt-1 text-xs font-semibold text-[#c9821f]">
          {changeSummary(item)}
        </p>
      )}
      {item.status === "rejected" && item.note && (
        <p className="mt-1 text-xs text-red-light dark:text-red-dark">
          Note: {item.note}
        </p>
      )}
    </button>
  );
}

/** Review Hub "Quizzes" tab: the Explore listing queue, one status per tab. */
export default function QuizReviewClient({
  status,
}: {
  status: QuizReviewStatus;
}) {
  const counts = useModerationCountsQuery();
  const [input, setInput] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setQ(input.trim()), 300);
    return () => clearTimeout(t);
  }, [input]);

  const query = useQuizReviewsQuery(status, q);
  const items = useMemo(
    () => query.data?.pages.flatMap((p) => p.items) ?? [],
    [query.data],
  );
  const [openId, setOpenId] = useState<string | null>(null);
  const { listRef, virtualizer, scrollMargin } = useWindowListVirtualizer({
    count: items.length,
    estimateSize: 96,
    gap: 12,
  });
  const sentinel = useLoadMoreOnScroll({
    // After a failed page, wait for the Retry button rather than looping.
    hasMore: Boolean(query.hasNextPage) && !query.isFetchNextPageError,
    loading: query.isFetchingNextPage,
    loadMore: () => void query.fetchNextPage(),
  });

  return (
    <div className="mt-4 flex flex-col gap-4">
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <nav
          aria-label="Quiz review status"
          className="inline-flex max-w-full overflow-x-auto rounded-xl bg-lprimary/5 dark:bg-white/5 p-1"
        >
          {STATUS_TABS.map((tab) => {
            const active = tab.status === status;
            const count =
              tab.status === "pending"
                ? counts.data?.quizzesPending
                : undefined;
            return (
              <Link
                key={tab.status}
                aria-current={active ? "page" : undefined}
                href={`/admin/moderation?status=${tab.status}`}
                className={clsx(
                  "flex items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-semibold transition-colors",
                  active
                    ? "bg-white dark:bg-card-dark shadow-sm text-lprimary dark:text-dprimary"
                    : "text-dark/60 dark:text-white/60 hover:text-dark dark:hover:text-white",
                )}
              >
                {tab.label}
                {count !== undefined && (
                  <span className="rounded-full bg-lprimary/10 dark:bg-white/10 px-1.5 text-xs tabular-nums">
                    {count}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
        <label className="relative flex-1 sm:max-w-xs sm:ml-auto">
          <span className="sr-only">Search quizzes</span>
          <LuSearch
            size={16}
            aria-hidden
            className="absolute left-3 top-1/2 -translate-y-1/2 text-off-dark dark:text-muted-dark"
          />
          <input
            type="search"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Search by title"
            maxLength={100}
            className="w-full rounded-xl border border-lprimary/15 dark:border-white/10 bg-light-bg dark:bg-card-dark pl-9 pr-3 py-2 text-sm text-dark dark:text-white outline-none focus:border-dprimary"
          />
        </label>
      </div>

      {query.isPending ? (
        Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-[88px] rounded-2xl" />
        ))
      ) : query.isError && items.length === 0 ? (
        <EmptyState
          title="Couldn't load quizzes"
          action={
            <button
              type="button"
              onClick={() => void query.refetch()}
              className="rounded-lg px-4 py-2 text-sm font-semibold bg-lprimary text-white dark:bg-dprimary dark:text-dark cursor-pointer"
            >
              Try again
            </button>
          }
        />
      ) : items.length === 0 ? (
        <EmptyState title={q ? `Nothing matches “${q}”` : EMPTY_TEXT[status]} />
      ) : (
        <ul
          ref={listRef}
          className="relative"
          style={{ height: virtualizer.getTotalSize() }}
        >
          {virtualizer.getVirtualItems().map((row) => {
            const item = items[row.index]!;
            return (
              <li
                key={item.id}
                data-index={row.index}
                ref={virtualizer.measureElement}
                style={{ top: row.start - scrollMargin }}
                className="absolute inset-x-0"
              >
                <QuizRow item={item} onOpen={() => setOpenId(item.id)} />
              </li>
            );
          })}
        </ul>
      )}
      <div ref={sentinel} aria-hidden />
      {query.isFetchingNextPage && (
        <p className="text-center text-sm text-off-dark dark:text-muted-dark">
          Loading more…
        </p>
      )}
      {query.isFetchNextPageError && !query.isFetchingNextPage && (
        <button
          type="button"
          onClick={() => void query.fetchNextPage()}
          className="mx-auto rounded-lg px-4 py-2 text-sm font-semibold text-lprimary dark:text-dprimary cursor-pointer"
        >
          Couldn&apos;t load more — retry
        </button>
      )}

      <QuizReviewModal quizId={openId} onClose={() => setOpenId(null)} />
    </div>
  );
}
