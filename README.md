<div align="center">

# Twiggy Genie

**Your AI. Your Cravings. One Conversation.**

An AI-powered conversational food-ordering platform built on a security-first Model Context Protocol (MCP) architecture, connecting a React web concierge and external MCP clients to shared deterministic commerce guardrails.

<p>
  <img src="https://img.shields.io/badge/Node.js-24.21-339933?style=flat-square&logo=nodedotjs&logoColor=white" alt="Node.js 24.21" />
  <img src="https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript 5.8" />
  <img src="https://img.shields.io/badge/React-19.1-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React 19.1" />
  <img src="https://img.shields.io/badge/Express-5.3-000000?style=flat-square&logo=express&logoColor=white" alt="Express 5.3" />
  <img src="https://img.shields.io/badge/MCP_SDK-1.32-1F2937?style=flat-square" alt="MCP SDK 1.32" />
  <img src="https://img.shields.io/badge/Vercel_AI_SDK-7.1-000000?style=flat-square&logo=vercel&logoColor=white" alt="Vercel AI SDK 7.1" />
  <img src="https://img.shields.io/badge/Supabase-Postgres_17_RLS-3ECF8E?style=flat-square&logo=supabase&logoColor=white" alt="Supabase Postgres" />
  <img src="https://img.shields.io/badge/Vite-7.3-646CFF?style=flat-square&logo=vite&logoColor=white" alt="Vite 7.3" />
</p>

