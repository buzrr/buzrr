"use client";

import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "react-toastify";
import { MCP_SCOPES, type McpScope } from "@buzrr/contract";
import SettingsCard from "@/components/Admin/Settings/SettingsCard";
import Button from "@/components/ui/Button";
import type { ConnectedApp } from "@/app/api/connected-apps/route";

const QUERY_KEY = ["settings", "connected-apps"] as const;

async function fetchConnectedApps(): Promise<ConnectedApp[]> {
  const res = await fetch("/api/connected-apps", { cache: "no-store" });
  if (!res.ok) throw new Error(`connected apps: ${res.status}`);
  return ((await res.json()) as { apps: ConnectedApp[] }).apps;
}

function scopeSummary(scopes: string[]): string {
  const labels = scopes
    .filter((s): s is McpScope => s in MCP_SCOPES)
    .map((s) => MCP_SCOPES[s].label);
  return labels.length ? labels.join(" · ") : "Basic profile only";
}

/**
 * AI apps (MCP clients) connected through the Buzrr MCP server, with a
 * one-click disconnect that revokes their access immediately.
 */
export default function ConnectedAppsCard() {
  const queryClient = useQueryClient();
  const { data: apps, isError } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: fetchConnectedApps,
  });

  const disconnect = useMutation({
    mutationFn: async (consentId: string) => {
      const res = await fetch(
        `/api/connected-apps/${encodeURIComponent(consentId)}`,
        { method: "DELETE" },
      );
      if (!res.ok && res.status !== 404) {
        throw new Error(`disconnect: ${res.status}`);
      }
    },
    onSuccess: () => {
      toast.success("App disconnected");
      void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
    },
    onError: () => toast.error("Could not disconnect the app. Try again."),
  });

  return (
    <SettingsCard
      title="Connected apps"
      description="AI assistants and agents you've connected to Buzrr through the MCP server. Disconnecting one revokes its access right away."
    >
      {isError && (
        <p className="text-sm text-red-light dark:text-red-dark">
          Couldn&apos;t load your connected apps.
        </p>
      )}
      {!isError && !apps && (
        <p className="text-sm text-off-dark dark:text-off-white">Loading…</p>
      )}
      {apps && apps.length === 0 && (
        <p className="text-sm text-off-dark dark:text-off-white">
          No apps connected yet.{" "}
          <Link
            href="/integrations/mcp"
            className="font-bold text-lprimary dark:text-dprimary underline underline-offset-2"
          >
            Connect Claude, ChatGPT, Cursor and more
          </Link>
        </p>
      )}
      {apps && apps.length > 0 && (
        <ul className="flex flex-col gap-3">
          {apps.map((app) => (
            <li
              key={app.consentId}
              className="flex items-center justify-between gap-4 rounded-lg bg-light-bg dark:bg-dark px-4 py-3"
            >
              <div className="min-w-0">
                <p className="text-sm font-bold text-dark dark:text-white truncate">
                  {app.name}
                </p>
                <p className="text-xs text-off-dark dark:text-off-white">
                  {scopeSummary(app.scopes)} · connected{" "}
                  {new Date(app.connectedAt).toLocaleDateString()}
                </p>
              </div>
              <Button
                size="sm"
                variant="outline"
                isLoading={
                  disconnect.isPending && disconnect.variables === app.consentId
                }
                loadingText="Disconnecting..."
                onClick={() => disconnect.mutate(app.consentId)}
              >
                Disconnect
              </Button>
            </li>
          ))}
        </ul>
      )}
    </SettingsCard>
  );
}
