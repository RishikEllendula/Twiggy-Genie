import { z } from "zod";
import { authenticate } from "@/core/auth";
import { addItem, removeItem } from "@/core/cart";
import { fail, ok, readJson, violation, zodMessage } from "@/lib/http";

/** PATCH {quantity}: set an exact quantity ("make it two"). 0 removes the line. */
export async function PATCH(req: Request, ctx: { params: Promise<{ dishId: string }> }) {
  const user = await authenticate(req);
  if (!user) return fail(401, "Not authenticated");
  const parsed = z.object({ quantity: z.number().int().min(0) }).safeParse(await readJson(req));
  if (!parsed.success) return fail(400, zodMessage(parsed.error));
  const { dishId } = await ctx.params;
  const r = await addItem(user, dishId, parsed.data.quantity, "set");
  return r.ok ? ok(r.cart) : violation(r.error);
}

export async function DELETE(req: Request, ctx: { params: Promise<{ dishId: string }> }) {
  const user = await authenticate(req);
  if (!user) return fail(401, "Not authenticated");
  const { dishId } = await ctx.params;
  const r = await removeItem(user, dishId);
  return r.ok ? ok(r.cart) : violation(r.error);
}
