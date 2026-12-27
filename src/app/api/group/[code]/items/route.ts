import { z } from "zod";
import { addGroupItem, removeGroupItem } from "@/core/group";
import { fail, readJson, zodMessage, guard } from "@/lib/http";
import { groupResponse } from "@/lib/group-http";
import { clientIp, rateLimit } from "@/lib/ratelimit";

export const dynamic = "force-dynamic";

const add = z.object({
  member_name: z.string().min(1).max(30),
  diet: z.string().max(20),
  allergens: z.array(z.string().max(30)).max(12).default([]),
  dish_id: z.string().min(1).max(20),
  quantity: z.number().int().default(1),
});
const del = z.object({ member_name: z.string().min(1).max(30), item_id: z.string().uuid() });

function limited(req: Request, code: string) {
  return !rateLimit(`group:${code}:${clientIp(req)}`, 30, 60_000).ok;
}

async function POST_(req: Request, ctx: { params: Promise<{ code: string }> }) {
  const { code } = await ctx.params;
  if (limited(req, code)) return fail(429, "Too many requests, slow down a little.");
  const p = add.safeParse(await readJson(req));
  if (!p.success) return fail(400, zodMessage(p.error));
  const d = p.data;
  return groupResponse(await addGroupItem(code, { name: d.member_name, diet: d.diet, allergens: d.allergens }, d.dish_id, d.quantity));
}

async function DELETE_(req: Request, ctx: { params: Promise<{ code: string }> }) {
  const { code } = await ctx.params;
  if (limited(req, code)) return fail(429, "Too many requests, slow down a little.");
  const p = del.safeParse(await readJson(req));
  if (!p.success) return fail(400, zodMessage(p.error));
  return groupResponse(await removeGroupItem(code, p.data.item_id, p.data.member_name));
}

export const POST = guard(POST_);
export const DELETE = guard(DELETE_);
