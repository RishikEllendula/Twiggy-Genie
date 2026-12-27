import { authenticate } from "@/core/auth";
import { clearCart, viewCart } from "@/core/cart";
import { fail, ok, guard } from "@/lib/http";

export const dynamic = "force-dynamic";

async function GET_(req: Request) {
  const user = await authenticate(req);
  if (!user) return fail(401, "Not authenticated");
  return ok(await viewCart(user));
}

async function DELETE_(req: Request) {
  const user = await authenticate(req);
  if (!user) return fail(401, "Not authenticated");
  return ok(await clearCart(user));
}

export const GET = guard(GET_);
export const DELETE = guard(DELETE_);
