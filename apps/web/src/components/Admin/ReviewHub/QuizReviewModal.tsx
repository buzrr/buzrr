"use client";

import clsx from "clsx";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useEffect, useMemo, useRef, useState } from "react";
import { LuCheck, LuShieldCheck, LuX } from "react-icons/lu";
import { toast } from "react-toastify";
import { MAX_LISTING_NOTE, type QuizReviewQuestion } from "@buzrr/contract";
import BasicModal from "@/components/Modal";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { getApiErrorMessage } from "@/lib/api/errors";
import {
  useApproveQuizMutation,
  useQuizReviewQuery,
  useQuizReviewQuestionsQuery,
  useRejectQuizMutation,
} from "@/lib/modules/moderation/hooks";

function QuestionCard({ q, n }: { q: QuizReviewQuestion; n: number }) {
  return (
    <div
      className={clsx(
        "rounded-xl border p-3.5 bg-light-bg dark:bg-card-dark",
        q.changed
          ? "border-[#F2AB53]/60"
          : "border-lprimary/10 dark:border-white/5",
      )}
    >
      <div className="flex items-start gap-2">
        <span className="w-8 shrink-0 text-sm font-bold tabular-nums text-off-dark dark:text-muted-dark">
          {n}
        </span>
        <span className="flex-1 min-w-0 font-semibold break-words">
          {q.title}
        </span>
        {q.changed && (
          <Badge tone="warning">{q.changed === "new" ? "New" : "Edited"}</Badge>
        )}
      </div>
      {q.media && q.mediaType?.startsWith("image") && (
        // eslint-disable-next-line @next/next/no-img-element -- arbitrary user media host
        <img
          src={q.media}
          alt=""
          loading="lazy"
          className="mt-2 ml-10 max-h-40 rounded-lg object-contain"
        />
      )}
      {q.answer !== null && (
        <p className="mt-2 ml-10 inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm bg-[#20A97C]/15 text-[#178a64] dark:text-[#3fd3a2] font-semibold">
          <LuCheck size={14} aria-hidden />
          Answer: {q.answer ? "True" : "False"}
        </p>
      )}
      {q.options.length > 0 && (
        <ul className="mt-2 ml-10 grid gap-1.5 sm:grid-cols-2">
          {q.options.map((o) => (
            <li
              key={o.id}
              className={clsx(
                "flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm",
                o.isCorrect
                  ? "bg-[#20A97C]/15 text-[#178a64] dark:text-[#3fd3a2] font-semibold"
                  : "bg-lprimary/5 dark:bg-white/5",
              )}
            >
              {o.isCorrect ? <LuCheck size={14} aria-label="Correct" /> : null}
              <span className="break-words">{o.title}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * The quiz's questions with answers, a page at a time, virtualized inside
 * its own scroll box; the next page loads when the last row renders.
 */
function QuestionList({ quizId }: { quizId: string }) {
  const query = useQuizReviewQuestionsQuery(quizId);
  const questions = useMemo(
    () => query.data?.pages.flatMap((page) => page.items) ?? [],
    [query.data],
  );
  const scrollRef = useRef<HTMLDivElement>(null);
  const virtualizer = useVirtualizer({
    count: questions.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 130,
    gap: 10,
    overscan: 4,
  });
  const items = virtualizer.getVirtualItems();
  const lastIndex = items.length ? items[items.length - 1]!.index : -1;
  const {
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
    fetchNextPage,
  } = query;

  useEffect(() => {
    // After a failed page, wait for the Retry button rather than looping.
    if (
      lastIndex >= questions.length - 1 &&
      questions.length > 0 &&
      hasNextPage &&
      !isFetchingNextPage &&
      !isFetchNextPageError
    ) {
      void fetchNextPage();
    }
  }, [
    lastIndex,
    questions.length,
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
    fetchNextPage,
  ]);

  if (query.isPending) {
    return (
      <p className="text-off-dark dark:text-muted-dark">Loading questions…</p>
    );
  }
  if (query.isError && questions.length === 0) {
    return (
      <p className="text-off-dark dark:text-muted-dark">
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
  if (questions.length === 0) {
    return <p className="text-off-dark dark:text-muted-dark">No questions.</p>;
  }

  return (
    <div
      ref={scrollRef}
      className="max-h-[55dvh] overflow-y-auto overscroll-contain -mx-1 px-1"
    >
      <ol className="relative" style={{ height: virtualizer.getTotalSize() }}>
        {items.map((row) => (
          <li
            key={questions[row.index]!.id}
            data-index={row.index}
            ref={virtualizer.measureElement}
            style={{ top: row.start }}
            className="absolute inset-x-0"
          >
            <QuestionCard q={questions[row.index]!} n={row.index + 1} />
          </li>
        ))}
      </ol>
      {isFetchingNextPage && (
        <p className="py-2 text-center text-sm text-off-dark dark:text-muted-dark">
          Loading more…
        </p>
      )}
      {isFetchNextPageError && !isFetchingNextPage && (
        <p className="py-2 text-center text-sm text-off-dark dark:text-muted-dark">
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
    </div>
  );
}

/**
 * One quiz in full (answers included) with the listing decision. Approving
 * sends the version the admin saw; if the owner edited since, it's a 409 and
 * the dialog reloads with the new content.
 */
export default function QuizReviewModal({
  quizId,
  onClose,
}: {
  quizId: string | null;
  onClose: () => void;
}) {
  const query = useQuizReviewQuery(quizId);
  const approve = useApproveQuizMutation();
  const reject = useRejectQuizMutation();
  const [approveDuel, setApproveDuel] = useState(true);
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState("");
  const quiz = query.data;
  // Same cache entry as the list below: the version each loaded page was
  // read at. Approve only when the questions on screen match the version
  // being approved; otherwise reload them first.
  const questionsQuery = useQuizReviewQuestionsQuery(quizId);
  const pages = questionsQuery.data?.pages;
  const questionsInSync =
    !!quiz &&
    !!pages?.length &&
    pages.every((p) => p.contentVersion === quiz.contentVersion);
  const busy = approve.isPending || reject.isPending;

  const close = () => {
    setRejecting(false);
    setNote("");
    setApproveDuel(true);
    onClose();
  };

  // A 409 means the owner edited meanwhile; the mutation's onSettled
  // invalidation reloads the detail and question pages with the new content.
  const onError = (err: unknown) => toast.error(getApiErrorMessage(err));

  const doApprove = () => {
    if (!quiz || !questionsInSync) return;
    approve.mutate(
      {
        quizId: quiz.id,
        version: quiz.contentVersion,
        approveDuelQuestions: approveDuel && quiz.duelPending > 0,
      },
      {
        onSuccess: (res) => {
          toast.success(
            res.duelApproved > 0
              ? `Listed in Explore · ${res.duelApproved} duel question${res.duelApproved === 1 ? "" : "s"} approved`
              : "Listed in Explore",
          );
          close();
        },
        onError,
      },
    );
  };

  const doReject = () => {
    if (!quiz || !note.trim()) return;
    reject.mutate(
      { quizId: quiz.id, note: note.trim() },
      {
        onSuccess: () => {
          toast.success(quiz.status === "approved" ? "Taken down" : "Rejected");
          close();
        },
        onError,
      },
    );
  };

  const canApprove = quiz?.status === "pending" || quiz?.status === "rejected";
  const canReject = quiz?.status === "pending" || quiz?.status === "approved";

  return (
    <BasicModal
      btnTitle={quiz?.title ?? "Review quiz"}
      subtitle={
        quiz
          ? `${quiz.owner.name || quiz.owner.email} · ${quiz.questionCount} questions${quiz.isReReview && quiz.status === "pending" ? " · re-review" : ""}`
          : undefined
      }
      icon={<LuShieldCheck size={22} />}
      wide
      open={quizId !== null}
      onClose={close}
    >
      <div className="px-5 py-5 md:px-7 flex flex-col gap-4">
        {query.isPending ? (
          <p className="text-off-dark dark:text-muted-dark">Loading…</p>
        ) : !quiz ? (
          <p className="text-off-dark dark:text-muted-dark">
            Couldn&apos;t load this quiz.
          </p>
        ) : (
          <>
            {quiz.description && (
              <p className="text-[15px] text-off-dark dark:text-muted-dark">
                {quiz.description}
              </p>
            )}
            {quiz.status === "rejected" && quiz.note && (
              <p className="rounded-xl bg-red-light/10 dark:bg-red-dark/10 p-3 text-sm">
                Previously rejected: {quiz.note}
              </p>
            )}
            <QuestionList quizId={quiz.id} />
          </>
        )}
      </div>

      {quiz && (canApprove || canReject) && (
        <div className="sticky bottom-0 border-t border-lprimary/10 dark:border-white/5 bg-white dark:bg-dark px-5 py-4 md:px-7 flex flex-col gap-3">
          {rejecting ? (
            <>
              <label className="flex flex-col gap-1 text-sm font-semibold">
                {quiz.status === "approved"
                  ? "Why is it being taken down?"
                  : "What should the owner change?"}
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={MAX_LISTING_NOTE}
                  rows={2}
                  autoFocus
                  className="rounded-xl border border-lprimary/15 dark:border-white/10 bg-light-bg dark:bg-card-dark px-3 py-2 font-normal outline-none focus:border-dprimary"
                  placeholder="The owner sees this note on their quiz."
                />
              </label>
              <div className="flex justify-end gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setRejecting(false)}
                  disabled={busy}
                >
                  Cancel
                </Button>
                <Button
                  size="sm"
                  onClick={doReject}
                  disabled={!note.trim() || busy}
                  isLoading={reject.isPending}
                  className="!bg-red-light dark:!bg-red-dark !text-white"
                >
                  {quiz.status === "approved" ? "Take down" : "Reject"}
                </Button>
              </div>
            </>
          ) : (
            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              {canApprove && pages?.length && !questionsInSync ? (
                <p className="text-sm text-[#c9821f]">
                  The owner edited this quiz while it was open.{" "}
                  <button
                    type="button"
                    onClick={() => {
                      void query.refetch();
                      void questionsQuery.refetch();
                    }}
                    className="font-semibold underline"
                  >
                    Reload
                  </button>
                </p>
              ) : null}
              {canApprove && quiz.duelPending > 0 && (
                <label className="flex items-center gap-2 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={approveDuel}
                    onChange={(e) => setApproveDuel(e.target.checked)}
                    className="size-4 accent-lprimary"
                  />
                  Also approve {quiz.duelPending} duel-eligible question
                  {quiz.duelPending === 1 ? "" : "s"}
                </label>
              )}
              <div className="flex gap-2 sm:ml-auto">
                {canReject && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setRejecting(true)}
                    disabled={busy}
                    leftIcon={<LuX size={16} />}
                  >
                    {quiz.status === "approved" ? "Take down" : "Reject"}
                  </Button>
                )}
                {canApprove && (
                  <Button
                    size="sm"
                    onClick={doApprove}
                    disabled={busy || !questionsInSync}
                    title={
                      questionsInSync
                        ? undefined
                        : "The quiz changed while open — reload to review the latest version"
                    }
                    isLoading={approve.isPending}
                    leftIcon={<LuCheck size={16} />}
                  >
                    Approve &amp; list
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </BasicModal>
  );
}
