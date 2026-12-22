# Twiggy Genie

**Your AI. Your Cravings. One Conversation.**

Twiggy Genie is an AI-powered conversational food-ordering platform built on a security-first Model Context Protocol (MCP) architecture. Users can discover restaurants, browse verified menus, manage carts, and place explicitly confirmed orders through either the **Twiggy Genie Web Application** or external **MCP-compatible AI clients** (Claude Desktop, Cursor, MCP Inspector).

## Features

- **Conversational Commerce UI:** Streaming responses, inspectable MCP tool execution traces, live synchronized cart, checkout preview, and real-time SSE order tracking.
- **Remote MCP Server (`/mcp`):** Official `@modelcontextprotocol/sdk` Streamable HTTP server with per-user Bearer authentication and 8 typed tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`).
- **Deterministic Backend Guardrails:**
  - Diet enforcement (`veg`, `nonveg`, `jain`, `eggetarian`) with contradictory dish-name detection.
  - Allergen alias & ingredient inference (`peanut`, `tree_nut`, `dairy`, `gluten`, `soy`, `egg`, `shellfish`) with fail-closed behavior on missing metadata.
  - Closed-restaurant blocking and single-restaurant cart integrity.
  - Prompt-injection sanitization across catalog descriptions.
  - Cryptographic, expiring, single-use, cart-version-bound `confirmationId` tokens + mandatory second confirmation above `₹2,000`.
- **Evaluation Token Endpoint:** `POST /api/eval/token` provisions isolated evaluation users with Bearer tokens valid for both REST and `/mcp`.
- **Order Simulator:** Deterministic lifecycle (`PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED`, `CANCELLED`) with SSE live streaming.

## Architecture & Tech Stack

- **Frontend:** React 19, TypeScript, Tailwind CSS v4, Vite, React Router, Lucide React
- **Backend & MCP:** Node.js 24, Express 5, Zod, `@modelcontextprotocol/sdk` (`StreamableHTTPServerTransport`)
- **AI Agent:** Vercel AI SDK (`ai`, `@ai-sdk/mcp`, `@ai-sdk/gateway`, `@ai-sdk/openai`, `@ai-sdk/google`, `@ai-sdk/anthropic`) + deterministic MCP orchestrator fallback
- **Database:** PostgreSQL / Supabase RLS (`supabase/migrations/001_initial_schema.sql`, `supabase/migrations/002_rls_initplan_and_fk_indexes.sql`) + zero-config `node:sqlite` (`data/local.db`) local persistence
- **Testing & Evals:** Vitest, Supertest, Playwright, and 40-intent evaluation runner

See [ARCHITECTURE.md](ARCHITECTURE.md), [TECH_STACK.md](TECH_STACK.md), [SECURITY.md](SECURITY.md), [API.md](API.md), [EVALUATION.md](EVALUATION.md), and [DEPLOYMENT.md](DEPLOYMENT.md).

## Local Installation & Running

### Prerequisites

- Node.js `>= 22` (tested on `v24.21.0`)
- npm `>= 10`

### 1. Install dependencies & configure environment

```bash
npm install
cp .env.example .env
```

*(Optional)* Set `DATABASE_URL` for PostgreSQL/Supabase and an LLM API key (`AI_GATEWAY_API_KEY`, `OPENAI_API_KEY`, `GOOGLE_GENERATIVE_AI_API_KEY`, or `ANTHROPIC_API_KEY`). Without them, Twiggy Genie runs locally using `data/local.db` (`node:sqlite`) and the deterministic MCP orchestrator.

### 2. Ingest the dataset

```bash
npm run ingest
```

Validates JSON/CSV parity, ingests 120 restaurants and 3,000 dishes, detects 8 prompt-injected descriptions, and saves `data/ingestion-report.json`.

### 3. Start development servers

```bash
npm run dev
```

- Web App: `http://localhost:5173`
- Commerce API & Agent: `http://localhost:4000`
- Remote MCP Endpoint: `http://localhost:4000/mcp`

## MCP Setup (Claude Desktop / Cursor / MCP Inspector)

1. Generate an evaluation token or copy your token from `/profile`:
   ```bash
   curl -X POST http://localhost:4000/api/eval/token \
     -H "Content-Type: application/json" \
     -d '{"diet":"veg","allergens":["peanuts"],"city":"Chennai","budget":500}'
   ```
2. Configure your MCP client:
   ```json
   {
     "mcpServers": {
       "twiggy-genie": {
         "url": "http://localhost:4000/mcp",
         "headers": {
           "Authorization": "Bearer <your-token>"
         }
       }
     }
   }
   ```

## Tests & Evaluations

```bash
npm run typecheck    # TypeScript verification across all workspaces
npm run build        # Production build (shared, backend, frontend)
npm test             # Unit, API, security, and MCP integration tests (16/16 passing)
npm run test:e2e     # Playwright browser end-to-end journey tests
npm run eval         # 40-intent evaluation runner -> evaluations/results/latest.{json,md}
```

## Limitations & Notes

- **Simulated AI Stand-In Without API Key:** When no external LLM key is provided, chat runs on `deterministic-mcp-orchestrator` (all MCP calls, DB transactions, and guardrails remain 100% live).
- **Distance-Based ETA:** Delivery ETA is estimated from `prep_minutes` plus Haversine travel approximation and is explicitly presented as an estimate, not a guarantee.
- **Deployment:** Production deployment manifests (`vercel.json`, `api/index.ts`, `render.yaml`, `Dockerfile`, and `supabase/migrations/*.sql`) are configured; live cloud deployment requires configuring `DATABASE_URL` and billing/provider keys in the target platform environment.