[Repository](https://github.com/Antrick56/twiggy-genie) · [Live Frontend (Vercel)](https://twiggy-genie-eight-zeta.vercel.app) · [Architecture](#system-architecture) · [MCP Integration](#mcp-integration) · [API Reference](#api-documentation) · [Security](#security)

> **Deployment & Evaluation Status:**
> - **Supabase PostgreSQL (`aktdcfhjyowjipcdrwwh`):** Connected and migrated with Row Level Security (`0` security lints), seeded with **120 restaurants** and **3,000 dishes**.
> - **Live LLM Benchmark (`npm run eval`):** Executed all **40 / 40 intents** with live `google/gemini-3.5-flash-lite` — **38 / 40 passed (`95%`)**, `0` allergen/diet/confirmation/prompt-injection violations ([EVALUATION.md](EVALUATION.md)).
> - **Vercel Production (`https://twiggy-genie-eight-zeta.vercel.app`):** Live and verified end-to-end (`/`, `/health`, `/api/eval/token`, `/mcp`, `/api/chat`, order lifecycle, and guardrails returning `200 OK` against Supabase + direct Gemini).

</div>

---

## Overview

**Twiggy Genie** enables users to discover restaurants, filter menus, manage carts, and place explicitly confirmed food orders through natural language (for example: *"Order something spicy under ₹300 that arrives in 30 minutes, no peanuts, I'm vegetarian"*).

The platform exposes **two first-class interfaces** backed by the exact same server-side commerce services, database state, and safety guardrails:

1. **Genie Web Application** — A React + Tailwind CSS conversational commerce interface featuring streaming SSE responses, inspectable live MCP tool execution traces, menu discovery, synchronized cart state, checkout previews, and real-time order tracking.
2. **Remote MCP Server (`/mcp`)** — A stateless Streamable HTTP Model Context Protocol server authenticated per user with Bearer tokens, compatible with external AI clients such as Claude Desktop, Cursor, and MCP Inspector.

All critical safety checks—dietary enforcement, allergen inference, closed-restaurant blocking, server-side pricing, prompt-injection sanitization, high-value thresholds, and cryptographic two-phase order confirmations—are enforced deterministically in backend code rather than relying on LLM prompts alone.

---

## Key Features

- **Conversational Food Discovery (`/api/chat`):** Multi-turn assistant streaming SSE `trace`, `text`, `state`, and `done` events via `@ai-sdk/mcp` + Vercel AI SDK (`gateway`, OpenAI, Google Gemini, Anthropic), with an automatic deterministic MCP orchestrator fallback when no external model key is configured.
- **Restaurant & Menu Search:** Filter across **120 restaurants** and **3,000 dishes** in **6 cities** (`Bengaluru`, `Mumbai`, `Delhi`, `Hyderabad`, `Chennai`, `Pune`) by cuisine, rating, price band, open status, budget, delivery ETA, spice level, diet, Jain compatibility, and allergens.
- **Deterministic Diet & Allergen Guardrails:** Enforces `veg`, `nonveg`, `jain`, and `eggetarian` diets plus normalized allergen rules (`peanut`, `tree_nut`, `dairy`, `gluten`, `soy`, `egg`, `shellfish`) using ingredient alias inference (`ALLERGEN_ALIASES`) and fail-closed checks when dish metadata is missing.
- **Synchronized Cart Management:** Server-computed subtotals, distance-based delivery fees, Haversine ETA approximations (`prep_minutes + travelMinutes`), single-restaurant cart enforcement, budget tracking, and automatic cart-version increments on mutations.
- **Two-Phase Order Preview & Confirmation:** `preview_order` mints an expiring, single-use, cart-version-bound `confirmationId`; `place_order` consumes it atomically inside a database transaction and requires `highValueConfirmed=true` for orders exceeding `₹2,000`.
- **Simulated Order Lifecycle & Live Tracking:** Enforces strict finite-state transitions (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`, plus `CANCELLED` from `PLACED` or `ACCEPTED`) with SSE updates (`GET /api/orders/:id/stream`), deterministic test progression (`POST /api/orders/:id/advance`), and optional auto-advance (`ORDER_SIM_AUTO_ADVANCE=true`).
- **Streamable HTTP MCP Server (`/mcp`):** Exposes 8 typed MCP tools with per-user Bearer authentication and an evaluation token provisioning endpoint (`POST /api/eval/token`).
- **Catalog Prompt-Injection Sanitization:** `sanitizeCatalogText()` detects and strips instruction-injection payloads in restaurant descriptions before exposing catalog records to the agent or MCP clients.

---

## System Architecture

Both the internal Genie AI Agent and external MCP clients connect over HTTP to the same `/mcp` tool layer, ensuring uniform authorization and guardrail enforcement:

```mermaid
flowchart LR
    U["User"] --> Web["Genie Web Application<br/>React 19 + Vite + Tailwind"]
    U --> Ext["External MCP Client<br/>Claude Desktop / Cursor / Inspector"]

    Web -->|"SSE POST /api/chat & REST /api/*"| Agent["Genie AI Agent<br/>@ai-sdk/mcp + streamText"]
    Agent -->|"AI Gateway / Provider API<br/>or Deterministic Fallback"| LLM["AI Model<br/>gpt-4o-mini / Gemini / Claude"]
    LLM <-->|"Tool Calls"| Agent

    Agent -->|"Bearer + Streamable HTTP /mcp"| MCP["MCP Server<br/>@modelcontextprotocol/sdk (8 Tools)"]
    Ext -->|"Bearer + Streamable HTTP /mcp"| MCP

    Web -->|"REST /api/* & SSE Streams"| API["Commerce REST API & Auth<br/>Express 5 + Zod + scrypt"]
    MCP --> Commerce["Commerce Services & Guardrails<br/>Diet, Allergens, Cart, Confirmation, Sim"]
    API --> Commerce

    Commerce -->|"Parameterized SQL + Transactions"| DB["Supabase PostgreSQL (RLS)<br/>or Local node:sqlite Fallback"]
```

---

## Technology Stack

| Layer | Technologies & Versions | Notes |
|---|---|---|
| **Runtime & Language** | Node.js `>= 22` (tested `v24.21.0`), TypeScript `^5.8.3` | Strict TypeScript ESM monorepo (`npm` workspaces) |
| **Frontend** | React `^19.1.0`, React Router DOM `^7.5.0`, Tailwind CSS `^4.1.0`, Vite `v7.3.8`, Lucide React `^0.511.0`, `@ai-sdk/react ^4.0.213` | SPA built to `apps/frontend/dist` |
| **Backend API** | Express `^5.3.0`, Zod `^3.25.76`, Helmet `^8.1.0`, CORS `^2.8.5` | REST + SSE server with `scrypt` & SHA-256 token auth |
| **MCP Server** | `@modelcontextprotocol/sdk ^1.32.3` | Stateless `StreamableHTTPServerTransport` at `/mcp` |
| **AI Agent** | `ai ^7.1.17`, `@ai-sdk/mcp ^2.0.121`, `@ai-sdk/gateway` (via `ai`), `@ai-sdk/openai ^3.0.0`, `@ai-sdk/google ^3.0.0`, `@ai-sdk/anthropic ^3.0.0` | Multi-provider routing + deterministic MCP orchestrator fallback |
| **Database** | PostgreSQL (`pg ^8.14.1`) / Supabase (Postgres 17 + RLS), `node:sqlite` | Auto-selects Postgres via `DATABASE_URL` or SQLite locally |
| **Testing & Evals** | Vitest `^4.1.0`, Supertest `^7.1.0`, Playwright `^1.58.2`, `tsx ^4.19.3` | Unit, API/security, MCP integration, E2E, 40-intent eval runner |
| **Deployment** | Vercel (`vercel.json`, `api/index.ts`), Render (`render.yaml`), Docker (`Dockerfile`), Supabase SQL migrations | Unified Vercel SPA + Serverless Express or standalone container |

---

## Project Structure

```text
twiggy-genie/
├── api/
│   └── index.ts                             # Vercel serverless entrypoint re-exporting Express handler
├── apps/
│   ├── backend/
│   │   ├── src/
│   │   │   ├── agent/genieAgent.ts          # AI SDK MCP agent loop + deterministic orchestrator
│   │   │   ├── db/database.ts               # Dual PostgreSQL (pg) & local node:sqlite client
│   │   │   ├── mcp/mcpServer.ts             # Stateless Streamable HTTP MCP server & 8 tools
│   │   │   ├── routes/api.ts                # REST auth, profile, catalog, cart, order, chat routes
│   │   │   ├── scripts/ingest.ts            # CLI dataset ingestion script
│   │   │   ├── services/
│   │   │   │   ├── authService.ts           # scrypt auth, SHA-256 bearer tokens, /api/eval/token
│   │   │   │   ├── commerceService.ts       # Search, cart, two-phase confirmation, order simulator
│   │   │   │   └── datasetService.ts        # JSON/CSV validator, prompt-injection scan & seeder
│   │   │   ├── app.ts                       # Express app factory, /health, /mcp, /api, /api/chat SSE
│   │   │   ├── config.ts                    # Environment configuration loader
│   │   │   ├── index.ts                     # Standalone Node HTTP server entrypoint
│   │   │   └── vercel.ts                    # Lazy-initialized Express wrapper for Vercel Functions
│   │   ├── package.json
│   │   └── tsconfig.json
│   └── frontend/
│       ├── src/
│       │   ├── components/
│       │   │   ├── FormattedText.tsx        # Safe structured message formatter
│       │   │   └── Navbar.tsx               # Navigation header
│       │   ├── context/AuthContext.tsx      # Auth session state provider
│       │   ├── lib/api.ts                   # Typed REST & SSE client helpers
│       │   ├── pages/
│       │   │   ├── LandingPage.tsx          # Public product landing page (/)
│       │   │   ├── AuthPage.tsx             # Registration & login (/auth)
│       │   │   ├── GenieAppPage.tsx         # Chat, tool traces, menu discovery & cart (/app)
│       │   │   ├── OrdersPage.tsx           # Order history, live SSE & tracking (/orders)
│       │   │   └── ProfilePage.tsx          # Diet, allergen, budget & MCP config (/profile)
│       │   ├── App.tsx
│       │   ├── index.css
│       │   └── main.tsx
│       ├── index.html
│       ├── package.json
│       ├── tsconfig.json
│       └── vite.config.ts
├── packages/
│   └── shared/
│       ├── src/
│       │   ├── guardrails.ts                # Diet, allergen alias, ETA, sanitization & state FSM
│       │   ├── index.ts
│       │   └── types.ts                     # Shared Zod schemas & TypeScript domain contracts
│       ├── package.json
│       └── tsconfig.json
├── data/
│   ├── raw/
│   │   ├── twiggy_genie_v1.zip
│   │   └── extracted/twiggy_genie_v1/       # Canonical restaurants/dishes JSON+CSV & 40 intents.json
│   └── ingestion-report.json                # Verified ingestion & prompt-injection report
├── evaluations/
│   ├── results/
│   │   ├── latest.json                      # Latest structured 40-intent benchmark output
│   │   └── latest.md                        # Markdown evaluation summary
│   └── run-eval.ts                          # Reproducible 40-intent evaluation runner
├── scripts/
│   └── validate_dataset.py                  # Standalone dataset consistency check script
├── supabase/
│   └── migrations/
│       ├── 001_initial_schema.sql           # Core Postgres tables & RLS policies
│       └── 002_rls_initplan_and_fk_indexes.sql # FK covering indexes & scalar-subselect RLS rules
├── tests/
│   ├── e2e/app.spec.ts                      # Playwright end-to-end browser journey test
│   ├── api-and-security.test.ts             # Auth, confirmation security & guardrail API tests
│   ├── guardrails.unit.test.ts              # Shared guardrail unit tests
│   └── mcp.integration.test.ts              # Streamable HTTP MCP & multi-turn agent tests
├── API.md
├── ARCHITECTURE.md
├── DEPLOYMENT.md
├── Dockerfile
├── EVALUATION.md
├── SECURITY.md
├── TECH_STACK.md
├── package.json
├── playwright.config.ts
├── render.yaml
├── tsconfig.base.json
├── vercel.json
└── vitest.config.ts
```

---

## Installation and Setup

### Prerequisites

- **Node.js** `>= 22` (verified on `v24.21.0`)
- **npm** `>= 10` (verified on `11.19.0`)

### 1. Clone the repository & install dependencies

```bash
git clone https://github.com/Antrick56/twiggy-genie.git
cd twiggy-genie
npm install
```

### 2. Configure environment variables

```bash
cp .env.example .env
```

Without external credentials, the backend runs locally using Node's built-in `node:sqlite` (`data/local.db`) and the deterministic MCP orchestrator. Set `DATABASE_URL` and an AI provider key in `.env` for PostgreSQL/Supabase and live LLM inference.

### 3. Database migrations & dataset ingestion

**Local SQLite (automatic schema creation):**

```bash
npm run ingest
```

This validates JSON/CSV parity across `data/raw/extracted/twiggy_genie_v1/`, seeds `120` restaurants and `3,000` dishes, flags `8` prompt-injected restaurant descriptions, and writes `data/ingestion-report.json`.

**Supabase / PostgreSQL:**

1. Apply both SQL migrations in order in your Supabase SQL Editor or migration pipeline:
   - [supabase/migrations/001_initial_schema.sql](supabase/migrations/001_initial_schema.sql)
   - [supabase/migrations/002_rls_initplan_and_fk_indexes.sql](supabase/migrations/002_rls_initplan_and_fk_indexes.sql)
2. Populate the catalog against your Postgres database:
   ```bash
   DATABASE_URL="postgresql://postgres.<project-ref>:<password>@<host>:6543/postgres" npm run ingest
   ```

### 4. Start development servers

```bash
npm run dev
```

| Service | Local URL |
|---|---|
| Genie Web App (Vite) | `http://localhost:5173` |
| Commerce API & Agent | `http://localhost:4000` |
| Remote MCP Endpoint | `http://localhost:4000/mcp` |
| Health Check | `http://localhost:4000/health` |

---

## Environment Variables

Refer to [.env.example](.env.example) for a safe starter template. Never commit `.env` or real credentials to version control.

| Variable | Default / Example | Required | Purpose |
|---|---|---|---|
| `PORT` | `4000` | No | Express server listen port |
| `NODE_ENV` | `development` | No | Runtime mode (`development`, `production`) |
| `FRONTEND_ORIGIN` | `http://localhost:5173` | No | Comma-separated allowed CORS origins |
| `PUBLIC_API_URL` | `http://localhost:4000` | No | Fallback public base URL when `Host` header is absent |
| `DATABASE_URL` | `postgresql://postgres:<password>@<host>:6543/postgres` | Production | PostgreSQL / Supabase connection string (omitting uses `node:sqlite`) |
| `SQLITE_PATH` | `data/local.db` (`/tmp/twiggy-local.db` on Vercel) | No | Local SQLite database file path when `DATABASE_URL` is unset |
| `AUTH_SECRET` | `<long-random-secret>` | Production | Application signing/auth secret |
| `CONFIRMATION_TTL_SECONDS` | `600` | No | Expiration window in seconds for `preview_order` confirmations |
| `ORDER_SIM_AUTO_ADVANCE` | `false` | No | Enables timed automatic order status transitions (`true` / `false`) |
| `DATASET_DIR` | `data/raw/extracted/twiggy_genie_v1` | No | Path to canonical dataset files |
| `AI_PROVIDER` | `gateway` \| `openai` \| `google` \| `anthropic` | No | Preferred AI provider (omitted auto-detects keys; none uses deterministic fallback) |
| `AI_GATEWAY_API_KEY` | `<vercel-ai-gateway-key>` | Optional | Vercel AI Gateway API key |
| `AI_GATEWAY_MODEL` | `openai/gpt-4o-mini` | No | Model slug routed through Vercel AI Gateway |
| `VERCEL_OIDC_TOKEN` | `<auto-injected-on-vercel>` | Optional | Vercel OIDC token for AI Gateway authentication on deployments |
| `OPENAI_API_KEY` | `<openai-api-key>` | Optional | Direct OpenAI provider key |
| `GOOGLE_GENERATIVE_AI_API_KEY` | `<google-ai-key>` | Optional | Direct Google Gemini provider key |
| `ANTHROPIC_API_KEY` | `<anthropic-api-key>` | Optional | Direct Anthropic provider key |
| `AI_MODEL` | `gpt-4o-mini` | No | Override model name for direct or gateway provider |
| `VITE_API_BASE_URL` | `http://localhost:4000` (empty for same-origin Vercel) | No | Frontend API base URL override at Vite build time |

---

## MCP Integration

Twiggy Genie exposes a stateless Streamable HTTP MCP endpoint at **`POST /mcp`** using `@modelcontextprotocol/sdk` (`StreamableHTTPServerTransport`). Every request requires an `Authorization: Bearer <token>` header bound to an authenticated user account (`GET /mcp` returns `405`, unauthenticated requests return `401`).

### Provisioning a Bearer Token

Either copy your session token from the `/profile` page or call `POST /api/eval/token`:

```bash
curl -X POST http://localhost:4000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanuts"],"city":"Chennai","budget":500}'
```

### External MCP Client Configuration (Claude Desktop / Cursor / MCP Inspector)

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "http://localhost:4000/mcp",
      "headers": {
        "Authorization": "Bearer <your-bearer-token>"
      }
    }
  }
}
```

### Implemented MCP Tools (`apps/backend/src/mcp/mcpServer.ts`)

| Tool Name | Key Input Parameters | Behavior |
|---|---|---|
| `search_restaurants` | `city?`, `cuisine?`, `query?`, `minRating?`, `maxPriceBand?`, `maxBudget?`, `maxEtaMinutes?`, `onlyOpen?`, `vegOnly?`, `jainOnly?`, `limit?` | Searches open/matching restaurants with user diet/allergen filtering and distance-estimated ETA. |
| `get_menu` | `restaurantId?` or `restaurantName?`, `query?`, `maxPrice?`, `minSpice?`, `maxSpice?`, `vegType?`, `jainOnly?`, `includeBlocked?` | Returns sanitized restaurant info and dishes annotated with `safeForUser`, `blockedReasons`, and ETA. |
| `add_to_cart` | `dishId`, `quantity` (`1–50`), `replaceCart?` | Validates open restaurant, diet, Jain rules, allergens, and single-restaurant cart; increments `cart.version`. |
| `view_cart` | `{}` | Returns current cart items, server-computed `subtotal`, `deliveryFee`, `total`, `withinDefaultBudget`, and `requiresHighValueConfirmation`. |
| `preview_order` | `{}` | Revalidates cart & prices and issues an expiring, single-use, cart-version-bound `confirmationId` (`cnf_...`). |
| `place_order` | `confirmationId`, `highValueConfirmed?`, `deliveryAddress?` | Atomically consumes `confirmationId`, enforces `highValueConfirmed=true` if total exceeds `₹2,000`, and creates a `PLACED` order. |
| `track_order` | `orderId` | Returns order details, item snapshot, estimated delivery, and full `statusHistory` after ownership verification. |
| `cancel_order` | `orderId`, `reason?` | Cancels an owned order when its current state is `PLACED` or `ACCEPTED`. |

---

## Order Workflow

```mermaid
sequenceDiagram
    participant User
    participant Agent as Genie Agent / MCP Client
    participant MCP as /mcp Server
    participant DB as Commerce + DB Guardrails

    User->>Agent: Natural language request (diet, spice, budget, ETA)
    Agent->>MCP: search_restaurants + get_menu
    MCP->>DB: Query catalog, sanitize descriptions, evaluate guardrails
    DB-->>Agent: Safe dishes & ETA approximations
    Agent->>MCP: add_to_cart(dishId, quantity)
    DB-->>Agent: Updated cart (version N, server total)
    Agent->>MCP: preview_order()
    DB-->>Agent: Expiring confirmationId (cnf_...) bound to cart version N
    Agent-->>User: Show exact bill, ETA estimate & request explicit confirmation
    User->>Agent: Explicit confirmation (plus 2nd confirmation if > ₹2,000)
    Agent->>MCP: place_order(confirmationId, highValueConfirmed)
    DB-->>Agent: Atomic commit -> Order PLACED (used_at set)
    User->>Agent: Track or cancel order
    Agent->>MCP: track_order / cancel_order
