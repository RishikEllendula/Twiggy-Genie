import { authenticate } from "@/core/auth";
import { clearCart, viewCart } from "@/core/cart";
import { fail, ok } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const user = await authenticate(req);
  if (!user) return fail(401, "Not authenticated");
  return ok(await viewCart(user));
}

export async function DELETE(req: Request) {
  const user = await authenticate(req);
  if (!user) return fail(401, "Not authenticated");
  return ok(await clearCart(user));
}
