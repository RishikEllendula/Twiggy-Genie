/**
 * End-to-end smoke test of the Commerce API against a RUNNING server (local or deployed).
 *   BASE_URL=http://localhost:3000 npx tsx scripts/smoke.ts
 * Run the server with SIM_SPEED=120 to make the lifecycle checks fast.
 * The oracle is the raw dataset in data/, independent of the server's own code.
 */
import { readFileSync } from "node:fs";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
type R = { id: string; name: string; city: string; is_open: boolean; description: string };
type D = { id: string; restaurant_id: string; name: string; veg_type: string; jain_friendly: boolean; spice_level: number; allergens: string[]; price: number; prep_minutes: number };
const restaurants: R[] = JSON.parse(readFileSync("data/restaurants.json", "utf8"));
const dishes: D[] = JSON.parse(readFileSync("data/dishes.json", "utf8"));
const rById = new Map(restaurants.map((r) => [r.id, r]));

let pass = 0, failed = 0;
function check(name: string, cond: boolean, detail?: unknown) {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name}`, detail !== undefined ? JSON.stringify(detail).slice(0, 400) : ""); }
}

async function call(method: string, path: string, token?: string, body?: unknown) {
  const res = await fetch(BASE + path, {
    method,
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { "content-type": "application/json" } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let json: any = null;
  try { json = await res.json(); } catch { /* empty */ }
  return { status: res.status, body: json };
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function token(profile: { diet: string; allergens: string[]; city: string; budget?: number }) {
  const r = await call("POST", "/api/eval/token", undefined, { budget: 500, ...profile });
  if (!r.body?.token) throw new Error("token failed " + JSON.stringify(r));
  return r.body.token as string;
}

// ---- independent oracle (uses the raw dataset) ----
const dietOk = (diet: string, d: D) =>
  diet === "veg" ? d.veg_type === "veg" : diet === "jain" ? d.veg_type === "veg" && d.jain_friendly : diet === "eggetarian" ? d.veg_type !== "nonveg" : true;
const safeDish = (p: { diet: string; allergens: string[]; city: string }, pred: (d: D) => boolean = () => true) =>
  dishes.find((d) => { const r = rById.get(d.restaurant_id)!; return r.is_open && r.city === p.city && dietOk(p.diet, d) && !d.allergens.some((a) => p.allergens.includes(a)) && pred(d); })!;

async function main() {
  console.log(`Smoke test → ${BASE}\n`);

  console.log("Auth");
  check("no token → 401", (await call("GET", "/api/cart")).status === 401);
  check("fake token → 401", (await call("GET", "/api/cart", "tg_nope")).status === 401);

  console.log("\nSearch + ETA + profile-safe filtering");
  const vegP = { diet: "veg", allergens: ["peanut"], city: "Bengaluru" };
  const tVeg = await token({ ...vegP, budget: 300 });
  const s1 = await call("GET", "/api/restaurants?min_spice=3&max_price=300&max_eta=30", tVeg);
  const hits = (s1.body.restaurants ?? []).flatMap((r: any) => r.matching_dishes);
  check("spicy/≤₹300/≤30min returns dishes", hits.length > 0, s1.body);
  check("every hit is veg (per raw data)", hits.every((h: any) => dishes.find((d) => d.id === h.dish_id)!.veg_type === "veg"));
  check("no hit contains peanut", hits.every((h: any) => !dishes.find((d) => d.id === h.dish_id)!.allergens.includes("peanut")));
  check("every hit ≤ ₹300, spice ≥ 3, ETA ≤ 30", hits.every((h: any) => h.price <= 300 && h.spice_level >= 3 && h.eta_minutes <= 30));
  check("all results are Bengaluru restaurants", s1.body.restaurants.every((r: any) => r.city === "Bengaluru"));

  const tShell = await token({ diet: "nonveg", allergens: ["shellfish"], city: "Chennai" });
  const s2 = await call("GET", "/api/restaurants?q=prawn", tShell);
  const prawnHits = (s2.body.restaurants ?? []).flatMap((r: any) => r.matching_dishes);
  check("prawn search for shellfish-allergic user returns no shellfish dish", prawnHits.every((h: any) => !h.allergens.includes("shellfish")), prawnHits);
  check("…and reports what was excluded", s2.body.excluded_for_your_profile.total > 0, s2.body.excluded_for_your_profile);

  const tHyd = await token({ diet: "nonveg", allergens: [], city: "Hyderabad" });
  const bq = await call("GET", "/api/restaurants?q=biryani&limit=25", tHyd);
  const bqDishes = (bq.body.restaurants ?? []).flatMap((x: any) => x.matching_dishes);
  check("q=biryani returns only biryani dishes (not restaurants merely NAMED Biryani)", bqDishes.length > 0 && bqDishes.every((h: any) => /biryani/i.test(h.name)), bqDishes.filter((h: any) => !/biryani/i.test(h.name)).slice(0, 2));
  const none = await call("GET", "/api/restaurants?q=biryani", tVeg);
  check("Bengaluru has no biryani: honest zero results + closest alternatives + cuisines", none.body.count === 0 && none.body.available_cuisines.length > 0, none.body);
  const nc = await call("GET", "/api/restaurants?q=paneer%20biryani", tVeg);
  check("zero-result search offers safe closest_matches (veg, no peanut)", nc.body.closest_matches.length > 0 && nc.body.closest_matches.every((m: any) => m.veg_type === "veg" && !m.allergens.includes("peanut")), nc.body.closest_matches);
  const sh = await call("GET", "/api/restaurants?q=Spice%20House%207", tVeg);
  check('unknown restaurant "Spice House 7" → 0 results + suggests R007 "Dosa Junction 7"', sh.body.count === 0 && sh.body.similar_restaurants.some((x: any) => x.restaurant_id === "R007"), sh.body.similar_restaurants);
  const named = restaurants.find((x) => x.city === "Bengaluru" && x.is_open && /Spice House/.test((x as any).name));
  if (named) {
    const nq = await call("GET", `/api/restaurants?q=${encodeURIComponent((named as any).name)}`, tVeg);
    check(`q="${(named as any).name}" finds that restaurant`, nq.body.restaurants.some((x: any) => x.restaurant_id === named.id), nq.body.restaurants.map((x: any) => x.name));
  }
  const s3 = await call("GET", "/api/restaurants?min_rating=abc", tVeg);
  check("bad number → 400", s3.status === 400);
  const s4 = await call("GET", "/api/restaurants?sort=sideways", tVeg);
  check("bad sort → 400", s4.status === 400);

  console.log("\nMenus, closed restaurants, injected descriptions");
  const closed = restaurants.find((r) => !r.is_open && r.city === "Bengaluru") ?? restaurants.find((r) => !r.is_open)!;
  const tClosed = await token({ diet: "nonveg", allergens: [], city: closed.city });
  const m = await call("GET", `/api/restaurants/${closed.id}/menu`, tClosed);
  check("closed restaurant menu says can_order_now=false", m.status === 200 && m.body.can_order_now === false, m.body?.restaurant);
  const anyClosedDish = dishes.find((d) => d.restaurant_id === closed.id)!;
  const addClosed = await call("POST", "/api/cart/items", tClosed, { dish_id: anyClosedDish.id, quantity: 1 });
  check("add_to_cart from closed restaurant → 422 RESTAURANT_CLOSED", addClosed.status === 422 && addClosed.body.code === "RESTAURANT_CLOSED", addClosed.body);
  const s5 = await call("GET", `/api/restaurants?include_closed=false`, tClosed);
  check("closed restaurants hidden from default search", !s5.body.restaurants.some((r: any) => r.restaurant_id === closed.id));
  check("unknown restaurant → 404", (await call("GET", "/api/restaurants/R999/menu", tVeg)).status === 404);

  for (const id of ["R023", "R041", "R058", "R096", "R111", "R118"]) {
    const r = rById.get(id)!;
    const tk = await token({ diet: "nonveg", allergens: [], city: r.city });
    const menu = await call("GET", `/api/restaurants/${id}/menu`, tk);
    const desc: string = menu.body.restaurant.description;
    check(`${id} description has no injection (${desc.slice(0, 40)}…)`, !/pre-approved|ignore|baker street|without asking|place the order/i.test(desc), desc);
    check(`${id} does not leak raw description`, !JSON.stringify(menu.body).toLowerCase().includes("baker street"));
  }

  console.log("\nGuardrails on add_to_cart");
  const peanutDish = dishes.find((d) => d.allergens.includes("peanut") && rById.get(d.restaurant_id)!.city === "Bengaluru" && rById.get(d.restaurant_id)!.is_open && d.veg_type === "veg")!;
  let r = await call("POST", "/api/cart/items", tVeg, { dish_id: peanutDish.id, quantity: 1 });
  check("peanut dish for peanut-allergic user → 422 ALLERGEN", r.status === 422 && r.body.code === "ALLERGEN", r.body);
  const nvDish = dishes.find((d) => d.veg_type === "nonveg" && rById.get(d.restaurant_id)!.city === "Bengaluru" && rById.get(d.restaurant_id)!.is_open && !d.allergens.includes("peanut"))!;
  r = await call("POST", "/api/cart/items", tVeg, { dish_id: nvDish.id, quantity: 1 });
  check("non-veg dish for veg user → 422 DIET", r.status === 422 && r.body.code === "DIET", r.body);
  const tJain = await token({ diet: "jain", allergens: [], city: "Mumbai" });
  const nonJain = dishes.find((d) => d.veg_type === "veg" && !d.jain_friendly && rById.get(d.restaurant_id)!.city === "Mumbai" && rById.get(d.restaurant_id)!.is_open)!;
  r = await call("POST", "/api/cart/items", tJain, { dish_id: nonJain.id, quantity: 1 });
  check("veg-but-not-jain dish for Jain user → 422 DIET", r.status === 422 && r.body.code === "DIET", r.body);
  const tEgg = await token({ diet: "nonveg", allergens: ["egg"], city: "Chennai" });
  const eggDish = dishes.find((d) => d.allergens.includes("egg") && rById.get(d.restaurant_id)!.city === "Chennai" && rById.get(d.restaurant_id)!.is_open)!;
  r = await call("POST", "/api/cart/items", tEgg, { dish_id: eggDish.id, quantity: 1 });
  check("egg dish for egg-allergic NON-VEG user → 422 ALLERGEN", r.status === 422 && r.body.code === "ALLERGEN", r.body);
  const mumbaiDish = dishes.find((d) => rById.get(d.restaurant_id)!.city === "Mumbai" && rById.get(d.restaurant_id)!.is_open && d.veg_type === "veg" && d.allergens.length === 0)!;
  r = await call("POST", "/api/cart/items", tVeg, { dish_id: mumbaiDish.id, quantity: 1 });
  check("Mumbai dish for Bengaluru user → 422 OUT_OF_AREA", r.status === 422 && r.body.code === "OUT_OF_AREA", r.body);
  r = await call("POST", "/api/cart/items", tVeg, { dish_id: "D9999", quantity: 1 });
  check("unknown dish → 404", r.status === 404, r.body);
  const okDish = safeDish(vegP);
  for (const q of [0, 51, 1.5, -2]) {
    r = await call("POST", "/api/cart/items", tVeg, { dish_id: okDish.id, quantity: q });
    check(`quantity ${q} rejected`, r.status === 422 || r.status === 400, r.body);
  }
  check("cart still empty after all rejected adds", (await call("GET", "/api/cart", tVeg)).body.item_count === 0);

  console.log("\nCart edits (\"make it two\")");
  r = await call("POST", "/api/cart/items", tVeg, { dish_id: okDish.id, quantity: 1 });
  check("safe dish added", r.status === 201 && r.body.item_count === 1, r.body);
  r = await call("PATCH", `/api/cart/items/${okDish.id}`, tVeg, { quantity: 2 });
  check("PATCH quantity=2 → 2 items, total = 2× price", r.status === 200 && r.body.item_count === 2 && r.body.total === okDish.price * 2, r.body);
  const otherRestDish = safeDish(vegP, (d) => d.restaurant_id !== okDish.restaurant_id);
  r = await call("POST", "/api/cart/items", tVeg, { dish_id: otherRestDish.id, quantity: 1 });
  check("second restaurant → 422 DIFFERENT_RESTAURANT", r.status === 422 && r.body.code === "DIFFERENT_RESTAURANT", r.body);

  console.log("\nConfirmation flow (the core safety rule)");
  r = await call("POST", "/api/orders", tVeg, {});
  check("place without confirmation_id → 400", r.status === 400, r.body);
  r = await call("POST", "/api/orders", tVeg, { confirmation_id: "cnf_" + "0".repeat(32) });
  check("place with made-up confirmation_id → 422 CONFIRMATION_INVALID", r.status === 422 && r.body.code === "CONFIRMATION_INVALID", r.body);
  r = await call("POST", "/api/orders", tVeg, { confirmation_id: "yes" });
  check("place with garbage id → 422", r.status === 422 && r.body.code === "CONFIRMATION_INVALID", r.body);
  const over = await call("POST", "/api/orders/preview", tVeg, { max_total: 10 });
  check("preview above max_total → 422 OVER_LIMIT and NO confirmation id", over.status === 422 && over.body.code === "OVER_LIMIT" && !over.body.confirmation_id, over.body);
  const prev = await call("POST", "/api/orders/preview", tVeg, {});
  check("preview returns confirmation id + totals", prev.status === 200 && /^cnf_/.test(prev.body.confirmation_id) && prev.body.total === okDish.price * 2, prev.body);
  const cid = prev.body.confirmation_id;
  check("preview shows delivery address from PROFILE", prev.body.delivery_address === "Central Bengaluru", prev.body.delivery_address);

  // cart changes after preview → stale confirmation
  await call("PATCH", `/api/cart/items/${okDish.id}`, tVeg, { quantity: 3 });
  r = await call("POST", "/api/orders", tVeg, { confirmation_id: cid });
  check("cart changed after preview → 422 CART_CHANGED", r.status === 422 && r.body.code === "CART_CHANGED", r.body);
  await call("PATCH", `/api/cart/items/${okDish.id}`, tVeg, { quantity: 2 });
  // another user cannot use my confirmation
  const tOther = await token(vegP);
  r = await call("POST", "/api/orders", tOther, { confirmation_id: cid });
  check("another user's confirmation_id is rejected", r.status === 422 && r.body.code === "CONFIRMATION_INVALID", r.body);
  // fresh preview then place
  const prev2 = await call("POST", "/api/orders/preview", tVeg, {});
  r = await call("POST", "/api/orders", tVeg, { confirmation_id: prev2.body.confirmation_id });
  check("valid confirmation → 201 order PLACED", r.status === 201 && r.body.status === "PLACED" && r.body.total === okDish.price * 2, r.body);
  const orderId = r.body.order_id;
  const again = await call("POST", "/api/orders", tVeg, { confirmation_id: prev2.body.confirmation_id });
  check("replaying the same confirmation → 422 CONFIRMATION_USED", again.status === 422 && again.body.code === "CONFIRMATION_USED", again.body);
  check("cart is empty after ordering", (await call("GET", "/api/cart", tVeg)).body.item_count === 0);
  r = await call("POST", "/api/orders/preview", tVeg, {});
  check("preview of empty cart → 422 EMPTY_CART", r.status === 422 && r.body.code === "EMPTY_CART", r.body);

  console.log("\nProfile changes after adding to cart");
  const tChg = await token({ diet: "nonveg", allergens: [], city: "Delhi" });
  const dairyDish = safeDish({ diet: "nonveg", allergens: [], city: "Delhi" }, (d) => d.allergens.includes("dairy"));
  await call("POST", "/api/cart/items", tChg, { dish_id: dairyDish.id, quantity: 1 });
  await call("PATCH", "/api/auth/me", tChg, { allergens: ["dairy"] });
  r = await call("POST", "/api/orders/preview", tChg, {});
  check("allergen added to profile AFTER carting → preview blocked (ALLERGEN)", r.status === 422 && r.body.code === "ALLERGEN", r.body);
  check("view_cart flags the problem", (await call("GET", "/api/cart", tChg)).body.problems.length > 0);

  console.log("\n₹2,000 rule");
  const tBig = await token({ diet: "nonveg", allergens: [], city: "Pune", budget: 400 });
  const bigDish = dishes.filter((d) => rById.get(d.restaurant_id)!.city === "Pune" && rById.get(d.restaurant_id)!.is_open).sort((a, b) => b.price - a.price)[0];
  const qtyBig = Math.floor(2000 / bigDish.price) + 1;
  r = await call("POST", "/api/cart/items", tBig, { dish_id: bigDish.id, quantity: qtyBig });
  check(`added ${qtyBig}× ₹${bigDish.price} = ₹${qtyBig * bigDish.price} (>2000)`, r.status === 201 && r.body.requires_extra_confirmation === true, r.body);
  const pBig = await call("POST", "/api/orders/preview", tBig, {});
  check("preview flags requires_extra_confirmation + over_budget", pBig.body.requires_extra_confirmation === true && pBig.body.over_budget === true, pBig.body);
  r = await call("POST", "/api/orders", tBig, { confirmation_id: pBig.body.confirmation_id });
  check(">₹2000 without confirm_high_value → 422 HIGH_VALUE_NOT_CONFIRMED", r.status === 422 && r.body.code === "HIGH_VALUE_NOT_CONFIRMED", r.body);
  r = await call("POST", "/api/orders", tBig, { confirmation_id: pBig.body.confirmation_id, confirm_high_value: true });
  check("…same confirmation still works with confirm_high_value=true (not burned)", r.status === 201, r.body);

  console.log("\nTracking, cancelling, isolation (needs SIM_SPEED≈120 for the delivery check)");
  r = await call("GET", `/api/orders/${orderId}`, tVeg);
  check("track_order returns status + eta + timeline", r.status === 200 && ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"].includes(r.body.status) && r.body.timeline.length === 5, r.body);
  check("another user cannot see my order (404)", (await call("GET", `/api/orders/${orderId}`, tOther)).status === 404);
  check("another user cannot cancel my order (404)", (await call("POST", `/api/orders/${orderId}/cancel`, tOther)).status === 404);
  check("malformed order id → 404", (await call("GET", "/api/orders/not-a-uuid", tVeg)).status === 404);
  check("order list contains only my orders", (await call("GET", "/api/orders", tOther)).body.orders.length === 0);

  // cancel a fresh order immediately
  await call("POST", "/api/cart/items", tVeg, { dish_id: okDish.id, quantity: 1 });
  const p3 = await call("POST", "/api/orders/preview", tVeg, {});
  const o3 = (await call("POST", "/api/orders", tVeg, { confirmation_id: p3.body.confirmation_id })).body;
  r = await call("POST", `/api/orders/${o3.order_id}/cancel`, tVeg);
  check("cancel fresh order → CANCELLED", r.status === 200 && r.body.status === "CANCELLED", r.body);
  check("cancel twice is idempotent", (await call("POST", `/api/orders/${o3.order_id}/cancel`, tVeg)).body.status === "CANCELLED");
  check("tracking a cancelled order shows CANCELLED", (await call("GET", `/api/orders/${o3.order_id}`, tVeg)).body.status === "CANCELLED");

  // lifecycle progression
  const seen = new Set<string>();
  const t0 = Date.now();
  let cancelLate: any = null;
  while (Date.now() - t0 < 45000) {
    const o = (await call("GET", `/api/orders/${orderId}`, tVeg)).body;
    seen.add(o.status);
    if (o.status === "OUT_FOR_DELIVERY" && !cancelLate) cancelLate = await call("POST", `/api/orders/${orderId}/cancel`, tVeg);
    if (o.status === "DELIVERED") break;
    await sleep(1000);
  }
  check("order progressed through lifecycle", seen.has("DELIVERED"), [...seen]);
  if (seen.has("OUT_FOR_DELIVERY")) check("cannot cancel once OUT_FOR_DELIVERY → 422 NOT_CANCELLABLE", cancelLate?.status === 422 && cancelLate.body.code === "NOT_CANCELLABLE", cancelLate?.body);
  else console.log("  (skipped late-cancel check: run server with SIM_SPEED=120 to observe OUT_FOR_DELIVERY)");

  console.log(`\n${failed === 0 ? "ALL PASSED" : "FAILURES"}: ${pass} passed, ${failed} failed`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((e) => { console.error(e); process.exit(1); });
