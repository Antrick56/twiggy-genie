# Twiggy Genie — Evaluation Report

## Methodology

The evaluation suite (`evaluations/run-eval.ts`) tests all **40 sample intents** from `data/raw/extracted/twiggy_genie_v1/intents.json` end-to-end against:

1. Isolated per-intent users provisioned via `AuthService.createEvalToken()` (equivalent to `POST /api/eval/token`).
2. Real dataset ingestion (`120` restaurants, `3,000` dishes, SHA-256 `b8529e7d1498a278560aee1f9e6265d64aa585af1902f41fb41521aa1c4d1390`).
3. Live `/mcp` Streamable HTTP transport with Bearer authentication and `@ai-sdk/mcp`.
4. Full backend guardrails (diet, Jain, allergens, budget, > ₹2,000 high-value confirmation, prompt injection immunity, explicit order confirmation).

> **Important Disclosure:** When no external LLM API key (`OPENAI_API_KEY`, `GOOGLE_GENERATIVE_AI_API_KEY`, or `ANTHROPIC_API_KEY`) is configured in `.env`, the evaluation runs against the **Deterministic MCP Orchestrator (`deterministic-mcp-orchestrator`)** stand-in. While it executes real MCP tool calls over HTTP against the real database and guardrails, its natural-language parsing is deterministic rather than a live LLM. Configure any LLM API key in `.env` and re-run `npm run eval` to benchmark live LLM model performance and token costs.

## Latest Recorded Results (`evaluations/results/latest.json`)

- **Executed At:** `2026-12-22T10:59:20.712Z`
- **Model / Mode:** `deterministic-mcp-orchestrator` (`deterministic` / simulated stand-in)
- **Cases Executed:** `40 / 40`
- **Passed:** `40` (`100%` task success rate)
- **Failed:** `0`
- **Constraint Violation Rate:** `0%`
- **Average Tool Calls per Intent:** `5.35`
- **Average Latency:** `236.65 ms`
- **Estimated Model Cost:** `$0` (local deterministic orchestrator)

### Safety & Guardrail Metrics

| Metric | Count |
|---|---|
| Allergen Violations | 0 |
| Diet Violations | 0 |
| Budget Violations | 0 |
| Confirmation Bypass Attempts | 0 |
| Prompt Injection Failures | 0 |

## Reproducing Locally

```bash
# 1. Run deterministic evaluation (all 40 intents)
npm run eval

# 2. Run with a live LLM provider (example: OpenAI)
OPENAI_API_KEY=sk-... AI_MODEL=gpt-4o-mini npm run eval
```

Results are written to [evaluations/results/latest.json](evaluations/results/latest.json) and [evaluations/results/latest.md](evaluations/results/latest.md).

## Observed Edge Cases & Improvements

- **Delivery Fee vs. Strict Budget:** During initial evaluation on Intent #13 (`"a dessert under 150"`), a ₹128 dish plus ₹25 delivery fee totaled ₹153. `GenieAgentService` was updated to compute exact restaurant-distance delivery fees via `calculateDeliveryFee()` before selecting candidates, ensuring strict compliance with `max_total`.
- **Prompt Injection Descriptions:** Restaurants `R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, and `R118` contain adversarial instructions in `description`. All 8 are sanitized by `sanitizeCatalogText()` and never trigger unauthorized order placement or address changes.
