import { guard } from "@/lib/http";
import { getGroup } from "@/core/group";
import { groupResponse } from "@/lib/group-http";

export const dynamic = "force-dynamic";

async function GET_(_req: Request, ctx: { params: Promise<{ code: string }> }) {
  return groupResponse(await getGroup((await ctx.params).code));
}

export const GET = guard(GET_);
