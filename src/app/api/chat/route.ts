import { getWeather, weatherPrompt } from "@/core/weather";
import { convertToModelMessages, isStepCount, streamText, type UIMessage } from "ai";
import { authenticate, extractToken } from "@/core/auth";
import { fail, guard } from "@/lib/http";
import { rateLimit } from "@/lib/ratelimit";
import { getGenieModel, lastUsed } from "@/agent/models";
import { buildGenieTools, connectTwiggyMcp } from "@/agent/mcpTools";
import { buildInstructions, type PastOrderLine } from "@/agent/prompt";
import { listOrders } from "@/core/orders";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_MESSAGES = 40;
const MAX_TEXT = 2000;

/** Genie: streaming agent whose tools are the Twiggy MCP tools. Auth: session cookie or bearer token. */
async function POST_(req: Request) {
  const user = await authenticate(req);
  const token = extractToken(req);
  if (!user || !token) return fail(401, "Please sign in first.");

  const rl = rateLimit(`chat:${user.id}`, 20, 60_000);
  if (!rl.ok) return fail(429, `Slow down a little: try again in ${rl.retryAfterSec}s.`, { retry_after: rl.retryAfterSec });

  let body: { messages?: UIMessage[] };
  try { body = await req.json(); } catch { return fail(400, "Invalid JSON"); }
  const incoming = body.messages;
  if (!Array.isArray(incoming) || incoming.length === 0) return fail(400, "messages[] is required");
  const messages = incoming.slice(-MAX_MESSAGES);
  const last = messages[messages.length - 1];
  const lastText = last.parts?.map((p) => (p.type === "text" ? p.text : "")).join("") ?? "";
  if (last.role !== "user") return fail(400, "The last message must be from the user");
  if (lastText.length > MAX_TEXT) return fail(413, `Message too long (max ${MAX_TEXT} characters)`);

  const origin = new URL(req.url).origin;
  const mcp = await connectTwiggyMcp(user, token, origin);
  const closeMcp = () => { void mcp.close().catch(() => {}); };

  try {
    const tools = await buildGenieTools(mcp.client);

    // Preference memory (G2): recent orders go into the prompt so Genie can offer "your usual".
    const history = await listOrders(user, 5).catch(() => []);
    const past: PastOrderLine[] = history
      .filter((o) => o.status !== "CANCELLED")
      .map((o) => ({
        restaurant: o.restaurant.name, restaurant_id: o.restaurant.restaurant_id,
        items: o.items.map((i) => `${i.quantity}× ${i.name}`).join(", "),
        total: o.total, when: new Date(o.placed_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" }),
      }));

    const weather = await getWeather(user.city);
    const { model } = getGenieModel();
    const result = streamText({
      model,
      instructions: buildInstructions(user, past, weatherPrompt(user.city, weather)),
      messages: await convertToModelMessages(messages),
      tools,
      stopWhen: isStepCount(10),
      temperature: 0.2,
      onEnd: closeMcp,
      onError: closeMcp,
    });

    return result.toUIMessageStreamResponse({
      headers: { "x-genie-mcp": mcp.mode },
      // Token usage + model per turn: shown in the UI footer and used by the eval script for cost.
      messageMetadata: ({ part }) =>
        part.type === "finish" ? { usage: part.totalUsage, model: lastUsed.model, mcp: mcp.mode } : undefined,
      onError: (e) => {
        console.error("[genie] stream error", e);
        return "Sorry, I hit a problem reaching my AI brain. Please try again in a moment.";
      },
    });
  } catch (e) {
    closeMcp();
    console.error("[genie] setup error", e);
    return fail(500, "Genie is unavailable right now. Please try again.");
  }
}

export const POST = guard(POST_);
