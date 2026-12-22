/**
 * Order lifecycle PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED (or CANCELLED).
 *
 * Status is DERIVED from time since placement instead of being advanced by a background worker
 * (serverless hosting has none). That makes the "simulator" deterministic, stateless and unit-testable.
 * Simulated minutes run faster than wall-clock: 1 real second = SIM_SPEED simulated seconds.
 */
export const STATUSES = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"] as const;
export type OrderStatus = (typeof STATUSES)[number] | "CANCELLED";

export const DEFAULT_SIM_SPEED = 6;
export const simSpeed = () => {
  const v = Number(process.env.SIM_SPEED);
  return Number.isFinite(v) && v > 0 ? v : DEFAULT_SIM_SPEED;
};

/** Simulated-minute offsets (from placement) at which each status begins. DELIVERED lands exactly on the promised ETA. */
export function thresholds(prepMinutes: number, travelMinutes: number) {
  return {
    PLACED: 0,
    ACCEPTED: 1,
    PREPARING: 2,
    OUT_FOR_DELIVERY: prepMinutes,
    DELIVERED: prepMinutes + travelMinutes,
  } as const;
}

export interface LifecycleInput {
  placedAt: Date;
  cancelledAt: Date | null;
  prepMinutes: number;
  travelMinutes: number;
}

export function simMinutesElapsed(placedAt: Date, now: Date, speed = simSpeed()): number {
  return Math.max(0, ((now.getTime() - placedAt.getTime()) / 1000) * speed) / 60;
}

export function statusAt(o: LifecycleInput, now = new Date(), speed = simSpeed()): OrderStatus {
  if (o.cancelledAt) return "CANCELLED";
  const t = simMinutesElapsed(o.placedAt, now, speed);
  const th = thresholds(o.prepMinutes, o.travelMinutes);
  let status: OrderStatus = "PLACED";
  for (const s of STATUSES) if (t >= th[s]) status = s;
  return status;
}

/** Customers can cancel until the order leaves the restaurant. */
export const CANCELLABLE: ReadonlySet<OrderStatus> = new Set(["PLACED", "ACCEPTED", "PREPARING"]);

export function etaRemainingMinutes(o: LifecycleInput, now = new Date(), speed = simSpeed()): number {
  const th = thresholds(o.prepMinutes, o.travelMinutes);
  return Math.max(0, Math.ceil(th.DELIVERED - simMinutesElapsed(o.placedAt, now, speed)));
}

/** Wall-clock times each stage begins (for tracking UIs / SSE). */
export function timelineAt(o: LifecycleInput, speed = simSpeed()) {
  const th = thresholds(o.prepMinutes, o.travelMinutes);
  return STATUSES.map((s) => ({
    status: s,
    at: new Date(o.placedAt.getTime() + ((th[s] * 60) / speed) * 1000).toISOString(),
  }));
}
