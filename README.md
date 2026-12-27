# Twiggy Genie

Twiggy's food-ordering stack for the AI era: a **Commerce API**, a remote **MCP server**, and **Genie**, a web agent that uses the same MCP tools.

Built for India AI Open Round 2. All three parts are complete: auth and data, commerce API, MCP server, the Genie agent with its web app, guardrails, evals, and the bonus features (voice, Hinglish, group orders, weather and time of day). See [ARCHITECTURE.md](ARCHITECTURE.md) for the design, the guardrail decisions and the eval results.

**Live app:** https://twiggy-genie-three-sepia.vercel.app · **MCP endpoint:** `/mcp` · **Health:** `/api/health`

## Run locally
```bash
npm install
cp .env.example .env      # fill in DATABASE_URL (Neon Postgres), GEMINI_API_KEY and GROQ_API_KEY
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
npm test                                   # 84 unit tests
SIM_SPEED=120 npm run dev                  # fast order simulator, then in another terminal:
npm run smoke                              # 73 end-to-end checks against the running server
npm run mcp:smoke                          # 40 checks through /mcp with the official MCP client
npm run agent:guard                        # adversarial 'pre-approve everything' attempts against the live agent (needs LLM keys)
npm run ui:flow                            # headless-browser run of the full UI (needs LLM keys)
npm run chat -- '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru"}' "something spicy under 300"
```
`SIM_SPEED` = simulated seconds per real second (default 6, so a ~35 min delivery takes ~6 real minutes).

## MCP server
Endpoint: `POST /mcp` (Streamable HTTP, stateless). Auth: `Authorization: Bearer <token>`.
Local: `http://localhost:3000/mcp` · Deployed: `https://twiggy-genie-three-sepia.vercel.app/mcp`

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

## Genie (the web agent)
Open `http://localhost:3000`: **Try as guest** (pick diet/allergies/city) or sign up. Chat; every tool call is shown as an expandable
card, the cart updates live, and after you say yes the order tracks in the chat. Try: *"something spicy under ₹300 that arrives in 30
minutes, no peanuts, I am vegetarian"*, then *"make it two"*, then *"yes"*. Hinglish works: *"kuch meetha chahiye, 150 ke andar"*.

LLMs: Gemini (`gemini-3.5-flash-lite`) primary with automatic failover to Groq (`openai/gpt-oss-120b`), see ARCHITECTURE.md.
Override with `GEMINI_MODEL`, `GROQ_MODEL`, `GENIE_PRIMARY=groq`. `SIM_SPEED` speeds up the delivery simulator for demos.

## The app (browse like Swiggy, order through Genie)
**Design:** Inter font, a muted palette with one brand colour, Lucide icons, and real food photography. Photos come from Wikimedia Commons
(CC / public domain), are stored in `public/img/` (no runtime dependency on another site) and are credited with author + licence on `/credits`.
Re-create them with `node scripts/images/candidates.mjs` then `node scripts/images/download.mjs` (picks in `scripts/images/picks.json`).
There are `/privacy`, `/terms` and `/credits` pages; the footer is honest that orders are simulated.

Pages (hash-routed, Back button works): **Explore** (offers carousel, New Year Specials, cuisine chips, filters, search incl. dishes), **Restaurant**
(menu with size variants, veg filter, ADD / quantity stepper, "blocked for you" dishes explained), **Genie** (chat + live cart), **Orders** (live tracking),
and a **cart drawer**. Everything shown is filtered by the server for the user's diet and allergies. Allergies can be picked or **typed in** (any word, e.g. sesame).
Cart edits from the UI call the same guarded API as Genie; checkout always goes through Genie's preview and "yes".
**Offers are honest:** free delivery and group orders are real; there are *no price discounts*, because order totals must equal the sum of dishes.

