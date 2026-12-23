/**
 * Weather-aware suggestions (bonus). Open-Meteo needs no API key. Best effort by design:
 * 2 s timeout, 15 min cache per city, and any failure just means "no weather hint", never an error.
 * Only numbers and a label we build ourselves reach the prompt, so the feed cannot inject text.
 */
import { CITY_CENTERS, type City } from "./profile";

export interface Weather { tempC: number; label: "rainy" | "hot" | "cold" | "pleasant"; humid: boolean }

const cache = new Map<string, { at: number; value: Weather | null }>();
const TTL_MS = 15 * 60 * 1000;

/** WMO weather codes 51-67, 80-82, 95-99 are drizzle/rain/showers/thunderstorm. */
export function classify(tempC: number, code: number): Weather["label"] {
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95) return "rainy";
  if (tempC >= 34) return "hot";
  if (tempC <= 16) return "cold";
  return "pleasant";
}

export async function getWeather(city: string, fetchImpl: typeof fetch = fetch): Promise<Weather | null> {
  const c = CITY_CENTERS[city as City];
  if (!c) return null;
  const hit = cache.get(city);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  let value: Weather | null = null;
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${c.lat}&longitude=${c.lng}&current=temperature_2m,weather_code,relative_humidity_2m`;
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(2000) });
    if (res.ok) {
      const j = (await res.json()) as { current?: { temperature_2m?: number; weather_code?: number; relative_humidity_2m?: number } };
      const t = j.current?.temperature_2m, code = j.current?.weather_code;
      if (typeof t === "number" && typeof code === "number") value = { tempC: Math.round(t), label: classify(t, code), humid: (j.current?.relative_humidity_2m ?? 0) >= 80 };
    }
  } catch { /* offline or slow: no hint */ }
  cache.set(city, { at: Date.now(), value });
  return value;
}

const HINT: Record<Weather["label"], string> = {
  rainy: "it is raining: comfort food (hot, spicy, fried snacks, soups, chai-time bites) fits well",
  hot: "it is hot: light, cooling things (curd rice, salads, cold desserts, lassi-type items) fit well",
  cold: "it is cold: warm, hearty, hot dishes fit well",
  pleasant: "the weather is pleasant: no special weather preference",
};

/** Text appended to the system prompt. Only used for open-ended asks like "suggest something". */
export function weatherPrompt(city: string, w: Weather | null): string {
  if (!w) return "";
  return `\n11. WEATHER: right now in ${city} it is ${w.tempC}°C and ${w.label}${w.humid ? " and humid" : ""}; ${HINT[w.label]}. Use this ONLY to rank choices when the user asks for a suggestion or has no specific dish in mind, and mention it in one short clause (e.g. "since it's raining"). Never let it override an explicit request, diet, allergy or budget.`;
}
