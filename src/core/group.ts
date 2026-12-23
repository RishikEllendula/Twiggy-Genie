/**
 * GROUP ORDERS (bonus). The host opens a shared link for one restaurant; friends (no account needed)
 * pick dishes using THEIR OWN diet/allergens. Each pick is checked server-side with the same
 * guardrail functions as the cart. The host then imports the picks into their own cart, where the
 * host's guardrails run again and the normal preview -> confirm -> place flow takes over.
 * Nothing here can place an order.
 */
import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import type { User } from "@/db/schema";
import { addItem } from "./cart";
import { getDishWithRestaurant, getMenu, getRestaurant } from "./catalog";
import { dishViolations, quantityViolation, restaurantViolations, type Violation } from "./guardrails";
import { normalizeAllergens, normalizeDiet } from "./profile";

export const GROUP_TTL_MS = 24 * 3600 * 1000;
export const MAX_GROUP_ITEMS = 40;
export const MAX_GROUP_QTY = 10;

const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"; // no look-alike characters
function newCode(): string {
  const bytes = randomBytes(8);
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}

export type GroupResult<T> = { ok: true; data: T } | { ok: false; status: number; error: Violation | { code: string; message: string } };
const err = (status: number, code: string, message: string): GroupResult<never> => ({ ok: false, status, error: { code, message } });

export async function createGroup(host: User, restaurantId: string) {
  const r = await getRestaurant(restaurantId);
  if (!r) return err(404, "RESTAURANT_NOT_FOUND", `No restaurant "${restaurantId}".`);
  const bad = restaurantViolations(host, r);
  if (bad.length) return { ok: false, status: 422, error: bad[0] } as GroupResult<never>;
  const [g] = await getDb()
    .insert(schema.groupSessions)
    .values({ code: newCode(), hostUserId: host.id, restaurantId: r.id, expiresAt: new Date(Date.now() + GROUP_TTL_MS) })
    .returning();
  return { ok: true, data: { code: g.code, restaurant_id: r.id, restaurant_name: r.name, expires_at: g.expiresAt } } as GroupResult<{ code: string; restaurant_id: string; restaurant_name: string; expires_at: Date }>;
}

async function loadOpenGroup(code: string) {
  const [g] = await getDb().select().from(schema.groupSessions).where(eq(schema.groupSessions.code, code.toLowerCase())).limit(1);
  if (!g) return null;
  return g;
}

/** Public summary (no host details beyond the restaurant). */
export async function getGroup(code: string) {
  const g = await loadOpenGroup(code);
  if (!g) return err(404, "GROUP_NOT_FOUND", "This group link does not exist.");
  const r = await getRestaurant(g.restaurantId);
  if (!r) return err(404, "RESTAURANT_NOT_FOUND", "Restaurant missing.");
  const rows = await getDb()
    .select({ item: schema.groupItems, dish: schema.dishes })
    .from(schema.groupItems)
    .innerJoin(schema.dishes, eq(schema.groupItems.dishId, schema.dishes.id))
    .where(eq(schema.groupItems.groupId, g.id));
  const items = rows
    .sort((a, b) => a.item.createdAt.getTime() - b.item.createdAt.getTime())
    .map(({ item, dish }) => ({
      id: item.id,
      member: item.memberName,
      dish_id: dish.id,
      name: dish.name,
      quantity: item.quantity,
      unit_price: dish.price,
      line_total: dish.price * item.quantity,
    }));
  return {
    ok: true,
    data: {
      code: g.code,
      restaurant: { restaurant_id: r.id, name: r.name, cuisine: r.cuisine, city: r.city, is_open: r.isOpen },
      expired: g.expiresAt.getTime() < Date.now(),
      expires_at: g.expiresAt,
      imported: g.importedAt !== null,
      items,
      total: items.reduce((s, i) => s + i.line_total, 0),
      people: [...new Set(items.map((i) => i.member))],
    },
  } as GroupResult<{
    code: string; restaurant: { restaurant_id: string; name: string; cuisine: string; city: string; is_open: boolean };
    expired: boolean; expires_at: Date; imported: boolean;
    items: { id: string; member: string; dish_id: string; name: string; quantity: number; unit_price: number; line_total: number }[];
    total: number; people: string[];
  }>;
}

export interface Member { name: string; diet: string; allergens: string[] }

