import { neon, neonConfig } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import * as schema from "./schema";

let _db: ReturnType<typeof makeDb> | null = null;

/**
 * The free Neon tier can drop a connection (idle wake-up, network blip) and fetch then throws "fetch failed".
 * Retry only when the request itself threw, i.e. no HTTP response was received, twice with a short back-off.
 */
const realFetch = globalThis.fetch.bind(globalThis);
async function retryingFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    try { return await realFetch(input, init); }
    catch (e) {
      if (attempt >= 2 || init?.signal?.aborted) throw e;
      await new Promise((r) => setTimeout(r, 300 * (attempt + 1) ** 2));
    }
  }
}

function makeDb() {
  neonConfig.fetchFunction = retryingFetch;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set (see .env.example)");
  return drizzle(neon(url), { schema });
}

// Lazy so that importing this module never crashes `next build` when env is absent.
export function getDb() {
  if (!_db) _db = makeDb();
  return _db;
}

export { schema };
