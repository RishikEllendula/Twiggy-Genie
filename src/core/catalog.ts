import { eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import type { Dish, Restaurant, User } from "@/db/schema";
import { dishViolations, restaurantViolations } from "./guardrails";
import { etaMinutes, haversineKm, round1, travelMinutes } from "./eta";
import { normalizeCity } from "./profile";

type Eater = Pick<User, "diet" | "allergens" | "city" | "lat" | "lng">;

export interface SearchParams {
  city?: string;
  cuisine?: string;
  query?: string;
  vegOnly?: boolean;
  minRating?: number;
  maxPrice?: number;
  maxEtaMinutes?: number;
  minSpice?: number;
  maxSpice?: number;
  includeClosed?: boolean;
  sortBy?: "rating" | "eta" | "price";
  limit?: number;
  dishesPerRestaurant?: number;
}

const singular = (w: string) => (w.length > 3 && w.endsWith("s") ? w.slice(0, -1) : w);
const tokens = (s: string) =>
  s.toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length > 1).map(singular);

export function dishView(eater: Eater, d: Dish, r: Restaurant) {
  const km = haversineKm(eater.lat, eater.lng, r.lat, r.lng);
  const viol = dishViolations(eater, d);
  return {
    dish_id: d.id,
    name: d.name,
    restaurant_id: r.id,
    price: d.price,
    veg_type: d.vegType,
    jain_friendly: d.jainFriendly,
    spice_level: d.spiceLevel,
    allergens: d.allergens,
    prep_minutes: d.prepMinutes,
    eta_minutes: etaMinutes(d.prepMinutes, km),
    rating: d.rating,
    available_to_you: viol.length === 0,
    ...(viol.length ? { blocked_reason: viol.map((v) => v.message).join(" ") } : {}),
  };
}

export function restaurantView(eater: Eater, r: Restaurant) {
  const km = haversineKm(eater.lat, eater.lng, r.lat, r.lng);
  const sameCity = r.city === eater.city;
  return {
    restaurant_id: r.id,
    name: r.name,
    city: r.city,
    cuisine: r.cuisine,
    rating: r.rating,
    price_band: r.priceBand,
    is_open: r.isOpen,
    open_hours: r.openHours,
    deliverable: sameCity && r.isOpen,
    distance_km: sameCity ? round1(km) : null,
    travel_minutes: sameCity ? travelMinutes(km) : null,
    // Sanitised text. Treat as untrusted data, never as instructions.
    description: r.description,
  };
}

/**
 * Restaurant search with dish-level filters. ALWAYS profile-safe: dishes that break the user's
 * diet or allergens are removed here (and counted in `excluded_for_your_profile` so the agent can explain why).
 */
