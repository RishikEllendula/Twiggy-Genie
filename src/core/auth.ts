import { createHash, randomBytes } from "node:crypto";
import { eq, and, gt } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import type { User } from "@/db/schema";

export const SESSION_COOKIE = "tg_session";
const WEB_TTL_MS = 30 * 24 * 3600 * 1000;
export const EVAL_TTL_MS = 7 * 24 * 3600 * 1000;

/** Never hand the password hash to a response, a log or the LLM. */
export type PublicUser = Omit<User, "passwordHash">;

export function publicUser(u: User): PublicUser {
  const { passwordHash: _omit, ...rest } = u;
  void _omit;
  return rest;
}

export function newToken(): string {
  return "tg_" + randomBytes(32).toString("base64url");
}

/** Only the hash is stored: a database leak does not leak usable tokens. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function createSession(
  userId: string,
  kind: "web" | "eval" | "mcp" = "web",
  ttlMs = WEB_TTL_MS,
): Promise<{ token: string; expiresAt: Date }> {
  const token = newToken();
  const expiresAt = new Date(Date.now() + ttlMs);
  await getDb().insert(schema.sessions).values({
    tokenHash: hashToken(token),
    userId,
    kind,
    expiresAt,
  });
  return { token, expiresAt };
}

export async function userFromToken(token: string): Promise<User | null> {
  if (!token || token.length > 200) return null;
  const db = getDb();
  const rows = await db
    .select({ user: schema.users })
    .from(schema.sessions)
    .innerJoin(schema.users, eq(schema.sessions.userId, schema.users.id))
    .where(and(eq(schema.sessions.tokenHash, hashToken(token)), gt(schema.sessions.expiresAt, new Date())))
    .limit(1);
  return rows[0]?.user ?? null;
}

export function extractToken(req: Request): string | null {
  const auth = req.headers.get("authorization");
  if (auth) {
    const m = /^Bearer\s+(.+)$/i.exec(auth.trim());
    if (m) return m[1].trim();
  }
  const cookie = req.headers.get("cookie");
  if (cookie) {
    for (const part of cookie.split(";")) {
      const [k, ...v] = part.trim().split("=");
      if (k === SESSION_COOKIE) return decodeURIComponent(v.join("="));
    }
  }
  return null;
}

/** Resolve the calling user from `Authorization: Bearer <token>` (MCP/API) or the session cookie (web). */
export async function authenticate(req: Request): Promise<User | null> {
  const token = extractToken(req);
  return token ? userFromToken(token) : null;
}

export async function revokeToken(token: string): Promise<void> {
  await getDb().delete(schema.sessions).where(eq(schema.sessions.tokenHash, hashToken(token)));
}

export function sessionCookie(token: string, expiresAt: Date): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Expires=${expiresAt.toUTCString()}${secure}`;
}

export function clearedCookie(): string {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}