/** Menu with each dish marked safe/unsafe for THIS friend's diet and allergens. */
export async function groupMenu(code: string, member: Pick<Member, "diet" | "allergens">) {
  const g = await loadOpenGroup(code);
  if (!g) return err(404, "GROUP_NOT_FOUND", "This group link does not exist.");
  const r = await getRestaurant(g.restaurantId);
  if (!r) return err(404, "RESTAURANT_NOT_FOUND", "Restaurant missing.");
  const diet = normalizeDiet(member.diet) ?? "veg";
  const eater = { diet, allergens: normalizeAllergens(member.allergens), city: r.city, lat: r.lat, lng: r.lng };
  const menu = await getMenu(eater, r.id);
  return { ok: true, data: menu } as GroupResult<typeof menu>;
}

export async function addGroupItem(code: string, member: Member, dishId: string, quantity: number) {
  const g = await loadOpenGroup(code);
  if (!g) return err(404, "GROUP_NOT_FOUND", "This group link does not exist.");
  if (g.expiresAt.getTime() < Date.now()) return err(410, "GROUP_EXPIRED", "This group order has expired.");
  if (g.importedAt) return err(409, "GROUP_CLOSED", "The host already took these picks to their cart.");

  const name = member.name.trim().slice(0, 30);
  if (!name) return err(400, "BAD_NAME", "Please enter your name.");
  const diet = normalizeDiet(member.diet);
  if (!diet) return err(400, "BAD_DIET", "Diet must be veg, jain, eggetarian or nonveg.");
  const q = quantityViolation(quantity);
  if (q || quantity > MAX_GROUP_QTY) return err(400, "BAD_QUANTITY", `Quantity must be a whole number from 1 to ${MAX_GROUP_QTY}.`);

  const hit = await getDishWithRestaurant(dishId);
  if (!hit || hit.restaurant.id !== g.restaurantId) return err(404, "DISH_NOT_FOUND", "That dish is not on this restaurant's menu.");
  const bad = dishViolations({ diet, allergens: normalizeAllergens(member.allergens) }, hit.dish);
  if (bad.length) return { ok: false, status: 422, error: bad[0] } as GroupResult<never>;

  const db = getDb();
  const existing = await db.select().from(schema.groupItems).where(eq(schema.groupItems.groupId, g.id));
  if (existing.length >= MAX_GROUP_ITEMS) return err(409, "GROUP_FULL", `A group can hold at most ${MAX_GROUP_ITEMS} picks.`);
  const mine = existing.find((i) => i.memberName === name && i.dishId === dishId);
  if (mine) {
    const nq = Math.min(MAX_GROUP_QTY, mine.quantity + quantity);
    await db.update(schema.groupItems).set({ quantity: nq }).where(eq(schema.groupItems.id, mine.id));
  } else {
    await db.insert(schema.groupItems).values({ groupId: g.id, memberName: name, dishId, quantity });
  }
  return getGroup(code);
}

export async function removeGroupItem(code: string, itemId: string, memberName: string) {
  const g = await loadOpenGroup(code);
  if (!g) return err(404, "GROUP_NOT_FOUND", "This group link does not exist.");
  if (g.importedAt) return err(409, "GROUP_CLOSED", "The host already took these picks to their cart.");
  await getDb().delete(schema.groupItems).where(and(eq(schema.groupItems.id, itemId), eq(schema.groupItems.groupId, g.id), eq(schema.groupItems.memberName, memberName.trim().slice(0, 30))));
  return getGroup(code);
}

/** Host only. Every pick goes through addItem, so the HOST's diet/allergens/city rules apply on top. */
export async function importGroup(host: User, code: string) {
  const g = await loadOpenGroup(code);
  if (!g) return err(404, "GROUP_NOT_FOUND", "This group link does not exist.");
  if (g.hostUserId !== host.id) return err(403, "NOT_HOST", "Only the person who created this group can add it to their cart.");
  if (g.expiresAt.getTime() < Date.now()) return err(410, "GROUP_EXPIRED", "This group order has expired.");
  const items = await getDb().select().from(schema.groupItems).where(eq(schema.groupItems.groupId, g.id));
  if (!items.length) return err(409, "GROUP_EMPTY", "Nobody has picked anything yet.");

  const added: { member: string; dish_id: string; quantity: number }[] = [];
  const skipped: { member: string; dish_id: string; reason: string }[] = [];
  for (const it of items) {
    const res = await addItem(host, it.dishId, it.quantity, "add");
    if (res.ok) added.push({ member: it.memberName, dish_id: it.dishId, quantity: it.quantity });
    else skipped.push({ member: it.memberName, dish_id: it.dishId, reason: res.error.message });
  }
  if (added.length) await getDb().update(schema.groupSessions).set({ importedAt: new Date() }).where(eq(schema.groupSessions.id, g.id));
  return { ok: true, data: { added, skipped } } as GroupResult<{ added: typeof added; skipped: typeof skipped }>;
}
