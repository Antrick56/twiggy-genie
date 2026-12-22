# Twiggy Genie — Deployment Guide

## Architecture Targets

- **Database:** Supabase PostgreSQL (apply `supabase/migrations/001_initial_schema.sql`)
- **Backend & MCP Server:** Render (`render.yaml`) or Railway / Docker (`Dockerfile`)
- **Frontend:** Vercel (`vercel.json`)

## 1. Database Setup (Supabase)

1. Create a Supabase project.
2. Run `supabase/migrations/001_initial_schema.sql` in the Supabase SQL Editor.
3. Copy the PostgreSQL connection string (`DATABASE_URL`).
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
- Optional LLM provider key: `OPENAI_API_KEY`, `GOOGLE_GENERATIVE_AI_API_KEY`, or `ANTHROPIC_API_KEY`

Verify backend health & MCP endpoint after deployment:

```bash
curl https://<your-backend>/health
curl -X POST https://<your-backend>/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanuts"],"city":"Chennai","budget":500}'
```

## 3. Frontend Deployment (Vercel)

`vercel.json` builds `@twiggy/shared` and `@twiggy/frontend` and serves SPA routes cleanly.

Required Vercel environment variable:

- `VITE_API_BASE_URL=https://<your-render-service>.onrender.com`
