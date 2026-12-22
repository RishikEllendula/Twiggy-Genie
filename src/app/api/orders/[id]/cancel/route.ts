import { authenticate } from "@/core/auth";
import { cancelOrder } from "@/core/orders";
import { fail, ok, violation } from "@/lib/http";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await authenticate(req);
  if (!user) return fail(401, "Not authenticated");
  const { id } = await ctx.params;
  const r = await cancelOrder(user, id);
  return r.ok ? ok(r) : violation(r.error);
}
