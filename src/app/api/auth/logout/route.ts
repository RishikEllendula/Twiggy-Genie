import { clearedCookie, extractToken, revokeToken } from "@/core/auth";
import { ok, guard } from "@/lib/http";

async function POST_(req: Request) {
  const token = extractToken(req);
  if (token) await revokeToken(token);
  const res = ok({ ok: true });
  res.headers.set("Set-Cookie", clearedCookie());
  return res;
}

export const POST = guard(POST_);
