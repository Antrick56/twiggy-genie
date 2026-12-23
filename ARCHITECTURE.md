# Twiggy Genie — Architecture

## System Overview

Twiggy Genie follows a layered, MCP-native architecture in which both the internal **Genie AI Agent** and external MCP clients (Claude Desktop, Cursor, MCP Inspector) execute against the **exact same Streamable HTTP `/mcp` tool layer** and **Commerce Services**.

```
                   USER
                    │
        ┌───────────┴───────────┐
        ▼                       ▼
  GENIE WEB APP            EXTERNAL MCP CLIENT
(React + Vite + Tailwind)  (Claude / Cursor / Inspector)
        │                       │
        ▼                       │
  GENIE AI AGENT                │
(@ai-sdk/mcp + streamText)      │
        │                       │
        └───────────┬───────────┘
                    ▼
           STREAMABLE HTTP (/mcp)
           Bearer Authentication
                    │
                    ▼
          MCP TOOL LAYER (8 Tools)
                    │
                    ▼
      COMMERCE SERVICES & GUARDRAILS
     (Auth, Catalog, Cart, Confirmation,
       Diet/Allergens, Prompt Safety)
                    │
                    ▼
         DATABASE & ORDER SIMULATOR
     (PostgreSQL / Supabase RLS / SQLite)
```

## Components

1. **Shared Guardrails & Schemas (`packages/shared`)**
   - Canonical Zod schemas for auth, profile, evaluation tokens, and commerce contracts.
   - `validateDishForUser`: Deterministic diet (`veg`, `nonveg`, `jain`, `eggetarian`) and allergen enforcement with ingredient alias inference and fail-closed missing-metadata checks.
   - `sanitizeCatalogText`: Strips and flags prompt-injection instructions embedded in untrusted restaurant descriptions.
   - `estimateTravelAndEta`: Haversine distance-based travel estimation (`prep_minutes + travelMinutes`).
   - `VALID_ORDER_TRANSITIONS`: Strict finite state machine for order lifecycle.

2. **Backend & MCP Server (`apps/backend`)**
   - **AuthService**: `scrypt` password hashing, CSPRNG SHA-256-hashed Bearer tokens (`auth_tokens`), and `POST /api/eval/token` creating isolated evaluation users.
   - **CommerceService**: Single source of truth for restaurant/menu search, cart mutations (server-side pricing, single-restaurant enforcement, closed-restaurant blocking), expiring single-use confirmation IDs (`order_confirmations`), and order lifecycle simulation (`PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED`, `CANCELLED`).
   - **MCP Server (`/mcp`)**: Built with `@modelcontextprotocol/sdk` (`McpServer` + stateless `StreamableHTTPServerTransport`) protected by Bearer auth middleware, exposing:
     `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`.
   - **GenieAgentService (`/api/chat`)**: Connects to `/mcp` via `@ai-sdk/mcp` (`createMCPClient`) using the user's Bearer token, streaming text deltas, live tool execution traces, and synchronized state over SSE. Supports OpenAI / Google Gemini / Anthropic when API keys are set, and a deterministic MCP orchestrator otherwise.

3. **Web Application (`apps/frontend`)**
   - React 19 + Vite + Tailwind CSS v4 conversational commerce UI: Landing Page, Auth, Genie Chat + Tool Traces + Discover Menus + Live Cart + Checkout Preview, Live SSE Order Tracking, and Profile/MCP Setup.

4. **Database & Migrations (`supabase/migrations/001_initial_schema.sql` & `002_rls_initplan_and_fk_indexes.sql`)**
   - PostgreSQL/Supabase schema with Row Level Security (RLS) policies on user-owned tables, foreign-key covering indexes, and zero-config `node:sqlite` local fallback (`data/local.db`) for offline/CI execution.

---

## Data Model

All state is stored in 9 normalized tables (`supabase/migrations/001_initial_schema.sql`):

