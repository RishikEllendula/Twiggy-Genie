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
│  │  ├─ restaurants/, menu ⬜ search + menus [P2]
│  │  ├─ cart/, orders/    ⬜ cart + order lifecycle [P2]
│  │  ├─ chat/             ⬜ streaming Genie agent endpoint [P4]
│  │  ├─ track/[id]/       ⬜ SSE live order tracking [P4]
│  │  └─ group/            ⬜ group-order shared link (bonus) [P5]
│  └─ mcp/route.ts         ⬜ MCP server, Streamable HTTP [P3]
├─ components/             ⬜ React UI: chat, tool-call trace, cart panel, tracking [P4]
├─ core/                   ── DOMAIN LOGIC (no HTTP, no framework: easy to unit test)
│  ├─ auth.ts              ✅ tokens (SHA-256 stored), sessions, bearer/cookie auth
│  ├─ profile.ts           ✅ diet/allergen/city normalisation, request schemas
│  ├─ sanitize.ts          ✅ strips prompt-injection from restaurant text
│  ├─ guardrails.ts        ⬜ allergen / diet / closed / ₹2000 / one-restaurant rules [P2]
│  ├─ eta.ts               ⬜ prep time + distance travel time [P2]
│  ├─ lifecycle.ts         ⬜ PLACED→…→DELIVERED derived from time [P2]
│  ├─ cart.ts, orders.ts   ⬜ [P2]
│  └─ confirmation.ts      ⬜ preview_order → confirmation id → place_order [P3]
├─ mcp/                    ⬜ MCP tool definitions (zod schemas → core calls) [P3]
│  └─ tools/                 search_restaurants, get_menu, add_to_cart, view_cart,
│                            preview_order, place_order, track_order, cancel_order
├─ agent/                  ⬜ Genie: system prompt, Gemini→Groq failover, MCP client wiring [P4]
├─ db/
│  ├─ schema.ts            ✅ 9 tables (users, sessions, restaurants, dishes, carts,
│  │                          cart_items, orders, order_items, confirmations)
│  ├─ client.ts            ✅ lazy Neon connection
│  └─ seed.ts              ✅ idempotent seed + injection sanitising
└─ lib/http.ts             ✅ response + validation helpers
evals/                     ⬜ run.ts: ≥25 intents end-to-end → metrics → README [P5]
tests/                     ✅ vitest: sanitizer (on the real dataset), profile, tokens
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
