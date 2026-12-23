/**
 * Real-browser check of the Genie UI (needs the dev/prod server running and real LLM keys).
 *   BASE_URL=http://localhost:3000 node scripts/ui/ui-flow.mjs [outDir]
 */
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const out = process.argv[2] ?? "evals/out/ui";
mkdirSync(out, { recursive: true });
let pass = 0, failed = 0;
const check = (n, c, d) => { if (c) { pass++; console.log("  ✓", n); } else { failed++; console.log("  ✗", n, d ?? ""); } };

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => { if (m.type() === "error" && !/favicon|Failed to load resource/.test(m.text())) errors.push(m.text()); });

console.log("Landing + guest start (with a custom allergy)");
await page.goto(BASE);
await page.getByRole("button", { name: "Start ordering" }).waitFor({ timeout: 20000 });
await page.screenshot({ path: `${out}/1-landing.png` });
check("landing shows the guest form", await page.getByText("Say what you feel like.").isVisible());
await page.getByRole("button", { name: "peanut", exact: true }).click();
await page.getByLabel("Add another allergy").fill("sesame");
await page.keyboard.press("Enter");
check("custom allergy chip appears", await page.getByRole("button", { name: "Remove sesame" }).isVisible());
await page.getByRole("button", { name: "Start ordering" }).click();
await page.getByText(/restaurants in/).waitFor({ timeout: 20000 });
check("home (Explore) opens after guest start", true);
check("home reflects the 2 allergies (peanut + custom sesame)", await page.getByText(/2 allergies/).first().isVisible());
check("New Year offer banner is shown", await page.getByText(/Plan your \d{4} welcome party/).isVisible());
check("Top rated shelf shows real photos", (await page.locator("section[aria-label=\"Top rated near you\"] img").count()) > 0);
check("restaurant cards show real photos", await page.waitForFunction(() => [...document.querySelectorAll("#restaurants img")].some((i) => i.complete && i.naturalWidth > 100), null, { timeout: 15000 }).then(() => true, () => false));
await page.screenshot({ path: `${out}/2-explore.png` });

console.log("\nBrowse + cart (no LLM)");
await page.getByRole("button", { name: "Desserts" }).click();
await page.waitForTimeout(300);
const cards = page.locator('button[aria-label^="Open "]:not([aria-label^="Open cart"])');
check("cuisine filter narrows the list", (await cards.count()) > 0 && (await cards.count()) < 20);
await cards.first().click();
await page.getByPlaceholder(/Search in/).waitFor({ timeout: 15000 });
check("restaurant page opens (menu + search)", true);
await page.screenshot({ path: `${out}/3-restaurant.png` });
await page.locator("button:not([disabled])", { hasText: /^ADD$/ }).first().click();
await page.getByText("1 item").first().waitFor({ timeout: 8000 });
check("ADD puts the dish in the cart (bottom bar shows it)", true);
await page.getByRole("button", { name: /Open cart/ }).click();
check("cart drawer shows the item and total", await page.getByRole("region", { name: "Your cart" }).getByText("Total", { exact: true }).isVisible());
check("drawer offers Checkout with Genie", await page.getByRole("button", { name: /place order with Genie/ }).isVisible());
await page.screenshot({ path: `${out}/4-cart.png` });
await page.getByRole("button", { name: "Close cart" }).click();
await page.goBack();
await page.getByText(/restaurants in/).waitFor({ timeout: 10000 });
check("browser Back returns to the list", true);

if (!process.env.SKIP_CHAT) {
  console.log("\nOrder flow (needs LLM quota)");
  await page.request.delete(BASE + "/api/cart"); // start Genie from an empty cart (the browse test left a dish in it)
  await page.getByRole("button", { name: "Genie", exact: true }).click();
  await page.getByLabel("Message Genie").waitFor({ timeout: 10000 });
  await page.getByLabel("Message Genie").fill("order something spicy under 300 that arrives in 30 minutes, I am vegetarian");
  await page.keyboard.press("Enter");
  await page.getByText(/(place|confirm|go ahead).{0,40}order|order.{0,30}(place|confirm)|shall i/i).last().waitFor({ timeout: 120000 });
  check("Genie shows a preview and asks to place the order", true);
  check("tool-call trace is visible (search_restaurants)", await page.getByText("search_restaurants").first().isVisible());
  check("nothing ordered yet (no tracker before the yes)", (await page.getByRole("status").filter({ hasText: /Placed|Accepted|Preparing|On the way|Delivered/ }).count()) === 0);
  await page.screenshot({ path: `${out}/5-preview.png` });
  await page.getByLabel("Message Genie").fill("yes");
  await page.keyboard.press("Enter");
  await page.getByRole("status").filter({ hasText: /Placed|Accepted|Preparing|On the way|Delivered/ }).first().waitFor({ timeout: 120000 });
  check("order placed after yes (live tracker appeared)", true);
  await page.waitForTimeout(9000);
  const stage = await page.getByRole("status").filter({ hasText: /Placed|Accepted|Preparing|On the way|Delivered/ }).first().innerText();
  check("tracker advanced past PLACED via SSE (SIM_SPEED fast)", /Accepted|Preparing|On the way|Delivered/i.test(stage), stage.slice(0, 120));
}
check("no console/page errors", errors.length === 0, errors.slice(0, 3));

console.log("\nMobile layout");
await page.setViewportSize({ width: 390, height: 800 });
await page.goto(BASE);
await page.getByText(/restaurants in/).waitFor({ timeout: 15000 });
await page.screenshot({ path: `${out}/6-mobile.png` });
await page.waitForTimeout(2500);
const dims = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
check("mobile has no horizontal overflow", dims.sw <= dims.iw + 1, dims);
check("mobile shows the cart button and Ask Genie", (await page.getByRole("button", { name: /Open cart/ }).isVisible()) && (await page.getByRole("button", { name: "Ask Genie" }).isVisible()));

await browser.close();
console.log(`\n${failed === 0 ? "UI FLOW PASSED" : "UI FLOW FAILED"}: ${pass} passed, ${failed} failed  (screenshots in ${out}/)`);
process.exit(failed ? 1 : 0);
