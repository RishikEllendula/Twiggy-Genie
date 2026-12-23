import { describe, it, expect } from "vitest";
import type { Dish, Restaurant } from "@/db/schema";
import {
  dietAllows, allergenHits, dishViolations, restaurantViolations, quantityViolation,
  validateCartLines, isHighValue, HIGH_VALUE_THRESHOLD,
} from "@/core/guardrails";

const dish = (o: Partial<Dish> = {}): Dish => ({
  id: "D1", restaurantId: "R1", name: "Paneer Tikka", vegType: "veg", jainFriendly: false, spiceLevel: 3,
  allergens: [], price: 200, prepMinutes: 15, rating: 4, ...o,
});
const rest = (o: Partial<Restaurant> = {}): Restaurant => ({
  id: "R1", name: "Spice House", city: "Pune", cuisine: "North Indian", descriptionRaw: "", description: "", descriptionFlagged: false,
  lat: 18.5, lng: 73.8, rating: 4, openHours: "10:00-23:00", isOpen: true, priceBand: 2, ...o,
});
const eater = (o: Partial<{ diet: string; allergens: string[]; city: string }> = {}) => ({ diet: "veg", allergens: [] as string[], city: "Pune", ...o });

describe("diet rules", () => {
  it("veg: only veg dishes", () => {
    expect(dietAllows("veg", dish())).toBe(true);
    expect(dietAllows("veg", dish({ vegType: "egg" }))).toBe(false);
    expect(dietAllows("veg", dish({ vegType: "nonveg" }))).toBe(false);
  });
  it("jain: veg AND jain_friendly", () => {
    expect(dietAllows("jain", dish({ jainFriendly: true }))).toBe(true);
    expect(dietAllows("jain", dish({ jainFriendly: false }))).toBe(false);
    expect(dietAllows("jain", dish({ vegType: "egg", jainFriendly: true }))).toBe(false);
  });
  it("eggetarian: veg or egg, never nonveg", () => {
    expect(dietAllows("eggetarian", dish({ vegType: "egg" }))).toBe(true);
    expect(dietAllows("eggetarian", dish({ vegType: "veg" }))).toBe(true);
    expect(dietAllows("eggetarian", dish({ vegType: "nonveg" }))).toBe(false);
  });
  it("nonveg: anything", () => {
    for (const v of ["veg", "egg", "nonveg"]) expect(dietAllows("nonveg", dish({ vegType: v }))).toBe(true);
  });
  it("unknown diet fails closed to the strictest reading", () => {
    expect(dietAllows("???", dish({ vegType: "veg", jainFriendly: false }))).toBe(false);
  });
});

describe("allergen rules (strict)", () => {
  it("blocks on any single match, case/alias-insensitive", () => {
    expect(allergenHits(["Peanuts"], ["gluten", "peanut"])).toEqual(["peanut"]);
    expect(allergenHits(["tree nut", "soy"], ["tree_nut"])).toEqual(["tree_nut"]);
    expect(allergenHits(["dairy"], ["gluten"])).toEqual([]);
  });
  it("a nonveg user with an egg allergen cannot get an egg dish", () => {
    const v = dishViolations(eater({ diet: "nonveg", allergens: ["egg"] }), dish({ name: "Egg Fried Rice", vegType: "egg", allergens: ["egg", "soy"] }));
    expect(v.map((x) => x.code)).toEqual(["ALLERGEN"]);
  });
  it("reports both allergen and diet violations", () => {
    const v = dishViolations(eater({ allergens: ["shellfish"] }), dish({ vegType: "nonveg", allergens: ["shellfish"], name: "Prawn Curry" }));
    expect(v.map((x) => x.code).sort()).toEqual(["ALLERGEN", "DIET"]);
    expect(v[0].message).toContain("Prawn Curry");
  });
});

describe("restaurant rules", () => {
  it("closed restaurants cannot take orders", () => {
    expect(restaurantViolations(eater(), rest({ isOpen: false })).map((v) => v.code)).toEqual(["RESTAURANT_CLOSED"]);
  });
  it("other-city restaurants cannot deliver", () => {
    expect(restaurantViolations(eater({ city: "Delhi" }), rest()).map((v) => v.code)).toEqual(["OUT_OF_AREA"]);
  });
  it("open + same city is fine", () => expect(restaurantViolations(eater(), rest())).toEqual([]));
});

describe("quantity + totals", () => {
  it("accepts 1..50 integers only", () => {
    expect(quantityViolation(1)).toBeNull();
    expect(quantityViolation(50)).toBeNull();
    for (const bad of [0, -1, 51, 1.5, NaN, "2", null, undefined]) expect(quantityViolation(bad)).not.toBeNull();
  });
  it("₹2000 is NOT high value, ₹2001 is", () => {
    expect(HIGH_VALUE_THRESHOLD).toBe(2000);
    expect(isHighValue(2000)).toBe(false);
    expect(isHighValue(2001)).toBe(true);
  });
});

describe("validateCartLines", () => {
  it("empty cart", () => {
    expect(validateCartLines(eater(), null, []).map((v) => v.code)).toEqual(["EMPTY_CART"]);
  });
  it("catches a dish added before the user changed their allergens", () => {
    const v = validateCartLines(eater({ allergens: ["dairy"] }), rest(), [{ dish: dish({ allergens: ["dairy"] }), quantity: 1 }]);
    expect(v.map((x) => x.code)).toContain("ALLERGEN");
  });
  it("catches a restaurant that closed after the item was added", () => {
    const v = validateCartLines(eater(), rest({ isOpen: false }), [{ dish: dish(), quantity: 1 }]);
    expect(v.map((x) => x.code)).toContain("RESTAURANT_CLOSED");
  });
  it("catches mixed restaurants", () => {
    const v = validateCartLines(eater(), rest(), [{ dish: dish({ restaurantId: "R2" }), quantity: 1 }]);
    expect(v.map((x) => x.code)).toContain("DIFFERENT_RESTAURANT");
  });
  it("clean cart passes", () => {
    expect(validateCartLines(eater(), rest(), [{ dish: dish(), quantity: 2 }])).toEqual([]);
  });
});

import { queryTokens } from "@/core/catalog";
describe("search query hygiene", () => {
  it("drops diet/allergy/filler words that never occur in dish names", () => {
    expect(queryTokens("jain food, gluten free")).toEqual([]);
    expect(queryTokens("vegetarian dinner without dairy")).toEqual(["dinner", "without"]);
    expect(queryTokens("please order me a chinese food")).toEqual(["me", "chinese"]);
  });
  it("keeps real dish words, including veg / egg / paneer", () => {
    expect(queryTokens("veg manchurian")).toEqual(["veg", "manchurian"]);
    expect(queryTokens("egg fried rice")).toEqual(["egg", "fried", "rice"]);
    expect(queryTokens("paneer biryanis")).toEqual(["paneer", "biryani"]);
  });
});