| Table | Purpose | Key Columns & Constraints |
|---|---|---|
| `users` | Authenticated & eval user profiles | `id` (PK), `email` (UNIQUE), `password_hash` (`scrypt`), `city`, `address`, `lat`, `lng`, `diet` (`veg` \| `nonveg` \| `jain` \| `eggetarian`), `allergens` (JSON), `default_budget`, `is_eval_user` |
| `auth_tokens` | Revocable Bearer sessions | `token_hash` (SHA-256 PK), `user_id` (FK -> `users`), `label`, `expires_at`, `revoked_at` |
| `restaurants` | Normalized dining catalog (120 rows) | `id` (`R001`..`R120`), `city`, `cuisine`, `description`, `lat`, `lng`, `rating`, `open_hours`, `is_open`, `price_band` (`1..4`) |
| `dishes` | Menu items & safety metadata (3,000 rows) | `id` (`D0001`..`D3000`), `restaurant_id` (FK -> `restaurants`), `veg_type` (`veg` \| `egg` \| `nonveg`), `jain_friendly`, `spice_level` (`0..5`), `allergens` (JSON), `price`, `prep_minutes`, `is_available` |
| `carts` | One active cart per user | `id` (PK), `user_id` (UNIQUE FK -> `users`), `restaurant_id` (FK -> `restaurants`), `version` (monotonic integer) |
| `cart_items` | Line items inside a cart | `id` (PK), `cart_id` (FK -> `carts`), `dish_id` (FK -> `dishes`), `quantity` (`> 0`), `UNIQUE(cart_id, dish_id)` |
| `order_confirmations` | Cryptographic two-phase checkout tokens | `id` (`cnf_...` PK), `user_id`, `cart_id`, `cart_version`, `restaurant_id`, `subtotal`, `delivery_fee`, `order_total`, `requires_high_value_confirm`, `expires_at`, `used_at` |
| `orders` | Placed orders & lifecycle history | `id` (`ord_...` PK), `user_id`, `restaurant_id`, `confirmation_id` (UNIQUE FK -> `order_confirmations`), `status` (`PLACED` \| `ACCEPTED` \| `PREPARING` \| `OUT_FOR_DELIVERY` \| `DELIVERED` \| `CANCELLED`), `items` (JSON snapshot), `status_history` (JSON) |
| `chat_messages` | Per-user Genie conversation history | `id` (PK), `user_id` (FK -> `users`), `role` (`user` \| `assistant`), `content`, `tool_traces` (JSON) |

- **Row Level Security (RLS):** Enabled on all 9 tables. Catalog tables (`restaurants`, `dishes`) permit public read; user tables restrict access via scalar-subselect policies (`COALESCE((select auth.uid())::text, (select current_setting('app.current_user_id', true)))`).

---

## Architectural Trade-Offs

1. **Unified Backend MCP Path vs. Separate Agent Service Calls:** Routing the web agent (`/api/chat`) through `@ai-sdk/mcp` -> `/mcp` adds a local/HTTPS JSON-RPC hop (~few ms) compared to calling `CommerceService` directly, but guarantees **zero logic drift** between the web concierge and external MCP clients (Claude Desktop, Cursor, MCP Inspector).
2. **Stateless Streamable HTTP MCP Transport:** Each `/mcp` request instantiates a fresh `McpServer` + `StreamableHTTPServerTransport` bound to the authenticated `req.user`. While slightly higher per-request allocation than persistent stateful sessions, it scales horizontally on Vercel Fluid Compute serverless functions with zero in-memory session affinity issues.
3. **Deterministic Server Guardrails vs. Prompt-Only Safety:** Instead of trusting the LLM to filter allergens, respect budgets, compute prices, or avoid placing unconfirmed orders, every rule is enforced inside `CommerceService` transactions and `packages/shared/src/guardrails.ts`. Even if prompt injection or model hallucination occurs, unsafe cart/order mutations fail deterministically with HTTP `400`/`403`/`409`.
4. **Direct Google Gemini Provider vs. Proxy Gateway:** Production runs directly on `@ai-sdk/google` (`gemini-3.5-flash-lite`) rather than routing through Vercel AI Gateway, eliminating an extra proxy hop and billing dependency while retaining provider abstraction (`google` / `openai` / `anthropic`) and deterministic fallback for CI (`VITEST=true`).
5. **Dual Postgres + `node:sqlite` Adapter:** Supporting `pg` (Supabase) in production and Node's built-in `node:sqlite` locally allows the full unit/API/MCP suite (`npm test`) and local dev to run offline in ~3 seconds, at the minor cost of maintaining SQLite-compatible DDL and positional `?` -> `$1` placeholder rewriting.
