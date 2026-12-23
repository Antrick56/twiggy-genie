import type { NextFunction, Request, Response } from 'express';
import { Router } from 'express';
import { z } from 'zod';
import {
  EvalTokenRequestSchema,
  LoginSchema,
  RegisterSchema,
  UpdateProfileSchema,
  type UserProfile,
} from '@twiggy/shared';
import { AuthError, type AuthService } from '../services/authService.js';
import { CommerceError, type CommerceService } from '../services/commerceService.js';
import type { DbClient } from '../db/database.js';
import { parseJsonField } from '../db/database.js';

export interface AuthenticatedRequest extends Request {
  user?: UserProfile;
  rawToken?: string;
}

export function createAuthMiddleware(authService: AuthService) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const header = req.headers.authorization;
      const queryToken = typeof req.query.token === 'string' ? req.query.token : undefined;
      const rawToken =
        header && header.startsWith('Bearer ') ? header.slice('Bearer '.length).trim() : queryToken;

      if (!rawToken) {
        res.status(401).json({ error: 'UNAUTHORIZED', message: 'Bearer token is required.' });
        return;
      }

      req.user = await authService.verifyBearerToken(rawToken);
      req.rawToken = rawToken;
      next();
    } catch (err) {
      if (err instanceof AuthError) {
        res.status(err.statusCode).json({ error: 'UNAUTHORIZED', message: err.message });
        return;
      }
      next(err);
    }
  };
}

function requireAuthenticatedUser(req: AuthenticatedRequest, res: Response): UserProfile | null {
  if (!req.user) {
    res.status(401).json({ error: 'UNAUTHORIZED', message: 'Authentication required.' });
    return null;
  }
  return req.user;
}

