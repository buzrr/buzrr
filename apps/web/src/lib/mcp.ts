import { MCP_ENDPOINT_PATH } from "@buzrr/contract";

/**
 * The Buzrr MCP server's public URL: the API's `/api/mcp` endpoint. It is the
 * OAuth resource identifier MCP clients ask a token for (RFC 8707), so it
 * becomes the `aud` of every MCP access token, and the API rejects a token
 * minted for anything else. `MCP_RESOURCE_URL` must match on web and API;
 * both default to the API's public URL + `/api/mcp`.
 */
export function mcpResourceUrl(): string {
  const explicit = process.env.MCP_RESOURCE_URL?.trim();
  if (explicit) return explicit.replace(/\/+$/, "");
  const api = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001")
    .trim()
    .replace(/\/+$/, "");
  return `${api}${MCP_ENDPOINT_PATH}`;
}
