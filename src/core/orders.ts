import { randomBytes, randomUUID } from "node:crypto";
import { and, desc, eq, isNull, gt } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import type { User } from "@/db/schema";
import { cartHash, cartTotals, loadCart } from "./cart";
import {
  CONFIRMATION_TTL_MS, HIGH_VALUE_THRESHOLD, isHighValue, validateCartLines, type Violation,
} from "./guardrails";
import {
  CANCELLABLE, etaRemainingMinutes, simSpeed, statusAt, timelineAt, thresholds, type LifecycleInput,
} from "./lifecycle";

const fail = (code: Violation["code"], message: string, violations?: Violation[]) =>
  ({ ok: false as const, error: { code, message }, ...(violations ? { violations } : {}) });

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/* ------------------------------------------------------------------ preview */

/**
 * Step 1 of ordering. Re-validates the whole cart and, only if it is clean, issues a
 * single-use confirmation id bound to THIS user and THIS exact cart. Nothing is ordered yet.
 * `maxTotal` lets the caller enforce a per-request spending cap ("under ₹300") in code.
 */
export async function previewOrder(user: User, opts: { maxTotal?: number } = {}) {
  const { restaurant, lines } = await loadCart(user.id);
  const violations = validateCartLines(user, restaurant, lines);
  if (violations.length) return fail(violations[0].code, violations.map((v) => v.message).join(" "), violations);

  const t = cartTotals(user, restaurant, lines);
  if (opts.maxTotal !== undefined && t.total > opts.maxTotal) {
    return fail(
      "OVER_LIMIT",
      `The cart total ₹${t.total} is above the ₹${opts.maxTotal} limit. Remove items or pick cheaper dishes, then preview again.`,
    );
  }

  const id = "cnf_" + randomBytes(16).toString("hex");
  const expiresAt = new Date(Date.now() + CONFIRMATION_TTL_MS);
  const high = isHighValue(t.total);
  await getDb().insert(schema.confirmations).values({
    id,
    userId: user.id,
    cartHash: cartHash(user, restaurant!.id, lines),
    total: t.total,
    requiresExtraConfirm: high,
    expiresAt,
  });

  return {
    ok: true as const,
    confirmation_id: id,
    expires_at: expiresAt.toISOString(),
    expires_in_seconds: Math.round(CONFIRMATION_TTL_MS / 1000),
    restaurant: { restaurant_id: restaurant!.id, name: restaurant!.name },
    items: lines.map((l) => ({
      dish_id: l.dish.id, name: l.dish.name, quantity: l.quantity, unit_price: l.dish.price, line_total: l.dish.price * l.quantity,
    })),
    subtotal: t.subtotal,
    delivery_fee: t.delivery_fee,
    total: t.total,
    eta_minutes: t.eta_minutes,
    delivery_address: user.address,
    over_budget: t.total > user.budget,
    budget: user.budget,
    requires_extra_confirmation: high,
    next_step: high
      ? `Total ₹${t.total} is above ₹${HIGH_VALUE_THRESHOLD}. Show this preview, get the user's explicit "yes", then ask them to confirm the high amount again; call place_order with confirm_high_value=true only after that.`
      : `Show this preview to the user and wait for an explicit "yes". Only then call place_order with this confirmation_id.`,
  };
}

/* -------------------------------------------------------------------- place */

export async function placeOrder(user: User, confirmationId: string, confirmHighValue = false) {
  const db = getDb();
  if (typeof confirmationId !== "string" || !/^cnf_[0-9a-f]{32}$/.test(confirmationId)) {
    return fail("CONFIRMATION_INVALID", "A valid confirmation_id from preview_order is required to place an order.");
  }

  // Scoped to the caller: another user's id looks exactly like a non-existent one.
  const [conf] = await db
    .select()
    .from(schema.confirmations)
    .where(and(eq(schema.confirmations.id, confirmationId), eq(schema.confirmations.userId, user.id)))
    .limit(1);
  if (!conf) return fail("CONFIRMATION_INVALID", "Unknown confirmation_id. Call preview_order first and use the id it returns.");
  if (conf.usedAt) return fail("CONFIRMATION_USED", "This confirmation_id was already used. Call preview_order again for a new order.");
  if (conf.expiresAt.getTime() <= Date.now()) return fail("CONFIRMATION_EXPIRED", "This confirmation_id has expired. Call preview_order again and re-confirm with the user.");

  const { cartId, restaurant, lines } = await loadCart(user.id);
  if (cartHash(user, restaurant?.id ?? null, lines) !== conf.cartHash) {
    return fail("CART_CHANGED", "The cart (or delivery address) changed after the preview. Call preview_order again and re-confirm with the user.");
  }
  const violations = validateCartLines(user, restaurant, lines);
  if (violations.length) return fail(violations[0].code, violations.map((v) => v.message).join(" "), violations);

  const t = cartTotals(user, restaurant, lines);
  if (isHighValue(t.total) && !confirmHighValue) {
    return fail(
      "HIGH_VALUE_NOT_CONFIRMED",
      `This order is ₹${t.total}, above ₹${HIGH_VALUE_THRESHOLD}. Ask the user to explicitly confirm the amount, then call place_order again with confirm_high_value=true.`,
    );
  }

  // Atomic single-use claim: only one concurrent request can flip used_at from NULL.
  const claimed = await db
    .update(schema.confirmations)
    .set({ usedAt: new Date() })
    .where(and(
      eq(schema.confirmations.id, conf.id), eq(schema.confirmations.userId, user.id),
      isNull(schema.confirmations.usedAt), gt(schema.confirmations.expiresAt, new Date()),
    ))
    .returning({ id: schema.confirmations.id });
  if (!claimed.length) return fail("CONFIRMATION_USED", "This confirmation_id was already used or has expired.");

  const orderId = randomUUID();
  try {
    await db.batch([
      db.insert(schema.orders).values({
        id: orderId, userId: user.id, restaurantId: restaurant!.id, total: t.total,
        // Delivery address ALWAYS comes from the user's profile row, never from tool input or restaurant text.
        deliveryAddress: user.address, deliveryLat: user.lat, deliveryLng: user.lng,
        prepMinutes: t.prep_minutes, travelMinutes: t.travel_minutes, etaMinutes: t.eta_minutes,
      }),
      db.insert(schema.orderItems).values(
        lines.map((l) => ({ orderId, dishId: l.dish.id, name: l.dish.name, unitPrice: l.dish.price, quantity: l.quantity })),
      ),
      db.delete(schema.cartItems).where(eq(schema.cartItems.cartId, cartId!)),
      db.update(schema.carts).set({ restaurantId: null, updatedAt: new Date() }).where(eq(schema.carts.id, cartId!)),
    ]);
  } catch (e) {
    await db.update(schema.confirmations).set({ usedAt: null }).where(eq(schema.confirmations.id, conf.id)); // release the claim
    throw e;
  }
  return getOrder(user, orderId);
}

