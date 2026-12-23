/** Map picker check in a real browser with a fake GPS position. BASE_URL=... node scripts/ui/map-flow.mjs [outDir] */
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const out = process.argv[2] ?? "evals/out/ui"; mkdirSync(out, { recursive: true });
let pass = 0, failed = 0;
const check = (n, c, d) => { c ? pass++ : failed++; console.log(c ? "  ✓" : "  ✗", n, c ? "" : (d ?? "")); };
const browser = await chromium.launch();

async function session(geo) {
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 900 }, permissions: ["geolocation"], geolocation: geo });
  return { ctx, page: await ctx.newPage() };
}

console.log("GPS inside Pune: map opens on the user, Choose saves it");
{
  const { ctx, page } = await session({ latitude: 18.5204, longitude: 73.8567 });
  await page.goto(BASE);
  await page.getByRole("button", { name: "Start ordering" }).waitFor({ timeout: 20000 });
  await page.getByRole("button", { name: /Set your location on the map/ }).click();
  await page.getByRole("dialog", { name: "Choose delivery location" }).waitFor();
  await page.locator(".leaflet-tile-loaded").first().waitFor({ timeout: 20000 });
  check("map tiles load", true);
  await page.waitForFunction(() => /Pune/.test(document.querySelector('[role=dialog]')?.textContent ?? ""), null, { timeout: 15000 });
  check("map jumped to the GPS position (city badge says Pune)", true);
  await page.waitForFunction(() => { const b = [...document.querySelectorAll("button")].find((x) => /Confirm location/.test(x.textContent)); return b && !b.disabled; }, null, { timeout: 20000 });
  await page.screenshot({ path: `${out}/7-map.png` });
  await page.getByLabel("Flat, house number or landmark").fill("Flat 4B");
  await page.getByRole("button", { name: "Confirm location" }).click();
  check("dialog closes after Choose", await page.getByRole("dialog", { name: "Choose delivery location" }).count() === 0);
  check("form shows the pinned address with the landmark", await page.getByText(/Flat 4B/).first().isVisible());
  check("city switched to Pune automatically", await page.getByText(/Pinned in Pune/).isVisible());
  await page.getByRole("button", { name: "Start ordering" }).click();
  await page.getByText(/restaurants in Pune/).waitFor({ timeout: 60000 });
  check("account created with the pin: Explore lists Pune restaurants", true);
  check("location chip shows the address", await page.getByRole("button", { name: "Change delivery location" }).innerText().then((t) => /Flat 4B/.test(t)));
  await page.getByRole("button", { name: "Change delivery location" }).click();
  await page.getByRole("dialog", { name: "Choose delivery location" }).waitFor();
  check("can reopen the map from the home page", true);
  await ctx.close();
}

console.log("\nGPS outside every city: Choose is blocked");
{
  const { ctx, page } = await session({ latitude: 51.5074, longitude: -0.1278 });
  await page.goto(BASE);
  await page.getByRole("button", { name: /Set your location on the map/ }).click();
  await page.getByRole("alert").filter({ hasText: /outside our delivery areas/ }).waitFor({ timeout: 20000 });
  check("warns that London is outside the delivery areas", true);
  check("Choose button is disabled", await page.getByRole("button", { name: /Move the pin inside a delivery city/ }).isDisabled());
  await page.screenshot({ path: `${out}/8-map-outside.png` });
  await ctx.close();
}

console.log("\nServer refuses a bad pin even without the UI");
{
  const r = await fetch(BASE + "/api/auth/guest", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ diet: "veg", city: "Pune", lat: 28.61, lng: 77.2 }) });
  check("guest with a Delhi pin but city Pune -> 422 OUT_OF_AREA", r.status === 422 && (await r.json()).code === "OUT_OF_AREA");
}
await browser.close();
console.log(`\n${failed ? "MAP FLOW FAILED" : "MAP FLOW PASSED"}: ${pass} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
