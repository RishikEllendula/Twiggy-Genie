import { describe, it, expect } from "vitest";
import { evalProfileInput, signupInput, normalizeAllergens, normalizeDiet, resolveLocation } from "@/core/profile";
import { hashToken, newToken } from "@/core/auth";

describe("diet / allergen normalisation", () => {
  it("maps diet aliases", () => {
    expect(normalizeDiet("Non-Veg")).toBe("nonveg");
    expect(normalizeDiet("vegetarian")).toBe("veg");
    expect(normalizeDiet("eggetarian")).toBe("eggetarian");
    expect(normalizeDiet("keto")).toBeNull();
  });
  it("maps allergen aliases and dedupes", () => {
    expect(normalizeAllergens(["Peanuts", "peanut", "Tree Nut", "milk"])).toEqual(["peanut", "tree_nut", "dairy"]);
  });
});

describe("eval token profile (contract)", () => {
  it("accepts the documented payload", () => {
    const r = evalProfileInput.parse({ diet: "jain", allergens: ["gluten"], city: "Mumbai", budget: 500 });
    expect(r).toMatchObject({ diet: "jain", allergens: ["gluten"], city: "Mumbai", budget: 500 });
  });
  it("accepts every documented diet", () => {
    for (const d of ["veg", "jain", "eggetarian", "nonveg"]) {
      expect(evalProfileInput.parse({ diet: d, allergens: [], city: "Delhi" }).diet).toBe(d);
    }
  });
  it("is forgiving: defaults and null allergens", () => {
    const r = evalProfileInput.parse({ allergens: null });
    expect(r).toMatchObject({ diet: "veg", city: "Bengaluru", budget: 500, allergens: [] });
  });
  it("rejects an unknown diet or city", () => {
    expect(evalProfileInput.safeParse({ diet: "carnivore" }).success).toBe(false);
    expect(evalProfileInput.safeParse({ city: "Atlantis" }).success).toBe(false);
  });
});

describe("signup validation", () => {
  it("requires a real email and 8+ char password", () => {
    const base = { diet: "veg", allergens: [], city: "Pune" };
    expect(signupInput.safeParse({ ...base, email: "a@b.co", password: "12345678" }).success).toBe(true);
    expect(signupInput.safeParse({ ...base, email: "nope", password: "12345678" }).success).toBe(false);
    expect(signupInput.safeParse({ ...base, email: "a@b.co", password: "short" }).success).toBe(false);
  });
});

describe("location + tokens", () => {
  it("defaults the delivery point to the city centre", () => {
    expect(resolveLocation({ city: "Pune" })).toMatchObject({ lat: 18.5204, lng: 73.8567 });
  });
  it("tokens are unique, prefixed and hashed deterministically", () => {
    const a = newToken(), b = newToken();
    expect(a).not.toBe(b);
    expect(a.startsWith("tg_")).toBe(true);
    expect(hashToken(a)).toBe(hashToken(a));
    expect(hashToken(a)).not.toBe(a);
  });
});

import { nearestCity, serviceAreaProblem, CITY_CENTERS } from "../src/core/profile";
describe("service area", () => {
  it("accepts a pin near the city centre and rejects one far away", () => {
    expect(serviceAreaProblem("Pune", CITY_CENTERS.Pune.lat + 0.05, CITY_CENTERS.Pune.lng)).toBeNull();
    expect(serviceAreaProblem("Pune", 28.6, 77.2)).toMatch(/Delhi/);
    expect(serviceAreaProblem("Pune", 0, 0)).toMatch(/outside our delivery areas/);
  });
  it("finds the nearest city", () => {
    expect(nearestCity(12.95, 77.6).city).toBe("Bengaluru");
  });
});
