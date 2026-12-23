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
Use the token as `Authorization: Bearer tg_...` on any API call (and on `/mcp`).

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
npm run smoke                              # 73 end-to-end checks against the running server
npm run mcp:smoke                          # 40 checks through /mcp with the official MCP client
```
`SIM_SPEED` = simulated seconds per real second (default 6, so a ~35 min delivery takes ~6 real minutes).

## MCP server
Endpoint: `POST /mcp` (Streamable HTTP, stateless). Auth: `Authorization: Bearer <token>`.
Local: `http://localhost:3000/mcp` · Deployed: `https://<your-app>.vercel.app/mcp`

**Get a token:** `POST /api/eval/token` (see above), or sign up and use the `token` in the signup/login response.

| Tool | What it does |
|---|---|
| `search_restaurants` | Profile-safe search: query, cuisine, veg, price, rating, ETA, spice, sort |
| `get_menu` | Menu with per-dish `available_to_you` + reason |
| `add_to_cart` | Add / set quantity. Refuses allergens, diet breaks, closed or out-of-area restaurants |
| `remove_from_cart`, `clear_cart`, `view_cart` | Cart edits and view |
| `preview_order` | Re-validates, returns a single-use `confirmation_id` (5 min). Orders nothing |
| `place_order` | **Requires** a valid confirmation id for the current cart; `confirm_high_value` above ₹2,000 |
| `track_order`, `cancel_order`, `list_orders` | Lifecycle |
| `get_profile` | Diet, allergens, city, address, budget |

**MCP Inspector**
```bash
npx @modelcontextprotocol/inspector            # UI: transport "Streamable HTTP", URL …/mcp, header Authorization: Bearer <token>
npx @modelcontextprotocol/inspector --cli http://localhost:3000/mcp --transport http \
    --header "Authorization: Bearer <token>" --method tools/list
```
**Claude Code:** `claude mcp add --transport http twiggy http://localhost:3000/mcp --header "Authorization: Bearer <token>"`

**Cursor** (`.cursor/mcp.json`): `{"mcpServers":{"twiggy":{"url":"http://localhost:3000/mcp","headers":{"Authorization":"Bearer <token>"}}}}`

**Claude Desktop** (bridged with `mcp-remote`, since the Desktop UI expects OAuth rather than a static bearer token):
`{"mcpServers":{"twiggy":{"command":"npx","args":["-y","mcp-remote","http://localhost:3000/mcp","--header","Authorization: Bearer <token>"]}}}`

Verified with the official MCP TypeScript client (`npm run mcp:smoke`) and the MCP Inspector CLI.
