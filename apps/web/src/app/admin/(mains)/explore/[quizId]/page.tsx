import NavbarToggle from "@/components/Admin/NavbarToggle";
import PublicQuizPreview from "@/components/Explore/PublicQuizPreview";

type Props = {
  params: Promise<{ quizId: string }>;
  searchParams: Promise<{ host?: string }>;
};

export default async function AdminPublicQuizPage({
  params,
  searchParams,
}: Props) {
  const [{ quizId }, { host }] = await Promise.all([params, searchParams]);
  return (
    <div className="p-4 md:p-6 w-full">
      <span className="md:hidden inline">
        <NavbarToggle />
      </span>
      <div className="mt-2 bg-white dark:bg-dark rounded-2xl p-4 md:p-6 min-h-[60vh]">
        <PublicQuizPreview
          quizId={quizId}
          base="/admin/explore"
          autoOpenHost={host === "1"}
        />
      </div>
    </div>
  );
}
