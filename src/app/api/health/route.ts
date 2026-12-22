import { sql } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { ok } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const db = getDb();
    const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.restaurants);
    const [d] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.dishes);
    return ok({ status: "ok", restaurants: r.n, dishes: d.n });
  } catch (e) {
    return ok({ status: "db_unavailable", detail: e instanceof Error ? e.message : String(e) }, { status: 503 });
  }
}
