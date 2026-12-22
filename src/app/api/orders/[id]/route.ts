import { authenticate } from "@/core/auth";
import { getOrder } from "@/core/orders";
import { fail, ok, violation } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await authenticate(req);
  if (!user) return fail(401, "Not authenticated");
  const { id } = await ctx.params;
  const r = await getOrder(user, id);
  return r.ok ? ok(r) : violation(r.error);
}
