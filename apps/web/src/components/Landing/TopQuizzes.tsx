import Link from "next/link";
import { LuArrowRight, LuBadgeCheck, LuHeart, LuLayers } from "react-icons/lu";
import type { PublicQuizCard } from "@buzrr/contract";
import { quizMonogramStyle } from "@/lib/quiz-monogram";

/**
 * Landing shelf: the top community quizzes (superadmin "Official" ones
 * first, then most liked). Static and server-rendered; each card opens the
 * public preview, where Like and Host live.
 */
export default function TopQuizzes({
  quizzes,
  sectionClass,
  headingClass,
}: {
  quizzes: PublicQuizCard[];
  sectionClass: string;
  headingClass: string;
}) {
  return (
    <section className={sectionClass}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className={headingClass}>Top community quizzes</h2>
          <p className="mt-3 text-dark/70 dark:text-gray">
            Ready to play — open one and host it in a click.
          </p>
        </div>
        <Link
          href="/explore"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-lprimary dark:text-dprimary hover:underline"
        >
          Browse all quizzes <LuArrowRight size={16} aria-hidden />
        </Link>
      </div>
      <ul className="mt-10 grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {quizzes.map((quiz) => (
          <li key={quiz.id}>
            <Link
              href={`/explore/${quiz.id}`}
              className="group flex h-full flex-col gap-3 rounded-2xl border p-5 border-card-light dark:border-card-dark bg-white/60 dark:bg-card-dark/60 hover:border-lprimary dark:hover:border-dprimary transition-colors"
            >
              <div className="flex items-start justify-between gap-2">
                <span
                  aria-hidden
                  style={quizMonogramStyle(quiz.id)}
                  className="grid place-items-center size-11 rounded-xl text-white text-lg font-black uppercase"
                >
                  {quiz.title.trim().charAt(0) || "?"}
                </span>
                {quiz.isOfficial && (
                  <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold bg-lprimary/15 text-lprimary dark:bg-dprimary/20 dark:text-dprimary">
                    <LuBadgeCheck size={12} aria-hidden /> Official
                  </span>
                )}
              </div>
              <h3 className="font-semibold text-dark dark:text-white line-clamp-2 group-hover:underline">
                {quiz.title}
              </h3>
              <p className="text-xs text-dark/60 dark:text-muted-dark truncate">
                by {quiz.author.name || "a Buzrr host"}
              </p>
              <div className="mt-auto flex items-center gap-4 text-sm text-dark/70 dark:text-gray">
                <span className="inline-flex items-center gap-1">
                  <LuLayers size={14} aria-hidden /> {quiz.questionCount}
                </span>
                <span className="inline-flex items-center gap-1">
                  <LuHeart size={14} aria-hidden /> {quiz.likeCount}
                </span>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
