import { z } from "zod";
import { authenticate } from "@/core/auth";
import { previewOrder } from "@/core/orders";
import { fail, ok, readJson, violation, zodMessage } from "@/lib/http";

export async function POST(req: Request) {
  const user = await authenticate(req);
  if (!user) return fail(401, "Not authenticated");
  const parsed = z.object({ max_total: z.number().positive().optional() }).safeParse((await readJson(req)) ?? {});
  if (!parsed.success) return fail(400, zodMessage(parsed.error));
  const r = await previewOrder(user, { maxTotal: parsed.data.max_total });
  return r.ok ? ok(r) : violation(r.error, "violations" in r ? r.violations : undefined);
}
