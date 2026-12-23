import { authenticate } from "@/core/auth";
import { importGroup } from "@/core/group";
import { fail } from "@/lib/http";
import { groupResponse } from "@/lib/group-http";

export const dynamic = "force-dynamic";

export async function POST(req: Request, ctx: { params: Promise<{ code: string }> }) {
  const user = await authenticate(req);
  if (!user) return fail(401, "Not authenticated");
  return groupResponse(await importGroup(user, (await ctx.params).code));
}
