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
- Optional LLM provider key: `AI_GATEWAY_API_KEY` (with `AI_PROVIDER=gateway`, `AI_GATEWAY_MODEL=openai/gpt-4o-mini`), `OPENAI_API_KEY`, `GOOGLE_GENERATIVE_AI_API_KEY`, or `ANTHROPIC_API_KEY`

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

- **Vercel Production Alias:** `https://twiggy-genie-eight-zeta.vercel.app` (Deployment `dpl_AXV39Hw1H4hKsnZW7gYF4Xgy2SBL`, state `READY`)
- **Frontend SPA (`GET /`):** Verified `200 OK`
- **Backend / MCP (`/health`, `/api/*`, `/mcp`):** Blocked by host `DATABASE_URL` secret mismatch (`password authentication failed for user "postgres"` / `28P01` against Supabase `aktdcfhjyowjipcdrwwh`); update the `DATABASE_URL` environment variable in Vercel (`production` and `preview`) with the active Supabase Connection Pooler URI and redeploy to activate live API/MCP traffic.
