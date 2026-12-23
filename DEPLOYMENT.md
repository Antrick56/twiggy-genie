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

`vercel.json` runs `npm install --include=dev`, builds `@twiggy/shared`, `@twiggy/backend`, and `@twiggy/frontend`, serves the Vite SPA from `apps/frontend/dist`, and rewrites `/api/*`, `/mcp`, and `/health` to the serverless Express entrypoint `api/index.ts` (if deploying the backend separately on Render/Railway instead, set `VITE_API_BASE_URL=https://<your-render-service>.onrender.com`).

### Current Live Deployment Status

- **Vercel Production Alias:** `https://twiggy-genie-eight-zeta.vercel.app`
- **Frontend SPA (`GET /`):** Verified `200 OK`
- **Backend / MCP (`/health`, `/api/*`, `/mcp`, `/api/chat`):** Verified `200 OK` against Supabase PostgreSQL (`dbDialect: "postgres"`, `120` restaurants, `3,000` dishes) and direct Google Gemini (`google/gemini-3.5-flash-lite`).
