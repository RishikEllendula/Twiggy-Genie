// Browser test: no sideways shift, growing textarea, delivery-partner animation + arrival alert, invite-friends flow.
// Run the server with SIM_SPEED=60 so an order is delivered in about 30-40 seconds.
import { chromium } from "playwright";
const BASE = process.env.BASE_URL ?? "http://localhost:3100";
const out = "evals/out/ui";
let ok = 0, bad = 0; const check = (n, c, d) => { c ? ok++ : bad++; console.log(c ? "  ✓" : "  ✗", n, c ? "" : (d ?? "")); };

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, permissions: ["notifications"] });
await ctx.addInitScript(() => {
  window.__tones = 0; window.__notes = [];
  const AC = window.AudioContext || window.webkitAudioContext;
  if (AC) { const o = AC.prototype.createOscillator; AC.prototype.createOscillator = function () { window.__tones++; return o.call(this); }; }
  const N = window.Notification; if (N) { window.Notification = class extends N { constructor(t, o) { super(t, o); window.__notes.push(t); } }; }
});
const page = await ctx.newPage();
const errors = []; page.on("pageerror", (e) => errors.push(e.message)); page.on("console", (m) => m.type() === "error" && !/401/.test(m.text()) && errors.push(m.text()));

console.log("Start screen hover");
await page.goto(BASE);
const startBtn = page.getByRole("button", { name: "Start ordering" });
await startBtn.waitFor({ timeout: 20000 });
const before = await startBtn.evaluate((e) => getComputedStyle(e).transform + "|" + getComputedStyle(e).boxShadow);
await startBtn.hover(); await page.waitForTimeout(450);
const after = await startBtn.evaluate((e) => getComputedStyle(e).transform + "|" + getComputedStyle(e).boxShadow);
check("primary button visibly reacts on hover (lift + glow)", before !== after && /rgba\(232, 80, 26/.test(after), after);
await page.getByRole("button", { name: "peanut", exact: true }).click();
await startBtn.click();
await page.getByText("Top rated near you").waitFor({ timeout: 20000 });

console.log("Order + tracker");
const req = page.request;
const rs = await (await req.get(`${BASE}/api/restaurants?open_only=true`)).json();
const rid = (rs.restaurants ?? rs.results)[0].restaurant_id;
const menu = await (await req.get(`${BASE}/api/restaurants/${rid}/menu`)).json();
const dish = (menu.dishes ?? menu.menu).find((d) => d.available_to_you !== false && d.is_available !== false);
await req.delete(`${BASE}/api/cart`);
const add = await req.post(`${BASE}/api/cart/items`, { data: { dish_id: dish.dish_id ?? dish.id, quantity: 1 } });
check("dish added to cart", add.ok(), await add.text());

// cart drawer must not shift the page sideways
await page.reload(); await page.getByText("Top rated near you").waitFor();
const w0 = await page.evaluate(() => [document.documentElement.clientWidth, document.documentElement.scrollWidth, window.scrollX]);
await page.getByRole("button", { name: /Open cart/ }).click();
await page.waitForTimeout(120); // mid slide-in
const wMid = await page.evaluate(() => [document.documentElement.clientWidth, document.documentElement.scrollWidth, window.scrollX]);
await page.waitForTimeout(500);
const w1 = await page.evaluate(() => [document.documentElement.clientWidth, document.documentElement.scrollWidth, window.scrollX]);
check("no horizontal scroll before/during/after cart opens", [w0, wMid, w1].every((w) => w[1] <= w[0] && w[2] === 0), JSON.stringify([w0, wMid, w1]));
check("page width unchanged by the cart (no left/right jump)", w0[0] === w1[0] && w0[0] === wMid[0]);
await page.screenshot({ path: `${out}/L1-cart.png` });
await page.keyboard.press("Escape").catch(() => {}); await page.mouse.click(40, 400).catch(() => {});

const prev = await (await req.post(`${BASE}/api/orders/preview`, { data: {} })).json();
const placed = await (await req.post(`${BASE}/api/orders`, { data: { confirmation_id: prev.confirmation_id } })).json();
check("order placed", !!placed.order_id, JSON.stringify(placed).slice(0, 160));

await page.goto(`${BASE}/#/orders`); await page.reload();
const tracker = page.getByRole("status").filter({ hasText: /Delivering to/ }).first();
await tracker.waitFor({ timeout: 15000 });
check("tracker shows a headline + minutes", /min/.test(await tracker.innerText()));
// wait for the rider to be on the road
await page.getByText(/picked up your order and is on the way|almost there/).first().waitFor({ timeout: 60000 }).catch(async (e) => { await page.screenshot({ path: `${out}/L-fail.png` }); console.log((await tracker.innerText()).slice(0, 300)); throw e; });
const pos = async () => tracker.locator("div.absolute.z-10").first().evaluate((e) => e.style.left);
const p1 = await pos(); await page.waitForTimeout(3500); const p2 = await pos();
check("delivery partner moves along the route", parseFloat(p2) > parseFloat(p1), `${p1} -> ${p2}`);
check("partner name card visible", await page.getByText("Your delivery partner").first().isVisible());
await page.screenshot({ path: `${out}/L2-riding.png` });
const tonesBefore = await page.evaluate(() => window.__tones);

await page.getByText(/has arrived at your location with your order/).first().waitFor({ timeout: 90000 });
check("arrival banner shown", true);
await page.waitForTimeout(500);
const tones = await page.evaluate(() => window.__tones);
check("arrival chime played", tones > tonesBefore, `${tonesBefore} -> ${tones}`);
const [notes, perm] = await page.evaluate(() => [window.__notes, Notification.permission]);
check(`desktop notification fired when allowed (permission: ${perm})`, perm !== "granted" || notes.some((t) => /arrived/i.test(t)), JSON.stringify(notes));
check("status says driver arrived", await page.getByText(/has arrived/).first().isVisible());
await page.screenshot({ path: `${out}/L3-arrived.png` });

console.log("Genie textarea");
await page.goto(`${BASE}/#/genie`); await page.reload();
const ta = page.getByLabel("Message Genie");
await ta.waitFor({ timeout: 15000 });
const h1 = (await ta.boundingBox()).height;
await ta.fill("line one: something spicy\nline two: under 300 rupees\nline three: no peanuts please\nline four: for two people\nline five: deliver quickly");
await page.waitForTimeout(150);
const h2 = (await ta.boundingBox()).height;
check("textarea grows with multiple lines", h2 > h1 + 60, `${h1} -> ${h2}`);
check("all five lines visible (no hidden text)", await ta.evaluate((e) => e.scrollHeight <= e.clientHeight + 1), JSON.stringify(await ta.evaluate((e) => [e.scrollHeight, e.clientHeight, e.style.height, getComputedStyle(e).boxSizing])));
await ta.fill(Array.from({ length: 14 }, (_, i) => `row ${i}`).join("\n"));
const h3 = (await ta.boundingBox()).height;
check("grows up to a cap, then scrolls inside", h3 <= 172 && (await ta.evaluate((e) => e.scrollHeight > e.clientHeight)), String(h3));
await page.screenshot({ path: `${out}/L4-textarea.png` });
await ta.fill("");

console.log("Invite friends");
await req.delete(`${BASE}/api/cart`);
await req.post(`${BASE}/api/cart/items`, { data: { dish_id: dish.dish_id ?? dish.id, quantity: 1 } });
await page.goto(BASE); await page.reload(); await page.getByText("Top rated near you").waitFor();
await page.getByRole("button", { name: /Open cart/ }).click();
await page.getByRole("button", { name: /invite friends to pick/i }).click();
const link = await page.getByLabel("Group link").inputValue();
check("invite link generated", /\/group\/[a-z0-9]+$/i.test(link), link);
await page.getByRole("button", { name: "Copy", exact: true }).click();
check("copy gives feedback", await page.getByText("Copied").isVisible());
check("share button present", await page.getByRole("button", { name: "Share" }).isVisible());
check("host sees 'waiting' before anyone joins", await page.getByText(/Waiting for friends/).isVisible());

const friendCtx = await browser.newContext({ viewport: { width: 390, height: 800 } });
const fp = await friendCtx.newPage();
await fp.goto(link);
await fp.getByPlaceholder("e.g. Priya").fill("Anjali");
await fp.getByRole("button", { name: "Add", exact: true }).first().waitFor();
await fp.locator("button:not([disabled])", { hasText: /^Add$/ }).first().click();
await fp.getByText("Anjali:").waitFor({ timeout: 8000 });
check("friend's pick appears on their page", true);
check("friend page has no horizontal overflow (mobile)", await fp.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
await fp.screenshot({ path: `${out}/L5-friend.png` });

await page.getByText(/1 friend joined/).waitFor({ timeout: 12000 });
check("host sees the friend's pick live", await page.getByText("Anjali").first().isVisible());
await page.getByRole("button", { name: /Add 1 pick to my cart/ }).click();
await page.getByText(/Added 1 pick/).waitFor({ timeout: 8000 });
check("host imported the pick into the cart", true);
await page.screenshot({ path: `${out}/L6-host.png` });
await fp.reload(); await fp.getByText(/already taken these picks/i).waitFor({ timeout: 8000 });
check("friend page locks after host takes the picks", true);

check("no console/page errors", errors.length === 0, errors.slice(0, 3).join(" | "));
await browser.close();
console.log(`\n${bad ? "LIVE FLOW FAILED" : "LIVE FLOW PASSED"}: ${ok} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
