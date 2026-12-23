/** Delete machine-created users (eval tokens, guests) and everything hanging off them. Real signups are kept. */
import "dotenv/config";
import { getDb } from "@/db/client";
import { sql } from "drizzle-orm";
const r = await getDb().execute(sql`delete from users where is_eval = true or email like 'guest-%' returning id`);
console.log("deleted users:", (r as any).rows?.length ?? (r as any).length ?? "?");
