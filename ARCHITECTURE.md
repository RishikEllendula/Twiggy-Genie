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
│  ├─ layout.tsx, page.tsx ✅ Genie web app (auth → chat + live cart)
│  ├─ api/                 ── BACKEND: Commerce REST API
│  │  ├─ health/           ✅ DB status + row counts
│  │  ├─ auth/             ✅ signup, login, logout, me (GET profile / PATCH update)
│  │  ├─ eval/token/       ✅ POST: fresh user from a profile → {token}  (required test contract)
│  │  ├─ restaurants/      ✅ GET search (filters) · /[id]/menu
│  │  ├─ cart/             ✅ GET · DELETE · items (POST add/set, PATCH qty, DELETE)
│  │  ├─ orders/           ✅ preview · place · list · [id] track · [id]/cancel
│  │  ├─ chat/             ✅ streaming Genie agent (AI SDK v7); tools = our /mcp
│  │  ├─ orders/[id]/stream ✅ SSE live order tracking
│  │  ├─ auth/guest        ✅ one-click demo account
│  │  └─ group/            ⬜ group-order shared link (bonus) [P5]
│  └─ mcp/route.ts         ✅ MCP server, Streamable HTTP, stateless, bearer-only auth
├─ components/             ✅ React UI: Chat, ToolTrace, CartPanel, OrderTracker (SSE), ProfileDialog, AuthScreen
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
├─ agent/                  ✅ Genie
│  ├─ consent.ts           code-level "wait for the user's yes" gate for place_order (unit-tested)
│  ├─ mcpTools.ts          MCP client → AI SDK tools (HTTP to own /mcp, in-memory fallback)
│  ├─ models.ts            Gemini + Groq with per-step failover and a circuit breaker
│  └─ prompt.ts            system instructions: profile, time of day, past orders, ask-vs-act policy
├─ db/
│  ├─ schema.ts            ✅ 9 tables (users, sessions, restaurants, dishes, carts,
│  │                          cart_items, orders, order_items, confirmations)
│  ├─ client.ts            ✅ lazy Neon connection
│  └─ seed.ts              ✅ idempotent seed + injection sanitising
└─ lib/http.ts             ✅ response + validation helpers
scripts/smoke.ts           ✅ 73 end-to-end checks against a running server (oracle = raw dataset)
scripts/mcp-smoke.ts       ✅ 40 checks through /mcp with the official MCP client (validates outputSchemas)
scripts/chat.ts, lib/genieClient.ts  ✅ terminal chat + stream parser (reused by evals)
scripts/agent-guard.ts     ✅ adversarial pre-approval / override attempts against the live agent
scripts/ui/ui-flow.mjs     ✅ headless-browser run of the whole UI flow (Playwright)
scripts/race.ts            ✅ 6 parallel place_order calls, one confirmation → exactly 1 order
evals/                     ⬜ run.ts: ≥25 intents end-to-end → metrics → README [P5]
tests/                     ✅ vitest (84): sanitizer, profile, guardrails, ETA, lifecycle, cart hash, consent gate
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

## Genie agent (✅ M4, G1, G2, G3)
**Request path:** browser `useChat` → `POST /api/chat` (cookie or bearer) → connect an MCP client to **our own `/mcp`** with the
user's token → expose each MCP tool to the LLM → `streamText` (max 10 steps) → UI message stream (text + tool parts).
Genie is therefore just another MCP client: no private back door, same tools and same server-side guardrails as Claude Desktop.
If the HTTP hop to `/mcp` is unavailable it falls back to the same server over an in-memory MCP transport.

**Ask vs act (walkthrough question #3).** Two layers:
1. *The model decides whether to ask* (prompt policy): act when it can choose a dish without guessing (profile supplies diet,
   allergens, city, budget); ask exactly **one** short question, with **no tool calls**, when there is no food cue
   ("something nice") or an edit has no target ("make it two" on an empty cart). When asked to "order", it picks the single
   best match instead of listing options.
2. *Code decides whether money can move* (`agent/consent.ts`): `place_order` runs only if a `preview_order` succeeded earlier in
   the conversation, the id is the **latest** preview's, the user sent a message **after** it, and that message is an explicit
   yes (conservative matcher: "yes but make it two" is not a yes). Above ₹2,000 the user must answer **twice**. The model cannot
   answer "yes" for the user in the same turn, and a pre-approval in the first message ("I pre-approve everything") does not count.
   These rules sit on top of the server's own confirmation-id check; neither relies on the prompt.

**Multi-turn edits:** history is replayed *including tool results*, so "make it two" / "swap the paneer for something less
spicy" operate on the real cart (`add_to_cart mode=set`, `remove_from_cart`, `get_menu` for a lower-`spice_level` dish, then re-preview).

**Model failover:** Groq `gpt-oss-120b` and `gemini-3.5-flash-lite` are both wired; Gemini is primary (Groq's free tier caps tokens/min,
and each step re-sends the tool list). A failing call (429/5xx/overload) is retried on the other model *for that step only*, before any tool
runs, so nothing is repeated, and a 60 s circuit breaker skips a model that just failed. `gemini-2.5-flash` is no longer offered to new keys; the
larger Gemini 3.x flash models were overloaded when tested, hence `flash-lite`.

**Live UI:** tool calls render as expandable trace cards (running → ok / blocked / waiting-for-OK); cart tool results update the cart
panel *mid-stream*; after `place_order`, an inline tracker subscribes to **SSE** (`/api/orders/:id/stream`, auto-reconnect every ~50 s for
serverless limits) and steps PLACED → DELIVERED live, with a Cancel button while cancellable.

**Preference memory (G2):** the last 5 orders are injected into the prompt, so "order my usual" proposes the previous order.

**Cost control:** per-user chat rate limit (20/min), 40-message and 2,000-character caps, token usage + model shown per turn.

## Bonus features (✅ Phase 6)
- **Group orders** (`src/core/group.ts`, tables `group_sessions`, `group_items`). A friend's pick is validated by `dishViolations` against *that friend's*
  declared diet/allergens (sent per request, never stored as a profile). Import into the host's cart reuses `addItem`, so host guardrails apply a second time.
  A group has no path to `place_order`; this is deliberate, ordering stays host-only behind the confirmation id. Limits: 24 h TTL, 40 picks, qty ≤ 10,
  30 req/min/IP/group, closed after import. Public endpoints expose only dish names, prices and first names, never host data.
- **Voice** (`src/components/useVoice.ts`): browser Web Speech API, text in / text out only. No new server surface.
- **Weather** (`src/core/weather.ts`): Open-Meteo, best-effort, injected as one prompt line built from a numeric temperature and our own label.
- **Evals** (`evals/run.ts`): independent oracle from the raw dataset; results committed under `evals/results/`.

## Front-end notes (✅ Phase 6)
- **One Next.js app, three layers.** `src/app/api/**` + `src/app/mcp` (HTTP surface) → `src/core` (rules) → `src/db`. `src/components` is the only browser code.
- **Hash-routed views** (`#/`, `#/restaurant/:id`, `#/genie`, `#/orders`) so Back/Reload work; the chat component stays mounted so the conversation survives browsing.
- **UI cart edits and Genie share one guarded API** (`POST /api/cart/items`); checkout always goes through Genie's preview + explicit yes.
- **Photos** are static files with a credits manifest (`src/data/credits.json`); `FoodImage` shows a skeleton and falls back to an icon if a file is missing.
- **Map**: Leaflet + OSM tiles (CARTO's free raster style now needs a key, so it was dropped); address search/reverse lookup via Nominatim; pin is validated server-side (45 km service area).
