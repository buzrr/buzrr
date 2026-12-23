import QuizDetailClient from "@/components/Admin/Quiz/QuizDetailClient";
import { getServerSession } from "@/lib/session";
import { redirect } from "next/navigation";

export default async function Quiz({
  params,
}: {
  params: Promise<{ quizId: string }>;
}) {
  const { quizId } = await params;
  const session = await getServerSession();

  if (!session?.user?.id) redirect("/auth/login");

  return <QuizDetailClient quizId={quizId} />;
}
