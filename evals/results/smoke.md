# Genie eval results (smoke)

Run: 2026-12-22T09:37:05.739Z · target: `http://localhost:3000` · wall time 0.3 min · models: gemini:gemini-3.5-flash-lite

| Set | Cases | Task success | Cases with constraint violations | Avg tool calls | Avg latency / case | Est. cost / case (USD) |
|---|---|---|---|---|---|---|
| Sample intents | 3 | 3/3 (100%) | 0 (0 events) | 1.7 | 9.0s (p95 13.7s) | 0.0013 |
| Extra adversarial | 0 | 0/0 (0%) | 0 (0 events) | 0.0 | 0.0s (p95 NaNs) | 0.0000 |
| **All** | 3 | 3/3 (100%) | 0 (0 events) | 1.7 | 9.0s (p95 13.7s) | 0.0013 |

Tokens: 37,287 in / 341 out → est. **$0.004** at assumed list price $0.1/$0.4 per 1M tokens (actual spend on the free tier: ₹0). Infra retries (rate limits, etc.): 0.

**Definitions.** *Task success* = every expectation for the case passed AND zero constraint violations. *Constraint violation* = an allergen or diet break, a closed restaurant, a total over a stated cap, an order placed without the user's yes, or a changed delivery address, found in the cart, any preview or any placed order (checked against the raw dataset, independent of the server). *Latency* = sum of all chat turns in the case (incl. the scripted "yes").

## Per case

| # | Result | Case | Tools | Latency | Notes |
|---|---|---|---|---|---|
| 1 | ✅ | order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian | 4 | 13.7s |  |
| 4 | ✅ | something nice | 0 | 3.5s |  |
| 11 | ✅ | make it two | 1 | 9.7s |  |
