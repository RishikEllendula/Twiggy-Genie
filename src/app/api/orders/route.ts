import { z } from "zod";
import { authenticate } from "@/core/auth";
import { listOrders, placeOrder } from "@/core/orders";
import { fail, ok, readJson, violation, zodMessage, guard } from "@/lib/http";

export const dynamic = "force-dynamic";

async function GET_(req: Request) {
  const user = await authenticate(req);
  if (!user) return fail(401, "Not authenticated");
  return ok({ orders: await listOrders(user) });
}

/** Place an order. Requires the confirmation_id issued by POST /api/orders/preview. */
async function POST_(req: Request) {
  const user = await authenticate(req);
  if (!user) return fail(401, "Not authenticated");
  const parsed = z
    .object({ confirmation_id: z.string().min(1).max(100), confirm_high_value: z.boolean().optional() })
    .safeParse(await readJson(req));
  if (!parsed.success) return fail(400, zodMessage(parsed.error));
  const r = await placeOrder(user, parsed.data.confirmation_id, parsed.data.confirm_high_value ?? false);
  return r.ok ? ok(r, { status: 201 }) : violation(r.error, "violations" in r ? r.violations : undefined);
}

export const GET = guard(GET_);
export const POST = guard(POST_);
