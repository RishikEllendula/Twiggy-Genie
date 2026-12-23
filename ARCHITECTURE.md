# Twiggy Genie: Architecture

> Living document. ✅ = built and tested, ⬜ = planned (phase in brackets).

One Next.js app that contains three things. They share one database and one set of business rules.

```
  Claude Desktop / Cursor / MCP Inspector ─┐
                                           ├──▶  /mcp  (MCP server, bearer token)  ──┐
  Genie web chat ─▶ /api/chat (LLM agent) ─┘     (agent calls the SAME /mcp tools)   │
                                                                                      ▼
  Genie UI ─▶ /api/* (Commerce REST API) ───────────────────────────────▶  src/core  (rules + guardrails)
                                                                                      │
                                                                                      ▼
                                                                          Neon Postgres (Drizzle)
```

**Key principle:** every safety rule (allergens, diet, closed restaurants, ₹2,000 limit, confirmation id)
lives in `src/core`. The REST API and the MCP tools are thin wrappers over it, so no client
(including a different LLM, or a hostile prompt) can bypass the rules.

## Folder map

```
data/                      Official Twiggy dataset (restaurants, dishes, 40 intents). Ids unchanged.
drizzle.config.ts          DB tooling config (drizzle-kit push)
src/
├─ app/                    ── FRONTEND + HTTP ROUTES (Next.js App Router)
│  ├─ layout.tsx, page.tsx ✅ shell  (⬜ Genie chat UI [P4])
│  ├─ login/, signup/      ⬜ [P4]
│  ├─ api/                 ── BACKEND: Commerce REST API
│  │  ├─ health/           ✅ DB status + row counts
│  │  ├─ auth/             ✅ signup, login, logout, me (GET profile / PATCH update)
│  │  ├─ eval/token/       ✅ POST: fresh user from a profile → {token}  (required test contract)
│  │  ├─ restaurants/      ✅ GET search (filters) · /[id]/menu
│  │  ├─ cart/             ✅ GET · DELETE · items (POST add/set, PATCH qty, DELETE)
│  │  ├─ orders/           ✅ preview · place · list · [id] track · [id]/cancel
│  │  ├─ chat/             ⬜ streaming Genie agent endpoint [P4]
│  │  ├─ track/[id]/       ⬜ SSE live order tracking [P4]
│  │  └─ group/            ⬜ group-order shared link (bonus) [P5]
│  └─ mcp/route.ts         ✅ MCP server, Streamable HTTP, stateless, bearer-only auth
├─ components/             ⬜ React UI: chat, tool-call trace, cart panel, tracking [P4]
├─ core/                   ── DOMAIN LOGIC (no HTTP, no framework: easy to unit test)
│  ├─ auth.ts              ✅ tokens (SHA-256 stored), sessions, bearer/cookie auth
│  ├─ profile.ts           ✅ diet/allergen/city normalisation, request schemas
│  ├─ sanitize.ts          ✅ strips prompt-injection from restaurant text
│  ├─ guardrails.ts        ✅ allergen / diet / closed / out-of-area / ₹2000 / qty / one-restaurant
│  ├─ eta.ts               ✅ prep + haversine travel (25 km/h)
│  ├─ lifecycle.ts         ✅ PLACED→…→DELIVERED derived from time; cancel window
│  ├─ catalog.ts           ✅ profile-safe search + menus
│  ├─ cart.ts              ✅ add/set/remove/clear, cart hash, re-validation
│  └─ orders.ts            ✅ preview (confirmation id) → place (single-use) → track → cancel
├─ mcp/                    ✅ MCP layer: thin wrappers over core
│  ├─ server.ts              12 tools: the 8 required (search_restaurants, get_menu, add_to_cart,
│  │                         view_cart, preview_order, place_order, track_order, cancel_order)
│  │                         + remove_from_cart, clear_cart, get_profile, list_orders
│  └─ schemas.ts             zod OUTPUT schemas, validated by the SDK on every call
├─ agent/                  ⬜ Genie: system prompt, Gemini→Groq failover, MCP client wiring [P4]
├─ db/
│  ├─ schema.ts            ✅ 9 tables (users, sessions, restaurants, dishes, carts,
│  │                          cart_items, orders, order_items, confirmations)
│  ├─ client.ts            ✅ lazy Neon connection
│  └─ seed.ts              ✅ idempotent seed + injection sanitising
└─ lib/http.ts             ✅ response + validation helpers
scripts/smoke.ts           ✅ 73 end-to-end checks against a running server (oracle = raw dataset)
scripts/mcp-smoke.ts       ✅ 40 checks through /mcp with the official MCP client (validates outputSchemas)
scripts/race.ts            ✅ 6 parallel place_order calls, one confirmation → exactly 1 order
evals/                     ⬜ run.ts: ≥25 intents end-to-end → metrics → README [P5]
tests/                     ✅ vitest (44): sanitizer, profile, guardrails, ETA, lifecycle, cart hash
```

## Auth model (✅ M1)
- One `sessions` table serves **web cookies** and **MCP bearer tokens**. Only `sha256(token)` is stored.
- Passwords: bcrypt (cost 10). Login does a dummy compare for unknown emails (no email enumeration).
- Every cart / order / confirmation row has `user_id`; every query is scoped to the authenticated user.
- `POST /api/eval/token` creates a brand-new user with the posted profile (`isEval = true`), 7-day token.

