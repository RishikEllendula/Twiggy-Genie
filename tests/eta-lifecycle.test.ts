import { describe, it, expect } from "vitest";
import { haversineKm, travelMinutes, etaMinutes } from "@/core/eta";
import { statusAt, etaRemainingMinutes, thresholds, CANCELLABLE, timelineAt } from "@/core/lifecycle";
import { cartHash } from "@/core/cart";
import type { Dish } from "@/db/schema";

describe("ETA", () => {
  it("haversine: Bengaluru ↔ Mumbai is ~840 km, same point is 0", () => {
    const d = haversineKm(12.9716, 77.5946, 19.076, 72.8777);
    expect(d).toBeGreaterThan(820);
    expect(d).toBeLessThan(860);
    expect(haversineKm(10, 10, 10, 10)).toBe(0);
  });
  it("travel = distance / 25 km/h, rounded up, min 1", () => {
    expect(travelMinutes(0)).toBe(1);
    expect(travelMinutes(5)).toBe(12); // 12 min exactly
    expect(travelMinutes(5.1)).toBe(13);
  });
  it("ETA = prep + travel", () => expect(etaMinutes(15, 5)).toBe(27));
});

describe("lifecycle (derived from time)", () => {
  const placedAt = new Date("2026-01-01T12:00:00Z");
  const o = { placedAt, cancelledAt: null, prepMinutes: 20, travelMinutes: 10 };
  const at = (sec: number) => new Date(placedAt.getTime() + sec * 1000);
  // speed 60 => 1 real second = 1 simulated minute
  it("walks PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED", () => {
    expect(statusAt(o, at(0), 60)).toBe("PLACED");
    expect(statusAt(o, at(1), 60)).toBe("ACCEPTED");
    expect(statusAt(o, at(2), 60)).toBe("PREPARING");
    expect(statusAt(o, at(19), 60)).toBe("PREPARING");
    expect(statusAt(o, at(20), 60)).toBe("OUT_FOR_DELIVERY");
    expect(statusAt(o, at(29), 60)).toBe("OUT_FOR_DELIVERY");
    expect(statusAt(o, at(30), 60)).toBe("DELIVERED");
    expect(statusAt(o, at(9999), 60)).toBe("DELIVERED");
  });
  it("DELIVERED lands exactly on the promised ETA (prep + travel)", () => {
    expect(thresholds(20, 10).DELIVERED).toBe(30);
  });
  it("cancelled always wins", () => {
    expect(statusAt({ ...o, cancelledAt: at(1) }, at(9999), 60)).toBe("CANCELLED");
  });
  it("can be cancelled only before leaving the restaurant", () => {
    expect(CANCELLABLE.has("PLACED")).toBe(true);
    expect(CANCELLABLE.has("PREPARING")).toBe(true);
    expect(CANCELLABLE.has("OUT_FOR_DELIVERY")).toBe(false);
    expect(CANCELLABLE.has("DELIVERED")).toBe(false);
  });
  it("ETA remaining counts down to 0", () => {
    expect(etaRemainingMinutes(o, at(0), 60)).toBe(30);
    expect(etaRemainingMinutes(o, at(10), 60)).toBe(20);
    expect(etaRemainingMinutes(o, at(100), 60)).toBe(0);
  });
  it("timeline has five stages in order", () => {
    expect(timelineAt(o, 60).map((t) => t.status)).toEqual(["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"]);
  });
});

describe("cart hash (what a confirmation id is bound to)", () => {
  const d = (id: string, price = 100): Dish => ({
    id, restaurantId: "R1", name: "x", vegType: "veg", jainFriendly: true, spiceLevel: 1, allergens: [], price, prepMinutes: 10, rating: 4,
  });
  const u = { lat: 1, lng: 2 };
  it("same cart → same hash regardless of line order", () => {
    const a = cartHash(u, "R1", [{ dish: d("D1"), quantity: 1 }, { dish: d("D2"), quantity: 2 }]);
    const b = cartHash(u, "R1", [{ dish: d("D2"), quantity: 2 }, { dish: d("D1"), quantity: 1 }]);
    expect(a).toBe(b);
  });
  it("changing quantity, dish, price or delivery point changes the hash", () => {
    const base = cartHash(u, "R1", [{ dish: d("D1"), quantity: 1 }]);
    expect(cartHash(u, "R1", [{ dish: d("D1"), quantity: 2 }])).not.toBe(base);
    expect(cartHash(u, "R1", [{ dish: d("D9"), quantity: 1 }])).not.toBe(base);
    expect(cartHash(u, "R1", [{ dish: d("D1", 999), quantity: 1 }])).not.toBe(base);
    expect(cartHash({ lat: 1, lng: 3 }, "R1", [{ dish: d("D1"), quantity: 1 }])).not.toBe(base);
  });
});
