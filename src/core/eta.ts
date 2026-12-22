/** Delivery ETA = preparation time + distance-based travel time (haversine at an average city speed). */
export const AVG_SPEED_KMH = 25;

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLng = (lng2 - lng1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Whole minutes, rounded up, never less than 1. */
export function travelMinutes(km: number): number {
  return Math.max(1, Math.ceil((km / AVG_SPEED_KMH) * 60));
}

export function etaMinutes(prepMinutes: number, km: number): number {
  return prepMinutes + travelMinutes(km);
}

export const round1 = (n: number) => Math.round(n * 10) / 10;
