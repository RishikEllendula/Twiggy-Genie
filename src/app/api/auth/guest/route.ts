import { randomUUID } from "node:crypto";
import { getDb, schema } from "@/db/client";
import { createSession, publicUser, sessionCookie } from "@/core/auth";
import { evalProfileInput, resolveLocation, serviceAreaProblem } from "@/core/profile";
import { fail, ok, readJson, zodMessage, guard } from "@/lib/http";
import { clientIp, rateLimit } from "@/lib/ratelimit";

/** One-click demo account (no email/password) so a judge can try Genie immediately. Same profile fields as signup. */
async function POST_(req: Request) {
  const rl = rateLimit(`guest:${clientIp(req)}`, 15, 3600_000);
  if (!rl.ok) return fail(429, "Too many guest accounts from this network. Please sign up instead or try later.");
  const parsed = evalProfileInput.safeParse((await readJson(req)) ?? {});
  if (!parsed.success) return fail(400, zodMessage(parsed.error));
  const p = parsed.data;
  if (p.lat !== undefined && p.lng !== undefined) { const bad = serviceAreaProblem(p.city, p.lat, p.lng); if (bad) return fail(422, bad, { code: "OUT_OF_AREA" }); }
  const loc = resolveLocation(p);
  const [user] = await getDb()
    .insert(schema.users)
    .values({
      email: `guest-${randomUUID()}@guest.twiggy.local`, passwordHash: null, name: p.name ?? "Guest",
      diet: p.diet, allergens: p.allergens, city: p.city, address: loc.address, lat: loc.lat, lng: loc.lng, budget: p.budget,
    })
    .returning();
  const { token, expiresAt } = await createSession(user.id, "web");
  const res = ok({ user: publicUser(user), token }, { status: 201 });
  res.headers.set("Set-Cookie", sessionCookie(token, expiresAt));
  return res;
}

export const POST = guard(POST_);
