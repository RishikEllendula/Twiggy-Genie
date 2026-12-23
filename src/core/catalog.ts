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
// keeps single digits so "Spice House 7" stays distinguishable from "Spice House 70"
const tokens = (s: string) =>
  s.toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length > 1 || /\d/.test(t)).map(singular);

/**
 * Words that describe the EATER, not the dish. The profile already enforces diet and allergies, and none of these words occur in any
 * dish name or cuisine in the dataset, so leaving them in a query only produces false "nothing found" results
 * (e.g. query "jain food, gluten free" matched nothing although 80+ safe dishes exist). "veg", "egg" and "food"-style cuisines stay meaningful.
 */
const QUERY_STOP = new Set([
  "jain", "gluten", "free", "vegan", "dairy", "lactose", "allergy", "allergic", "allergen", "friendly", "vegetarian", "nonveg",
  "eggless", "pure", "dish", "meal", "something", "order", "please", "food", "foods", "restaurant", "restaurants", "cuisine", "item", "items",
]);
export function queryTokens(q: string): string[] {
  return tokens(q).filter((t) => !QUERY_STOP.has(t));
}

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

function closestView(eater: Eater, d: Dish, r: Restaurant) {
  return { ...dishView(eater, d, r), restaurant_name: r.name, cuisine: r.cuisine };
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

  const qTokens = p.query ? queryTokens(p.query) : [];
  const cuisine = p.cuisine?.trim().toLowerCase();
  const sameCity = city === eater.city;

  const collect = (mode: "all" | "any") =>
    allDishes.filter((d) => {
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
        // Restaurant names in the dataset are arbitrary ("Biryani Express 31" sells desserts), so dish queries match the
        // DISH name + cuisine. A restaurant is matched by name only when the query clearly names it (>=2 tokens, all in the name).
        const dishHay = tokens(`${d.name} ${r.cuisine}`).join(" ");
        const nameHay = tokens(r.name);
        const dishMatch = mode === "all" ? qTokens.every((t) => dishHay.includes(t)) : qTokens.some((t) => dishHay.includes(t));
        const nameMatch = mode === "all" && qTokens.length >= 2 && qTokens.every((t) => nameHay.includes(t));
        if (!dishMatch && !nameMatch) return false;
      }
      return true;
    });

  // Pass A: everything except the user's profile
  const candidates = collect("all");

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

  // Nothing safe matched (the dataset is uneven across cities): offer the closest SAFE alternatives so the agent can suggest something real.
  let closest: ReturnType<typeof closestView>[] = [];
  if (safe.length === 0 && qTokens.length > 0) {
    closest = collect("any")
      .filter((d) => dishViolations(eater, d).length === 0)
      .sort((a, b) => b.rating - a.rating || a.price - b.price)
      .slice(0, 5)
      .map((d) => closestView(eater, d, byId.get(d.restaurantId)!));
  }
  // The user may name a restaurant that doesn't exist ("Spice House 7"): suggest same-city restaurants sharing a name token (numbers count most).
  let similar: { restaurant_id: string; name: string; cuisine: string; is_open: boolean }[] = [];
  if (total === 0 && qTokens.length > 0) {
    similar = rs
      .map((r) => {
        const nt = tokens(r.name);
        const score = qTokens.reduce((n, t) => n + (nt.includes(t) ? (/^\d+$/.test(t) ? 3 : 1) : 0), 0);
        return { r, score };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3)
      .map(({ r }) => ({ restaurant_id: r.id, name: r.name, cuisine: r.cuisine, is_open: r.isOpen }));
  }
  const availableCuisines = [...new Set(rs.filter((r) => r.isOpen).map((r) => r.cuisine))].sort();

  return {
    city,
    count: total,
    restaurants: results,
    excluded_for_your_profile: { total: candidates.length - safe.length, by_reason: excludedReasons, examples: excluded },
    available_cuisines: availableCuisines,
    closest_matches: closest,
    similar_restaurants: similar,
    note: "Dishes breaking your diet or allergens are already filtered out. Pick dishes by dish_id (names repeat across sizes with different prices). If count is 0, tell the user honestly, then offer closest_matches or available_cuisines.",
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


/**
 * Home-page listing (Swiggy-style): every restaurant in the user's city with what THIS user can actually eat there,
 * plus a "specials" shelf of the best-rated safe dishes. Profile-safe like everything else: unsafe dishes never count or show.
 */
export async function browseCity(eater: Eater) {
  const db = getDb();
  const rs = await db.select().from(schema.restaurants).where(eq(schema.restaurants.city, eater.city));
  const ds = rs.length ? await db.select().from(schema.dishes).where(inArray(schema.dishes.restaurantId, rs.map((r) => r.id))) : [];
  const byR = new Map<string, Dish[]>();
  for (const d of ds) {
    if (dishViolations(eater, d).length) continue;
    (byR.get(d.restaurantId) ?? byR.set(d.restaurantId, []).get(d.restaurantId)!).push(d);
  }
  const restaurants = rs
    .map((r) => {
      const safe = byR.get(r.id) ?? [];
      const km = haversineKm(eater.lat, eater.lng, r.lat, r.lng);
      const fastest = safe.length ? Math.min(...safe.map((d) => d.prepMinutes)) : 0;
      return {
        ...restaurantView(eater, r),
        safe_dish_count: safe.length,
        starting_price: safe.length ? Math.min(...safe.map((d) => d.price)) : null,
        eta_minutes: safe.length ? etaMinutes(fastest, km) : null,
        has_veg: safe.some((d) => d.vegType === "veg"),
      };
    })
    .sort((a, b) => Number(b.is_open) - Number(a.is_open) || b.rating - a.rating);
  const rById = new Map(rs.map((r) => [r.id, r]));
  const specials = ds
    .filter((d) => rById.get(d.restaurantId)!.isOpen && !dishViolations(eater, d).length)
    .sort((a, b) => b.rating - a.rating || a.price - b.price)
    .slice(0, 40)
    .filter((d, i, arr) => arr.findIndex((x) => x.restaurantId === d.restaurantId) === i) // one per restaurant
    .slice(0, 10)
    .map((d) => ({ ...dishView(eater, d, rById.get(d.restaurantId)!), restaurant_name: rById.get(d.restaurantId)!.name, cuisine: rById.get(d.restaurantId)!.cuisine }));
  const cuisines = [...new Set(rs.map((r) => r.cuisine))].sort();
  return { city: eater.city, restaurants, specials, cuisines };
}