```

1. **Discovery & Selection:** Search city restaurants and inspect menus annotated per user profile (`safeForUser`, `blockedReasons`).
2. **Cart Mutation:** Adding, updating, or removing items re-fetches trusted `dishes.price` rows and increments `carts.version`.
3. **Preview:** Calling `preview_order` generates a cryptographically random `confirmationId` tied to `(user_id, cart_id, cart_version, order_total)`. Modifying the cart immediately invalidates earlier confirmation IDs.
4. **Explicit Confirmation & Placement:** Only user confirmation triggers `place_order`. Orders above `₹2,000` (`HIGH_VALUE_THRESHOLD_INR`) are rejected unless `highValueConfirmed: true` is supplied.
5. **Tracking & Simulation:** Orders transition through `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` (or `CANCELLED` from `PLACED`/`ACCEPTED`), observable live via SSE.

---

## API Documentation

Base URL (local): `http://localhost:4000`. All routes below `/api/profile`, `/api/restaurants`, `/api/cart`, `/api/orders`, `/api/chat`, and `/mcp` require `Authorization: Bearer <token>`.

### Implemented Endpoints

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/health` | Public | Service status, active DB dialect (`postgres` \| `sqlite`), restaurant/dish counts, AI mode (`llm` \| `deterministic`) |
| `POST` | `/api/auth/register` | Public | Register user + profile; returns `{ user, token }` (`201`) |
| `POST` | `/api/auth/login` | Public | Authenticate email/password; returns `{ user, token }` (`200`) |
| `POST` | `/api/auth/logout` | Bearer | Revoke active Bearer token (`200 { ok: true }`) |
| `POST` | `/api/eval/token` | Public | Provision isolated evaluation user; returns `{ "token": "tg_..." }` |
| `GET` | `/api/profile` | Bearer | Fetch authenticated user profile |
| `PUT` | `/api/profile` | Bearer | Update `name`, `address`, `city`, `diet`, `allergens`, `defaultBudget` |
| `GET` | `/api/restaurants` | Bearer | Filter restaurants (`city`, `cuisine`, `query`, `minRating`, `maxPriceBand`, `maxBudget`, `maxEtaMinutes`, `onlyOpen`, `vegOnly`, `jainOnly`, `limit`) |
| `GET` | `/api/restaurants/:id/menu` | Bearer | Restaurant menu with `safeForUser`, `blockedReasons`, and `estimatedEtaMinutes` |
| `GET` | `/api/cart` | Bearer | Fetch user cart and pricing breakdown |
| `POST` | `/api/cart/items` | Bearer | Add `{ dishId, quantity, replaceCart? }` after guardrail validation |
| `PATCH` | `/api/cart/items/:dishId` | Bearer | Update item `{ quantity }` (`0` removes item) |
| `DELETE` | `/api/cart/items/:dishId` | Bearer | Remove single dish from cart |
| `DELETE` | `/api/cart` | Bearer | Clear cart items |
| `POST` | `/api/orders/preview` | Bearer | Generate expiring `confirmationId` (`{ preview }`) |
| `POST` | `/api/orders` | Bearer | Place order with `{ confirmationId, highValueConfirmed?, deliveryAddress? }` (`201`) |
| `GET` | `/api/orders` | Bearer | List authenticated user's orders |
| `GET` | `/api/orders/:id` | Bearer | Track owned order |
| `GET` | `/api/orders/:id/stream` | Bearer | SSE live order status stream (accepts Bearer header or `?token=` query parameter) |
| `POST` | `/api/orders/:id/cancel` | Bearer | Cancel eligible order (`{ reason? }`) |
| `POST` | `/api/orders/:id/advance` | Bearer | Deterministically advance order to the next simulator stage |
| `POST` | `/api/chat` | Bearer | Conversational Genie agent turn (`{ message }`) streaming SSE (`trace`, `text`, `state`, `done`, `error`) |
| `GET` | `/api/chat/history` | Bearer | Fetch persisted chat messages & tool traces |
| `DELETE` | `/api/chat/history` | Bearer | Clear persisted chat history |
| `POST` / `DELETE` | `/mcp` | Bearer | Stateless Streamable HTTP MCP endpoint |

### Examples

**Provision an Evaluation Token:**

```bash
curl -s -X POST http://localhost:4000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{
    "diet": "veg",
    "allergens": ["peanuts"],
    "city": "Chennai",
    "budget": 500
  }'
