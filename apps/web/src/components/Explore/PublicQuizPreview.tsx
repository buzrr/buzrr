"use client";

import Link from "next/link";
import { useMemo } from "react";
import { LuArrowLeft, LuImage, LuPencil } from "react-icons/lu";
import type {
  PublicQuizPreview as PublicQuizPreviewData,
  PublicQuizQuestionsPage,
} from "@buzrr/contract";
import { quizMonogramStyle } from "@/lib/quiz-monogram";
import { QUESTION_TYPE_META } from "@/components/QuestionTypes/meta";
import { useAuthSession } from "@/hooks/useAuthSession";
import { useLoadMoreOnScroll } from "@/hooks/useLoadMoreOnScroll";
import { useScrollTopOnMount } from "@/hooks/useScrollTopOnMount";
import { useWindowListVirtualizer } from "@/hooks/useWindowListVirtualizer";
import {
  useLikedSet,
  usePublicQuizQuery,
  usePublicQuizQuestionsInfiniteQuery,
} from "@/lib/modules/public-quizzes/hooks";
import HostPublicQuizButton from "./HostPublicQuizButton";
import LikeButton from "./LikeButton";
import { OfficialBadge } from "./PublicQuizCard";
import type { ExploreBase } from "./paths";

function typeName(type: string) {
  return (
    QUESTION_TYPE_META[type as keyof typeof QUESTION_TYPE_META]?.name ?? type
  );
}

/**
 * Question titles, a page at a time, virtualized against the window so a
 * 500-question quiz renders only what's on screen.
 */
function QuestionList(props: {
  quizId: string;
  initialPage?: PublicQuizQuestionsPage;
}) {
  const query = usePublicQuizQuestionsInfiniteQuery(
    props.quizId,
    props.initialPage,
  );
  const questions = useMemo(
    () => query.data?.pages.flatMap((page) => page.items) ?? [],
    [query.data],
  );
  const { listRef, virtualizer, scrollMargin } = useWindowListVirtualizer({
    count: questions.length,
    estimateSize: 50,
    gap: 8,
    overscan: 8,
  });
  const {
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
    fetchNextPage,
  } = query;
  const sentinel = useLoadMoreOnScroll({
    // After a failed page, wait for the retry button rather than looping.
    hasMore: Boolean(hasNextPage) && !isFetchNextPageError,
    loading: isFetchingNextPage,
    loadMore: () => void fetchNextPage(),
  });

  if (query.isPending) {
    return (
      <p className="text-sm text-off-dark dark:text-muted-dark">
        Loading questions…
      </p>
    );
  }
  if (query.isError && questions.length === 0) {
    return (
      <p className="text-sm text-off-dark dark:text-muted-dark">
        Couldn&apos;t load the questions.{" "}
        <button
          type="button"
          onClick={() => void query.refetch()}
          className="font-semibold text-lprimary dark:text-dprimary"
        >
          Retry
        </button>
      </p>
    );
  }

  return (
    <>
      <ol
        ref={listRef}
        className="relative"
        style={{ height: virtualizer.getTotalSize() }}
      >
        {virtualizer.getVirtualItems().map((row) => {
          const q = questions[row.index]!;
          return (
            <li
              key={q.id}
              data-index={row.index}
              ref={virtualizer.measureElement}
              style={{ top: row.start - scrollMargin }}
              className="absolute inset-x-0 flex items-start gap-3 rounded-xl border px-4 py-3 bg-light-bg dark:bg-card-dark border-lprimary/10 dark:border-white/5"
            >
              <span className="mt-0.5 shrink-0 w-8 text-sm font-bold tabular-nums text-off-dark dark:text-muted-dark">
                {row.index + 1}
              </span>
              <span className="flex-1 min-w-0 break-words">{q.title}</span>
              {q.hasMedia && (
                <LuImage
                  size={16}
                  aria-label="Has an image"
                  className="mt-1 shrink-0 text-off-dark dark:text-muted-dark"
                />
              )}
              <span className="shrink-0 rounded-md px-2 py-0.5 text-xs font-semibold bg-lprimary/10 dark:bg-white/5 text-off-dark dark:text-muted-dark">
                {typeName(q.type)}
              </span>
            </li>
          );
        })}
      </ol>
      <div ref={sentinel} aria-hidden />
      {isFetchingNextPage && (
        <p className="mt-3 text-sm text-off-dark dark:text-muted-dark">
          Loading more questions…
        </p>
      )}
      {isFetchNextPageError && !isFetchingNextPage && (
        <p className="mt-3 text-sm text-off-dark dark:text-muted-dark">
          Couldn&apos;t load more questions.{" "}
          <button
            type="button"
            onClick={() => void fetchNextPage()}
            className="font-semibold text-lprimary dark:text-dprimary"
          >
            Retry
          </button>
        </p>
      )}
    </>
  );
}

