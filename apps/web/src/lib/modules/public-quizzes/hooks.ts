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
    ...(initialPage
      ? {
          initialData: {
            pages: [initialPage],
            pageParams: [undefined],
          } satisfies InfiniteData<PublicQuizPage, string | undefined>,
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
export function useLikedSet(idGroups: string[][], enabled: boolean) {
  const results = useQueries({
    queries: idGroups.map((ids) => ({
      queryKey: queryKeys.publicQuizzes.liked(ids.join(",")),
      queryFn: () => publicQuizzesApi.likedIds(ids),
      enabled: enabled && ids.length > 0,
      staleTime: 5 * 60_000,
    })),
  });
  const ready = results.every((r) => !r.isLoading);
  const key = results.map((r) => r.data?.ids.join(",") ?? "").join("|");
  const set = useMemo(
    () => new Set(results.flatMap((r) => r.data?.ids ?? [])),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` captures the data
    [key],
  );
  return { liked: set, ready };
}

/**
 * Commit a like and fold the server's answer into every cached view (list
 * pages, preview, liked lookups) without refetching the list.
 */
export function useCommitLike() {
  const queryClient = useQueryClient();
  return useCallback(
    async (quizId: string, liked: boolean): Promise<LikeState> => {
      const state = await publicQuizzesApi.setLiked(quizId, liked);
      queryClient.setQueriesData<InfiniteData<PublicQuizPage>>(
        { queryKey: queryKeys.publicQuizzes.lists },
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
        queryKeys.publicQuizzes.preview(quizId),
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
      return state;
    },
    [queryClient],
  );
}