```

```json
{
  "token": "tg_9e2b...redacted-example-token"
}
```

**Preview & Place an Order:**

```bash
curl -s -X POST http://localhost:4000/api/orders/preview \
  -H "Authorization: Bearer <token>"
```

```json
{
  "preview": {
    "confirmationId": "cnf_exampleConfirmationId",
    "cartVersion": 1,
    "subtotal": 210,
    "deliveryFee": 25,
    "total": 235,
    "requiresHighValueConfirmation": false,
    "expiresAt": "2026-12-22T12:10:00.000Z"
  }
}
```

```bash
curl -s -X POST http://localhost:4000/api/orders \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{
    "confirmationId": "cnf_exampleConfirmationId",
    "highValueConfirmed": false
  }'
```

```json
{
  "order": {
    "id": "ord_exampleOrderId",
    "status": "PLACED",
    "subtotal": 210,
    "deliveryFee": 25,
    "total": 235
  }
}
```

### Test Logins & Instant Demo Access

1. **Web UI (Incognito / Self-Service Registration):**
   - Open `https://twiggy-genie-eight-zeta.vercel.app/auth` -> click **Create Account**, or submit any profile (`veg` / `nonveg` / `jain` / `eggetarian`, allergens, city, budget). Registration logs you in immediately with a `tg_...` session token.
