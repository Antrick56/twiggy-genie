# Twiggy Genie — Deployment Guide

## Architecture Targets

- **Database:** Supabase PostgreSQL (apply `supabase/migrations/001_initial_schema.sql` and `002_rls_initplan_and_fk_indexes.sql`)
- **Backend & MCP Server:** Vercel Serverless (`api/index.ts` via `vercel.json`), Render (`render.yaml`), or Railway / Docker (`Dockerfile`)
- **Frontend:** Vercel (`vercel.json` builds `apps/frontend/dist`)

## 1. Database Setup (Supabase)

1. Create a Supabase project.
2. Apply `supabase/migrations/001_initial_schema.sql` and `supabase/migrations/002_rls_initplan_and_fk_indexes.sql` in Supabase.
3. Copy the PostgreSQL connection string (`DATABASE_URL` — use the Transaction Pooler URI for serverless deployments).
4. Run dataset ingestion against production DB:
   ```bash
   DATABASE_URL="postgresql://..." npm run ingest
   ```
   *(Note: The backend also checks `restaurants` count on startup and auto-ingests if empty.)*

## 2. Backend & MCP Deployment (Render / Railway)

`render.yaml` and `Dockerfile` are pre-configured for the Express + MCP server.

Required environment variables:

- `NODE_ENV=production`
- `DATABASE_URL=<supabase-postgres-connection-string>`
- `AUTH_SECRET=<cryptographically-random-64-char-secret>`
- `FRONTEND_ORIGIN=https://<your-vercel-domain>.vercel.app`
- `PUBLIC_API_URL=https://<your-render-service>.onrender.com`
- `ORDER_SIM_AUTO_ADVANCE=false` (or `true` for live demo auto-progression)
- Optional LLM provider key: `GOOGLE_GENERATIVE_AI_API_KEY` (with `AI_PROVIDER=google`, `AI_MODEL=gemini-3.5-flash-lite`), `OPENAI_API_KEY`, or `ANTHROPIC_API_KEY`

Verify backend health & MCP endpoint after deployment:

```bash
curl https://<your-backend>/health
curl -X POST https://<your-backend>/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanuts"],"city":"Chennai","budget":500}'
```

## 3. Unified or Frontend Deployment (Vercel)

`vercel.json` runs `npm install --include=dev`, pins functions to **`sin1` (Singapore)** (co-located with Supabase `ap-southeast-1`), builds `@twiggy/shared`, `@twiggy/backend`, and `@twiggy/frontend`, serves the Vite SPA from `apps/frontend/dist`, and rewrites `/api/*`, `/mcp`, and `/health` to the serverless Express entrypoint `api/index.ts` (if deploying the backend separately on Render/Railway instead, set `VITE_API_BASE_URL=https://<your-render-service>.onrender.com`).

### Current Live Deployment & Verification Review

- **Vercel Production Alias:** `https://twiggy-genie-eight-zeta.vercel.app`
- **Verified Deployment ID:** `dpl_9e2xHCaLPaaA466DSS6kgmAiQGk8` (`READY`, region `sin1`, commit `e3954e9`)
- **Production Environment:** `FRONTEND_ORIGIN=https://twiggy-genie-eight-zeta.vercel.app`, `AI_PROVIDER=google`, `AI_MODEL=gemini-3.5-flash-lite`, `NODE_ENV=production`, `ORDER_SIM_AUTO_ADVANCE=false`, plus sensitive `DATABASE_URL` and `GOOGLE_GENERATIVE_AI_API_KEY`
- **Frontend SPA (`GET /`):** Verified `200 OK` on `e3954e9` (desktop `1280×800` & mobile `390×844` Playwright checks verified on `1860dd3` with zero console/page/network errors; `e3954e9` is backend-only)
- **Backend / MCP (`/health`, `/api/*`, `/mcp`, `/api/chat`):** Verified `200 OK` (`565 ms` `/health`, `dbDialect: "postgres"`, `120` restaurants, `3,000` dishes, `aiMode: "llm"`)
- **Security Headers & CORS:** Verified strict CSP (`connect-src 'self' https://twiggy-genie-eight-zeta.vercel.app`, no `localhost:5173`, `frame-ancestors 'none'`) and strict CORS rejecting untrusted origins (`credentials: false`)
- **Delivery-Inclusive Budget Verification:** Verified `R031` `/menu?maxTotal=150` excludes `₹124 + ₹29 = ₹153` Gulab Jamun, `Bengaluru` `maxBudget=150` returns `3` restaurants, MCP `get_menu(maxTotal=150)` passes, and live Gemini budget scenarios (`"a dessert under 150"`, spicy veg `< ₹300`, multi-turn `"make it two"` with `mode="set"`) pass `3 / 3`