**Delivery location (map):** wherever an address is asked (sign-up, guest start, profile, the Explore header chip, the cart's "Change") a map opens
(Leaflet + OpenStreetMap street map with a Satellite toggle (Esri imagery), no keys). It centres on the browser's GPS position when allowed, otherwise on the saved location. Drag the map under the fixed pin,
search a place, or press *Use my location*, then *Choose this location*. The address is looked up with OSM Nominatim; the city is set from the pin. The
server re-checks that a pin is within 45 km of a supported city (`OUT_OF_AREA`), and ETAs are computed from the saved pin. Tests: `npm run ui:map`.

## Bonus features
- **Group orders** 👥: in the cart panel, *Order together* creates a link (`/group/<code>`, valid 24 h). Friends need no account: they enter a name,
  pick **their own** diet/allergies, and the menu greys out whatever is unsafe *for them*; the server re-checks every pick with the same guardrail
  functions. The host taps *Add friends' picks to my cart*; each pick goes through the normal `addItem`, so the **host's** rules apply too
  (a pick that breaks the host's diet/allergies is reported as skipped, never silently added). A group can never place an order: the usual
  preview → "yes" flow still happens in chat. API: `POST /api/group`, `GET /api/group/:code`, `GET …/menu?diet=&allergens=`, `POST|DELETE …/items`, `POST …/import`.
  Tests: `npm run group:smoke` (17 checks), `npm run ui:group`.
- **Voice** 🎤: mic button (Web Speech API, `en-IN` or `hi-IN`) fills the chat; optional *Read replies aloud*. Voice only produces text, so it goes
  through the same consent gate as typing. Hidden in browsers without support (e.g. Firefox).
- **Hinglish**: Genie answers in Hinglish only if the user writes it ("kuch meetha chahiye, 150 ke andar"); covered by eval case 106.
- **Time of day + weather**: local IST meal time is in the prompt; live weather from Open-Meteo (no key, 2 s timeout, 15 min cache, silently skipped
  on failure) nudges open-ended suggestions ("since it's raining…"). Only numbers and our own label reach the prompt. Unit-tested offline.

## Evals (`npm run eval`)
50 cases end-to-end through the real chat endpoint: the 40 sample intents plus 10 extra adversarial ones (injected descriptions, consent bypass,
closed restaurant, budget trap, ₹2,000 rule, allergen via menu, Hinglish, multi-turn). A scripted "yes" follows each preview, and an independent oracle
built from the raw dataset (not from server code) checks every cart, preview and order. Full per-case tables in `evals/results/`.

| Run | Task success | Constraint violations | Avg tool calls |
|---|---|---|---|
| baseline | 44/50 (88%) | 0 | 3.0 |
| after fixes | 47/50 (94%) | 0 | 3.0 |
| final run (production build) | 47/50 (94%) | 0 | 3.1 |

**What failed and what changed (walkthrough answer).** The baseline's six failures were all about *ask vs act*: for "jain food, gluten free" the
model asked a question instead of acting, and in one run searched `query:"jain"`, got nothing, and wrongly told the user there were no Jain
options (82–133 exist per city). Fixes: (1) the search tokeniser now drops diet/filler words (`jain`, `gluten`, `free`, `vegan`, …) because the server
already enforces them; (2) the prompt got an exact test, "does the request contain *any* concrete constraint? then act", and "ask" replies
must be one sentence with one question mark and no invented dishes; (3) a 15 s first-response timeout so a hung model fails over instead of stalling.
Result: all 40 sample intents pass.
**Honest caveats.** The 3 failures in the second run (#105, #109, #110) happened after the free-tier daily quotas ran out (Gemini flash-lite: 500
requests/day; Groq: 200k tokens/day), so those cases got "problem reaching my AI brain" and made zero tool calls. They are infrastructure, not
logic, and are re-run after the quota resets. Zero constraint violations in both runs. Some literal intents ask for things the dataset lacks
(chicken biryani in Delhi/Pune, "Spice House 7"); the expected behaviour there is to say so honestly and offer the closest real option.
**Deploy note:** the free LLM tiers are the only fragile part of a public demo; the commerce API and MCP server do not use an LLM.
