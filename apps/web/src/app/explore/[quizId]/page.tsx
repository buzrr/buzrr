import type { Metadata } from "next";
import { notFound } from "next/navigation";
import PublicQuizPreview from "@/components/Explore/PublicQuizPreview";
import {
  getPublicQuizPreview,
  getPublicQuizQuestionsFirstPage,
} from "@/lib/public-quizzes";
import { buildPageMetadata } from "@/lib/seo/metadata";

export const revalidate = 300;

/**
 * No paths at build time, but its presence makes each quiz page ISR: rendered
 * on its first visit and served from the cache after, instead of rendered on
 * every request. Takedowns expire it at once via /api/revalidate/public-quizzes.
 */
export function generateStaticParams(): { quizId: string }[] {
  return [];
}

type Props = { params: Promise<{ quizId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { quizId } = await params;
  // A failed lookup throws (error page, retried on the next request); only
  // a quiz that isn't listed is a 404.
  const quiz = await getPublicQuizPreview(quizId);
  if (!quiz) return { title: "Quiz not found", robots: { index: false } };
  return buildPageMetadata({
    title: `${quiz.title} — free live quiz`,
    description:
      quiz.description?.slice(0, 155) ||
      `${quiz.questionCount} questions by ${quiz.author.name || "a Buzrr host"}. Host it live for free on Buzrr.`,
    path: `/explore/${quiz.id}`,
  });
}

export default async function PublicQuizPage({ params }: Props) {
  const { quizId } = await params;
  const [quiz, questions] = await Promise.all([
    getPublicQuizPreview(quizId),
    getPublicQuizQuestionsFirstPage(quizId).catch(() => undefined),
  ]);
  if (!quiz) notFound();
  return (
    <PublicQuizPreview
      quizId={quiz.id}
      base="/explore"
      initialData={quiz}
      initialQuestions={questions}
    />
  );
}