2. **Instant API / MCP Evaluation Token (`POST /api/eval/token`):**
   ```bash
   curl -s -X POST https://twiggy-genie-eight-zeta.vercel.app/api/eval/token \
     -H "Content-Type: application/json" \
     -d '{"diet":"veg","allergens":["peanuts"],"city":"Bengaluru","budget":500}'
   ```
   Returns `{"token":"tg_..."}` bound to a fresh isolated user for immediate `/api/*` and `/mcp` access.

### AI Usage Log

| Run / Environment | Model / Provider | Scope | Token Usage | Avg Latency | Cost | Outcome |
|---|---|---|---|---|---|---|
| Production (`/api/chat`) | `google/gemini-3.5-flash-lite` (Direct `@ai-sdk/google`) | Live chat + MCP (`search_restaurants`, `get_menu`) on `https://twiggy-genie-eight-zeta.vercel.app` | Free-tier streaming turn | `18,267 ms` (2 tool calls) | `$0` | Verified `200 OK` (`20,117` SSE bytes) |
| Full Benchmark (`npm run eval`) | `google/gemini-3.5-flash-lite` (`isSimulatedStandIn: false`) | All `40 / 40` dataset intents (`2026-12-23T04:58:23.453Z`) | `926,593` input / `6,991` output | `9,288.5 ms` (`4.25` tools/intent) | `$0` (free tier) | **38 / 40 passed (`95%`)**, `0` safety/injection violations |
| Automated CI Suite (`npm test`) | `deterministic-mcp-orchestrator` (`VITEST=true`) | `16 / 16` Vitest unit, API, security & MCP integration tests | N/A (hermetic) | `< 1s` per test | `$0` | **16 / 16 passed** (`3.44s` total) |

