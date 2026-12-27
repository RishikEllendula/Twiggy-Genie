import { authenticate } from "@/core/auth";
import { getOrder } from "@/core/orders";
import { fail, guard } from "@/lib/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const TERMINAL = new Set(["DELIVERED", "CANCELLED"]);

/**
 * Live order tracking over Server-Sent Events. Emits an `order` event immediately and again whenever the status or ETA
 * changes, until the order is delivered/cancelled. Serverless functions have a time limit, so the stream ends after
 * ~50s with `event: reconnect`; EventSource reconnects automatically and carries on.
 */
async function GET_(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await authenticate(req);
  if (!user) return fail(401, "Not authenticated");
  const { id } = await ctx.params;
  const first = await getOrder(user, id);
  if (!first.ok) return fail(404, first.error.message);

  const enc = new TextEncoder();
  const deadline = Date.now() + 50_000;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let closed = false;

  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) => controller.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      const end = () => { if (!closed) { closed = true; try { controller.close(); } catch { /* already closed */ } } };
      req.signal.addEventListener("abort", () => { closed = true; if (timer) clearTimeout(timer); });

      let lastKey = "";
      const tick = async () => {
        if (closed) return;
        try {
          const o = await getOrder(user, id);
          if (!o.ok) { send("order-error", { message: o.error.message }); return end(); }
          const key = `${o.status}|${o.eta_remaining_minutes}`;
          if (key !== lastKey) { lastKey = key; send("order", o); }
          if (TERMINAL.has(o.status)) return end();
        } catch { /* transient DB error: try again on next tick */ }
        if (Date.now() > deadline) { send("reconnect", {}); return end(); }
        timer = setTimeout(tick, 2000);
      };
      await tick();
    },
    cancel() { closed = true; if (timer) clearTimeout(timer); },
  });

  return new Response(stream, {
    headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache, no-transform", connection: "keep-alive", "x-accel-buffering": "no" },
  });
}

export const GET = guard(GET_);
