import {
  COMPARE_SLUGS,
  COMPETITORS,
  COMPETITOR_SLUGS,
  alternativePath,
  comparePath,
} from "./competitors";
import { USE_CASES, USE_CASE_SLUGS } from "./use-cases";

/**
 * Registry of the indexable marketing pages under `app/(marketing)`. The
 * sitemap and the social-card route (`app/og/[image]`) both read it, so a page
 * added here gets a sitemap entry and an OG image, and a page removed here
 * loses both.
 */
export interface MarketingPage {
  path: string;
  /** Key served at `/og/{ogKey}.png`. */
  ogKey: string;
  ogEyebrow: string;
  ogTitle: string;
  ogAlt: string;
  /**
   * Files (relative to `apps/web/src`) whose content the page renders. The
   * sitemap's `lastModified` is the newest git commit touching any of them.
   */
  sourceFiles: string[];
}

const MARKETING = "app/(marketing)";
const COMPETITOR_DATA = "data/marketing/competitors.ts";
const USE_CASE_DATA = "data/marketing/use-cases.ts";

export const OPEN_SOURCE_PAGE: MarketingPage = {
  path: "/open-source-quiz-platform",
  ogKey: "open-source-quiz-platform",
  ogEyebrow: "Open source · AGPL-3.0",
  ogTitle: "An open-source quiz platform you can read, run and change",
  ogAlt: "Buzrr: an open-source quiz platform",
  sourceFiles: [`${MARKETING}/open-source-quiz-platform/page.tsx`],
};

export const SELF_HOST_PAGE: MarketingPage = {
  path: "/self-hosted-quiz",
  ogKey: "self-hosted-quiz",
  ogEyebrow: "Self-hosting",
  ogTitle: "Run your own live quiz server with Buzrr",
  ogAlt: "Self-hosting Buzrr, the open-source quiz platform",
  sourceFiles: [`${MARKETING}/self-hosted-quiz/page.tsx`],
};

export const INTEGRATIONS_HUB: MarketingPage = {
  path: "/integrations",
  ogKey: "integrations",
  ogEyebrow: "Integrations",
  ogTitle: "Connect Buzrr to the AI tools you already use",
  ogAlt: "Buzrr integrations",
  sourceFiles: [`${MARKETING}/integrations/page.tsx`],
};

export const MCP_PAGE: MarketingPage = {
  path: "/integrations/mcp",
  ogKey: "integrations-mcp",
  ogEyebrow: "MCP server",
  ogTitle: "Build and host Buzrr quizzes from Claude, ChatGPT or Cursor",
  ogAlt: "The Buzrr MCP server",
  sourceFiles: [
    `${MARKETING}/integrations/mcp/page.tsx`,
    "../../../packages/contract/src/mcp.ts",
  ],
};

export const ALTERNATIVES_HUB: MarketingPage = {
  path: "/alternatives",
  ogKey: "alternatives",
  ogEyebrow: "Alternatives",
  ogTitle: "Free alternatives to Kahoot!, Wayground, Slido and Mentimeter",
  ogAlt:
    "Buzrr compared with Kahoot!, Wayground (Quizizz), Slido and Mentimeter",
  sourceFiles: [`${MARKETING}/alternatives/page.tsx`, COMPETITOR_DATA],
};

export const USE_CASES_HUB: MarketingPage = {
  path: "/use-cases",
  ogKey: "use-cases",
  ogEyebrow: "Use cases",
  ogTitle: "Live quizzes for classrooms, events, teams and trivia nights",
  ogAlt: "What people use Buzrr for",
  sourceFiles: [`${MARKETING}/use-cases/page.tsx`, USE_CASE_DATA],
};

export function alternativePage(slug: keyof typeof COMPETITORS): MarketingPage {
  const c = COMPETITORS[slug];
  return {
    path: alternativePath(slug),
    ogKey: `alternatives-${slug}`,
    ogEyebrow: `Free ${c.displayName} alternative`,
    ogTitle: c.alternative.h1,
    ogAlt: `Buzrr as a free ${c.displayName} alternative`,
    sourceFiles: [
      `${MARKETING}/alternatives/[competitor]/page.tsx`,
      COMPETITOR_DATA,
    ],
  };
}

export function comparePage(slug: keyof typeof COMPETITORS): MarketingPage {
  const c = COMPETITORS[slug];
  return {
    path: comparePath(slug),
    ogKey: `compare-buzrr-vs-${slug}`,
    ogEyebrow: "Comparison",
    ogTitle: `Buzrr vs ${c.displayName}, feature by feature`,
    ogAlt: `Buzrr vs ${c.displayName} comparison`,
    sourceFiles: [`${MARKETING}/compare/[slug]/page.tsx`, COMPETITOR_DATA],
  };
}

export function pageForUseCase(slug: keyof typeof USE_CASES): MarketingPage {
  const u = USE_CASES[slug];
  return {
    path: `/use-cases/${slug}`,
    ogKey: `use-cases-${slug}`,
    ogEyebrow: u.name,
    ogTitle: u.h1,
    ogAlt: `Buzrr for ${u.name.toLowerCase()}`,
    sourceFiles: [`${MARKETING}/use-cases/[slug]/page.tsx`, USE_CASE_DATA],
  };
}

export const MARKETING_PAGES: MarketingPage[] = [
  ALTERNATIVES_HUB,
  ...COMPETITOR_SLUGS.map(alternativePage),
  ...COMPARE_SLUGS.map(comparePage),
  USE_CASES_HUB,
  ...USE_CASE_SLUGS.map(pageForUseCase),
  OPEN_SOURCE_PAGE,
  SELF_HOST_PAGE,
  INTEGRATIONS_HUB,
  MCP_PAGE,
];

export function ogImageFor(page: MarketingPage) {
  return { key: page.ogKey, alt: page.ogAlt };
}