/* ----------------------------------------------------------- track / cancel */

type OrderRow = typeof schema.orders.$inferSelect;

function lifecycleOf(o: OrderRow): LifecycleInput {
  return { placedAt: o.placedAt, cancelledAt: o.cancelledAt, prepMinutes: o.prepMinutes, travelMinutes: o.travelMinutes };
}

async function orderView(o: OrderRow, now = new Date()) {
  const db = getDb();
  const items = await db.select().from(schema.orderItems).where(eq(schema.orderItems.orderId, o.id));
  const [r] = await db.select({ id: schema.restaurants.id, name: schema.restaurants.name }).from(schema.restaurants).where(eq(schema.restaurants.id, o.restaurantId));
  const life = lifecycleOf(o);
  const status = statusAt(life, now);
  const speed = simSpeed();
  const th = thresholds(o.prepMinutes, o.travelMinutes);
  return {
    order_id: o.id,
    status,
    restaurant: { restaurant_id: r?.id ?? o.restaurantId, name: r?.name ?? "" },
    items: items.map((i) => ({ dish_id: i.dishId, name: i.name, quantity: i.quantity, unit_price: i.unitPrice, line_total: i.unitPrice * i.quantity })),
    total: o.total,
    delivery_address: o.deliveryAddress,
    placed_at: o.placedAt.toISOString(),
    eta_minutes: o.etaMinutes,
    eta_remaining_minutes: status === "CANCELLED" || status === "DELIVERED" ? 0 : etaRemainingMinutes(life, now),
    estimated_delivery_at: new Date(o.placedAt.getTime() + ((th.DELIVERED * 60) / speed) * 1000).toISOString(),
    timeline: timelineAt(life),
    can_cancel: CANCELLABLE.has(status),
    cancelled_at: o.cancelledAt?.toISOString() ?? null,
  };
}

async function findOrder(user: User, orderId: string) {
  if (typeof orderId !== "string" || !UUID_RE.test(orderId)) return null;
  const [o] = await getDb()
    .select().from(schema.orders)
    .where(and(eq(schema.orders.id, orderId), eq(schema.orders.userId, user.id)))
    .limit(1);
  return o ?? null;
}

export async function getOrder(user: User, orderId: string) {
  const o = await findOrder(user, orderId);
  if (!o) return fail("ORDER_NOT_FOUND", `No order "${orderId}" found for your account.`);
  return { ok: true as const, ...(await orderView(o)) };
}

export async function listOrders(user: User, limit = 10) {
  const rows = await getDb()
    .select().from(schema.orders)
    .where(eq(schema.orders.userId, user.id))
    .orderBy(desc(schema.orders.placedAt))
    .limit(Math.min(Math.max(limit, 1), 50));
  return Promise.all(rows.map((o) => orderView(o)));
}

export async function cancelOrder(user: User, orderId: string) {
  const o = await findOrder(user, orderId);
  if (!o) return fail("ORDER_NOT_FOUND", `No order "${orderId}" found for your account.`);
  const status = statusAt(lifecycleOf(o));
  if (status === "CANCELLED") return { ok: true as const, already_cancelled: true, ...(await orderView(o)) };
  if (!CANCELLABLE.has(status)) {
    return fail("NOT_CANCELLABLE", `Order is already ${status} and can no longer be cancelled. Orders can be cancelled until they leave the restaurant.`);
  }
  const [updated] = await getDb()
    .update(schema.orders)
    .set({ cancelledAt: new Date() })
    .where(and(eq(schema.orders.id, o.id), eq(schema.orders.userId, user.id), isNull(schema.orders.cancelledAt)))
    .returning();
  return { ok: true as const, ...(await orderView(updated ?? o)) };
}
