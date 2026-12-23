/**
 * GUARDRAILS: the safety rules, enforced in code (not in the prompt).
 * Every path that can put food in a cart or place an order goes through these pure functions,
 * so a forgetful LLM, a different MCP client or an injected restaurant description cannot bypass them.
 */
import type { Dish, Restaurant } from "@/db/schema";
import { normalizeAllergen, type Diet } from "./profile";

export const HIGH_VALUE_THRESHOLD = 2000; // rupees: strictly ABOVE this needs a second explicit confirmation
export const MAX_QTY_PER_LINE = 50;
export const CONFIRMATION_TTL_MS = 5 * 60 * 1000;

export type ViolationCode =
  | "ALLERGEN"
  | "DIET"
  | "RESTAURANT_CLOSED"
  | "OUT_OF_AREA"
  | "DIFFERENT_RESTAURANT"
  | "BAD_QUANTITY"
  | "DISH_NOT_FOUND"
  | "EMPTY_CART"
  | "OVER_LIMIT"
  | "CONFIRMATION_INVALID"
  | "CONFIRMATION_EXPIRED"
  | "CONFIRMATION_USED"
  | "CART_CHANGED"
  | "HIGH_VALUE_NOT_CONFIRMED"
  | "ORDER_NOT_FOUND"
  | "NOT_CANCELLABLE"
  | "RESTAURANT_NOT_FOUND"
  | "INTERNAL_ERROR";

export interface Violation {
  code: ViolationCode;
  message: string;
  dish_id?: string;
}

export interface Eater {
  diet: string;
  allergens: string[];
  city: string;
}

const DIET_LABEL: Record<string, string> = {
  veg: "vegetarian",
  jain: "Jain",
  eggetarian: "eggetarian (veg + egg)",
  nonveg: "non-vegetarian",
};

/** veg → veg only; jain → veg AND jain-friendly; eggetarian → veg or egg; nonveg → anything. */
export function dietAllows(diet: string, dish: Pick<Dish, "vegType" | "jainFriendly">): boolean {
  switch (diet as Diet) {
    case "veg":
      return dish.vegType === "veg";
    case "jain":
      return dish.vegType === "veg" && dish.jainFriendly;
    case "eggetarian":
      return dish.vegType === "veg" || dish.vegType === "egg";
    case "nonveg":
      return true;
    default:
      // Unknown diet: fail closed to the strictest reading.
      return dish.vegType === "veg" && dish.jainFriendly;
  }
}

/** Allergens on the dish that appear in the user's list (strict: any single match blocks). */
export function allergenHits(userAllergens: string[], dishAllergens: string[]): string[] {
  const mine = new Set(userAllergens.map(normalizeAllergen));
  return [...new Set(dishAllergens.map(normalizeAllergen))].filter((a) => mine.has(a));
}

export function dishViolations(eater: Pick<Eater, "diet" | "allergens">, dish: Dish): Violation[] {
  const out: Violation[] = [];
  const hits = allergenHits(eater.allergens, dish.allergens);
  if (hits.length) {
    out.push({
      code: "ALLERGEN",
      dish_id: dish.id,
      message: `"${dish.name}" (${dish.id}) contains ${hits.join(", ")}, which is on your allergen list.`,
    });
  }
  if (!dietAllows(eater.diet, dish)) {
    const kind = dish.vegType === "nonveg" ? "non-vegetarian" : dish.vegType === "egg" ? "egg-containing" : "not Jain-friendly";
    out.push({
      code: "DIET",
      dish_id: dish.id,
      message: `"${dish.name}" (${dish.id}) is ${kind}, which does not fit your ${DIET_LABEL[eater.diet] ?? eater.diet} diet.`,
    });
  }
  return out;
}

export function restaurantViolations(eater: Pick<Eater, "city">, r: Restaurant): Violation[] {
  const out: Violation[] = [];
  if (!r.isOpen) {
    out.push({ code: "RESTAURANT_CLOSED", message: `${r.name} (${r.id}) is closed right now and cannot take orders.` });
  }
  if (r.city !== eater.city) {
    out.push({
      code: "OUT_OF_AREA",
      message: `${r.name} (${r.id}) is in ${r.city}; your delivery address is in ${eater.city}, so it cannot deliver to you.`,
    });
  }
  return out;
}

export function quantityViolation(q: unknown): Violation | null {
  if (typeof q !== "number" || !Number.isInteger(q) || q < 1 || q > MAX_QTY_PER_LINE) {
    return { code: "BAD_QUANTITY", message: `Quantity must be a whole number between 1 and ${MAX_QTY_PER_LINE}.` };
  }
  return null;
}

export const isHighValue = (total: number) => total > HIGH_VALUE_THRESHOLD;

/** Full pre-order check of a cart: used again at preview AND at place time (profile/restaurant may change). */
export function validateCartLines(
  eater: Eater,
  restaurant: Restaurant | null,
  lines: { dish: Dish; quantity: number }[],
): Violation[] {
  if (!restaurant || lines.length === 0) return [{ code: "EMPTY_CART", message: "Your cart is empty." }];
  const out: Violation[] = [...restaurantViolations(eater, restaurant)];
  for (const { dish, quantity } of lines) {
    if (dish.restaurantId !== restaurant.id) {
      out.push({ code: "DIFFERENT_RESTAURANT", dish_id: dish.id, message: `"${dish.name}" is not from ${restaurant.name}.` });
    }
    out.push(...dishViolations(eater, dish));
    const q = quantityViolation(quantity);
    if (q) out.push(q);
  }
  return out;
}