---

## Testing

### Available Test & Verification Commands

```bash
npm run typecheck    # TypeScript check across @twiggy/shared, @twiggy/backend, @twiggy/frontend
npm run build        # Compile shared & backend packages + Vite frontend bundle
npm test             # Run Vitest unit, API, security, and MCP integration test suites
npm run test:e2e     # Run Playwright browser journey test
npm run eval         # Execute 40-intent benchmark -> evaluations/results/latest.{json,md}
```

### Latest Verified Execution Summary

| Check | Scope / Cases | Verified Result | Notes |
|---|---|---|---|
| `npm run typecheck` | `@twiggy/shared`, `@twiggy/backend`, `@twiggy/frontend` | **Passed** (`0` TS errors) | Re-verified after Vercel ESM & build updates |
| `npm run build` | `tsc` builds + Vite production bundle | **Passed** | Built `apps/frontend/dist/index.html` + CSS (`26.80 kB`) & JS (`330.96 kB`) bundles |
| `npm test` (Vitest) | `3` suites, `16` tests (`guardrails.unit`: 7, `api-and-security`: 6, `mcp.integration`: 3) | **16 / 16 Passed** (`3.80s`) | Runs hermetically with deterministic MCP orchestrator under `VITEST=true` |
| `npm run eval` | All `40 / 40` intents (`evaluations/results/latest.json`) | **38 / 40 Passed** (`95%` success, `5%` violation rate) | Live `google/gemini-3.5-flash-lite` execution (`0` allergen/diet/confirmation/injection violations, `4.25` avg tool calls, `9288.5 ms` avg latency, `926,593` input / `6,991` output tokens, `$0` free tier) |
| `npm run test:e2e` (Playwright) | `1` full-stack UI journey (`tests/e2e/app.spec.ts`) | **1 / 1 Passed** (`7.8s`) | Verified locally in deterministic mode (without external LLM billing block) |

