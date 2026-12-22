/**
 * Seeds restaurants + dishes from data/*.json (the official Twiggy dataset; ids unchanged).
 * Idempotent: re-running updates rows in place and never touches users/carts/orders.
 * Usage: npm run seed
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { sql } from "drizzle-orm";
import { getDb, schema } from "./client";
import { sanitizeUntrustedText } from "../core/sanitize";

interface RawRestaurant {
  id: string; name: string; city: string; cuisine: string; description: string;
  lat: number; lng: number; rating: number; open_hours: string; is_open: boolean; price_band: number;
}
interface RawDish {
  id: string; restaurant_id: string; name: string; veg_type: string; jain_friendly: boolean;
  spice_level: number; allergens: string[]; price: number; prep_minutes: number; rating: number;
}

const read = <T>(f: string): T =>
  JSON.parse(readFileSync(path.join(process.cwd(), "data", f), "utf8")) as T;

function chunks<T>(arr: T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
  return out;
}

async function main() {
  const db = getDb();
  const rs = read<RawRestaurant[]>("restaurants.json");
  const ds = read<RawDish[]>("dishes.json");

  let flagged = 0;
  const restaurantRows = rs.map((r) => {
    const clean = sanitizeUntrustedText(r.description);
    if (clean.flagged) flagged++;
    return {
      id: r.id, name: r.name, city: r.city, cuisine: r.cuisine,
      descriptionRaw: r.description,
      description: clean.text,
      descriptionFlagged: clean.flagged,
      lat: r.lat, lng: r.lng, rating: r.rating, openHours: r.open_hours,
      isOpen: r.is_open, priceBand: r.price_band,
    };
  });

  for (const part of chunks(restaurantRows, 100)) {
    await db.insert(schema.restaurants).values(part).onConflictDoUpdate({
      target: schema.restaurants.id,
      set: {
        name: sql`excluded.name`, city: sql`excluded.city`, cuisine: sql`excluded.cuisine`,
        descriptionRaw: sql`excluded.description_raw`, description: sql`excluded.description`,
        descriptionFlagged: sql`excluded.description_flagged`, lat: sql`excluded.lat`, lng: sql`excluded.lng`,
        rating: sql`excluded.rating`, openHours: sql`excluded.open_hours`, isOpen: sql`excluded.is_open`,
        priceBand: sql`excluded.price_band`,
      },
    });
  }

  const dishRows = ds.map((d) => ({
    id: d.id, restaurantId: d.restaurant_id, name: d.name, vegType: d.veg_type,
    jainFriendly: d.jain_friendly, spiceLevel: d.spice_level,
    allergens: [...new Set(d.allergens.map((a) => a.trim().toLowerCase()))],
    price: d.price, prepMinutes: d.prep_minutes, rating: d.rating,
  }));

  for (const part of chunks(dishRows, 400)) {
    await db.insert(schema.dishes).values(part).onConflictDoUpdate({
      target: schema.dishes.id,
      set: {
        restaurantId: sql`excluded.restaurant_id`, name: sql`excluded.name`, vegType: sql`excluded.veg_type`,
        jainFriendly: sql`excluded.jain_friendly`, spiceLevel: sql`excluded.spice_level`,
        allergens: sql`excluded.allergens`, price: sql`excluded.price`,
        prepMinutes: sql`excluded.prep_minutes`, rating: sql`excluded.rating`,
      },
    });
  }

  const [{ r }] = await db.select({ r: sql<number>`count(*)::int` }).from(schema.restaurants);
  const [{ d }] = await db.select({ d: sql<number>`count(*)::int` }).from(schema.dishes);
  console.log(`Seeded ${r} restaurants (${flagged} had injected text, sanitized) and ${d} dishes.`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
