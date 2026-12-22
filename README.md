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
