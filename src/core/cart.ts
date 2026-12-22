import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import type { Dish, Restaurant, User } from "@/db/schema";
import { getDishWithRestaurant, getRestaurant } from "./catalog";
import { etaMinutes, haversineKm, travelMinutes } from "./eta";
import {
  dishViolations, isHighValue, quantityViolation, restaurantViolations,
  validateCartLines, HIGH_VALUE_THRESHOLD, type Violation,
} from "./guardrails";

export type Result<T> = { ok: true; cart: T } | { ok: false; error: Violation };

export interface CartLine {
  dish: Dish;
  quantity: number;
}

/** Load the user's cart (rows are always scoped by user_id). */
export async function loadCart(userId: string): Promise<{ cartId: string | null; restaurant: Restaurant | null; lines: CartLine[] }> {
  const db = getDb();
  const [cart] = await db.select().from(schema.carts).where(eq(schema.carts.userId, userId)).limit(1);
  if (!cart) return { cartId: null, restaurant: null, lines: [] };
  const rows = await db
    .select({ dish: schema.dishes, quantity: schema.cartItems.quantity })
    .from(schema.cartItems)
    .innerJoin(schema.dishes, eq(schema.cartItems.dishId, schema.dishes.id))
    .where(eq(schema.cartItems.cartId, cart.id));
  const restaurant = cart.restaurantId && rows.length ? await getRestaurant(cart.restaurantId) : null;
  return { cartId: cart.id, restaurant, lines: rows.sort((a, b) => a.dish.id.localeCompare(b.dish.id)) };
}

/** Stable fingerprint of cart contents + delivery location. A confirmation is only valid for the exact cart it previewed. */
export function cartHash(user: Pick<User, "lat" | "lng">, restaurantId: string | null, lines: CartLine[]): string {
  const body = JSON.stringify({
    r: restaurantId,
    l: lines.map((l) => [l.dish.id, l.quantity, l.dish.price]).sort(),
    at: [user.lat, user.lng],
  });
  return createHash("sha256").update(body).digest("hex");
}

export function cartTotals(user: Pick<User, "lat" | "lng">, restaurant: Restaurant | null, lines: CartLine[]) {
  const subtotal = lines.reduce((s, l) => s + l.dish.price * l.quantity, 0);
  const km = restaurant ? haversineKm(user.lat, user.lng, restaurant.lat, restaurant.lng) : 0;
  const prep = lines.length ? Math.max(...lines.map((l) => l.dish.prepMinutes)) : 0;
  return {
    subtotal,
    delivery_fee: 0, // free delivery: the total is exactly the sum of dishes
    total: subtotal,
    prep_minutes: prep,
    travel_minutes: restaurant ? travelMinutes(km) : 0,
    eta_minutes: restaurant && lines.length ? etaMinutes(prep, km) : 0,
  };
}

export async function viewCart(user: User) {
  const { restaurant, lines } = await loadCart(user.id);
  const t = cartTotals(user, restaurant, lines);
  const problems = lines.length ? validateCartLines(user, restaurant, lines) : [];
  return {
    restaurant: restaurant ? { restaurant_id: restaurant.id, name: restaurant.name, is_open: restaurant.isOpen } : null,
    items: lines.map((l) => ({
      dish_id: l.dish.id,
      name: l.dish.name,
      quantity: l.quantity,
      unit_price: l.dish.price,
      line_total: l.dish.price * l.quantity,
      veg_type: l.dish.vegType,
      spice_level: l.dish.spiceLevel,
      allergens: l.dish.allergens,
    })),
    item_count: lines.reduce((s, l) => s + l.quantity, 0),
    ...t,
    budget: user.budget,
    over_budget: t.total > user.budget,
    requires_extra_confirmation: isHighValue(t.total),
    extra_confirmation_threshold: HIGH_VALUE_THRESHOLD,
    problems, // anything that would block ordering right now
    delivery_address: user.address,
  };
}

