import type { MetadataRoute } from "next";
import { PHASE_PRODUCTION_BUILD } from "next/constants";
import { LEGAL_PAGES } from "@/data/legal";
import { MARKETING_PAGES } from "@/data/marketing/pages";
import { lastCommitDate } from "@/lib/seo/last-modified";
import { absoluteUrl } from "@/lib/seo/site";
import { getListedQuizIds } from "@/lib/public-quizzes";

export const revalidate = 3600;

/** Public quiz pages listed, most liked first. */
const SITEMAP_QUIZ_LIMIT = 500;

/**
 * Canonical, indexable pages only. App areas (admin, player, duel, join,
 * billing, auth), API routes and the noindexed "coming soon" /docs page are
 * deliberately absent — list /docs here once it has real, indexable content.
 *
 * `lastModified` is the last git commit touching a page's source files
 * (`MarketingPage.sourceFiles`), and is left out wherever git can't say
 * truthfully (see lib/seo/last-modified.ts).
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // A build without a database (e.g. a Docker image build) just omits them;
  // at runtime a failed lookup throws, so a regeneration error keeps the
  // last good sitemap instead of publishing one without quiz URLs.
  const quizzes = await getListedQuizIds(SITEMAP_QUIZ_LIMIT).catch((err) => {
    if (process.env.NEXT_PHASE === PHASE_PRODUCTION_BUILD) return [];
    throw err;
  });
  return [
    { url: absoluteUrl("/"), changeFrequency: "weekly", priority: 1 },
    { url: absoluteUrl("/explore"), changeFrequency: "daily", priority: 0.8 },
    ...quizzes.map((quiz) => ({
      url: absoluteUrl(`/explore/${quiz.id}`),
      lastModified: quiz.listingReviewedAt ?? quiz.publishedAt ?? undefined,
      changeFrequency: "weekly" as const,
      priority: 0.5,
    })),
    { url: absoluteUrl("/pricing"), changeFrequency: "monthly", priority: 0.8 },
    ...MARKETING_PAGES.map((page) => ({
      url: absoluteUrl(page.path),
      lastModified: lastCommitDate(page.sourceFiles),
      changeFrequency: "monthly" as const,
      priority: 0.7,
    })),
    { url: absoluteUrl("/support"), changeFrequency: "yearly", priority: 0.3 },
    ...LEGAL_PAGES.map((page) => ({
      url: absoluteUrl(page.path),
      changeFrequency: "yearly" as const,
      priority: 0.2,
    })),
  ];
}
