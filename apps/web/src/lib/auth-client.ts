"use client";
import { createAuthClient } from "better-auth/react";
import { oauthProviderClient } from "@better-auth/oauth-provider/client";

// Better Auth refetches the session on every tab focus by default — each one a
// web function call. Hosts flip tabs constantly mid-game, and sign-in/out
// already update the session store directly, so focus refetches buy nothing.
//
// oauthProviderClient: when an MCP client sends the user here to sign in,
// the login page's URL carries a signed authorization request; the plugin
// forwards it with the sign-in call so Better Auth resumes the OAuth flow
// (consent, then back to the MCP client) instead of the normal callback.
export const authClient = createAuthClient({
  sessionOptions: { refetchOnWindowFocus: false },
  plugins: [oauthProviderClient()],
});
