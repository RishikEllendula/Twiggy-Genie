import { guard } from "@/lib/http";
import { groupMenu } from "@/core/group";
import { groupResponse } from "@/lib/group-http";

export const dynamic = "force-dynamic";

async function GET_(req: Request, ctx: { params: Promise<{ code: string }> }) {
  const sp = new URL(req.url).searchParams;
  const allergens = (sp.get("allergens") ?? "").split(",").map((s) => s.trim()).filter(Boolean).slice(0, 12);
  return groupResponse(await groupMenu((await ctx.params).code, { diet: sp.get("diet") ?? "veg", allergens }));
}

export const GET = guard(GET_);
