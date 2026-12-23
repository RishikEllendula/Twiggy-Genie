import { describe, expect, it } from "vitest";
import { classify, getWeather, weatherPrompt } from "@/core/weather";

describe("weather", () => {
  it("classifies rain codes first, then temperature", () => {
    expect(classify(30, 61)).toBe("rainy");
    expect(classify(30, 95)).toBe("rainy");
    expect(classify(36, 0)).toBe("hot");
    expect(classify(12, 0)).toBe("cold");
    expect(classify(26, 1)).toBe("pleasant");
  });
  it("returns null (no hint) when the API fails or times out", async () => {
    const boom = (async () => { throw new Error("offline"); }) as unknown as typeof fetch;
    expect(await getWeather("Mumbai", boom)).toBeNull();
    expect(weatherPrompt("Mumbai", null)).toBe("");
  });
  it("parses a good response and builds a prompt from numbers only", async () => {
    const ok = (async () => ({ ok: true, json: async () => ({ current: { temperature_2m: 27.4, weather_code: 63, relative_humidity_2m: 90 } }) })) as unknown as typeof fetch;
    const w = await getWeather("Delhi", ok);
    expect(w).toEqual({ tempC: 27, label: "rainy", humid: true });
    expect(weatherPrompt("Delhi", w)).toContain("raining");
  });
  it("unknown city gives no weather", async () => {
    expect(await getWeather("Atlantis")).toBeNull();
  });
});