/**
 * What a would-be host sees before hosting: the pitch, the question titles
 * (never options or answers) and one big Host button.
 */
export default function PublicQuizPreview(props: {
  quizId: string;
  base: ExploreBase;
  initialData?: PublicQuizPreviewData;
  /** Server-rendered first page of question titles. */
  initialQuestions?: PublicQuizQuestionsPage;
  /** Back from sign-in via "Host": open the settings modal straight away. */
  autoOpenHost?: boolean;
}) {
  useScrollTopOnMount();
  const query = usePublicQuizQuery(props.quizId, props.initialData);
  const { data: session, isPending: sessionPending } = useAuthSession();
  const ids = useMemo(() => [[props.quizId]], [props.quizId]);
  const { liked, ready: likedReady } = useLikedSet(ids, session?.user.id);
  const quiz = query.data;

  if (query.isPending) {
    return (
      <p className="p-6 text-off-dark dark:text-muted-dark">Loading quiz…</p>
    );
  }
  if (!quiz) {
    return (
      <div className="p-6 text-center text-dark dark:text-white">
        <p className="text-lg font-black">This quiz isn&apos;t available</p>
        <p className="mt-2 text-sm text-off-dark dark:text-muted-dark">
          It may have been made private or be waiting for review.
        </p>
        <Link
          href={props.base}
          className="mt-4 inline-block font-semibold text-lprimary dark:text-dprimary"
        >
          Browse other quizzes
        </Link>
      </div>
    );
  }

  const isOwner = session?.user.id === quiz.authorId;

  return (
    <div className="flex flex-col gap-6 text-dark dark:text-white">
      <Link
        href={props.base}
        prefetch={false}
        className="inline-flex w-fit items-center gap-1.5 text-sm font-semibold text-off-dark dark:text-muted-dark hover:text-dark dark:hover:text-white"
      >
        <LuArrowLeft size={16} aria-hidden /> All quizzes
      </Link>

      <header className="flex flex-col md:flex-row md:items-end gap-5">
        <div className="flex items-start gap-4 flex-1 min-w-0">
          <div
            aria-hidden
            style={quizMonogramStyle(quiz.id)}
            className="grid place-items-center shrink-0 size-16 rounded-2xl text-white text-2xl font-black uppercase"
          >
            {quiz.title.trim().charAt(0) || "?"}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl md:text-3xl font-black tracking-[-0.02em] break-words">
                {quiz.title}
              </h1>
              {quiz.isOfficial && <OfficialBadge />}
            </div>
            <p className="mt-1 text-sm text-off-dark dark:text-muted-dark">
              by {quiz.author.name || "a Buzrr host"} · {quiz.questionCount}{" "}
              question{quiz.questionCount === 1 ? "" : "s"}
            </p>
            {quiz.description && (
              <p className="mt-3 max-w-2xl text-[15px] text-off-dark dark:text-muted-dark">
                {quiz.description}
              </p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <LikeButton
            quizId={quiz.id}
            authorId={quiz.authorId}
            likeCount={quiz.likeCount}
            liked={liked.has(quiz.id)}
            likedReady={likedReady}
            size="lg"
          />
          {isOwner ? (
            <Link
              href={`/admin/quiz/${quiz.id}`}
              className="inline-flex items-center gap-2 rounded-[15px] px-5 py-3.5 font-bold border border-lprimary/30 dark:border-white/15 hover:bg-lprimary/5"
            >
              <LuPencil size={16} aria-hidden /> Open your quiz
            </Link>
          ) : null}
          {/* Auto-open only once ownership is known; the button reads it on
            mount, so remount it when the session resolves. */}
          <HostPublicQuizButton
            key={sessionPending ? "session-pending" : "session-ready"}
            quizId={quiz.id}
            autoOpen={props.autoOpenHost && !sessionPending && !isOwner}
          />
        </div>
      </header>

      <section aria-labelledby="questions-heading">
        <h2
          id="questions-heading"
          className="mb-3 text-sm font-bold tracking-[0.04em] uppercase text-[#8a8896] dark:text-muted-dark"
        >
          Questions
        </h2>
        <QuestionList quizId={quiz.id} initialPage={props.initialQuestions} />
        <p className="mt-3 text-xs text-off-dark dark:text-muted-dark">
          Answers stay hidden until you host the quiz.
        </p>
      </section>
    </div>
  );
}
