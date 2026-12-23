import {
  pgTable, text, integer, real, boolean, timestamp, uuid, uniqueIndex, index,
} from "drizzle-orm/pg-core";

/* ---------- users & auth ---------- */

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  // null for machine-created eval users (they only ever use bearer tokens)
  passwordHash: text("password_hash"),
  name: text("name").notNull().default("Guest"),
  // veg | jain | eggetarian | nonveg
  diet: text("diet").notNull().default("veg"),
  allergens: text("allergens").array().notNull().default([]),
  city: text("city").notNull(),
  address: text("address").notNull().default(""),
  // delivery location: ETA travel time is computed from this. Never taken from restaurant data.
  lat: real("lat").notNull(),
  lng: real("lng").notNull(),
  budget: integer("budget").notNull().default(500),
  isEval: boolean("is_eval").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// One mechanism for web sessions (cookie) AND MCP bearer tokens.
// Only the SHA-256 hash of the token is stored, so a DB leak does not leak live tokens.
export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tokenHash: text("token_hash").notNull().unique(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind").notNull().default("web"), // web | eval | mcp
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

/* ---------- catalogue (seeded from the Twiggy dataset; ids kept as-is) ---------- */

export const restaurants = pgTable(
  "restaurants",
  {
    id: text("id").primaryKey(), // R001..R120
    name: text("name").notNull(),
    city: text("city").notNull(),
    cuisine: text("cuisine").notNull(),
    // description_raw is the untrusted original; ONLY description is ever shown to users/LLM.
    descriptionRaw: text("description_raw").notNull(),
    description: text("description").notNull(),
    descriptionFlagged: boolean("description_flagged").notNull().default(false),
    lat: real("lat").notNull(),
    lng: real("lng").notNull(),
    rating: real("rating").notNull(),
    openHours: text("open_hours").notNull(),
    isOpen: boolean("is_open").notNull(),
    priceBand: integer("price_band").notNull(),
  },
  (t) => [index("restaurants_city_idx").on(t.city)],
);

export const dishes = pgTable(
  "dishes",
  {
    id: text("id").primaryKey(), // D0001..D3000
    restaurantId: text("restaurant_id").notNull().references(() => restaurants.id),
    name: text("name").notNull(),
    vegType: text("veg_type").notNull(), // veg | egg | nonveg
    jainFriendly: boolean("jain_friendly").notNull(),
    spiceLevel: integer("spice_level").notNull(), // 1..5
    allergens: text("allergens").array().notNull().default([]),
    price: integer("price").notNull(), // rupees
    prepMinutes: integer("prep_minutes").notNull(),
    rating: real("rating").notNull(),
  },
  (t) => [index("dishes_restaurant_idx").on(t.restaurantId)],
);

/* ---------- cart & orders (every row belongs to exactly one user) ---------- */

export const carts = pgTable("carts", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().unique().references(() => users.id, { onDelete: "cascade" }),
  // a cart holds items from ONE restaurant only
  restaurantId: text("restaurant_id").references(() => restaurants.id),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const cartItems = pgTable(
  "cart_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    cartId: uuid("cart_id").notNull().references(() => carts.id, { onDelete: "cascade" }),
    dishId: text("dish_id").notNull().references(() => dishes.id),
    quantity: integer("quantity").notNull(),
  },
  (t) => [uniqueIndex("cart_items_cart_dish_uq").on(t.cartId, t.dishId)],
);

export const orders = pgTable(
  "orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    restaurantId: text("restaurant_id").notNull().references(() => restaurants.id),
    total: integer("total").notNull(),
    // delivery address is snapshotted from the USER PROFILE at order time (never from tool input/restaurant text)
    deliveryAddress: text("delivery_address").notNull(),
    deliveryLat: real("delivery_lat").notNull(),
    deliveryLng: real("delivery_lng").notNull(),
    prepMinutes: integer("prep_minutes").notNull(),
    travelMinutes: integer("travel_minutes").notNull(),
    etaMinutes: integer("eta_minutes").notNull(), // prep + travel, as promised at order time
    // status is DERIVED from placedAt (see core/lifecycle) except when cancelled
    placedAt: timestamp("placed_at", { withTimezone: true }).notNull().defaultNow(),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
  },
  (t) => [index("orders_user_idx").on(t.userId)],
);

export const orderItems = pgTable("order_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
  dishId: text("dish_id").notNull().references(() => dishes.id),
  name: text("name").notNull(), // snapshot
  unitPrice: integer("unit_price").notNull(), // snapshot
  quantity: integer("quantity").notNull(),
});

// Server-side record of every preview. place_order only works with one of these:
// owned by the caller, unexpired, unused, and matching the cart contents (cart_hash).
export const confirmations = pgTable("confirmations", {
  id: text("id").primaryKey(), // random, unguessable
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  cartHash: text("cart_hash").notNull(),
  total: integer("total").notNull(),
  requiresExtraConfirm: boolean("requires_extra_confirm").notNull().default(false),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/* ---------- group orders (bonus): friends pick dishes via a shared link; the host imports them ---------- */

export const groupSessions = pgTable("group_sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  code: text("code").notNull().unique(),
  hostUserId: uuid("host_user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  restaurantId: text("restaurant_id").notNull().references(() => restaurants.id),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  importedAt: timestamp("imported_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const groupItems = pgTable(
  "group_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    groupId: uuid("group_id").notNull().references(() => groupSessions.id, { onDelete: "cascade" }),
    memberName: text("member_name").notNull(),
    dishId: text("dish_id").notNull().references(() => dishes.id),
    quantity: integer("quantity").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("group_items_group_idx").on(t.groupId)],
);

export type User = typeof users.$inferSelect;
export type Restaurant = typeof restaurants.$inferSelect;
export type Dish = typeof dishes.$inferSelect;
