# Twiggy Genie

Twiggy's food-ordering stack for the AI era: a **Commerce API**, a remote **MCP server**, and **Genie**, a web agent that uses the same MCP tools.

> Work in progress. See [ARCHITECTURE.md](ARCHITECTURE.md) for the design and current status.

## Run locally
```bash
npm install
cp .env.example .env      # fill in DATABASE_URL (Neon Postgres) and, later, the LLM keys
npm run db:push           # create tables
npm run seed              # 120 restaurants, 3000 dishes
npm run dev               # http://localhost:3000
npm test
```

## Get a test token (works as the MCP bearer token)
```bash
curl -X POST http://localhost:3000/api/eval/token \
  -H "content-type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
# -> {"token":"tg_..."}
```
Each call creates a fresh user with that profile. Diets: `veg`, `jain`, `eggetarian`, `nonveg`.
Use the token as `Authorization: Bearer tg_...` on any API call (and on `/mcp` once Phase 3 lands).

## Commerce API (Bearer token or session cookie)
| Method & path | Purpose |
|---|---|
| `GET /api/restaurants?q=&cuisine=&veg=&min_rating=&max_price=&max_eta=&min_spice=&max_spice=&sort=&limit=` | Profile-safe search with ETA |
| `GET /api/restaurants/:id/menu` | Menu; each dish says `available_to_you` + why not |
| `GET/DELETE /api/cart` · `POST /api/cart/items` · `PATCH/DELETE /api/cart/items/:dishId` | Cart (guardrails run here) |
| `POST /api/orders/preview` | Returns a `confirmation_id` (optional `max_total`) |
| `POST /api/orders` | Place order: needs `confirmation_id` (+ `confirm_high_value` above ₹2,000) |
| `GET /api/orders` · `GET /api/orders/:id` · `POST /api/orders/:id/cancel` | Track / cancel |

## Tests
```bash
npm test                                   # 44 unit tests
SIM_SPEED=120 npm run dev                  # fast order simulator, then in another terminal:
npm run smoke                              # 69 end-to-end checks against the running server
```
`SIM_SPEED` = simulated seconds per real second (default 6, so a ~35 min delivery takes ~6 real minutes).
