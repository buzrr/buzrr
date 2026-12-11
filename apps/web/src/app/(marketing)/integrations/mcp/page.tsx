import {
  MCP_SCOPES,
  MCP_SCOPE_NAMES,
  MCP_TOOLS,
  type McpScope,
  type McpToolName,
} from "@buzrr/contract";
import Link from "next/link";
import CodeBlock from "@/components/Marketing/CodeBlock";
import {
  Answer,
  BulletList,
  CtaPanel,
  FaqList,
  JsonLd,
  LinkCards,
  PageContainer,
  PageHero,
  PointGrid,
  Section,
  Steps,
  breadcrumbSchema,
} from "@/components/Marketing/primitives";
import { MCP_PAGE, ogImageFor } from "@/data/marketing/pages";
import { mcpResourceUrl } from "@/lib/mcp";
import { faqPageSchema, siteGraph, webPageSchema } from "@/lib/seo/json-ld";
import { buildPageMetadata } from "@/lib/seo/metadata";

// The server URL comes from MCP_RESOURCE_URL, a runtime setting (a Docker
// image is built once and configured at start), so render per request.
export const dynamic = "force-dynamic";

const TITLE = "Buzrr MCP Server: Build and Host Quizzes from AI Agents";
const DESCRIPTION =
  "Connect Claude, ChatGPT, Cursor, VS Code or any MCP client to Buzrr. Create and edit quizzes, generate them with AI, and host live games from a chat.";

export const metadata = buildPageMetadata({
  title: TITLE,
  description: DESCRIPTION,
  path: MCP_PAGE.path,
  ogImage: ogImageFor(MCP_PAGE),
});

const crumbs = [
  { name: "Home", path: "/" },
  { name: "Integrations", path: "/integrations" },
  { name: "MCP server", path: MCP_PAGE.path },
];

const CAPABILITIES = [
  {
    title: "Write quizzes in a conversation",
    text: "Describe a topic, paste your notes or a document, and your assistant creates the quiz in your account: multiple choice, true / false, polls, word clouds, ratings and open text.",
  },
  {
    title: "Generate with Buzrr AI",
    text: "Ask for a ready-made multiple-choice quiz on any topic. It uses your Buzrr AI tokens, like the generator in the app.",
  },
  {
    title: "Edit, publish and tidy up",
    text: "Add or remove questions, rename quizzes, publish them for review in Explore, or delete the ones you no longer need.",
  },
  {
    title: "Host live games",
    text: "Open a room, get the join code and link to share, then start the game and move through the questions while the host screen shows them to players.",
  },
  {
    title: "Review results",
    text: "Look back at games you've hosted and their final standings, or find a quiz to host in the public Explore library.",
  },
  {
    title: "Check your account",
    text: "See your plan, AI tokens left, quiz limits and stats, and change your display name.",
  },
];

const CLIENTS: {
  name: string;
  steps: string[];
  code?: { label?: string; code: (url: string) => string };
}[] = [
  {
    name: "Claude (claude.ai and Claude Desktop)",
    steps: [
      "Open Settings → Connectors and choose Add custom connector.",
      "Name it Buzrr, paste the server URL below, and add it.",
      "Choose Connect, sign in to Buzrr if asked, and select Allow.",
      "In a chat, turn on the Buzrr connector from the tools menu.",
    ],
  },
  {
    name: "Claude Code",
    steps: [
      "Add the server, then run /mcp inside Claude Code and choose Authenticate for buzrr. Your browser opens to sign in and allow access.",
    ],
    code: {
      code: (url) => `claude mcp add --transport http buzrr ${url}`,
    },
  },
  {
    name: "ChatGPT",
    steps: [
      "Open Plugins in ChatGPT, select the plus button and choose Add custom MCP server. Which plans can add custom servers depends on your ChatGPT plan and workspace settings.",
      "Paste the server URL below and choose OAuth as the authentication.",
      "Sign in to Buzrr and select Allow, then turn on Buzrr in a chat.",
      "Legacy: older ChatGPT versions add custom servers only in developer mode (Settings → Apps & Connectors → Advanced settings), then let you create a connector the same way.",
    ],
  },
  {
    name: "Cursor",
    steps: [
      "Add Buzrr to ~/.cursor/mcp.json (or .cursor/mcp.json in a project), then open Settings → MCP and choose Login or Connect next to buzrr.",
    ],
    code: {
      label: "mcp.json",
      code: (url) =>
        JSON.stringify({ mcpServers: { buzrr: { url } } }, null, 2),
    },
  },
  {
    name: "VS Code (GitHub Copilot agent mode)",
    steps: [
      "Add Buzrr to .vscode/mcp.json in your workspace (or run MCP: Add Server from the Command Palette), then start it and follow the sign-in prompt.",
    ],
    code: {
      label: ".vscode/mcp.json",
      code: (url) =>
        JSON.stringify({ servers: { buzrr: { type: "http", url } } }, null, 2),
    },
  },
  {
    name: "Windsurf",
    steps: [
      "Add Buzrr to ~/.codeium/windsurf/mcp_config.json, refresh the MCP servers list and sign in when prompted.",
    ],
    code: {
      label: "mcp_config.json",
      code: (url) =>
        JSON.stringify({ mcpServers: { buzrr: { serverUrl: url } } }, null, 2),
    },
  },
  {
    name: "Any other MCP client",
    steps: [
      "Buzrr works with any client that supports remote MCP servers over Streamable HTTP with OAuth sign-in: give it the server URL. For a client that only runs local (stdio) servers, bridge it with mcp-remote.",
    ],
    code: { code: (url) => `npx -y mcp-remote ${url}` },
  },
];

