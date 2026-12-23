import { getGroup } from "@/core/group";
import { groupResponse } from "@/lib/group-http";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ code: string }> }) {
  return groupResponse(await getGroup((await ctx.params).code));
}
