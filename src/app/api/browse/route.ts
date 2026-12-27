import { authenticate } from "@/core/auth";
import { browseCity } from "@/core/catalog";
import { fail, ok, guard } from "@/lib/http";

export const dynamic = "force-dynamic";

/** GET /api/browse: the home page data (restaurants in your city + specials), always safe for your diet and allergens. */
async function GET_(req: Request) {
  const user = await authenticate(req);
  if (!user) return fail(401, "Not authenticated");
  return ok(await browseCity(user));
}

export const GET = guard(GET_);
