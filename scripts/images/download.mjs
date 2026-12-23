/** Download the chosen candidates (picks.json overrides index 0), resize, and write src/data/credits.json. */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import sharp from "sharp";
const UA = "TwiggyGenieStudentProject/1.0 (educational hackathon project)";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cands = JSON.parse(readFileSync("scripts/images/candidates.json", "utf8"));
const picks = existsSync("scripts/images/picks.json") ? JSON.parse(readFileSync("scripts/images/picks.json", "utf8")) : {};
// cuisines without their own photo reuse a dish photo
const ALIAS = { "c-biryani": "hyderabadi-chicken-biryani", "c-seafood": "prawn-curry", "c-south-indian": "masala-dosa", "c-chinese": "veg-hakka-noodles", "c-desserts": "gulab-jamun", "c-north-indian": "paneer-butter-masala" };
mkdirSync("public/img/dishes", { recursive: true }); mkdirSync("public/img/cuisines", { recursive: true });
mkdirSync("scripts/images/raw", { recursive: true });
const credits = {};
for (const slug of Object.keys(cands)) {
  const src = ALIAS[slug] ?? slug;
  const list = cands[src] ?? [];
  const c = list[picks[src] ?? 0];
  if (!c) { console.log("NO PHOTO", slug); continue; }
  const dest = `${slug.startsWith("c-") ? "cuisines" : "dishes"}/${slug}.jpg`;
  const raw = `scripts/images/raw/${src}.jpg`;
  if (!existsSync(raw)) {
    for (let t = 0; t < 6; t++) {
      const r = await fetch(c.thumb, { headers: { "User-Agent": UA } });
      if (r.ok) { writeFileSync(raw, Buffer.from(await r.arrayBuffer())); break; }
      await sleep(3000 * (t + 1));
    }
    await sleep(1500);
  }
  if (!existsSync(raw)) { console.log("DOWNLOAD FAILED", slug); continue; }
  await sharp(raw).rotate().resize({ width: 800, height: 600, fit: "cover", position: "attention" }).jpeg({ quality: 80, mozjpeg: true }).toFile(`public/img/${dest}`);
  credits[dest] = { title: c.title.replace(/^File:/, ""), author: c.author || "Unknown", license: c.license, page: c.page };
  console.log("ok", dest);
}
mkdirSync("src/data", { recursive: true });
writeFileSync("src/data/credits.json", JSON.stringify(credits, null, 1));
