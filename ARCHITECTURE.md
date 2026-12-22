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

4. **Database & Migrations (`supabase/migrations/001_initial_schema.sql`)**
   - PostgreSQL/Supabase schema with Row Level Security (RLS) policies on user-owned tables (`users`, `carts`, `cart_items`, `order_confirmations`, `orders`), plus zero-config `node:sqlite` local fallback (`data/local.db`) for offline/CI execution.
