"use client";

import {
  useInfiniteQuery,
  useQueries,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import {
  PUBLIC_QUIZ_PAGE_SIZE,
  type LikeState,
  type LikedIds,
  type PublicQuizPage,
  type PublicQuizPreview,
  type PublicQuizQuestionsPage,
  type PublicQuizSort,
} from "@buzrr/contract";
import { queryKeys } from "@/lib/modules/query-keys";
import { publicQuizzesApi } from "./api";

/** Explore: approved public quizzes, a page at a time (loads more on scroll). */
export function usePublicQuizzesInfiniteQuery(
  sort: PublicQuizSort,
  q: string,
  initialPage?: PublicQuizPage,
) {
  return useInfiniteQuery({
    queryKey: queryKeys.publicQuizzes.list(sort, q),
    queryFn: ({ pageParam }: { pageParam: string | undefined }) =>
      publicQuizzesApi.list({
        sort,
        q: q || undefined,
        cursor: pageParam,
        limit: PUBLIC_QUIZ_PAGE_SIZE,
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    // Server-rendered first page for the default view (public /explore).
    // It comes from a cache that likes don't refresh (up to 5 min old), so
    // mark it stale at once: shown immediately, then refetched with live
    // counts — otherwise a viewer's own like shows as active with the old count.
    ...(initialPage
      ? {
          initialData: {
            pages: [initialPage],
            pageParams: [undefined],
          } satisfies InfiniteData<PublicQuizPage, string | undefined>,
          initialDataUpdatedAt: 0,
        }
      : {}),
    staleTime: 60_000,
  });
}

export function usePublicQuizQuery(
  quizId: string,
  initialData?: PublicQuizPreview,
) {
  return useQuery({
    queryKey: queryKeys.publicQuizzes.preview(quizId),
    queryFn: () => publicQuizzesApi.get(quizId),
    initialData,
    // Server-rendered from a cache likes don't refresh: refetch on mount.
    initialDataUpdatedAt: 0,
    staleTime: 60_000,
  });
}

/** A listed quiz's question titles, a page at a time. */
export function usePublicQuizQuestionsInfiniteQuery(
  quizId: string,
  initialPage?: PublicQuizQuestionsPage,
) {
  return useInfiniteQuery({
    queryKey: queryKeys.publicQuizzes.questions(quizId),
    queryFn: ({ pageParam }: { pageParam: string | undefined }) =>
      publicQuizzesApi.questions(quizId, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    ...(initialPage
      ? {
          initialData: {
            pages: [initialPage],
            pageParams: [undefined],
          } satisfies InfiniteData<PublicQuizQuestionsPage, string | undefined>,
        }
      : {}),
    staleTime: 60_000,
  });
}

/**
 * Which of the given quiz ids the signed-in user liked: one small lookup per
 * page of ids, so the (cacheable) list itself never depends on the viewer.
 */
export function useLikedSet(
  idGroups: string[][],
  /** The signed-in viewer; liked state is never shared across accounts. */
  viewerId: string | undefined,
) {
  const results = useQueries({
    queries: idGroups.map((ids) => ({
      queryKey: queryKeys.publicQuizzes.liked(viewerId ?? "", ids.join(",")),
      queryFn: () => publicQuizzesApi.likedIds(ids),
      enabled: Boolean(viewerId) && ids.length > 0,
      staleTime: 5 * 60_000,
    })),
  });
  // Unresolved: still loading, or failed (its liked state is unknown).
  const unresolvedOf = (r: (typeof results)[number]) =>
    r.isLoading || r.isError;
  const ready = !results.some(unresolvedOf);
  const key = results
    .map((r) => `${unresolvedOf(r) ? "?" : ""}${r.data?.ids.join(",") ?? ""}`)
    .join("|");
  const { set, unresolved } = useMemo(
    () => ({
      set: new Set(results.flatMap((r) => r.data?.ids ?? [])),
      unresolved: new Set(
        results.flatMap((r, i) => (unresolvedOf(r) ? idGroups[i]! : [])),
      ),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` captures the data
    [key],
  );
  return { liked: set, ready, unresolved };
}

/**
 * Commit a like and fold the server's answer into every cached view (list
 * pages, preview, liked lookups) without refetching the list.
 */
export function useCommitLike() {
  const queryClient = useQueryClient();
  return useCallback(
    async (quizId: string, liked: boolean): Promise<LikeState> => {
      let state: LikeState;
      try {
        state = await publicQuizzesApi.setLiked(quizId, liked);
      } catch (err) {
        // The write may have landed anyway (e.g. a timeout): refetch the
        // views that show it rather than trust the optimistic revert.
        void queryClient.invalidateQueries({
          queryKey: queryKeys.publicQuizzes.lists,
        });
        void queryClient.invalidateQueries({
          queryKey: queryKeys.publicQuizzes.preview(quizId),
        });
        void queryClient.invalidateQueries({
          queryKey: ["publicQuizzes", "liked"],
        });
        throw err;
      }
      // A list/preview GET already in flight may have read the old count and
      // would land after this write: cancel it, apply the answer, then refetch.
      const lists = { queryKey: queryKeys.publicQuizzes.lists };
      const preview = { queryKey: queryKeys.publicQuizzes.preview(quizId) };
      const filters: { queryKey: readonly unknown[] }[] = [lists, preview];
      const stale = filters.filter((f) => queryClient.isFetching(f) > 0);
      await Promise.all(stale.map((f) => queryClient.cancelQueries(f)));
      queryClient.setQueriesData<InfiniteData<PublicQuizPage>>(
        lists,
        (data) =>
          data && {
            ...data,
            pages: data.pages.map((page) => ({
              ...page,
              items: page.items.map((item) =>
                item.id === quizId
                  ? { ...item, likeCount: state.likeCount }
                  : item,
              ),
            })),
          },
      );
      queryClient.setQueryData<PublicQuizPreview>(
        preview.queryKey,
        (data) => data && { ...data, likeCount: state.likeCount },
      );
      queryClient.setQueriesData<LikedIds>(
        { queryKey: ["publicQuizzes", "liked"] },
        (data) => {
          if (!data) return data;
          const without = data.ids.filter((id) => id !== quizId);
          return { ids: state.liked ? [...without, quizId] : without };
        },
      );
      for (const f of stale) void queryClient.invalidateQueries(f);
      return state;
    },
    [queryClient],
  );
}
