/** Find CC-licensed photo candidates on Wikimedia Commons for each dish/cuisine. Writes scripts/images/candidates.json. */
import { writeFileSync, existsSync, readFileSync } from "node:fs";
const UA = "TwiggyGenieStudentProject/1.0 (educational hackathon project)";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const QUERIES = JSON.parse(readFileSync("scripts/images/queries.json", "utf8"));
const OK = /^(CC0|Public domain|PD|CC[ -]BY(?:-SA)?[ -]?\d?\.?\d?|Attribution)/i;
const OUT = "scripts/images/candidates.json";
const res = existsSync(OUT) ? JSON.parse(readFileSync(OUT, "utf8")) : {};
async function api(params, tries = 5) {
  for (let i = 0; i < tries; i++) {
    let j = {};
    try {
      const r = await fetch("https://commons.wikimedia.org/w/api.php?" + new URLSearchParams({ format: "json", ...params }), { headers: { "User-Agent": UA } });
      j = await r.json();
    } catch { j = { error: "net" }; }
    if (!j.error) return j;
    await sleep(2500 * (i + 1));
  }
  return {};
}
for (const [slug, q] of Object.entries(QUERIES)) {
  if (res[slug]?.length) continue;
  const j = await api({ action: "query", generator: "search", gsrnamespace: "6", gsrsearch: `${q} filetype:bitmap`, gsrlimit: "8", prop: "imageinfo", iiprop: "url|extmetadata|size|mime", iiurlwidth: "900" });
  const pages = Object.values(j.query?.pages ?? {}).sort((a, b) => a.index - b.index);
  res[slug] = pages.map((p) => {
    const ii = p.imageinfo?.[0]; const m = ii?.extmetadata ?? {};
    return { title: p.title, thumb: ii?.thumburl, w: ii?.width, h: ii?.height, mime: ii?.mime, license: m.LicenseShortName?.value, author: (m.Artist?.value ?? "").replace(/<[^>]+>/g, "").trim(), page: ii?.descriptionurl };
  }).filter((c) => c.thumb && /jpeg|png/.test(c.mime ?? "") && c.w >= 700 && OK.test(c.license ?? ""));
  console.log(slug.padEnd(28), res[slug].length, res[slug][0]?.title ?? "-");
  writeFileSync(OUT, JSON.stringify(res, null, 1));
  await sleep(2000);
}
