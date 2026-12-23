/**
 * Output schemas for every MCP tool (typed outputs are an explicit requirement).
 * The SDK validates each tool's structuredContent against these before replying,
 * so a drifting response shape fails loudly in tests instead of confusing a client.
 */
import { z } from "zod";

export const violationS = z.object({
  code: z.string(),
  message: z.string(),
  dish_id: z.string().optional(),
});

export const dishS = z.object({
  dish_id: z.string(),
  name: z.string(),
  restaurant_id: z.string(),
  price: z.number(),
  veg_type: z.enum(["veg", "egg", "nonveg"]),
  jain_friendly: z.boolean(),
  spice_level: z.number(),
  allergens: z.array(z.string()),
  prep_minutes: z.number(),
  eta_minutes: z.number(),
  rating: z.number(),
  available_to_you: z.boolean(),
  blocked_reason: z.string().optional(),
});

export const restaurantS = z.object({
  restaurant_id: z.string(),
  name: z.string(),
  city: z.string(),
  cuisine: z.string(),
  rating: z.number(),
  price_band: z.number(),
  is_open: z.boolean(),
  open_hours: z.string(),
  deliverable: z.boolean(),
  distance_km: z.number().nullable(),
  travel_minutes: z.number().nullable(),
  description: z.string(),
});

const ok = z.literal(true);

export const searchOut = {
  ok,
  city: z.string(),
  count: z.number(),
  restaurants: z.array(
    restaurantS.extend({
      best_eta_minutes: z.number().nullable(),
      matching_dish_count: z.number(),
      matching_dishes: z.array(dishS),
      violations: z.array(z.string()),
    }),
  ),
  excluded_for_your_profile: z.object({
    total: z.number(),
    by_reason: z.record(z.string(), z.number()),
    examples: z.array(z.object({ name: z.string(), reason: z.string() })),
  }),
  available_cuisines: z.array(z.string()),
  closest_matches: z.array(dishS.extend({ restaurant_name: z.string(), cuisine: z.string() })),
  similar_restaurants: z.array(z.object({ restaurant_id: z.string(), name: z.string(), cuisine: z.string(), is_open: z.boolean() })),
  note: z.string(),
  data_notice: z.string(),
};

export const menuOut = {
  ok,
  restaurant: restaurantS,
  can_order_now: z.boolean(),
  dishes: z.array(dishS),
  available_count: z.number(),
  data_notice: z.string(),
};

export const cartItemS = z.object({
  dish_id: z.string(),
  name: z.string(),
  quantity: z.number(),
  unit_price: z.number(),
  line_total: z.number(),
  veg_type: z.string(),
  spice_level: z.number(),
  allergens: z.array(z.string()),
});

export const cartOut = {
  ok,
  restaurant: z.object({ restaurant_id: z.string(), name: z.string(), is_open: z.boolean() }).nullable(),
  items: z.array(cartItemS),
  item_count: z.number(),
  subtotal: z.number(),
  delivery_fee: z.number(),
  total: z.number(),
  prep_minutes: z.number(),
  travel_minutes: z.number(),
  eta_minutes: z.number(),
  budget: z.number(),
  over_budget: z.boolean(),
  requires_extra_confirmation: z.boolean(),
  extra_confirmation_threshold: z.number(),
  problems: z.array(violationS),
  delivery_address: z.string(),
};

export const previewOut = {
  ok,
  confirmation_id: z.string(),
  expires_at: z.string(),
  expires_in_seconds: z.number(),
  restaurant: z.object({ restaurant_id: z.string(), name: z.string() }),
  items: z.array(cartItemS.pick({ dish_id: true, name: true, quantity: true, unit_price: true, line_total: true })),
  subtotal: z.number(),
  delivery_fee: z.number(),
  total: z.number(),
  eta_minutes: z.number(),
  delivery_address: z.string(),
  over_budget: z.boolean(),
  budget: z.number(),
  requires_extra_confirmation: z.boolean(),
  next_step: z.string(),
};

export const orderOut = {
  ok,
  order_id: z.string(),
  status: z.enum(["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED"]),
  restaurant: z.object({ restaurant_id: z.string(), name: z.string() }),
  items: z.array(cartItemS.pick({ dish_id: true, name: true, quantity: true, unit_price: true, line_total: true })),
  total: z.number(),
  delivery_address: z.string(),
  placed_at: z.string(),
  eta_minutes: z.number(),
  eta_remaining_minutes: z.number(),
  estimated_delivery_at: z.string(),
  timeline: z.array(z.object({ status: z.string(), at: z.string() })),
  can_cancel: z.boolean(),
  cancelled_at: z.string().nullable(),
  already_cancelled: z.boolean().optional(),
};

export const ordersOut = { ok, orders: z.array(z.object(orderOut).omit({ ok: true })) };

export const profileOut = {
  ok,
  name: z.string(),
  diet: z.string(),
  allergens: z.array(z.string()),
  city: z.string(),
  address: z.string(),
  budget: z.number(),
};
