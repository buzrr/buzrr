import "server-only";
import {
  oauthProviderAuthServerMetadata,
  oauthProviderOpenIdConfigMetadata,
} from "@better-auth/oauth-provider";
import { auth } from "./auth";

/**
 * Discovery documents for the OAuth provider (RFC 8414 / OpenID Connect).
 * Better Auth marks these endpoints server-only, so they are re-exported from
 * the well-known paths MCP clients probe. Built per request: `auth` is a lazy
 * proxy, so a build without credentials never touches it.
 */

type OAuthMetadataApi = {
  api: {
    getOAuthServerConfig: (...args: never[]) => unknown;
    getOpenIdConfig: (...args: never[]) => unknown;
  };
};

// Public, credential-free documents, fetched cross-origin by browser-based
// MCP clients.
const CORS = { "Access-Control-Allow-Origin": "*" };

const oauthAuth = () => auth as unknown as OAuthMetadataApi;

export function authServerMetadata(request: Request): Promise<Response> {
  return oauthProviderAuthServerMetadata(oauthAuth(), { headers: CORS })(
    request,
  );
}

export function openIdConfigMetadata(request: Request): Promise<Response> {
  return oauthProviderOpenIdConfigMetadata(oauthAuth(), { headers: CORS })(
    request,
  );
}
