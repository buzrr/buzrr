"use client";

import { useEffect, useMemo, useState } from "react";
import { LuSearch } from "react-icons/lu";
import type { PublicQuizPage, PublicQuizSort } from "@buzrr/contract";
import { EmptyState } from "@/components/ui/Card";
import { Segmented } from "@/components/ui/Segmented";
import Skeleton from "@/components/ui/Skeleton";
import { useLoadMoreOnScroll } from "@/hooks/useLoadMoreOnScroll";
import {
  useMediaQuery,
  useWindowListVirtualizer,
} from "@/hooks/useWindowListVirtualizer";
import { useAuthSession } from "@/hooks/useAuthSession";
import { useScrollTopOnMount } from "@/hooks/useScrollTopOnMount";
import {
  useLikedSet,
  usePublicQuizzesInfiniteQuery,
} from "@/lib/modules/public-quizzes/hooks";
import PublicQuizCard from "./PublicQuizCard";
import type { ExploreBase } from "./paths";

const SEARCH_DEBOUNCE_MS = 300;
/** Cards in the pre-measurement (server-rendered) grid: about two pages. */
const STATIC_CARD_LIMIT = 24;

const SORTS = [
  { value: "top", label: "Top" },
  { value: "new", label: "New" },
] as const satisfies readonly { value: PublicQuizSort; label: string }[];

/** One virtual row of 1–3 cards; the grid's columns follow the breakpoints. */
function VirtualRows({
  items,
  columns,
  base,
  liked,
  unresolved,
}: {
  items: PublicQuizPage["items"];
  columns: number;
  base: ExploreBase;
  liked: Set<string>;
  /** Ids whose liked state isn't known yet: their like stays disabled. */
  unresolved: Set<string>;
}) {
  const rows = useMemo(() => {
    const out: PublicQuizPage["items"][] = [];
    for (let i = 0; i < items.length; i += columns) {
      out.push(items.slice(i, i + columns));
    }
    return out;
  }, [items, columns]);
  const { listRef, virtualizer, scrollMargin } = useWindowListVirtualizer({
    count: rows.length,
    estimateSize: 200,
    gap: 16,
  });
  const virtualRows = virtualizer.getVirtualItems();

  // Server render (and the first client frame) has no viewport to measure:
  // render the first cards as a plain grid so the HTML carries their titles
  // and links for crawlers and no-JS visitors.
  if (virtualRows.length === 0 && items.length > 0) {
    return (
      <div ref={listRef} className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {items.slice(0, STATIC_CARD_LIMIT).map((quiz) => (
          <PublicQuizCard
            key={quiz.id}
            quiz={quiz}
            base={base}
            liked={liked.has(quiz.id)}
            likedReady={!unresolved.has(quiz.id)}
          />
        ))}
      </div>
    );
  }

  return (
    <div
      ref={listRef}
      className="relative w-full"
      style={{ height: virtualizer.getTotalSize() }}
    >
      {virtualRows.map((row) => (
        <div
          key={row.index}
          data-index={row.index}
          ref={virtualizer.measureElement}
          className="absolute left-0 w-full grid gap-4"
          style={{
            top: row.start - scrollMargin,
            gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
          }}
        >
          {rows[row.index]!.map((quiz) => (
            <PublicQuizCard
              key={quiz.id}
              quiz={quiz}
              base={base}
              liked={liked.has(quiz.id)}
              likedReady={!unresolved.has(quiz.id)}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

/**
 * The public quiz library: search, Top/New, and an infinite virtualized grid.
 * `initialPage` is the server-rendered first page of the default view.
 */
export default function ExploreClient(props: {
  base: ExploreBase;
  initialPage?: PublicQuizPage;
}) {
  useScrollTopOnMount();
  const [sort, setSort] = useState<PublicQuizSort>("top");
  const [input, setInput] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setQ(input.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [input]);

  const isDefaultView = sort === "top" && q === "";
  const query = usePublicQuizzesInfiniteQuery(
    sort,
    q,
    isDefaultView ? props.initialPage : undefined,
  );
  const pages = query.data?.pages;
  const items = useMemo(() => {
    // Likes can move a quiz across a page boundary between fetches.
    const seen = new Set<string>();
    return (pages ?? [])
      .flatMap((p) => p.items)
      .filter((item) =>
        seen.has(item.id) ? false : (seen.add(item.id), true),
      );
  }, [pages]);

  const { data: session } = useAuthSession();
  const idGroups = useMemo(
    () => (pages ?? []).map((p) => p.items.map((i) => i.id)),
    [pages],
  );
  const { liked, unresolved } = useLikedSet(idGroups, session?.user.id);

  const isMd = useMediaQuery("(min-width: 768px)");
  const isLg = useMediaQuery("(min-width: 1024px)");
  const columns = isLg ? 3 : isMd ? 2 : 1;

  const sentinel = useLoadMoreOnScroll({
    // After a failed page, wait for the retry button rather than looping.
    hasMore: Boolean(query.hasNextPage) && !query.isFetchNextPageError,
    // Any fetch, not only a next page: page 2 waits for the mount refresh
    // of the server-rendered first page (fetchNextPage would cancel it),
    // including while that refresh is paused offline.
    loading: query.fetchStatus !== "idle",
    loadMore: () => void query.fetchNextPage(),
  });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <label className="relative flex-1">
          <span className="sr-only">Search public quizzes</span>
          <LuSearch
            size={16}
            aria-hidden
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-off-dark dark:text-muted-dark"
          />
          <input
            type="search"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Search quizzes"
            maxLength={100}
            className="w-full rounded-xl border border-lprimary/15 dark:border-white/10 bg-light-bg dark:bg-card-dark pl-10 pr-4 py-2.5 text-sm text-dark dark:text-white outline-none focus:border-dprimary"
          />
        </label>
        <Segmented
          label="Sort quizzes"
          value={sort}
          options={SORTS}
          onChange={setSort}
        />
      </div>

      {query.isPending ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-[180px] rounded-[18px]" />
          ))}
        </div>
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
        <EmptyState
          title={q ? `No quizzes match “${q}”` : "No public quizzes yet"}
          hint={
            q
              ? "Try a different word."
              : "Make one of your quizzes public and it'll show up here once it's reviewed."
          }
        />
      ) : (
        <VirtualRows
          key={columns}
          items={items}
          columns={columns}
          base={props.base}
          liked={liked}
          unresolved={unresolved}
        />
      )}

      <div ref={sentinel} aria-hidden />
      {query.isFetchingNextPage && (
        <p className="text-center text-sm text-off-dark dark:text-muted-dark">
          Loading more…
        </p>
      )}
      {query.isFetchNextPageError && (
        <button
          type="button"
          onClick={() => void query.fetchNextPage()}
          className="mx-auto rounded-lg px-4 py-2 text-sm font-semibold text-lprimary dark:text-dprimary cursor-pointer"
        >
          Couldn&apos;t load more — retry
        </button>
      )}
    </div>
  );
}
