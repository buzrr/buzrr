"use client";

import Link from "next/link";
import { LuBadgeCheck, LuLayers } from "react-icons/lu";
import type { PublicQuizCard as PublicQuizCardData } from "@buzrr/contract";
import { Badge } from "@/components/ui/Badge";
import { quizMonogramStyle } from "@/lib/quiz-monogram";
import HostPublicQuizButton from "./HostPublicQuizButton";
import LikeButton from "./LikeButton";
import type { ExploreBase } from "./paths";

export function OfficialBadge() {
  return (
    <Badge tone="info" className="shrink-0">
      <LuBadgeCheck size={12} aria-hidden />
      Official
    </Badge>
  );
}

/** One public quiz: the whole card opens the preview; Like and Host work in place. */
export default function PublicQuizCard(props: {
  quiz: PublicQuizCardData;
  base: ExploreBase;
  liked?: boolean;
  /** False while the viewer's liked state is still loading. */
  likedReady?: boolean;
}) {
  const { quiz } = props;
  const href = `${props.base}/${quiz.id}`;

  return (
    <article className="relative flex flex-col gap-3 rounded-[18px] border p-4 md:p-5 min-h-[180px] bg-light-bg dark:bg-card-dark border-lprimary/15 dark:border-white/5 text-dark dark:text-white transition-[border-color,transform] hover:border-lprimary dark:hover:border-dprimary hover:-translate-y-px">
      <div className="flex items-start gap-3">
        <div
          aria-hidden
          style={quizMonogramStyle(quiz.id)}
          className="grid place-items-center shrink-0 size-11 rounded-xl text-white text-lg font-black uppercase"
        >
          {quiz.title.trim().charAt(0) || "?"}
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="font-bold leading-snug line-clamp-2 break-words">
            {/* Stretched link: the card is one click target. */}
            <Link
              href={href}
              prefetch={false}
              className="after:absolute after:inset-0 after:rounded-[18px] focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-lprimary dark:focus-visible:after:ring-dprimary"
            >
              {quiz.title}
            </Link>
          </h3>
          <p className="mt-0.5 text-xs text-off-dark dark:text-muted-dark truncate">
            by {quiz.author.name || "a Buzrr host"}
          </p>
        </div>
        {quiz.isOfficial && <OfficialBadge />}
      </div>
      {quiz.description && (
        <p className="text-[13px] text-off-dark dark:text-muted-dark line-clamp-2">
          {quiz.description}
        </p>
      )}
      <div className="mt-auto flex items-center gap-2 text-[13px]">
        <span className="inline-flex items-center gap-1 text-off-dark dark:text-muted-dark">
          <LuLayers size={14} aria-hidden />
          {quiz.questionCount} question{quiz.questionCount === 1 ? "" : "s"}
        </span>
        <span className="ml-auto flex items-center gap-1.5">
          <LikeButton
            quizId={quiz.id}
            authorId={quiz.authorId}
            likeCount={quiz.likeCount}
            liked={props.liked ?? false}
            likedReady={props.likedReady}
          />
          <HostPublicQuizButton quizId={quiz.id} variant="compact" />
        </span>
      </div>
    </article>
  );
}
