import Link from "next/link";
import { LuArrowRight, LuPlug } from "react-icons/lu";
import { MCP_TOOLS } from "@buzrr/contract";
import {
  BulletList,
  JsonLd,
  LinkCards,
  PageContainer,
  PageHero,
  Section,
  breadcrumbSchema,
} from "@/components/Marketing/primitives";
import { INTEGRATIONS_HUB, ogImageFor } from "@/data/marketing/pages";
import { siteGraph, webPageSchema } from "@/lib/seo/json-ld";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { REPO_URL } from "@/lib/seo/site";

const TITLE = "Integrations: Connect Buzrr to Your AI Tools";
const DESCRIPTION =
  "Connect Buzrr to Claude, ChatGPT, Cursor, VS Code and other AI agents through the Buzrr MCP server, and manage which apps can use your account.";

export const metadata = buildPageMetadata({
  title: TITLE,
  description: DESCRIPTION,
  path: INTEGRATIONS_HUB.path,
  ogImage: ogImageFor(INTEGRATIONS_HUB),
});

const crumbs = [
  { name: "Home", path: "/" },
  { name: "Integrations", path: INTEGRATIONS_HUB.path },
];

const WORKS_WITH = [
  "Claude",
  "Claude Code",
  "ChatGPT",
  "Cursor",
  "VS Code",
  "Windsurf",
  "Any MCP client",
];

const RELATED = [
  {
    href: "/admin/settings",
    title: "Connected apps",
    text: "See every app connected to your account and disconnect any of them in one click.",
  },
  {
    href: "/integrations/mcp#permissions",
    title: "Permissions",
    text: "What each permission lets a connected app do, and how sign-in works.",
  },
  {
    href: "/integrations/mcp#self-hosting",
    title: "Self-hosted Buzrr",
    text: "Use the MCP server with your own Buzrr install, even on a private network.",
  },
];

export default function IntegrationsPage() {
  const toolCount = Object.keys(MCP_TOOLS).length;

  return (
    <PageContainer>
      <JsonLd
        nodes={[
          ...siteGraph(),
          webPageSchema({
            path: INTEGRATIONS_HUB.path,
            title: TITLE,
            description: DESCRIPTION,
            type: "CollectionPage",
          }),
          breadcrumbSchema(crumbs),
        ]}
      />
      <PageHero
        crumbs={crumbs}
        eyebrow="Integrations"
        title="Connect Buzrr to the tools you already use"
        lead="Bring your quizzes into the AI assistants and editors you work in. Sign in once and your assistant can build, manage and host quizzes for you."
      />

      <Section title="Available now">
        <Link
          href="/integrations/mcp"
          className="group block rounded-2xl border border-card-light dark:border-off-dark bg-white dark:bg-dark p-6 sm:p-8 hover:border-lprimary/50 dark:hover:border-dprimary/50 transition-colors"
        >
          <div className="flex items-start gap-4">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-lprimary/10 dark:bg-dprimary/15 text-lprimary dark:text-dprimary">
              <LuPlug size={24} />
            </span>
            <div className="min-w-0">
              <h3 className="flex items-center gap-2 text-xl font-black text-dark dark:text-white group-hover:text-lprimary dark:group-hover:text-dprimary transition-colors">
                MCP server
                <LuArrowRight size={18} aria-hidden />
              </h3>
              <p className="mt-2 text-dark/70 dark:text-gray leading-relaxed max-w-2xl">
                Let AI agents create and edit your quizzes, generate them with
                Buzrr AI, and host live games, with {toolCount} tools covering
                quizzes, your profile and hosting. Free on every plan.
              </p>
              <ul className="mt-4 flex flex-wrap gap-2">
                {WORKS_WITH.map((name) => (
                  <li
                    key={name}
                    className="rounded-full border border-card-light dark:border-off-dark px-3 py-1 text-xs font-bold text-dark/80 dark:text-off-white"
                  >
                    {name}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </Link>
      </Section>

      <Section title="How connecting works">
        <BulletList
          items={[
            "Add Buzrr's server URL to your AI app. There's no API key to create or paste.",
            "Sign in to Buzrr on our own page and choose what the app may do.",
            "Disconnect it from Settings → Connected apps at any time, which ends its access immediately.",
          ]}
        />
      </Section>

      <Section title="Related">
        <LinkCards items={RELATED} />
      </Section>

      <Section
        title="Want another integration?"
        intro="Buzrr is open source. Ask for an integration, or build one, on GitHub."
      >
        <a
          href={`${REPO_URL}/issues`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-2 font-bold text-lprimary dark:text-dprimary underline underline-offset-2"
        >
          Open an issue on GitHub
          <LuArrowRight size={16} aria-hidden />
        </a>
      </Section>
    </PageContainer>
  );
}
