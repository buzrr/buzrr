import { quizReviewStatusSchema } from "@buzrr/contract";
import QuizReviewClient from "@/components/Admin/ReviewHub/QuizReviewClient";

/** Review Hub default tab: quizzes waiting to be listed in Explore. */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { status } = await searchParams;
  const parsed = quizReviewStatusSchema.safeParse(status);
  const current = parsed.success ? parsed.data : "pending";
  return <QuizReviewClient key={current} status={current} />;
}