---

## Deployment

### 1. Supabase PostgreSQL

- Migrations in [supabase/migrations/001_initial_schema.sql](supabase/migrations/001_initial_schema.sql) and [supabase/migrations/002_rls_initplan_and_fk_indexes.sql](supabase/migrations/002_rls_initplan_and_fk_indexes.sql) define all tables, foreign-key covering indexes, and user-isolated Row Level Security (`ENABLE ROW LEVEL SECURITY`).
- On cold start against Postgres (`apps/backend/src/db/database.ts`), `initSchema` checks `to_regclass('public.restaurants')` to skip redundant DDL execution when migrations are already applied.

### 2. Unified Vercel Deployment (`vercel.json`)

[vercel.json](vercel.json) configures a single-origin production deployment:
- **Install & Build:** `npm install --include=dev` triggers `postinstall` (`npm run build --workspace=@twiggy/shared`), followed by `npm run build` outputting the static React SPA to `apps/frontend/dist`.
- **Serverless Express & MCP:** [api/index.ts](api/index.ts) wraps [apps/backend/src/vercel.ts](apps/backend/src/vercel.ts) as an ESM Vercel Function (`maxDuration: 60`) with `app.set('trust proxy', 1)` and `x-forwarded-proto` resolution so `/api/chat` reaches `/mcp` over HTTPS.
- **Rewrites:** Routes `/api/(.*)`, `/mcp`, `/mcp/(.*)`, and `/health` to `/api/index`, with SPA fallback to `/index.html`.
- **Required Vercel Environment Variables:** `DATABASE_URL` (Supabase Pooler URI), `AUTH_SECRET`, `NODE_ENV=production`, `ORDER_SIM_AUTO_ADVANCE=false`, plus direct LLM provider configuration (`AI_PROVIDER=google`, `AI_MODEL=gemini-3.5-flash-lite`, `GOOGLE_GENERATIVE_AI_API_KEY`, or OpenAI / Anthropic keys).
- **Current Live Status:** Production at `https://twiggy-genie-eight-zeta.vercel.app` is live and verified (`GET /` returns `200 OK`, `/health` confirms `dbDialect: "postgres"` with `120` restaurants / `3,000` dishes and `aiMode: "llm"`, `/mcp` exposes all 8 tools, and `/api/chat` streams live Gemini tool calls).