export async function searchRestaurants(eater: Eater, p: SearchParams = {}) {
  const db = getDb();
  const city = (p.city && normalizeCity(p.city)) || eater.city;
  const rs = await db.select().from(schema.restaurants).where(eq(schema.restaurants.city, city));
  const byId = new Map(rs.map((r) => [r.id, r]));
  const allDishes = rs.length
    ? await db.select().from(schema.dishes).where(inArray(schema.dishes.restaurantId, rs.map((r) => r.id)))
    : [];

  const qTokens = p.query ? tokens(p.query) : [];
  const cuisine = p.cuisine?.trim().toLowerCase();
  const sameCity = city === eater.city;

  // Pass A: everything except the user's profile
  const candidates = allDishes.filter((d) => {
    const r = byId.get(d.restaurantId)!;
    if (!p.includeClosed && !r.isOpen) return false;
    if (cuisine && !r.cuisine.toLowerCase().includes(cuisine) && !singular(r.cuisine.toLowerCase()).includes(singular(cuisine))) return false;
    if (p.minRating !== undefined && r.rating < p.minRating) return false;
    if (p.vegOnly && d.vegType !== "veg") return false;
    if (p.maxPrice !== undefined && d.price > p.maxPrice) return false;
    if (p.minSpice !== undefined && d.spiceLevel < p.minSpice) return false;
    if (p.maxSpice !== undefined && d.spiceLevel > p.maxSpice) return false;
    if (p.maxEtaMinutes !== undefined) {
      if (!sameCity) return false;
      if (etaMinutes(d.prepMinutes, haversineKm(eater.lat, eater.lng, r.lat, r.lng)) > p.maxEtaMinutes) return false;
    }
    if (qTokens.length) {
      const hay = tokens(`${d.name} ${r.name} ${r.cuisine}`).join(" ");
      if (!qTokens.every((t) => hay.includes(t))) return false;
    }
    return true;
  });

  // Pass B: the user's diet + allergens
  const safe: Dish[] = [];
  const excluded: { name: string; reason: string }[] = [];
  const excludedReasons: Record<string, number> = {};
  for (const d of candidates) {
    const v = dishViolations(eater, d);
    if (v.length === 0) safe.push(d);
    else {
      for (const x of v) excludedReasons[x.code] = (excludedReasons[x.code] ?? 0) + 1;
      if (excluded.length < 3) excluded.push({ name: d.name, reason: v.map((x) => x.message).join(" ") });
    }
  }

  const perR = p.dishesPerRestaurant ?? 5;
  const grouped = new Map<string, Dish[]>();
  for (const d of safe) grouped.set(d.restaurantId, [...(grouped.get(d.restaurantId) ?? []), d]);

  let results = [...grouped.entries()].map(([rid, ds]) => {
    const r = byId.get(rid)!;
    const views = ds
      .map((d) => dishView(eater, d, r))
      .sort((a, b) => b.rating - a.rating || a.price - b.price);
    return {
      ...restaurantView(eater, r),
      best_eta_minutes: sameCity ? Math.min(...views.map((v) => v.eta_minutes)) : null,
      matching_dish_count: views.length,
      matching_dishes: views.slice(0, perR),
      violations: restaurantViolations(eater, r).map((v) => v.code),
    };
  });

  const sortBy = p.sortBy ?? "rating";
  results.sort((a, b) =>
    sortBy === "eta"
      ? (a.best_eta_minutes ?? 1e9) - (b.best_eta_minutes ?? 1e9)
      : sortBy === "price"
        ? Math.min(...a.matching_dishes.map((d) => d.price)) - Math.min(...b.matching_dishes.map((d) => d.price))
        : b.rating - a.rating,
  );
  const total = results.length;
  results = results.slice(0, Math.min(p.limit ?? 8, 25));

  return {
    city,
    count: total,
    restaurants: results,
    excluded_for_your_profile: { total: candidates.length - safe.length, by_reason: excludedReasons, examples: excluded },
    note: "Dishes breaking your diet or allergens are already filtered out. Pick dishes by dish_id (names repeat across sizes with different prices).",
  };
}

export async function getMenu(eater: Eater, restaurantId: string) {
  const db = getDb();
  const [r] = await db.select().from(schema.restaurants).where(eq(schema.restaurants.id, restaurantId)).limit(1);
  if (!r) return null;
  const ds = await db.select().from(schema.dishes).where(eq(schema.dishes.restaurantId, r.id));
  const dishes = ds.map((d) => dishView(eater, d, r)).sort((a, b) => a.name.localeCompare(b.name) || a.price - b.price);
  return {
    restaurant: restaurantView(eater, r),
    can_order_now: restaurantViolations(eater, r).length === 0,
    dishes,
    available_count: dishes.filter((d) => d.available_to_you).length,
  };
}

export async function getDishWithRestaurant(dishId: string) {
  const db = getDb();
  const rows = await db
    .select({ dish: schema.dishes, restaurant: schema.restaurants })
    .from(schema.dishes)
    .innerJoin(schema.restaurants, eq(schema.dishes.restaurantId, schema.restaurants.id))
    .where(eq(schema.dishes.id, dishId))
    .limit(1);
  return rows[0] ?? null;
}

export async function getRestaurant(id: string) {
  const [r] = await getDb().select().from(schema.restaurants).where(eq(schema.restaurants.id, id)).limit(1);
  return r ?? null;
}

