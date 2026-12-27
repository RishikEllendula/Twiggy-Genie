import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { createSession, publicUser, sessionCookie } from "@/core/auth";
import { resolveLocation, serviceAreaProblem, signupInput } from "@/core/profile";
import { fail, ok, readJson, zodMessage, guard } from "@/lib/http";

async function POST_(req: Request) {
  const parsed = signupInput.safeParse(await readJson(req));
  if (!parsed.success) return fail(400, zodMessage(parsed.error));
  const p = parsed.data;
  const db = getDb();

  const existing = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, p.email)).limit(1);
  if (existing.length) return fail(409, "An account with this email already exists");

  if (p.lat !== undefined && p.lng !== undefined) { const bad = serviceAreaProblem(p.city, p.lat, p.lng); if (bad) return fail(422, bad, { code: "OUT_OF_AREA" }); }
  const loc = resolveLocation(p);
  const [user] = await db
    .insert(schema.users)
    .values({
      email: p.email,
      passwordHash: await bcrypt.hash(p.password, 10),
      name: p.name ?? p.email.split("@")[0],
      diet: p.diet,
      allergens: p.allergens,
      city: p.city,
      address: loc.address,
      lat: loc.lat,
      lng: loc.lng,
      budget: p.budget,
    })
    .returning();

  const { token, expiresAt } = await createSession(user.id, "web");
  const res = ok({ user: publicUser(user), token }, { status: 201 });
  res.headers.set("Set-Cookie", sessionCookie(token, expiresAt));
  return res;
}

export const POST = guard(POST_);