const PROMPTS = [
  "Make a 10-question multiple-choice quiz on the solar system for 12-year-olds, 20 seconds per question, and finish with a poll asking which planet they'd visit.",
  "Turn these meeting notes into a 5-question true / false quiz for the team.",
  "List my quizzes and tell me which ones have never been hosted.",
  "Add three harder questions to my World Capitals quiz.",
  "Open a room for my Friday Trivia quiz with 5 seconds of reading time, and give me the join link to share.",
  "How many players have joined? Start the game when there are at least eight.",
  "Who won my last three games?",
];

const HOST_STEPS = [
  {
    title: "Open a room",
    text: "Ask your assistant to host a quiz. It calls create_game_room and gives you a host-screen link, a join link and a 6-character code.",
  },
  {
    title: "Open the host screen",
    text: "Open the host-screen link on the screen your players will watch, such as a projector or a shared screen. Players see questions there and answer on their phones, so it must stay open for the whole game.",
  },
  {
    title: "Let players join",
    text: "Share the join link or the code. Your assistant can tell you who has joined.",
  },
  {
    title: "Run the game",
    text: "Ask it to start, and to move on after each question. You can still use the host screen's own buttons at any time; both control the same game.",
  },
  {
    title: "Wrap up",
    text: "After the final leaderboard, ask it to end the game, then for the results whenever you like.",
  },
];

const SECURITY = [
  "Nobody gets your password. You sign in on Buzrr's own page and choose Allow; the app only receives a token limited to the permissions you approved.",
  "Access tokens last one hour and are tied to this MCP server, so they can't be used on the rest of Buzrr's API.",
  "Disconnecting an app in Settings → Connected apps cuts it off immediately, including tokens it already has.",
  "Every action runs as you, with the same rules as the app: you can only see and change your own quizzes, rooms and results, and your plan's limits apply.",
  "Your assistant decides which tools to call. Most apps ask before running a tool that changes or deletes something, but check their settings, and only connect apps you trust.",
  "Buzrr doesn't see your conversation with the assistant, only the tool calls it makes.",
];

const LIMITS = [
  "Your plan's limits apply as they do in the app: the number of quizzes you can keep, AI generation tokens, image questions (Pro), and how many players a room holds.",
  "Up to 120 tool calls a minute per account, which is plenty for an assistant working through a task.",
  "Up to 100 questions per create_quiz or add_questions call, and up to 30 questions per AI-generated quiz.",
  "Questions with images still need to be added in the Buzrr editor.",
];

