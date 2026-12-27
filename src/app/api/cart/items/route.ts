import { z } from "zod";
import { authenticate } from "@/core/auth";
import { addItem } from "@/core/cart";
import { fail, ok, readJson, violation, zodMessage, guard } from "@/lib/http";

const body = z.object({
  dish_id: z.string().min(1).max(20),
  quantity: z.number().int().default(1),
  mode: z.enum(["add", "set"]).default("add"),
});

/** POST {dish_id, quantity, mode: "add"|"set"}: all guardrails run server-side. */
async function POST_(req: Request) {
  const user = await authenticate(req);
  if (!user) return fail(401, "Not authenticated");
  const parsed = body.safeParse(await readJson(req));
  if (!parsed.success) return fail(400, zodMessage(parsed.error));
  const r = await addItem(user, parsed.data.dish_id, parsed.data.quantity, parsed.data.mode);
  return r.ok ? ok(r.cart, { status: 201 }) : violation(r.error);
}

export const POST = guard(POST_);
