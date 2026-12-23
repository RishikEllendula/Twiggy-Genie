/** Photo + label helpers. Photos live in /public/img (Wikimedia Commons, credited on /credits). */

export const CUISINE_SLUG: Record<string, string> = {
  Biryani: "c-biryani", Chinese: "c-chinese", Desserts: "c-desserts", Healthy: "c-healthy",
  "North Indian": "c-north-indian", Seafood: "c-seafood", "South Indian": "c-south-indian", "Street Food": "c-street-food",
};

/** Strip the size suffix: "Gulab Jamun (Regular)" -> { base: "Gulab Jamun", size: "Regular" } */
export function splitSize(name: string) {
  const m = name.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
  return m ? { base: m[1], size: m[2] } : { base: name, size: "" };
}
export const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export const dishPhoto = (name: string) => `/img/dishes/${slugify(splitSize(name).base)}.jpg`;
export const cuisinePhoto = (cuisine: string) => `/img/cuisines/${CUISINE_SLUG[cuisine] ?? "c-north-indian"}.jpg`;

/** Restaurants of one cuisine share a few photos; a stable hash picks the framing so a list does not look repeated. */
export function restaurantCover(id: string, cuisine: string) {
  let h = 0; for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const pos = ["30% 40%", "70% 60%", "50% 30%", "40% 70%", "60% 45%"][h % 5];
  return { src: cuisinePhoto(cuisine), position: pos, scale: 1 + (h % 3) * 0.08 };
}
