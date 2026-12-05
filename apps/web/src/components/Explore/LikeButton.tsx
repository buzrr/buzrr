"use client";

import clsx from "clsx";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { toast } from "react-toastify";
import { FaHeart, FaRegHeart } from "react-icons/fa6";
import { useDebouncedToggle } from "@/hooks/useDebouncedToggle";
import { getApiErrorMessage } from "@/lib/api/errors";
import { useAuthSession } from "@/hooks/useAuthSession";
import { useCommitLike } from "@/lib/modules/public-quizzes/hooks";
import { loginHref } from "./paths";

const baseClass =
  "relative z-10 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[13px] font-bold tabular-nums transition-colors";

function formatCount(n: number) {
  return n >= 1000 ? `${(n / 1000).toFixed(n >= 10_000 ? 0 : 1)}k` : String(n);
}

/**
 * Like with an optimistic, debounced commit: rapid clicks send at most one
 * request (the final state). Owners see the count only; signed-out visitors
 * are sent to sign in and back.
 */
export default function LikeButton(props: {
  quizId: string;
  authorId: string;
  likeCount: number;
  /** Server-confirmed liked state for the signed-in viewer. */
  liked: boolean;
  /**
   * False until the liked lookup has resolved: the button stays inert so a
   * click can't act on (and the debounce can't pin) a guessed state.
   */
  likedReady?: boolean;
  size?: "sm" | "lg";
}) {
  const { data: session, isPending } = useAuthSession();
  const pathname = usePathname();
  const commitLike = useCommitLike();
  const like = useDebouncedToggle({
    serverValue: props.liked,
    commit: (liked) => commitLike(props.quizId, liked),
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  const isLg = props.size === "lg";
  const iconSize = isLg ? 18 : 14;
  // Show the viewer's pending change on top of the last server count.
  const count =
    props.likeCount + (like.value === props.liked ? 0 : like.value ? 1 : -1);
  const label = `${formatCount(Math.max(0, count))} like${count === 1 ? "" : "s"}`;
  const sizeClass = isLg ? "px-3.5 py-2 text-[15px]" : "";

  const userId = session?.user.id;
  if (userId && userId === props.authorId) {
    return (
      <span
        className={clsx(
          baseClass,
          sizeClass,
          "text-off-dark dark:text-muted-dark",
        )}
        title="Likes on your quiz"
      >
        <FaHeart size={iconSize} className="text-[#ef4f6b]" aria-hidden />
        {label}
      </span>
    );
  }

  if (!userId && !isPending) {
    return (
      <Link
        href={loginHref(pathname ?? "/explore")}
        prefetch={false}
        className={clsx(
          baseClass,
          sizeClass,
          "text-off-dark dark:text-muted-dark hover:bg-[#ef4f6b]/10 hover:text-[#ef4f6b]",
        )}
        aria-label={`Sign in to like · ${label}`}
      >
        <FaRegHeart size={iconSize} aria-hidden />
        {formatCount(count)}
      </Link>
    );
  }

  return (
    <button
      type="button"
      aria-pressed={like.value}
      aria-label={like.value ? `Unlike · ${label}` : `Like · ${label}`}
      disabled={!userId || props.likedReady === false}
      onClick={(e) => {
        // Cards are full-size links; a like must not open the quiz.
        e.preventDefault();
        e.stopPropagation();
        like.toggle();
      }}
      className={clsx(
        baseClass,
        sizeClass,
        "cursor-pointer active:scale-95 disabled:cursor-default disabled:opacity-60",
        like.value
          ? "bg-[#ef4f6b]/12 text-[#ef4f6b]"
          : "text-off-dark dark:text-muted-dark hover:bg-[#ef4f6b]/10 hover:text-[#ef4f6b]",
      )}
    >
      {like.value ? (
        <FaHeart size={iconSize} aria-hidden />
      ) : (
        <FaRegHeart size={iconSize} aria-hidden />
      )}
      {formatCount(Math.max(0, count))}
    </button>
  );
}
