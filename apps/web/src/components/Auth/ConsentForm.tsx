"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { authClient } from "@/lib/auth-client";

/**
 * Allow / Deny for an OAuth request. The client plugin attaches the page's
 * signed query; Better Auth answers with the redirect back to the app (with a
 * code, or `access_denied`), and its client navigates there.
 */
export default function ConsentForm() {
  const [pending, setPending] = useState<"allow" | "deny" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function decide(accept: boolean) {
    const fallback =
      "Something went wrong. Start connecting again from the app.";
    setPending(accept ? "allow" : "deny");
    setError(null);
    try {
      const { error: consentError } = await authClient.oauth2.consent({
        accept,
      });
      if (consentError) {
        setError(consentError.message ?? fallback);
        setPending(null);
      }
    } catch {
      // Network failure: the request never got an answer.
      setError(fallback);
      setPending(null);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {error && (
        <p className="text-sm text-red-light dark:text-red-dark">{error}</p>
      )}
      <Button
        fullWidth
        disabled={pending !== null}
        onClick={() => void decide(true)}
      >
        {pending === "allow" ? "Connecting…" : "Allow"}
      </Button>
      <Button
        variant="outline"
        fullWidth
        disabled={pending !== null}
        onClick={() => void decide(false)}
      >
        {pending === "deny" ? "Cancelling…" : "Deny"}
      </Button>
    </div>
  );
}
