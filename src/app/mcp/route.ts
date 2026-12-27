import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { userFromToken } from "@/core/auth";
import { isTransient } from "@/lib/http";
import { createTwiggyServer } from "@/mcp/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, DELETE, OPTIONS",
  "access-control-allow-headers": "authorization, content-type, accept, mcp-session-id, mcp-protocol-version, last-event-id",
  "access-control-expose-headers": "mcp-session-id, www-authenticate",
};

function json(status: number, body: unknown, extra: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...CORS, ...extra } });
}

/** MCP uses the Authorization header ONLY (never cookies), so a browser can't be tricked into acting on a user's behalf. */
function bearer(req: Request): string | null {
  const m = /^Bearer\s+(.+)$/i.exec(req.headers.get("authorization")?.trim() ?? "");
  return m ? m[1].trim() : null;
}

async function handleInner(req: Request): Promise<Response> {
  const token = bearer(req);
  const user = token ? await userFromToken(token) : null;
  if (!user) {
    return json(
      401,
      { jsonrpc: "2.0", error: { code: -32001, message: "Unauthorized: send 'Authorization: Bearer <token>'. Get a test token from POST /api/eval/token." }, id: null },
      { "www-authenticate": 'Bearer realm="twiggy-mcp"' },
    );
  }

  // Stateless: a fresh server + transport per request, bound to this user. Nothing is held in memory between calls.
  const server = createTwiggyServer(user);
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  const res = await transport.handleRequest(req);
  for (const [k, v] of Object.entries(CORS)) res.headers.set(k, v);
  return res;
}

async function handle(req: Request): Promise<Response> {
  try {
    return await handleInner(req);
  } catch (e) {
    const transient = isTransient(e);
    console.error(`[mcp] ${transient ? "transient" : "unexpected"} error:`, (e as Error)?.message?.slice(0, 200));
    return json(transient ? 503 : 500, { jsonrpc: "2.0", error: { code: -32603, message: transient ? "Temporarily unavailable, please retry." : "Internal error." }, id: null }, transient ? { "retry-after": "2" } : {});
  }
}

export const GET = handle;
export const POST = handle;
export const DELETE = handle;
export const OPTIONS = () => new Response(null, { status: 204, headers: CORS });
