/** Double-spend check: N parallel place_order calls with ONE confirmation id → exactly one order. */
import { readFileSync } from "node:fs";
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const dishes = JSON.parse(readFileSync("data/dishes.json", "utf8"));
const rs = JSON.parse(readFileSync("data/restaurants.json", "utf8"));
const call = async (m: string, p: string, t: string, b?: unknown) => {
  const r = await fetch(BASE + p, { method: m, headers: { authorization: `Bearer ${t}`, "content-type": "application/json" }, body: b ? JSON.stringify(b) : undefined });
  return { status: r.status, body: await r.json() };
};
const tok = (await (await fetch(BASE + "/api/eval/token", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ diet: "nonveg", allergens: [], city: "Hyderabad" }) })).json()).token;
const d = dishes.find((x: any) => rs.find((r: any) => r.id === x.restaurant_id && r.city === "Hyderabad" && r.is_open));
await call("POST", "/api/cart/items", tok, { dish_id: d.id, quantity: 1 });
const cid = (await call("POST", "/api/orders/preview", tok, {})).body.confirmation_id;
const results = await Promise.all(Array.from({ length: 6 }, () => call("POST", "/api/orders", tok, { confirmation_id: cid })));
const created = results.filter((r) => r.status === 201).length;
const orders = (await call("GET", "/api/orders", tok)).body.orders.length;
console.log("statuses:", results.map((r) => r.status).join(","), "| created:", created, "| orders in DB:", orders);
process.exit(created === 1 && orders === 1 ? 0 : 1);
