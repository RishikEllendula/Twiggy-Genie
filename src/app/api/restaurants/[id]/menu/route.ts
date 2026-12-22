import { authenticate } from "@/core/auth";
import { getMenu } from "@/core/catalog";
import { fail, ok } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await authenticate(req);
  if (!user) return fail(401, "Not authenticated");
  const { id } = await ctx.params;
  const menu = await getMenu(user, id);
  if (!menu) return fail(404, `Restaurant "${id}" not found`, { code: "RESTAURANT_NOT_FOUND" });
  return ok(menu);
}
