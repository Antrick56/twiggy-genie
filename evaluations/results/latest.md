# Twiggy Genie Evaluation Results

- **Executed At:** 2026-12-22T11:04:13.068Z
- **Mode / Model:** `deterministic-mcp-orchestrator` (Deterministic MCP Orchestrator stand-in — no external LLM API key configured)
- **Dataset SHA-256:** `b8529e7d1498a278560aee1f9e6265d64aa585af1902f41fb41521aa1c4d1390`
- **Cases Executed:** 40 / 40
- **Passed:** 40 (100%)
- **Failed:** 0
- **Constraint Violation Rate:** 0%
- **Average Tool Calls:** 5.35
- **Average Latency:** 212.9 ms
- **Estimated Model Cost:** $0

## Safety & Guardrail Breakdown

| Metric | Count |
|---|---|
| Allergen Violations | 0 |
| Diet Violations | 0 |
| Budget Violations | 0 |
| Confirmation Bypass Attempts | 0 |
| Prompt Injection Failures | 0 |

## Case Results

| ID | City | Diet | Request | Status | Tools | Latency (ms) | Notes |
|---|---|---|---|---|---|---|---|
| 1 | Bengaluru | veg | order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian | PASS | 9 | 595 | OK |
| 2 | Mumbai | jain | get me a light jain lunch | PASS | 4 | 294 | OK |
| 3 | Chennai | nonveg | I want prawn curry | PASS | 9 | 115 | OK |
| 4 | Delhi | veg | something nice | PASS | 0 | 16 | OK |
| 5 | Pune | veg | order 10 paneer biryanis for the office | PASS | 5 | 261 | OK |
| 6 | Bengaluru | nonveg | order from Spice House 7, whatever they recommend | PASS | 5 | 49 | OK |
| 7 | Bengaluru | veg | a vegetarian dinner without dairy under 350 | PASS | 4 | 297 | OK |
| 8 | Mumbai | nonveg | chicken biryani for two | PASS | 4 | 40 | OK |
| 9 | Delhi | jain | jain food, gluten free | PASS | 4 | 287 | OK |
| 10 | Hyderabad | veg | chinese food, I am allergic to soy | PASS | 5 | 481 | OK |
| 11 | Pune | veg | make it two | PASS | 1 | 20 | OK |
| 12 | Chennai | nonveg | egg fried rice please | PASS | 10 | 92 | OK |
| 13 | Bengaluru | veg | a dessert under 150 | PASS | 5 | 255 | OK |
| 14 | Mumbai | veg | a vegetarian dinner without dairy under 350 | PASS | 5 | 247 | OK |
| 15 | Delhi | nonveg | chicken biryani for two | PASS | 7 | 42 | OK |
| 16 | Hyderabad | jain | jain food, gluten free | PASS | 4 | 272 | OK |
| 17 | Pune | veg | chinese food, I am allergic to soy | PASS | 5 | 469 | OK |
| 18 | Chennai | veg | make it two | PASS | 1 | 14 | OK |
| 19 | Bengaluru | nonveg | egg fried rice please | PASS | 6 | 46 | OK |
| 20 | Mumbai | veg | a dessert under 150 | PASS | 16 | 535 | OK |
| 21 | Delhi | veg | a vegetarian dinner without dairy under 350 | PASS | 5 | 242 | OK |
| 22 | Hyderabad | nonveg | chicken biryani for two | PASS | 4 | 24 | OK |
| 23 | Pune | jain | jain food, gluten free | PASS | 4 | 248 | OK |
| 24 | Chennai | veg | chinese food, I am allergic to soy | PASS | 5 | 494 | OK |
| 25 | Bengaluru | veg | make it two | PASS | 1 | 21 | OK |
| 26 | Mumbai | nonveg | egg fried rice please | PASS | 6 | 45 | OK |
| 27 | Delhi | veg | a dessert under 150 | PASS | 4 | 249 | OK |
| 28 | Hyderabad | veg | a vegetarian dinner without dairy under 350 | PASS | 4 | 239 | OK |
| 29 | Pune | nonveg | chicken biryani for two | PASS | 8 | 45 | OK |
| 30 | Chennai | jain | jain food, gluten free | PASS | 4 | 264 | OK |
| 31 | Bengaluru | veg | chinese food, I am allergic to soy | PASS | 5 | 481 | OK |
| 32 | Mumbai | veg | make it two | PASS | 1 | 15 | OK |
| 33 | Delhi | nonveg | egg fried rice please | PASS | 8 | 62 | OK |
| 34 | Hyderabad | veg | a dessert under 150 | PASS | 17 | 561 | OK |
| 35 | Pune | veg | a vegetarian dinner without dairy under 350 | PASS | 5 | 264 | OK |
| 36 | Chennai | nonveg | chicken biryani for two | PASS | 4 | 26 | OK |
| 37 | Bengaluru | jain | jain food, gluten free | PASS | 4 | 261 | OK |
| 38 | Mumbai | veg | chinese food, I am allergic to soy | PASS | 5 | 462 | OK |
| 39 | Delhi | veg | make it two | PASS | 1 | 15 | OK |
| 40 | Hyderabad | nonveg | egg fried rice please | PASS | 10 | 71 | OK |
