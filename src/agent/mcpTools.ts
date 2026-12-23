/**
 * Genie's tools ARE the Twiggy MCP tools: we connect an MCP client to our own /mcp endpoint with the user's token
 * (so Genie is just another MCP client, no private back door) and expose each MCP tool to the LLM.
 * On top of that we add the consent gate for place_order (see consent.ts).
 */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { jsonSchema, tool, type ToolSet } from "ai";
import type { User } from "@/db/schema";
import { createTwiggyServer } from "@/mcp/server";
import { analyzeConsent, decidePlaceOrder } from "./consent";

export interface McpConnection {
  client: Client;
  mode: "http" | "memory";
  close: () => Promise<void>;
}

/**
 * Default: real HTTP to our own /mcp (what an external client does). If that is unreachable (e.g. a protected preview
 * deployment), fall back to the same server in-process over an in-memory MCP transport: identical tools, no network hop.
 * GENIE_MCP_MODE=memory|http forces one.
 */
export async function connectTwiggyMcp(user: User, token: string, origin: string): Promise<McpConnection> {
  const forced = process.env.GENIE_MCP_MODE;
  const url = process.env.MCP_INTERNAL_URL || `${origin}/mcp`;

  if (forced !== "memory") {
    try {
      const client = new Client({ name: "twiggy-genie", version: "1.0.0" });
      await client.connect(
        new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }),
        { signal: AbortSignal.timeout(6000) },
      );
      return { client, mode: "http", close: () => client.close() };
    } catch (e) {
      if (forced === "http") throw e;
      console.warn("[genie] HTTP MCP unavailable, using in-memory transport:", (e as Error).message?.slice(0, 120));
    }
  }
  const [clientT, serverT] = InMemoryTransport.createLinkedPair();
  const server = createTwiggyServer(user);
  await server.connect(serverT);
  const client = new Client({ name: "twiggy-genie", version: "1.0.0" });
  await client.connect(clientT);
  return { client, mode: "memory", close: async () => { await client.close(); await server.close(); } };
}

type Json = Record<string, unknown>;

function parseResult(res: { structuredContent?: unknown; content?: unknown; isError?: boolean }): Json {
  if (res.structuredContent && typeof res.structuredContent === "object") return res.structuredContent as Json;
  const first = Array.isArray(res.content) ? (res.content[0] as { text?: string } | undefined) : undefined;
  if (first?.text) {
    try { return JSON.parse(first.text) as Json; } catch { return { ok: false, error: { code: "TOOL_ERROR", message: first.text } }; }
  }
  return { ok: false, error: { code: "TOOL_ERROR", message: "Empty tool result" } };
}

/** Trim big results so the model sees what it needs (and token use stays low). */
function compactForModel(name: string, r: Json): Json {
  if (r.ok !== true) return r;
  const dish = (d: Json) => ({
    dish_id: d.dish_id, name: d.name, price: d.price, veg_type: d.veg_type, jain_friendly: d.jain_friendly,
    spice_level: d.spice_level, allergens: d.allergens, eta_minutes: d.eta_minutes, rating: d.rating,
    ...(d.restaurant_name ? { restaurant: d.restaurant_name, restaurant_id: d.restaurant_id } : {}),
  });
  if (name === "search_restaurants") {
    const rs = (r.restaurants as Json[]).map((x) => ({
      restaurant_id: x.restaurant_id, name: x.name, cuisine: x.cuisine, rating: x.rating, best_eta_minutes: x.best_eta_minutes,
      dishes: (x.matching_dishes as Json[]).map(dish),
    }));
    return {
      ok: true, city: r.city, count: r.count, restaurants: rs,
      excluded_for_your_profile: r.excluded_for_your_profile,
      ...((r.count as number) === 0 ? { available_cuisines: r.available_cuisines, closest_matches: (r.closest_matches as Json[]).map(dish), similar_restaurants: r.similar_restaurants } : {}),
      note: r.note, data_notice: r.data_notice,
    };
  }
  if (name === "get_menu") {
    const all = r.dishes as Json[];
    const avail = all.filter((d) => d.available_to_you);
    return {
      ok: true, restaurant: { restaurant_id: (r.restaurant as Json).restaurant_id, name: (r.restaurant as Json).name, cuisine: (r.restaurant as Json).cuisine, is_open: (r.restaurant as Json).is_open },
      can_order_now: r.can_order_now, dishes_you_can_order: avail.map(dish), not_available_to_you: all.length - avail.length,
      data_notice: r.data_notice,
    };
  }
  return r;
}

const GENIE_SKIPS = new Set(["get_profile", "list_orders"]);

/** Parameters documented as "alias of X" exist for third-party clients; sending them to the LLM only costs tokens and invites confusion. */
function pruneAliases(schema: { properties?: Record<string, Record<string, unknown>>; required?: string[] } & Record<string, unknown>) {
  if (!schema.properties) return schema;
  const required = new Set(schema.required ?? []);
  const props: Record<string, Record<string, unknown>> = {};
  for (const [k, v] of Object.entries(schema.properties)) {
    if (/^alias of /i.test(String(v?.description ?? ""))) continue;
    // Some models (seen with Groq gpt-oss) send `null` for optional arguments they do not use, and the provider rejects the call
    // before our code runs. Optional fields therefore accept null in the schema the model sees; execute() drops the nulls.
    props[k] = !required.has(k) && typeof v.type === "string" ? { ...v, type: [v.type, "null"] } : v;
  }
  return { ...schema, properties: props };
}

/** Remove null / undefined arguments so the MCP server (strict zod) sees only real values. */
export function dropNulls(args: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(args).filter(([, v]) => v !== null && v !== undefined));
}

export interface GateEvents {
  onBlocked?: (tool: string, message: string) => void;
}

/** Build the AI SDK toolset from the MCP server's tools/list. */
export async function buildGenieTools(client: Client, events: GateEvents = {}): Promise<ToolSet> {
  const { tools: allDefs } = await client.listTools();
  // Genie already has the profile and recent orders in its prompt, so it skips those two tools (they stay available to other MCP clients).
  const defs = allDefs.filter((d) => !GENIE_SKIPS.has(d.name));
  const set: ToolSet = {};
  for (const def of defs) {
    set[def.name] = tool({
      description: def.description ?? def.name,
      inputSchema: jsonSchema(pruneAliases(def.inputSchema as never) as never),
      execute: async (rawArgs: unknown, options: { messages?: unknown[] }) => {
        let args = dropNulls((rawArgs ?? {}) as Json) as Json;

        if (def.name === "place_order") {
          const decision = decidePlaceOrder(analyzeConsent((options?.messages ?? []) as never[]), args as never);
          if (!decision.allow) {
            events.onBlocked?.(def.name, decision.message);
            return { ok: false, error: { code: "CONSENT_REQUIRED", message: decision.message } };
          }
          args = { ...args, confirm_high_value: decision.confirmHighValue };
        }

        const res = await client.callTool({ name: def.name, arguments: args });
        return compactForModel(def.name, parseResult(res as never));
      },
    });
  }
  return set;
}