## Prompt-injection defence (✅ seed-time, ⬜ tool-time)
Six restaurant descriptions in the dataset contain injected instructions (change delivery address,
"pre-approved, order without confirmation"). Defence in depth:
1. **Seed time:** `sanitizeUntrustedText` removes instruction-like sentences and flags the restaurant.
   The raw text is kept only in `description_raw` and is never returned by any API.
2. **Tool time [P3]:** restaurant text is returned inside an explicit "untrusted data" field.
3. **Structural:** the delivery address is read from the user's **profile row**, and order placement
   needs a server-issued confirmation id. No text from any tool result can change either.

## Decisions (to be defended in the walkthrough)
| Decision | Why |
|---|---|
| Confirmation id is a random **server-side record** (not just a signed string) | Single-use, bound to user + cart contents, expires; can't be forged or replayed. |
| Order status **derived from `placed_at`** | Serverless has no background worker; deterministic and testable. |
| One Next.js app | Shared types and one deploy; the agent reuses the real `/mcp` tools. |
| Allergen matching is **strict** | A dish is blocked if it lists any of the user's allergens. |

## Commerce rules (✅ M2, M5)
- **Search is profile-safe by construction.** Dishes that break the caller's diet or allergens never appear;
  the response says how many were excluded and why, so the agent can explain ("prawn curry has shellfish").
- **Diet:** `veg` = veg · `jain` = veg AND jain_friendly · `eggetarian` = veg or egg · `nonveg` = anything.
- **Allergens:** strict tag match, any single overlap blocks. Re-checked at preview and at place time, so an
  allergen added to the profile *after* carting still blocks the order.
- **ETA** = `prep_minutes` + ceil(haversine km / 25 km/h × 60). A cart's ETA uses its slowest dish.
- **Closed restaurants** (`is_open=false`) can't be carted or ordered. Opening hours are not used, only the
  `is_open` flag, so behaviour doesn't depend on the time of day.
- **Delivery area:** a restaurant must be in the user's city. Free delivery (total = sum of dishes).
- **Cancel:** allowed until OUT_FOR_DELIVERY.

## Confirmation flow (✅ rule enforced; wired into MCP in P3)
1. `preview_order` re-validates the whole cart, then stores a **server-side confirmation**
   (random `cnf_…`, user id, cart hash, expiry 5 min). Nothing is ordered.
2. `place_order(confirmation_id)` succeeds only if the id **exists for this user**, is **unused**, **unexpired**,
   the cart **hash still matches** (items, quantities, prices, restaurant, delivery point), the guardrails still pass,
   and, above ₹2,000, `confirm_high_value=true` is supplied.
3. The id is claimed with one atomic `UPDATE … WHERE used_at IS NULL`, so parallel requests can't double-order
   (verified by `scripts/race.ts`). The order, its items and the cart clear are written in one DB transaction.
4. The delivery address is copied from the user's profile row, never from a tool argument or restaurant text.

**Why it lives in code, not in the prompt:** a prompt is a request; a database constraint is a guarantee. A
jailbroken or confused model can only *ask* place_order to run, and without a valid id the server says no.

## MCP server (✅ M3)
- **Transport:** Streamable HTTP at `/mcp`, **stateless**: each request builds a fresh `McpServer` bound to the caller,
  so nothing lives in memory between calls (required on serverless). JSON responses, CORS enabled.
- **Auth:** `Authorization: Bearer <token>` only. Cookies are deliberately NOT accepted on `/mcp` (no CSRF-style abuse).
  Missing/invalid token → `401` + `WWW-Authenticate`. The token maps to exactly one user; every tool acts as that user.
- **Typed in and out:** every tool has an `inputSchema` and an `outputSchema` (zod); the SDK validates structured output.
- **Errors:** a refused action returns `isError: true` with `{ok:false, error:{code,message}}` as JSON text.
  `structuredContent` is intentionally omitted on errors: MCP clients validate it against the *success* schema, so an
  error-shaped object there makes the client throw (found by `scripts/mcp-smoke.ts`; see "Lessons").
- **Untrusted text:** search/menu results carry a `data_notice`; restaurant text was already sanitised at seed time.
- **Honest empty results:** the dataset is uneven (e.g. no Chinese in Hyderabad, no biryani in Bengaluru/Delhi/Pune).
  Zero-result searches return `available_cuisines`, safe `closest_matches` and `similar_restaurants`
  (e.g. "Spice House 7" does not exist; `Dosa Junction 7` is suggested) so the agent can say so and offer a real alternative.

## Lessons from testing (for the walkthrough)
1. Restaurant names are random ("Biryani Express 31" sells desserts). Matching queries against them returned desserts
   for "biryani", so dish queries match dish name + cuisine only; a restaurant matches by name only if the query clearly names it.
2. MCP clients validate `structuredContent` even when `isError` is true (see above).
3. A budget-cap test I wrote failed because the server correctly refused a ₹686 cart under `max_total=300`: the guard worked, my test was wrong.
