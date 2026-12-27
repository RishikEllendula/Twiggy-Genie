import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { authenticate, publicUser } from "@/core/auth";
import { profileUpdateInput, resolveLocation, normalizeCity, serviceAreaProblem } from "@/core/profile";
import { fail, ok, readJson, zodMessage, guard } from "@/lib/http";

async function GET_(req: Request) {
  const user = await authenticate(req);
  if (!user) return fail(401, "Not authenticated");
  return ok({ user: publicUser(user) });
}

/** Update profile: diet, allergens, budget, city, address. */
async function PATCH_(req: Request) {
  const user = await authenticate(req);
  if (!user) return fail(401, "Not authenticated");
  const parsed = profileUpdateInput.safeParse(await readJson(req));
  if (!parsed.success) return fail(400, zodMessage(parsed.error));
  const p = parsed.data;

  const city = p.city ?? normalizeCity(user.city)!;
  const cityChanged = p.city !== undefined && p.city !== user.city;
  const loc = resolveLocation({
    city,
    address: p.address ?? (cityChanged ? undefined : user.address),
    lat: p.lat ?? (cityChanged ? undefined : user.lat),
    lng: p.lng ?? (cityChanged ? undefined : user.lng),
  });

  if (p.lat !== undefined || p.lng !== undefined || cityChanged) {
    const bad = serviceAreaProblem(city, loc.lat, loc.lng);
    if (bad) return fail(422, bad, { code: "OUT_OF_AREA" });
  }

  const [updated] = await getDb()
    .update(schema.users)
    .set({
      ...(p.name !== undefined && { name: p.name }),
      ...(p.diet !== undefined && { diet: p.diet }),
      ...(p.allergens !== undefined && { allergens: p.allergens }),
      ...(p.budget !== undefined && { budget: p.budget }),
      city,
      address: loc.address,
      lat: loc.lat,
      lng: loc.lng,
    })
    .where(eq(schema.users.id, user.id))
    .returning();
  return ok({ user: publicUser(updated) });
}

export const GET = guard(GET_);
export const PATCH = guard(PATCH_);
