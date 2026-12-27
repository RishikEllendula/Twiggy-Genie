import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { createSession, publicUser, sessionCookie } from "@/core/auth";
import { loginInput } from "@/core/profile";
import { fail, ok, readJson, zodMessage, guard } from "@/lib/http";

// Compared against when the email is unknown, so response time does not reveal which emails exist.
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 10);

async function POST_(req: Request) {
  const parsed = loginInput.safeParse(await readJson(req));
  if (!parsed.success) return fail(400, zodMessage(parsed.error));
  const { email, password } = parsed.data;

  const [user] = await getDb().select().from(schema.users).where(eq(schema.users.email, email)).limit(1);
  const good = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !user.passwordHash || !good) return fail(401, "Invalid email or password");

  const { token, expiresAt } = await createSession(user.id, "web");
  const res = ok({ user: publicUser(user), token });
  res.headers.set("Set-Cookie", sessionCookie(token, expiresAt));
  return res;
}

export const POST = guard(POST_);