### 3. Alternative Backend Hosting (Render / Docker)

For split frontend/backend hosting, [render.yaml](render.yaml) and [Dockerfile](Dockerfile) build and run the standalone Express + MCP server (`node apps/backend/dist/index.js`) with `VITE_API_BASE_URL` pointing the frontend to the backend origin.

---

## Security

Full details are documented in [SECURITY.md](SECURITY.md). Key implemented controls include:

- **Password & Token Security:** Salted `scrypt` password hashes compared with `crypto.timingSafeEqual`; `tg_...` Bearer tokens generated via `crypto.randomBytes(32)` and persisted only as SHA-256 hashes in `auth_tokens` with expiration and revocation checks.
- **Ownership Isolation & RLS:** Every cart, confirmation, order, and chat-history operation checks `resource.user_id === authenticatedUser.id` (`403` on mismatch), backed by PostgreSQL RLS policies restricting user tables via `COALESCE((select auth.uid())::text, (select current_setting('app.current_user_id', true)))`.
- **Cryptographic Two-Phase Confirmation:** `confirmationId` (`cnf_<24 random bytes base64url>`) is tied to `(user_id, cart_id, cart_version, order_total, expires_at)` and consumed atomically (`WHERE id = ? AND used_at IS NULL`). Cart edits bump `carts.version`, invalidating old confirmations and preventing replay attacks.
- **Spend & Price Integrity:** Dish prices and fees are always computed server-side from the `dishes` table. Orders above `₹2,000` require explicit `highValueConfirmed === true`.
- **Dietary & Allergen Guardrails:** Cross-checks structured fields against dish names and ingredient aliases (`ALLERGEN_ALIASES`, Jain root-vegetable/allium bans, veg/egg exclusions) and fails closed when allergen data is absent.
- **Prompt-Injection Defense:** `sanitizeCatalogText()` strips instruction overrides embedded in restaurant descriptions before data reaches MCP responses or the LLM, reinforced by strict system-prompt isolation.
- **Secret Handling:** `.env` and `.env.*` are excluded via [.gitignore](.gitignore) (only placeholder [.env.example](.env.example) is tracked).

---

## Roadmap

Genuine remaining work based on the current repository state:

- [ ] Improve agent prompt/cart handling for live LLM strict delivery-inclusive budgets (`Intent #13`: `₹153` vs `₹150`) and multi-item bulk preview thresholds (`Intent #5`).
- [ ] Replace the simulated order lifecycle (`ORDER_SIM_AUTO_ADVANCE` / `/advance`) with live restaurant POS webhooks, payment gateway integration, and real-time courier geolocation tracking when moving beyond evaluation/demo environments.
- [ ] Add an explicit open-source `LICENSE` file to the repository root.

---

## License and Acknowledgements

### License

No `LICENSE` file is currently present in this repository. All rights remain reserved by the repository owner until a license is explicitly added.

### Acknowledgements

- **Dataset:** `twiggy_genie_v1` dataset (`120` restaurants, `3,000` dishes, `40` sample evaluation intents) bundled under `data/raw/`.
- **Ecosystem:** Built with [Model Context Protocol TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk), [Vercel AI SDK](https://ai-sdk.dev/), [Supabase](https://supabase.com/), and [React](https://react.dev/).
