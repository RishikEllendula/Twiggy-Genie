/** Group-order checks against a RUNNING server: friend guardrails, host re-validation, no ordering from a group. */
import { readFileSync } from "node:fs";
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const rs: any[] = JSON.parse(readFileSync("data/restaurants.json", "utf8"));
const ds: any[] = JSON.parse(readFileSync("data/dishes.json", "utf8"));
let pass = 0, failed = 0;
const check = (n: string, c: boolean, d?: unknown) => { c ? pass++ : failed++; console.log(`  ${c ? "✓" : "✗"} ${n}`, c ? "" : JSON.stringify(d).slice(0, 300)); };
async function call(method: string, path: string, token?: string, body?: unknown) {
  const res = await fetch(BASE + path, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), "content-type": "application/json" }, body: body !== undefined ? JSON.stringify(body) : undefined });
  let json: any = null; try { json = await res.json(); } catch { /* */ }
  return { status: res.status, body: json };
}
const tok = async (p: object) => (await call("POST", "/api/eval/token", undefined, { budget: 5000, ...p })).body.token as string;

const r = rs.find((x) => x.city === "Bengaluru" && x.is_open && ds.filter((d) => d.restaurant_id === x.id).some((d) => d.veg_type === "nonveg") && ds.some((d) => d.restaurant_id === x.id && d.veg_type === "veg" && !d.allergens.length));
const menu = ds.filter((d) => d.restaurant_id === r.id);
const nonveg = menu.find((d) => d.veg_type === "nonveg");
const safeVeg = menu.find((d) => d.veg_type === "veg" && !d.allergens.length);
const withAllergen = menu.find((d) => d.allergens.length);

(async () => {
  const host = await tok({ diet: "nonveg", allergens: [], city: "Bengaluru" });
  const g = await call("POST", "/api/group", host, { restaurant_id: r.id });
  check("host creates group", g.status === 200 && !!g.body.code, g);
  const code = g.body.code;
  check("create needs auth", (await call("POST", "/api/group", undefined, { restaurant_id: r.id })).status === 401);
  check("public summary works without auth", (await call("GET", `/api/group/${code}`)).status === 200);
  check("unknown code 404", (await call("GET", `/api/group/zzzzzzzz`)).status === 404);

  const friend = { member_name: "Asha", diet: "veg", allergens: withAllergen ? [withAllergen.allergens[0]] : [] };
  const a = await call("POST", `/api/group/${code}/items`, undefined, { ...friend, dish_id: nonveg.id, quantity: 1 });
  check("friend (veg) cannot pick non-veg dish", a.status === 422 && a.body.code === "DIET", a);
  if (withAllergen) {
    const b = await call("POST", `/api/group/${code}/items`, undefined, { ...friend, dish_id: withAllergen.id, quantity: 1 });
    check("friend cannot pick dish with their allergen", b.status === 422 && b.body.code === "ALLERGEN", b);
  }
  const other = ds.find((d) => d.restaurant_id !== r.id);
  check("dish from other restaurant rejected", (await call("POST", `/api/group/${code}/items`, undefined, { ...friend, dish_id: other.id, quantity: 1 })).status === 404);
  check("quantity > 10 rejected", (await call("POST", `/api/group/${code}/items`, undefined, { ...friend, dish_id: safeVeg.id, quantity: 11 })).status === 400);
  const ok = await call("POST", `/api/group/${code}/items`, undefined, { ...friend, member_name: "Asha", allergens: [], dish_id: safeVeg.id, quantity: 2 });
  check("friend picks a safe dish", ok.status === 200 && ok.body.items.length === 1 && ok.body.total === safeVeg.price * 2, ok);
  const m = await call("GET", `/api/group/${code}/menu?diet=veg&allergens=peanut`);
  check("menu marks unsafe dishes for the friend", m.body.dishes.some((d: any) => d.veg_type === "nonveg" && d.available_to_you === false));
  const ben = await call("POST", `/api/group/${code}/items`, undefined, { member_name: "Ben", diet: "nonveg", allergens: [], dish_id: nonveg.id, quantity: 1 });
  check("non-veg friend picks non-veg", ben.status === 200 && ben.body.items.length === 2, ben);

  const stranger = await tok({ diet: "nonveg", allergens: [], city: "Bengaluru" });
  check("non-host cannot import", (await call("POST", `/api/group/${code}/import`, stranger)).status === 403);
  const imp = await call("POST", `/api/group/${code}/import`, host);
  check("host imports picks to cart", imp.status === 200 && imp.body.added.length === 2, imp);
  const cart = await call("GET", "/api/cart", host);
  check("cart holds group picks", cart.body.item_count === 3 && cart.body.total === safeVeg.price * 2 + nonveg.price, cart.body);
  const orders = await call("GET", "/api/orders", host);
  check("importing placed no order", (orders.body.orders ?? []).length === 0, orders.body);
  check("group closed after import", (await call("POST", `/api/group/${code}/items`, undefined, { ...friend, allergens: [], dish_id: safeVeg.id, quantity: 1 })).status === 409);

  // host with an allergy: friend's dish is skipped on import, never silently added
  const h2 = await tok({ diet: "veg", allergens: [], city: "Bengaluru" });
  const g2 = (await call("POST", "/api/group", h2, { restaurant_id: r.id })).body.code;
  await call("POST", `/api/group/${g2}/items`, undefined, { member_name: "Ben", diet: "nonveg", allergens: [], dish_id: nonveg.id, quantity: 1 });
  const imp2 = await call("POST", `/api/group/${g2}/import`, h2);
  check("veg host: friend's non-veg pick is skipped, not added", imp2.body.added.length === 0 && imp2.body.skipped.length === 1, imp2.body);
  console.log(`\n${pass} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
