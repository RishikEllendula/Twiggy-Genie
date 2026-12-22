import { clearedCookie, extractToken, revokeToken } from "@/core/auth";
import { ok } from "@/lib/http";

export async function POST(req: Request) {
  const token = extractToken(req);
  if (token) await revokeToken(token);
  const res = ok({ ok: true });
  res.headers.set("Set-Cookie", clearedCookie());
  return res;
}