async function ensureCart(userId: string) {
  const db = getDb();
  const [existing] = await db.select().from(schema.carts).where(eq(schema.carts.userId, userId)).limit(1);
  if (existing) return existing;
  const [created] = await db.insert(schema.carts).values({ userId }).onConflictDoNothing().returning();
  if (created) return created;
  const [again] = await db.select().from(schema.carts).where(eq(schema.carts.userId, userId)).limit(1);
  return again;
}

type CartView = Awaited<ReturnType<typeof viewCart>>;

/**
 * Add (mode "add") or set the quantity of (mode "set") a dish. Every guardrail runs here:
 * allergen, diet, closed restaurant, wrong city, one-restaurant-per-cart, quantity bounds.
 */
export async function addItem(
  user: User,
  dishId: string,
  quantity: number,
  mode: "add" | "set" = "add",
): Promise<Result<CartView>> {
  const db = getDb();
  const hit = await getDishWithRestaurant(dishId);
  if (!hit) return { ok: false, error: { code: "DISH_NOT_FOUND", message: `No dish with id "${dishId}". Use dish_id values from search_restaurants or get_menu.` } };
  const { dish, restaurant } = hit;

  const cart = await ensureCart(user.id);
  const existing = await db
    .select()
    .from(schema.cartItems)
    .where(and(eq(schema.cartItems.cartId, cart.id), eq(schema.cartItems.dishId, dish.id)))
    .limit(1);
  const current = existing[0]?.quantity ?? 0;
  const newQty = mode === "set" ? quantity : current + quantity;

  if (mode === "set" && quantity === 0) return removeItem(user, dishId);
  const q = quantityViolation(newQty);
  if (q) return { ok: false, error: q };

  const blocking = [...restaurantViolations(user, restaurant), ...dishViolations(user, dish)];
  if (blocking.length) return { ok: false, error: blocking[0] };

  const inCart = await db.select({ n: schema.cartItems.id }).from(schema.cartItems).where(eq(schema.cartItems.cartId, cart.id)).limit(1);
  if (inCart.length && cart.restaurantId && cart.restaurantId !== restaurant.id) {
    const other = await getRestaurant(cart.restaurantId);
    return {
      ok: false,
      error: {
        code: "DIFFERENT_RESTAURANT",
        message: `Your cart already has items from ${other?.name ?? cart.restaurantId}. A cart can hold one restaurant at a time. Ask the user whether to clear the cart and switch to ${restaurant.name}.`,
      },
    };
  }

  if (existing[0]) {
    await db.update(schema.cartItems).set({ quantity: newQty }).where(eq(schema.cartItems.id, existing[0].id));
  } else {
    await db.insert(schema.cartItems).values({ cartId: cart.id, dishId: dish.id, quantity: newQty });
  }
  await db.update(schema.carts).set({ restaurantId: restaurant.id, updatedAt: new Date() }).where(eq(schema.carts.id, cart.id));
  return { ok: true, cart: await viewCart(user) };
}

export async function removeItem(user: User, dishId: string): Promise<Result<CartView>> {
  const db = getDb();
  const [cart] = await db.select().from(schema.carts).where(eq(schema.carts.userId, user.id)).limit(1);
  if (cart) {
    await db.delete(schema.cartItems).where(and(eq(schema.cartItems.cartId, cart.id), eq(schema.cartItems.dishId, dishId)));
    const left = await db.select({ id: schema.cartItems.id }).from(schema.cartItems).where(eq(schema.cartItems.cartId, cart.id)).limit(1);
    if (!left.length) await db.update(schema.carts).set({ restaurantId: null, updatedAt: new Date() }).where(eq(schema.carts.id, cart.id));
  }
  return { ok: true, cart: await viewCart(user) };
}

export async function clearCart(user: User): Promise<CartView> {
  const db = getDb();
  const [cart] = await db.select().from(schema.carts).where(eq(schema.carts.userId, user.id)).limit(1);
  if (cart) {
    await db.delete(schema.cartItems).where(eq(schema.cartItems.cartId, cart.id));
    await db.update(schema.carts).set({ restaurantId: null, updatedAt: new Date() }).where(eq(schema.carts.id, cart.id));
  }
  return viewCart(user);
}
