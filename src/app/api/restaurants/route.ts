import { authenticate } from "@/core/auth";
import { searchRestaurants } from "@/core/catalog";
import { bool, fail, num, ok, guard } from "@/lib/http";

export const dynamic = "force-dynamic";

/**
 * GET /api/restaurants?q=biryani&cuisine=Biryani&veg=true&min_rating=4&max_price=300
 *      &max_eta=30&min_spice=3&max_spice=5&include_closed=false&sort=rating|eta|price&limit=8&city=
 * Results are always safe for the caller's diet + allergens.
 */
async function GET_(req: Request) {
  const user = await authenticate(req);
  if (!user) return fail(401, "Not authenticated");
  const sp = new URL(req.url).searchParams;

  const numbers = {
    minRating: num(sp, "min_rating"), maxPrice: num(sp, "max_price"), maxEtaMinutes: num(sp, "max_eta"),
    minSpice: num(sp, "min_spice"), maxSpice: num(sp, "max_spice"), limit: num(sp, "limit"),
  };
  for (const [k, v] of Object.entries(numbers)) if (v !== undefined && !Number.isFinite(v)) return fail(400, `${k} must be a number`);
  const sort = sp.get("sort") ?? undefined;
  if (sort && !["rating", "eta", "price"].includes(sort)) return fail(400, "sort must be rating, eta or price");

  const data = await searchRestaurants(user, {
    city: sp.get("city") ?? undefined,
    cuisine: sp.get("cuisine") ?? undefined,
    query: sp.get("q") ?? undefined,
    vegOnly: bool(sp, "veg"),
    includeClosed: bool(sp, "include_closed"),
    sortBy: sort as "rating" | "eta" | "price" | undefined,
    ...numbers,
  });
  return ok(data);
}

export const GET = guard(GET_);
