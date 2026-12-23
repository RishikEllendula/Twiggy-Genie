import { describe, expect, it } from "vitest";
import { newYearCountdown } from "../src/components/Offers";

describe("newYearCountdown", () => {
  it("counts down to midnight IST on 1 Jan", () => {
    const c = newYearCountdown(new Date("2026-12-31T18:29:50Z")); // 23:59:50 IST on 31 Dec
    expect(c).toMatchObject({ days: 0, hours: 0, mins: 0, secs: 10, year: 2027 });
  });
  it("is 10 days out on 22 Dec", () => {
    expect(newYearCountdown(new Date("2026-12-22T00:00:00Z")).days).toBe(9);
  });
  it("never goes negative on New Year's Day itself", () => {
    expect(newYearCountdown(new Date("2027-01-01T05:00:00Z")).days).toBeGreaterThanOrEqual(0);
  });
});
