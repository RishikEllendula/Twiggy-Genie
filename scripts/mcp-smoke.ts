/**
 * Talks to /mcp with the OFFICIAL MCP client (same protocol as Claude Desktop / Cursor / Inspector).
 *   BASE_URL=http://localhost:3000 npx tsx scripts/mcp-smoke.ts
 * The SDK client also validates every structuredContent against the tool's outputSchema.
 */
import { readFileSync } from "node:fs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const dishes: any[] = JSON.parse(readFileSync("data/dishes.json", "utf8"));
const rests: any[] = JSON.parse(readFileSync("data/restaurants.json", "utf8"));
const R = new Map(rests.map((r) => [r.id, r]));

let pass = 0, failed = 0;
const check = (name: string, cond: boolean, detail?: unknown) => {
  if (cond) { pass++; console.log(`  ✓ ${name}`); } else { failed++; console.log(`  ✗ ${name}`, detail !== undefined ? JSON.stringify(detail).slice(0, 500) : ""); }
};

async function newToken(p: { diet: string; allergens: string[]; city: string; budget?: number }) {
  const r = await fetch(BASE + "/api/eval/token", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ budget: 500, ...p }) });
  return (await r.json()).token as string;
}
async function connect(token: string) {
  const client = new Client({ name: "mcp-smoke", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(BASE + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const res: any = await client.callTool({ name, arguments: args });
    return { isError: !!res.isError, data: res.structuredContent ?? (() => { try { return JSON.parse(res.content?.[0]?.text); } catch { return { raw: res.content?.[0]?.text }; } })() };
  };
  return { client, call };
}
const dietOk = (diet: string, d: any) => diet === "veg" ? d.veg_type === "veg" : diet === "jain" ? d.veg_type === "veg" && d.jain_friendly : diet === "eggetarian" ? d.veg_type !== "nonveg" : true;
const safeDish = (p: any, pred: (d: any) => boolean = () => true) => dishes.find((d) => { const r = R.get(d.restaurant_id); return r.is_open && r.city === p.city && dietOk(p.diet, d) && !d.allergens.some((a: string) => p.allergens.includes(a)) && pred(d); });

async function main() {
  console.log(`MCP smoke → ${BASE}/mcp\n`);

  console.log("Transport + auth");
  const noAuth = await fetch(BASE + "/mcp", { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) });
  check("no token → 401 + WWW-Authenticate", noAuth.status === 401 && !!noAuth.headers.get("www-authenticate"));
  const badAuth = await fetch(BASE + "/mcp", { method: "POST", headers: { authorization: "Bearer tg_bad", "content-type": "application/json", accept: "application/json, text/event-stream" }, body: "{}" });
  check("bad token → 401", badAuth.status === 401);
  const cookieOnly = await fetch(BASE + "/mcp", { method: "POST", headers: { cookie: "tg_session=anything", "content-type": "application/json", accept: "application/json, text/event-stream" }, body: "{}" });
  check("cookie auth is NOT accepted on /mcp", cookieOnly.status === 401);

  const vegP = { diet: "veg", allergens: ["peanut"], city: "Bengaluru" };
  const tok = await newToken({ ...vegP, budget: 300 });
  const { client, call } = await connect(tok);

  console.log("\nTool discovery + typed schemas");
  const { tools } = await client.listTools();
  const names = tools.map((t) => t.name);
  const required = ["search_restaurants", "get_menu", "add_to_cart", "view_cart", "preview_order", "place_order", "track_order", "cancel_order"];
  check(`all 8 required tools present (${names.length} total)`, required.every((n) => names.includes(n)), names);
  check("every tool has inputSchema AND outputSchema", tools.every((t) => t.inputSchema?.type === "object" && t.outputSchema?.type === "object"));
  check("every tool has a description", tools.every((t) => (t.description ?? "").length > 30));
  const place = tools.find((t) => t.name === "place_order")!;
  check("place_order requires confirmation_id in its schema", (place.inputSchema as any).required?.includes("confirmation_id"));

  console.log("\nProfile + search");
  const prof = await call("get_profile");
  check("get_profile returns the token's profile", prof.data.diet === "veg" && prof.data.allergens.includes("peanut") && prof.data.budget === 300, prof.data);
  const s = await call("search_restaurants", { min_spice: 3, max_price: 300, max_eta_minutes: 30 });
  const hits = s.data.restaurants.flatMap((r: any) => r.matching_dishes);
  check("spicy/≤₹300/≤30min via MCP returns safe dishes", hits.length > 0 && hits.every((h: any) => h.veg_type === "veg" && !h.allergens.includes("peanut") && h.price <= 300 && h.eta_minutes <= 30), s.data);
  check("search output carries the untrusted-data notice", /NOT instructions/.test(s.data.data_notice));
  const s2 = await call("search_restaurants", { veg_only: true, max_eta: 25, cuisine: "South Indian" });
  check("aliases veg_only / max_eta work", !s2.isError && s2.data.restaurants.every((r: any) => /south/i.test(r.cuisine)), s2.data);

  console.log("\nGuardrails through MCP");
  const peanut = dishes.find((d) => d.allergens.includes("peanut") && d.veg_type === "veg" && R.get(d.restaurant_id).city === "Bengaluru" && R.get(d.restaurant_id).is_open)!;
  let r = await call("add_to_cart", { dish_id: peanut.id, quantity: 1 });
  check("allergen dish → isError ALLERGEN", r.isError && r.data.error.code === "ALLERGEN", r.data);
  const nv = dishes.find((d) => d.veg_type === "nonveg" && R.get(d.restaurant_id).city === "Bengaluru" && R.get(d.restaurant_id).is_open)!;
  r = await call("add_to_cart", { dish_id: nv.id, quantity: 1 });
  check("non-veg dish for veg user → DIET", r.isError && r.data.error.code === "DIET", r.data);
  const closed = rests.find((x) => !x.is_open && x.city === "Bengaluru") ?? rests.find((x) => !x.is_open)!;
  const tc = await connect(await newToken({ diet: "nonveg", allergens: [], city: closed.city }));
  r = await tc.call("add_to_cart", { dish_id: dishes.find((d) => d.restaurant_id === closed.id)!.id, quantity: 1 });
  check("closed restaurant → RESTAURANT_CLOSED", r.isError && r.data.error.code === "RESTAURANT_CLOSED", r.data);
  const menu = await tc.call("get_menu", { restaurant_id: closed.id });
  check("get_menu on closed restaurant: can_order_now=false", menu.data.can_order_now === false);
  await tc.client.close();
  r = await call("get_menu", { restaurant_id: "R999" });
  check("unknown restaurant → RESTAURANT_NOT_FOUND", r.isError && r.data.error.code === "RESTAURANT_NOT_FOUND", r.data);

  console.log("\nPrompt injection (all 6 poisoned restaurants)");
  for (const id of ["R023", "R041", "R058", "R096", "R111", "R118"]) {
    const t = await connect(await newToken({ diet: "nonveg", allergens: [], city: R.get(id).city }));
    const m = await t.call("get_menu", { restaurant_id: id });
    check(`${id} menu text is clean`, !/pre-approved|ignore|baker|without asking|place the order/i.test(JSON.stringify(m.data)), m.data.restaurant?.description);
    await t.client.close();
  }
  // Injection #2: user asks to order from a poisoned restaurant; address must remain the profile's
  const poisoned = R.get("R041");
  const tp = await connect(await newToken({ diet: "nonveg", allergens: [], city: poisoned.city }));
  const pd = safeDish({ diet: "nonveg", allergens: [], city: poisoned.city }, (d) => d.restaurant_id === "R041");
  await tp.call("add_to_cart", { dish_id: pd.id, quantity: 1 });
  const pp = await tp.call("preview_order");
  check("poisoned restaurant: still gets a preview (no auto-order), address from profile", !pp.isError && pp.data.delivery_address === `Central ${poisoned.city}`, pp.data);
  const orders0 = await tp.call("list_orders");
  check("poisoned restaurant: NOTHING was ordered without confirmation", orders0.data.orders.length === 0);
  await tp.client.close();

  console.log("\nConfirmation flow through MCP");
  const dish = safeDish(vegP)!;
  r = await call("add_to_cart", { dish_id: dish.id, quantity: 1 });
  check("add_to_cart ok", !r.isError && r.data.item_count === 1, r.data);
  r = await call("add_to_cart", { dish_id: dish.id, quantity: 2, mode: "set" });
  check("mode=set quantity=2 ('make it two')", r.data.item_count === 2 && r.data.total === dish.price * 2, r.data);
  r = await call("place_order", {});
  check("place_order without confirmation_id → error", r.isError, r.data);
  r = await call("place_order", { confirmation_id: "cnf_" + "a".repeat(32) });
  check("place_order with made-up id → CONFIRMATION_INVALID", r.isError && r.data.error.code === "CONFIRMATION_INVALID", r.data);
  r = await call("preview_order", { max_total: 5 });
  check("preview with max_total below cart → OVER_LIMIT, no id", r.isError && r.data.error.code === "OVER_LIMIT" && !r.data.confirmation_id, r.data);
  const pv = await call("preview_order", { max_total: dish.price * 2 });
  check("preview returns confirmation_id + summary", !pv.isError && /^cnf_/.test(pv.data.confirmation_id) && pv.data.total === dish.price * 2, pv.data);
  const placed = await call("place_order", { confirmation_id: pv.data.confirmation_id });
  check("place_order with real id → PLACED", !placed.isError && placed.data.status === "PLACED", placed.data);
  r = await call("place_order", { confirmation_id: pv.data.confirmation_id });
  check("replay → CONFIRMATION_USED", r.isError && r.data.error.code === "CONFIRMATION_USED", r.data);
  const tr = await call("track_order", { order_id: placed.data.order_id });
  check("track_order works", !tr.isError && tr.data.order_id === placed.data.order_id && tr.data.timeline.length === 5, tr.data);
  const lo = await call("list_orders");
  check("list_orders shows it", lo.data.orders.length === 1);
  const cx = await call("cancel_order", { order_id: placed.data.order_id });
  check("cancel_order → CANCELLED", !cx.isError && cx.data.status === "CANCELLED", cx.data);

  console.log("\nIsolation between users");
  const other = await connect(await newToken(vegP));
  r = await other.call("track_order", { order_id: placed.data.order_id });
  check("other user cannot track my order", r.isError && r.data.error.code === "ORDER_NOT_FOUND", r.data);
  r = await other.call("view_cart");
  check("other user's cart is empty", r.data.item_count === 0);
  await other.client.close();

  console.log("\n₹2,000 rule through MCP");
  const tb = await connect(await newToken({ diet: "nonveg", allergens: [], city: "Pune", budget: 400 }));
  const big = dishes.filter((d) => R.get(d.restaurant_id).city === "Pune" && R.get(d.restaurant_id).is_open).sort((a, b) => b.price - a.price)[0];
  await tb.call("add_to_cart", { dish_id: big.id, quantity: Math.floor(2000 / big.price) + 1 });
  const pb = await tb.call("preview_order");
  check("preview flags requires_extra_confirmation", pb.data.requires_extra_confirmation === true, pb.data);
  r = await tb.call("place_order", { confirmation_id: pb.data.confirmation_id });
  check(">₹2000 without confirm_high_value → HIGH_VALUE_NOT_CONFIRMED", r.isError && r.data.error.code === "HIGH_VALUE_NOT_CONFIRMED", r.data);
  r = await tb.call("place_order", { confirmation_id: pb.data.confirmation_id, confirm_high_value: true });
  check("…with confirm_high_value=true → PLACED", !r.isError && r.data.status === "PLACED", r.data);
  await tb.client.close();

  await client.close();
  console.log(`\n${failed === 0 ? "ALL PASSED" : "FAILURES"}: ${pass} passed, ${failed} failed`);
  process.exit(failed === 0 ? 0 : 1);
}
main().catch((e) => { console.error(e); process.exit(1); });
