import { authenticate } from "@/core/auth";
import { importGroup } from "@/core/group";
import { fail, guard } from "@/lib/http";
import { groupResponse } from "@/lib/group-http";

export const dynamic = "force-dynamic";

async function POST_(req: Request, ctx: { params: Promise<{ code: string }> }) {
  const user = await authenticate(req);
  if (!user) return fail(401, "Not authenticated");
  return groupResponse(await importGroup(user, (await ctx.params).code));
}

export const POST = guard(POST_);
