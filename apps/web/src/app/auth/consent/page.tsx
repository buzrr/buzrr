import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { MCP_SCOPES, type McpScope } from "@buzrr/contract";
import SplitWrapper from "@/components/Auth/SplitWrapper";
import ConsentForm from "@/components/Auth/ConsentForm";
import { auth } from "@/lib/auth";

type SearchParams = Record<string, string | string[] | undefined>;

type PublicClient = {
  client_name?: string;
  client_uri?: string;
  logo_uri?: string;
};

type ConsentApi = {
  getOAuthClientPublic: (args: {
    query: { client_id: string };
    headers: Headers;
  }) => Promise<PublicClient>;
};

const OIDC_SCOPE_LABELS: Record<string, string> = {
  openid: "Confirm who you are",
  profile: "See your name and profile picture",
  email: "See your email address",
  offline_access: "Stay connected until you disconnect it",
};

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** The query string as received: it carries the signed OAuth request. */
function toQueryString(params: SearchParams): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    for (const v of Array.isArray(value) ? value : [value]) {
      if (v !== undefined) query.append(key, v);
    }
  }
  return query.toString();
}

/** Self-registered metadata: shown only if it parses as an http(s) URL. */
function hostOf(uri: string | undefined): string | null {
  if (!uri) return null;
  try {
    const url = new URL(uri);
    return url.protocol === "https:" || url.protocol === "http:"
      ? url.host
      : null;
  } catch {
    return null;
  }
}

function describeScope(scope: string): { label: string; description?: string } {
  if (scope in MCP_SCOPES) {
    const s = MCP_SCOPES[scope as McpScope];
    return { label: s.label, description: s.description };
  }
  return { label: OIDC_SCOPE_LABELS[scope] ?? scope };
}

/**
 * OAuth consent for MCP clients (Claude, ChatGPT, Cursor, …): Better Auth
 * sends a signed-in user here the first time an app asks for access, and
 * again if it asks for more. The decision goes back through
 * `authClient.oauth2.consent`, which resumes the flow.
 */
export default async function ConsentPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const requestHeaders = await headers();
  const session = await auth.api.getSession({ headers: requestHeaders });
  if (!session?.user) {
    // Signing in with the same signed query resumes this request afterwards.
    redirect(`/auth/login?${toQueryString(params)}`);
  }

  const clientId = first(params.client_id);
  let client: PublicClient | null = null;
  if (clientId) {
    try {
      client = await (auth.api as unknown as ConsentApi).getOAuthClientPublic({
        query: { client_id: clientId },
        headers: requestHeaders,
      });
    } catch {
      client = null;
    }
  }

  if (!client) {
    return (
      <SplitWrapper
        sideImage="/images/login.svg"
        sideImageDark="/images/login-dark.svg"
      >
        <div className="dark:text-white bg-white dark:bg-dark rounded-2xl p-6 max-w-[90%] lg:max-w-[32%]">
          <h1 className="text-2xl font-black pb-2">Link expired</h1>
          <p>
            This connection request is invalid or has expired. Start connecting
            again from the app you were using.
          </p>
        </div>
      </SplitWrapper>
    );
  }

  const scopes = (first(params.scope) ?? "")
    .split(" ")
    .filter(Boolean)
    .map((scope) => ({ scope, ...describeScope(scope) }));
  const appName = client.client_name?.trim() || "An app";
  const appHost = hostOf(client.client_uri);

  return (
    <SplitWrapper
      sideImage="/images/login.svg"
      sideImageDark="/images/login-dark.svg"
    >
      <div className="dark:text-white bg-white dark:bg-dark rounded-2xl p-6 max-w-[90%] lg:max-w-[32%]">
        <h1 className="text-2xl font-black pb-2">
          Connect {appName} to Buzrr?
        </h1>
        <p className="text-sm text-dark/70 dark:text-gray">
          {appHost ? `${appName} (${appHost})` : appName} wants to act as{" "}
          <strong>{session.user.email}</strong>. It will be able to:
        </p>
        <ul className="my-4 flex flex-col gap-3">
          {scopes.map((s) => (
            <li
              key={s.scope}
              className="rounded-xl bg-light-bg dark:bg-card-dark px-4 py-3"
            >
              <p className="font-bold text-sm">{s.label}</p>
              {s.description && (
                <p className="text-xs text-dark/70 dark:text-gray mt-1">
                  {s.description}
                </p>
              )}
            </li>
          ))}
        </ul>
        <p className="text-xs text-dark/60 dark:text-gray mb-4">
          Only allow apps you trust. You can disconnect it at any time from
          Settings → Connected apps.
        </p>
        <ConsentForm />
      </div>
    </SplitWrapper>
  );
}
