import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { config } from './config.js';
import type { DbClient } from './db/database.js';
import { AuthService } from './services/authService.js';
import { CommerceService } from './services/commerceService.js';
import { createMcpRouter } from './mcp/mcpServer.js';
import { apiErrorHandler, createApiRouter, createAuthMiddleware, type AuthenticatedRequest } from './routes/api.js';
import { GenieAgentService } from './agent/genieAgent.js';
import { z } from 'zod';

export interface AppContext {
  app: Express;
  db: DbClient;
  authService: AuthService;
  commerceService: CommerceService;
  agentService: GenieAgentService;
  setPublicBaseUrl: (url: string) => void;
}

export function createApp(db: DbClient, options?: { publicBaseUrl?: string }): AppContext {
  const app = express();
  app.set('trust proxy', 1);
  let publicBaseUrl = options?.publicBaseUrl ?? config.publicApiUrl;

  const allowedOrigins = config.frontendOrigin
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const isTrustedOrigin = (origin: string): boolean => {
    if (allowedOrigins.includes(origin)) return true;
    if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return true;
    if (/^https:\/\/twiggy-genie(?:-[a-z0-9-]+)?\.vercel\.app$/.test(origin)) return true;
    return false;
  };

  const connectOrigins = [
    "'self'",
    ...allowedOrigins.filter((o) => o !== '*' && /^https?:\/\//.test(o)),
  ];

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
          imgSrc: ["'self'", 'data:', 'https:'],
          connectSrc: connectOrigins,
          frameAncestors: ["'none'"],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
        },
      },
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );

  app.use(
    cors({
      origin: (origin, cb) => {
        if (!origin) return cb(null, true);
        if (isTrustedOrigin(origin)) {
          return cb(null, true);
        }
        return cb(null, false);
      },
      credentials: false,
    }),
  );

  app.use(express.json({ limit: '1mb' }));

  const authService = new AuthService(db);
  const commerceService = new CommerceService(db);
  const agentService = new GenieAgentService(db, commerceService);
  const requireAuth = createAuthMiddleware(authService);

  app.get('/health', async (_req, res) => {
    try {
      const rCount = await db.get<{ cnt: number | string }>('SELECT COUNT(*) as cnt FROM restaurants');
      const dCount = await db.get<{ cnt: number | string }>('SELECT COUNT(*) as cnt FROM dishes');
      res.json({
        status: 'ok',
        service: 'twiggy-genie-backend',
        dbDialect: db.dialect,
        restaurants: Number(rCount?.cnt ?? 0),
        dishes: Number(dCount?.cnt ?? 0),
        aiMode:
          config.googleApiKey ||
          config.openaiApiKey ||
          config.anthropicApiKey
            ? 'llm'
            : 'deterministic',
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      res.status(500).json({ status: 'error', message: err instanceof Error ? err.message : 'DB error' });
    }
  });

  // Remote MCP Streamable HTTP endpoint
  app.use('/mcp', createMcpRouter(authService, commerceService));

  // REST Commerce & Auth API
  app.use('/api', createApiRouter(db, authService, commerceService));

  // Streaming Genie Chat endpoint (SSE)
  app.post('/api/chat', requireAuth, async (req: AuthenticatedRequest, res) => {
    if (!req.user || !req.rawToken) {
      res.status(401).json({ error: 'UNAUTHORIZED', message: 'Authentication required.' });
      return;
    }

    const schema = z.object({
      message: z.string().trim().min(1).max(2000),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', message: 'message is required.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendEvent = (event: string, data: unknown) => {
      if (!res.writableEnded) {
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      }
    };

    try {
      const hostHeader = req.get('host');
      const forwardedProto = req.get('x-forwarded-proto')?.split(',')[0]?.trim();
      const protocol = forwardedProto || req.protocol || 'http';
      const dynamicBaseUrl = hostHeader ? `${protocol}://${hostHeader}` : publicBaseUrl;
      const mcpUrl = `${dynamicBaseUrl.replace(/\/$/, '')}/mcp`;

      const result = await agentService.runTurn({
        user: req.user,
        rawToken: req.rawToken,
        message: parsed.data.message,
        mcpUrl,
        callbacks: {
          onTrace: (trace) => sendEvent('trace', trace),
          onTextDelta: (delta) => sendEvent('text', { delta }),
          onState: (state) => sendEvent('state', state),
        },
      });

      sendEvent('done', {
        messageId: result.messageId,
        content: result.content,
        toolTraces: result.toolTraces,
        mode: result.mode,
        model: result.model,
        latencyMs: result.latencyMs,
      });
    } catch (err) {
      sendEvent('error', {
        message: err instanceof Error ? err.message : 'Agent execution error',
      });
    } finally {
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  app.use(apiErrorHandler);

  return {
    app,
    db,
    authService,
    commerceService,
    agentService,
    setPublicBaseUrl: (url: string) => {
      publicBaseUrl = url;
    },
  };
}
