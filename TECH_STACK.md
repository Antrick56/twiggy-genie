# Twiggy Genie — Technology Stack

| Layer | Technology | Version / Role |
|---|---|---|
| Runtime | Node.js | `v24.21.0` (built-in `node:crypto`, `node:sqlite`) |
| Language | TypeScript | `^5.8.3` (strict mode across all workspaces) |
| Validation | Zod | `^3.25.76` |
| Backend API | Express + Helmet + CORS | `express ^5.3.0`, `helmet ^8.1.0`, `cors ^2.8.5` |
| MCP Server | `@modelcontextprotocol/sdk` | `^1.32.3` (`McpServer` + `StreamableHTTPServerTransport`) |
| AI Agent | Vercel AI SDK (`ai`, `@ai-sdk/mcp`, `@ai-sdk/react`) | `ai ^7.1.17`, `@ai-sdk/mcp ^2.0.121`, `@ai-sdk/react ^4.0.213` |
| Model Providers | `@ai-sdk/openai`, `@ai-sdk/google`, `@ai-sdk/anthropic` | `^3.0.0` (provider-abstracted) |
| Database | PostgreSQL (`pg`) / Supabase RLS / `node:sqlite` | `pg ^8.14.1` + Supabase SQL migrations |
| Frontend | React + React Router + Vite + Tailwind CSS | `react ^19.1.0`, `react-router-dom ^7.5.0`, `vite ^8.4.5`, `tailwindcss ^4.3.5` |
| Icons | Lucide React | `^0.511.0` |
| Testing | Vitest + Supertest + Playwright | `vitest ^4.1.0`, `supertest ^7.1.0`, `@playwright/test ^1.58.2` |
