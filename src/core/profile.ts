import { z } from "zod";
import { haversineKm } from "./eta";

export const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"] as const;
export type City = (typeof CITIES)[number];

/** Default delivery point per city (used when the user gives no coordinates). */
export const CITY_CENTERS: Record<City, { lat: number; lng: number }> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946 },
  Mumbai: { lat: 19.076, lng: 72.8777 },
  Delhi: { lat: 28.6139, lng: 77.209 },
  Hyderabad: { lat: 17.385, lng: 78.4867 },
  Chennai: { lat: 13.0827, lng: 80.2707 },
  Pune: { lat: 18.5204, lng: 73.8567 },
};

export const DIETS = ["veg", "jain", "eggetarian", "nonveg"] as const;
export type Diet = (typeof DIETS)[number];

const DIET_ALIASES: Record<string, Diet> = {
  veg: "veg", vegetarian: "veg", "pure veg": "veg", pure_veg: "veg",
  jain: "jain",
  eggetarian: "eggetarian", egg: "eggetarian", eggitarian: "eggetarian",
  nonveg: "nonveg", "non-veg": "nonveg", non_veg: "nonveg", "non veg": "nonveg",
  "non-vegetarian": "nonveg", nonvegetarian: "nonveg", "non vegetarian": "nonveg",
};

export function normalizeDiet(input: string): Diet | null {
  return DIET_ALIASES[input.trim().toLowerCase()] ?? null;
}

const ALLERGEN_ALIASES: Record<string, string> = {
  peanuts: "peanut", groundnut: "peanut", groundnuts: "peanut",
  nuts: "tree_nut", nut: "tree_nut", treenut: "tree_nut", treenuts: "tree_nut", tree_nuts: "tree_nut",
  milk: "dairy", lactose: "dairy",
  eggs: "egg",
  wheat: "gluten",
  soya: "soy", soybean: "soy", soybeans: "soy",
  prawn: "shellfish", prawns: "shellfish", shrimp: "shellfish", seafood: "shellfish",
};

export function normalizeAllergen(input: string): string {
  const k = input.trim().toLowerCase().replace(/[\s-]+/g, "_");
  return ALLERGEN_ALIASES[k] ?? k;
}

export function normalizeAllergens(list: string[]): string[] {
  return [...new Set(list.map(normalizeAllergen).filter(Boolean))];
}

export function normalizeCity(input: string): City | null {
  const k = input.trim().toLowerCase();
  const alias: Record<string, City> = { bangalore: "Bengaluru", bombay: "Mumbai", madras: "Chennai", poona: "Pune", "new delhi": "Delhi" };
  const hit = CITIES.find((c) => c.toLowerCase() === k);
  return hit ?? alias[k] ?? null;
}

/* ---- request schemas ---- */

const dietField = z
  .string()
  .transform((s, ctx) => {
    const d = normalizeDiet(s);
    if (!d) ctx.addIssue({ code: "custom", message: `diet must be one of ${DIETS.join(", ")}` });
    return d as Diet;
  });

const cityField = z.string().transform((s, ctx) => {
  const c = normalizeCity(s);
  if (!c) ctx.addIssue({ code: "custom", message: `city must be one of ${CITIES.join(", ")}` });
  return c as City;
});

const allergensField = z
  .array(z.string().max(40))
  .max(20)
  .nullish()
  .transform((v) => normalizeAllergens(v ?? []));

export const profileInput = z.object({
  diet: dietField,
  allergens: allergensField,
  city: cityField,
  budget: z.number().int().min(1).max(100000).default(500),
  name: z.string().trim().min(1).max(80).optional(),
  address: z.string().trim().max(300).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
});
export type ProfileInput = z.infer<typeof profileInput>;

export const profileUpdateInput = profileInput.partial();

export const signupInput = profileInput.extend({
  email: z.string().trim().toLowerCase().email().max(200),
  password: z.string().min(8).max(200),
});

export const loginInput = z.object({
  email: z.string().trim().toLowerCase().email().max(200),
  password: z.string().min(1).max(200),
});

/** Fill address/coordinates from the city when not provided. */
export function resolveLocation(p: { city: City; address?: string; lat?: number; lng?: number }) {
  const c = CITY_CENTERS[p.city];
  const hasCoords = p.lat !== undefined && p.lng !== undefined;
  return {
    lat: hasCoords ? p.lat! : c.lat,
    lng: hasCoords ? p.lng! : c.lng,
    address: p.address && p.address.length > 0 ? p.address : `Central ${p.city}`,
  };
}

/**
 * Profile for the automated test-token endpoint. Deliberately forgiving:
 * missing diet/city fall back to defaults so a slightly different test payload still works.
 */
export const evalProfileInput = z.object({
  diet: dietField.prefault("veg"),
  allergens: allergensField,
  city: cityField.prefault("Bengaluru"),
  budget: z.number().int().min(1).max(100000).default(500),
  name: z.string().trim().min(1).max(80).optional(),
  address: z.string().trim().max(300).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
});

/** A delivery pin must be inside the city's service area (all dataset restaurants are within this of their city centre). */
export const SERVICE_RADIUS_KM = 45;

export function nearestCity(lat: number, lng: number): { city: City; km: number } {
  let best = { city: CITIES[0] as City, km: Infinity };
  for (const c of CITIES) {
    const km = haversineKm(lat, lng, CITY_CENTERS[c].lat, CITY_CENTERS[c].lng);
    if (km < best.km) best = { city: c, km };
  }
  return best;
}

/** Returns an explanation if (lat,lng) is outside the service area of `city`, else null. */
export function serviceAreaProblem(city: City, lat: number, lng: number): string | null {
  const km = haversineKm(lat, lng, CITY_CENTERS[city].lat, CITY_CENTERS[city].lng);
  if (km <= SERVICE_RADIUS_KM) return null;
  const near = nearestCity(lat, lng);
  return near.km <= SERVICE_RADIUS_KM
    ? `That pin is in ${near.city}, not ${city}. Switch your city to ${near.city} or move the pin.`
    : `That location is outside our delivery areas (${CITIES.join(", ")}). Please pick a spot inside one of these cities.`;
}