export function createApiRouter(
  db: DbClient,
  authService: AuthService,
  commerce: CommerceService,
): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(authService);

  // --- Auth & Eval Token ---
  router.post('/auth/register', async (req, res, next) => {
    try {
      const parsed = RegisterSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message ?? 'Invalid input', issues: parsed.error.issues });
        return;
      }
      const result = await authService.register(parsed.data);
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/auth/login', async (req, res, next) => {
    try {
      const parsed = LoginSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message ?? 'Invalid credentials' });
        return;
      }
      const result = await authService.login(parsed.data.email, parsed.data.password);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/auth/logout', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      if (req.rawToken) {
        await authService.logout(req.rawToken);
      }
      res.status(200).json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // Mandatory evaluation token endpoint — exact response contract: { "token": "..." }
  router.post('/eval/token', async (req, res, next) => {
    try {
      const parsed = EvalTokenRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message ?? 'Invalid request' });
        return;
      }
      const { token } = await authService.createEvalToken(parsed.data);
      res.status(200).json({ token });
    } catch (err) {
      next(err);
    }
  });

  // --- Profile ---
  router.get('/profile', requireAuth, async (req: AuthenticatedRequest, res) => {
    const user = requireAuthenticatedUser(req, res);
    if (!user) return;
    res.json({ user });
  });

  router.put('/profile', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const authUser = requireAuthenticatedUser(req, res);
      if (!authUser) return;
      const parsed = UpdateProfileSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message ?? 'Invalid profile update' });
        return;
      }
      const user = await authService.updateProfile(authUser.id, parsed.data);
      res.json({ user });
    } catch (err) {
      next(err);
    }
  });

  // --- Restaurants & Menus ---
  router.get('/restaurants', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const user = requireAuthenticatedUser(req, res);
      if (!user) return;
      const q = req.query;
      const restaurants = await commerce.searchRestaurants(user, {
        city: typeof q.city === 'string' ? q.city : undefined,
        cuisine: typeof q.cuisine === 'string' ? q.cuisine : undefined,
        query: typeof q.query === 'string' ? q.query : undefined,
        minRating: q.minRating ? Number(q.minRating) : undefined,
        maxPriceBand: q.maxPriceBand ? Number(q.maxPriceBand) : undefined,
        maxBudget: q.maxBudget ? Number(q.maxBudget) : undefined,
        maxEtaMinutes: q.maxEtaMinutes ? Number(q.maxEtaMinutes) : undefined,
        onlyOpen: q.onlyOpen === 'true' ? true : q.onlyOpen === 'false' ? false : undefined,
        vegOnly: q.vegOnly === 'true',
        jainOnly: q.jainOnly === 'true',
        limit: q.limit ? Number(q.limit) : 40,
      });
      res.json({ restaurants });
    } catch (err) {
      next(err);
    }
  });

  router.get('/restaurants/:id/menu', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const user = requireAuthenticatedUser(req, res);
      if (!user) return;
      const q = req.query;
      const menu = await commerce.getMenu(user, {
        restaurantId: String(req.params.id),
        query: typeof q.query === 'string' ? q.query : undefined,
        maxPrice: q.maxPrice ? Number(q.maxPrice) : undefined,
        minSpice: q.minSpice ? Number(q.minSpice) : undefined,
        maxSpice: q.maxSpice ? Number(q.maxSpice) : undefined,
        vegType: q.vegType === 'veg' || q.vegType === 'egg' || q.vegType === 'nonveg' ? q.vegType : undefined,
        jainOnly: q.jainOnly === 'true',
        includeBlocked: q.includeBlocked !== 'false',
      });
      res.json(menu);
    } catch (err) {
      next(err);
    }
  });

  // --- Cart ---
  router.get('/cart', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const user = requireAuthenticatedUser(req, res);
      if (!user) return;
      const cart = await commerce.getCart(user);
      res.json({ cart });
    } catch (err) {
      next(err);
    }
  });

  router.post('/cart/items', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const user = requireAuthenticatedUser(req, res);
      if (!user) return;
      const schema = z.object({
        dishId: z.string().min(1),
        quantity: z.number().int().min(1).max(50).default(1),
        replaceCart: z.boolean().optional().default(false),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message ?? 'Invalid cart item' });
        return;
      }
      const { dishId, quantity, replaceCart } = parsed.data;
      if (typeof dishId !== 'string' || dishId.trim().length === 0) {
        res.status(400).json({ error: 'VALIDATION_ERROR', message: 'dishId is required.' });
        return;
      }
      const cart = await commerce.addToCart(user, {
        dishId,
        quantity,
        replaceCart,
      });
      res.status(200).json({ cart });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/cart/items/:dishId', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const user = requireAuthenticatedUser(req, res);
      if (!user) return;
      const schema = z.object({ quantity: z.number().int().min(0).max(50) });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Quantity must be between 0 and 50.' });
        return;
      }
      const cart = await commerce.updateCartItemQuantity(user, {
        dishId: String(req.params.dishId),
        quantity: parsed.data.quantity,
      });
      res.json({ cart });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/cart/items/:dishId', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const user = requireAuthenticatedUser(req, res);
      if (!user) return;
      const cart = await commerce.updateCartItemQuantity(user, {
        dishId: String(req.params.dishId),
        quantity: 0,
      });
      res.json({ cart });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/cart', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const user = requireAuthenticatedUser(req, res);
      if (!user) return;
      const cart = await commerce.clearCart(user);
      res.json({ cart });
    } catch (err) {
      next(err);
    }
  });

  // --- Orders & Confirmation ---
  router.post('/orders/preview', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const user = requireAuthenticatedUser(req, res);
      if (!user) return;
      const preview = await commerce.previewOrder(user);
      res.status(200).json({ preview });
    } catch (err) {
      next(err);
    }
  });

  router.post('/orders', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const user = requireAuthenticatedUser(req, res);
      if (!user) return;
      const schema = z.object({
        confirmationId: z.string().min(1),
        highValueConfirmed: z.boolean().optional().default(false),
        deliveryAddress: z.string().optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'VALIDATION_ERROR', message: 'confirmationId is required.' });
        return;
      }
      const { confirmationId, highValueConfirmed, deliveryAddress } = parsed.data;
      if (typeof confirmationId !== 'string' || confirmationId.trim().length === 0) {
        res.status(400).json({ error: 'VALIDATION_ERROR', message: 'confirmationId is required.' });
        return;
      }
      const order = await commerce.placeOrder(user, {
        confirmationId,
        highValueConfirmed,
        deliveryAddress,
      });
      res.status(201).json({ order });
    } catch (err) {
      next(err);
    }
  });

  router.get('/orders', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const user = requireAuthenticatedUser(req, res);
      if (!user) return;
      const orders = await commerce.listOrders(user);
      res.json({ orders });
    } catch (err) {
      next(err);
    }
  });

  router.get('/orders/:id', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const user = requireAuthenticatedUser(req, res);
      if (!user) return;
      const order = await commerce.trackOrder(user, String(req.params.id));
      res.json({ order });
    } catch (err) {
      next(err);
    }
  });

  router.get('/orders/:id/stream', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const user = requireAuthenticatedUser(req, res);
      if (!user) return;
      const order = await commerce.trackOrder(user, String(req.params.id));
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders?.();

      const send = (payload: unknown) => {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      };

      send(order);

      const listener = (updated: unknown) => send(updated);
      const eventName = `order:${order.id}`;
      commerce.events.on(eventName, listener);

      const keepAlive = setInterval(() => {
        res.write(': ping\n\n');
      }, 15000);

      req.on('close', () => {
        clearInterval(keepAlive);
        commerce.events.off(eventName, listener);
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/orders/:id/cancel', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const user = requireAuthenticatedUser(req, res);
      if (!user) return;
      const reason = typeof req.body?.reason === 'string' ? req.body.reason : undefined;
      const order = await commerce.cancelOrder(user, String(req.params.id), reason);
      res.json({ order });
    } catch (err) {
      next(err);
    }
  });

  router.post('/orders/:id/advance', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const user = requireAuthenticatedUser(req, res);
      if (!user) return;
      const order = await commerce.advanceOrder(user, String(req.params.id));
      res.json({ order });
    } catch (err) {
      next(err);
    }
  });

  // --- Chat History ---
  router.get('/chat/history', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const user = requireAuthenticatedUser(req, res);
      if (!user) return;
      const rows = await db.query<{
        id: string;
        role: string;
        content: string;
        tool_traces: string;
        created_at: string;
      }>('SELECT id, role, content, tool_traces, created_at FROM chat_messages WHERE user_id = ? ORDER BY created_at ASC', [
        user.id,
      ]);
      res.json({
        messages: rows.map((r) => ({
          id: r.id,
          role: r.role,
          content: r.content,
          toolTraces: parseJsonField(r.tool_traces, []),
          createdAt: r.created_at,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/chat/history', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const user = requireAuthenticatedUser(req, res);
      if (!user) return;
      await db.run('DELETE FROM chat_messages WHERE user_id = ?', [user.id]);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

export function apiErrorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof AuthError) {
    res.status(err.statusCode).json({ error: 'AUTH_ERROR', message: err.message });
    return;
  }
  if (err instanceof CommerceError) {
    res.status(err.statusCode).json({
      error: err.code,
      message: err.message,
      ...(err.details ? { details: err.details } : {}),
    });
    return;
  }
  console.error('[API Error]', err);
  res.status(500).json({
    error: 'INTERNAL_SERVER_ERROR',
    message: err instanceof Error ? err.message : 'Unexpected server error',
  });
}
