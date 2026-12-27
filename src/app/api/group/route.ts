import { z } from "zod";
import { authenticate } from "@/core/auth";
import { createGroup } from "@/core/group";
import { fail, readJson, zodMessage, guard } from "@/lib/http";
import { groupResponse } from "@/lib/group-http";

export const dynamic = "force-dynamic";

const body = z.object({ restaurant_id: z.string().min(1).max(20) });

async function POST_(req: Request) {
  const user = await authenticate(req);
  if (!user) return fail(401, "Not authenticated");
  const parsed = body.safeParse(await readJson(req));
  if (!parsed.success) return fail(400, parsed.error ? zodMessage(parsed.error) : "Bad request");
  return groupResponse(await createGroup(user, parsed.data.restaurant_id));
}

export const POST = guard(POST_);
