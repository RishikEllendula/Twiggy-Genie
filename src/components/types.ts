export interface UserProfile {
  id: string; name: string; email: string; diet: string; allergens: string[]; city: string; address: string; budget: number; lat?: number; lng?: number;
}
export interface CartItem { dish_id: string; name: string; quantity: number; unit_price: number; line_total: number; veg_type: string; spice_level: number; allergens: string[] }
export interface Cart {
  restaurant: { restaurant_id: string; name: string; is_open: boolean } | null;
  items: CartItem[]; item_count: number; subtotal: number; delivery_fee: number; total: number; eta_minutes: number;
  budget: number; over_budget: boolean; requires_extra_confirmation: boolean; extra_confirmation_threshold: number;
  problems: { code: string; message: string }[]; delivery_address: string;
}
export interface OrderView {
  order_id: string; status: string; restaurant: { restaurant_id: string; name: string };
  items: { name: string; quantity: number; line_total: number }[]; total: number; delivery_address: string;
  placed_at: string; eta_minutes: number; eta_remaining_minutes: number; estimated_delivery_at: string;
  timeline: { status: string; at: string }[]; can_cancel: boolean; cancelled_at: string | null;
}
export const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"];
export const DIETS: { value: string; label: string }[] = [
  { value: "veg", label: "Vegetarian" }, { value: "nonveg", label: "Non-veg" },
  { value: "jain", label: "Jain" }, { value: "eggetarian", label: "Eggetarian" },
];
export const ALLERGENS = ["peanut", "tree_nut", "dairy", "gluten", "soy", "egg", "shellfish"];
export const allergenLabel = (a: string) => a.replace("_", " ");
export const inr = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");

const OFFLINE = "We could not reach the server. Check your connection and try again.";

/** Never throws. Reads (GET) that fail on the network or with a 503 are retried once after a short pause. */
export async function api<T = any>(path: string, init?: RequestInit): Promise<{ ok: boolean; status: number; data: T }> {
  const isRead = !init?.method || init.method.toUpperCase() === "GET";
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(path, { ...init, headers: { "content-type": "application/json", ...(init?.headers ?? {}) } });
      let data: any = null;
      try { data = await res.json(); } catch { /* empty */ }
      if (res.status === 503 && isRead && attempt < 1) { await new Promise((r) => setTimeout(r, 700)); continue; }
      return { ok: res.ok, status: res.status, data };
    } catch {
      if (isRead && attempt < 1) { await new Promise((r) => setTimeout(r, 700)); continue; }
      return { ok: false, status: 0, data: { error: OFFLINE } as any };
    }
  }
}

export interface BrowseRestaurant {
  restaurant_id: string; name: string; city: string; cuisine: string; rating: number; price_band: number; is_open: boolean; open_hours: string;
  distance_km: number | null; travel_minutes: number | null; description: string;
  safe_dish_count: number; starting_price: number | null; eta_minutes: number | null; has_veg: boolean;
}
export interface BrowseDish {
  dish_id: string; name: string; restaurant_id: string; restaurant_name: string; cuisine: string; price: number; veg_type: string;
  spice_level: number; allergens: string[]; eta_minutes: number; rating: number; available_to_you: boolean; blocked_reason?: string; jain_friendly: boolean; prep_minutes: number;
}
export interface Browse { city: string; restaurants: BrowseRestaurant[]; specials: BrowseDish[]; cuisines: string[] }
export interface MenuData {
  restaurant: BrowseRestaurant & { deliverable: boolean };
  can_order_now: boolean; dishes: BrowseDish[]; available_count: number;
}
export type View = { name: "explore" } | { name: "restaurant"; id: string } | { name: "genie" } | { name: "orders" };
export type Toast = (msg: string, kind?: "ok" | "err") => void;
export type AddToCart = (dishId: string, qty: number, mode?: "add" | "set") => Promise<boolean>;