const FAQS = [
  {
    question: "Which AI apps work with Buzrr?",
    answer:
      "Any app that supports remote MCP servers with OAuth sign-in, including Claude (web, desktop and Claude Code), ChatGPT, Cursor, VS Code with GitHub Copilot, and Windsurf. Clients that only run local servers can connect through mcp-remote.",
  },
  {
    question: "Does it cost anything?",
    answer:
      "No. The MCP server is free on every plan. Generating a quiz with Buzrr AI uses an AI token, exactly as it does in the app, and your plan's limits apply. Your AI app's own pricing is separate.",
  },
  {
    question: "Can my assistant run a whole game without me?",
    answer:
      "It can open the room and start, advance and end the game, but someone must open the host screen, because that's what players watch. Buzrr's server still runs the timers and scoring.",
  },
  {
    question: "I connected, but the app says it isn't authorized.",
    answer:
      "Remove the connector and add it again, and select Allow on Buzrr's consent page. If you disconnected the app in Settings, it needs to be connected again. Sign-in links expire after a few minutes, so finish signing in promptly.",
  },
  {
    question: "Some tools are missing.",
    answer:
      "An app only sees the tools for the permissions it was granted. Disconnect it in Settings → Connected apps and connect again, allowing all three Buzrr permissions.",
  },
  {
    question: "Does it work with a self-hosted Buzrr?",
    answer:
      "Yes. Your server URL is your API's address followed by /api/mcp. Apps running on your computer, such as Claude Code, Cursor and VS Code, can reach a local install; web apps such as claude.ai and ChatGPT connect from their own servers, so they need a public HTTPS address.",
  },
];

const RELATED = [
  {
    href: "/integrations",
    title: "All integrations",
    text: "Every way to connect Buzrr to your tools.",
  },
  {
    href: "/admin/settings",
    title: "Connected apps",
    text: "See which apps can use your account, and disconnect them.",
  },
  {
    href: "/self-hosted-quiz",
    title: "Self-hosted Buzrr",
    text: "Run Buzrr, MCP server included, on your own infrastructure.",
  },
];

function toolsFor(scope: McpScope) {
  return (Object.keys(MCP_TOOLS) as McpToolName[])
    .filter((name) => MCP_TOOLS[name].scope === scope)
    .map((name) => ({ name, ...MCP_TOOLS[name] }));
}

