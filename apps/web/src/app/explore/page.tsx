import type { Metadata } from "next";
import ExploreClient from "@/components/Explore/ExploreClient";
import { getExploreFirstPage } from "@/lib/public-quizzes";
import { buildPageMetadata } from "@/lib/seo/metadata";

export const revalidate = 300;

export const metadata: Metadata = buildPageMetadata({
  title: "Explore Community Quizzes",
  description:
    "Browse free quizzes made by the Buzrr community and host any of them live for your class, team or friends in one click.",
  path: "/explore",
});

export default async function ExplorePage() {
  const initialPage = await getExploreFirstPage().catch(() => undefined);
  return (
    <>
      <div className="mb-8">
        <h1 className="text-3xl sm:text-4xl font-black text-dark dark:text-white">
          Explore quizzes
        </h1>
        <p className="mt-2 max-w-2xl text-dark/70 dark:text-gray">
          Ready-made quizzes from the community. Pick one, hit Host, and your
          players join with a code — no setup.
        </p>
      </div>
      <ExploreClient base="/explore" initialPage={initialPage} />
    </>
  );
}
