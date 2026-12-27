import { randomUUID } from "node:crypto";
import { getDb, schema } from "@/db/client";
import { createSession, EVAL_TTL_MS } from "@/core/auth";
import { evalProfileInput, resolveLocation } from "@/core/profile";
import { fail, ok, readJson, zodMessage, guard } from "@/lib/http";

/**
 * Contract used by Twiggy's automated tests:
 *   POST /api/eval/token  {"diet":"veg|jain|eggetarian|nonveg","allergens":[...],"city":"...","budget":500}
 *   -> creates a FRESH user with that profile -> {"token":"..."} usable as the MCP bearer token.
 * Every call makes a new isolated user (own cart, own orders).
 */
async function POST_(req: Request) {
  const body = (await readJson(req)) ?? {};
  const parsed = evalProfileInput.safeParse(body);
  if (!parsed.success) return fail(400, zodMessage(parsed.error));
  const p = parsed.data;
  const loc = resolveLocation(p);

  const [user] = await getDb()
    .insert(schema.users)
    .values({
      email: `eval-${randomUUID()}@eval.twiggy.local`,
      passwordHash: null,
      name: p.name ?? "Eval User",
      diet: p.diet,
      allergens: p.allergens,
      city: p.city,
      address: loc.address,
      lat: loc.lat,
      lng: loc.lng,
      budget: p.budget,
      isEval: true,
    })
    .returning();

  const { token } = await createSession(user.id, "eval", EVAL_TTL_MS);
  return ok({ token });
}

export const POST = guard(POST_);