export default function McpIntegrationPage() {
  const serverUrl = mcpResourceUrl();

  return (
    <PageContainer>
      <JsonLd
        nodes={[
          ...siteGraph(),
          webPageSchema({
            path: MCP_PAGE.path,
            title: TITLE,
            description: DESCRIPTION,
          }),
          breadcrumbSchema(crumbs),
          faqPageSchema(MCP_PAGE.path, FAQS),
        ]}
      />
      <PageHero
        crumbs={crumbs}
        eyebrow="MCP server"
        title="Build and host quizzes from your AI assistant"
        lead="The Buzrr MCP server lets Claude, ChatGPT, Cursor and other AI agents work in your Buzrr account. They can write and edit quizzes, generate them with AI, and run live games while you talk to them."
        primary={{ label: "Connect an app", href: "#connect" }}
        secondary={{ label: "See the tools", href: "#tools" }}
      />

      <Answer question="What is the Buzrr MCP server?">
        <p>
          The Model Context Protocol (MCP) is an open standard for connecting AI
          assistants to apps. Buzrr&apos;s MCP server gives an assistant a set
          of tools: list your quizzes, create one with questions, open a game
          room, start the game, and so on. You add the server to your AI app
          once and sign in to Buzrr. From then on, the assistant uses those
          tools when you ask it to.
        </p>
      </Answer>

      <Section
        id="server-url"
        title="Server URL"
        intro="Every app needs this address. There's no API key to copy: you sign in with your Buzrr account when you connect."
      >
        <CodeBlock code={serverUrl} />
      </Section>

      <Section title="What you can do">
        <PointGrid points={CAPABILITIES} />
      </Section>

      <Section
        id="connect"
        title="Connect your app"
        intro="Steps for popular apps. When you connect, a Buzrr page opens: sign in if needed, review what the app asks for, and choose Allow."
      >
        <div className="grid gap-6">
          {CLIENTS.map((client) => (
            <div
              key={client.name}
              className="rounded-xl border border-card-light dark:border-off-dark bg-white dark:bg-dark p-5"
            >
              <h3 className="font-bold text-dark dark:text-white mb-3">
                {client.name}
              </h3>
              {client.steps.length > 1 ? (
                <Steps steps={client.steps.map((text) => ({ text }))} />
              ) : (
                <p className="text-dark/80 dark:text-off-white leading-relaxed max-w-3xl">
                  {client.steps[0]}
                </p>
              )}
              {client.code && (
                <CodeBlock
                  label={client.code.label}
                  code={client.code.code(serverUrl)}
                />
              )}
            </div>
          ))}
        </div>
      </Section>

      <Section
        title="Things to ask"
        intro="Talk to your assistant normally; it picks the tools. A few ideas:"
      >
        <BulletList items={PROMPTS.map((p) => `“${p}”`)} tone="positive" />
      </Section>

      <Section
        id="tools"
        title="Tools"
        intro="Every tool the server offers, grouped by the permission it needs. An app only sees the tools you've allowed."
      >
        <div className="grid gap-8">
          {MCP_SCOPE_NAMES.map((scope) => (
            <div key={scope}>
              <h3 className="font-bold text-dark dark:text-white">
                {MCP_SCOPES[scope].label}{" "}
                <code className="ml-1 rounded bg-card-light dark:bg-card-dark px-1.5 py-0.5 text-xs font-normal">
                  {scope}
                </code>
              </h3>
              <div className="mt-3 overflow-x-auto rounded-xl border border-card-light dark:border-off-dark">
                <table className="w-full text-sm">
                  <tbody>
                    {toolsFor(scope).map((tool) => (
                      <tr
                        key={tool.name}
                        className="border-b last:border-b-0 border-card-light dark:border-off-dark bg-white dark:bg-dark"
                      >
                        <td className="p-3 align-top whitespace-nowrap">
                          <code className="font-bold text-dark dark:text-white">
                            {tool.name}
                          </code>
                        </td>
                        <td className="p-3 text-dark/80 dark:text-off-white">
                          {tool.description}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      </Section>

      <Section
        id="permissions"
        title="Permissions"
        intro="When you connect, Buzrr shows what the app is asking for. It may also ask to confirm who you are and to stay connected, so it doesn't need you to sign in every hour."
      >
        <PointGrid
          points={MCP_SCOPE_NAMES.map((scope) => ({
            title: MCP_SCOPES[scope].label,
            text: MCP_SCOPES[scope].description,
          }))}
        />
      </Section>

      <Section id="hosting" title="Hosting a live game from a chat">
        <Steps steps={HOST_STEPS} />
      </Section>

      <Section id="manage" title="See and disconnect apps">
        <p className="max-w-3xl text-dark/80 dark:text-off-white leading-relaxed">
          <Link
            href="/admin/settings"
            className="font-bold text-lprimary dark:text-dprimary underline underline-offset-2"
          >
            Settings → Connected apps
          </Link>{" "}
          lists every app connected to your account, with what it&apos;s allowed
          to do. Disconnect removes its access immediately. To use it again,
          connect it again from the app.
        </p>
      </Section>

      <Section title="Security and privacy">
        <BulletList items={SECURITY} />
      </Section>

      <Section title="Limits">
        <BulletList items={LIMITS} />
      </Section>

      <Section
        id="self-hosting"
        title="On a self-hosted Buzrr"
        intro="The MCP server is part of the API, so a self-hosted install has it too. Nothing calls an outside service."
      >
        <BulletList
          items={[
            "The server URL is your API's public address followed by /api/mcp, for example https://api.example.com/api/mcp.",
            "Set MCP_RESOURCE_URL to that URL on both the web app and the API, and BETTER_AUTH_URL to the web app's public address on the API, so both agree on where sign-in happens.",
            "Apps on your own computer (Claude Code, Cursor, VS Code) can use a local install at http://localhost:3001/api/mcp. Web apps such as claude.ai and ChatGPT connect from their own servers, so they need a public HTTPS address.",
          ]}
        />
      </Section>

      <Section title="Questions and troubleshooting">
        <FaqList faqs={FAQS} />
      </Section>

      <Section title="Related">
        <LinkCards items={RELATED} />
      </Section>

      <CtaPanel
        title="Connect your assistant"
        text="Add the server URL to your AI app, sign in to Buzrr, and ask for your first quiz."
        primary={{ label: "Connection steps", href: "#connect" }}
        secondary={{ label: "Create a free account", href: "/auth/login" }}
      />
    </PageContainer>
  );
}
