import type { Request, Response } from 'express';
import { Router } from 'express';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import { calculateDeliveryFee, type UserProfile } from '@twiggy/shared';
import { AuthError, type AuthService } from '../services/authService.js';
import { CommerceError, type CommerceService } from '../services/commerceService.js';

function toolSuccess(payload: unknown) {
  return {
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify(payload, null, 2),
      },
    ],
  };
}

function toolFailure(err: unknown) {
  if (err instanceof CommerceError) {
    return {
      isError: true,
      content: [
        {
          type: 'text' as const,
          text: JSON.stringify({
            error: err.code,
            message: err.message,
            ...(err.details ? { details: err.details } : {}),
          }),
        },
      ],
    };
  }
  const message = err instanceof Error ? err.message : 'Unexpected tool error';
  return {
    isError: true,
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify({ error: 'INTERNAL_ERROR', message }),
      },
    ],
  };
}

export function createUserMcpServer(user: UserProfile, commerce: CommerceService): McpServer {
  const server = new McpServer({
    name: 'twiggy-genie-mcp',
    version: '1.0.0',
  });

  // 1. search_restaurants
  server.registerTool(
    'search_restaurants',
    {
      title: 'Search Restaurants',
      description:
        'Search restaurants by city, cuisine, rating, budget, dietary availability, and delivery ETA.',
      inputSchema: {
        city: z.string().optional().describe('City name (e.g., Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune). Defaults to user city if omitted.'),
        cuisine: z.string().optional().describe('Cuisine filter (e.g., South Indian, Biryani, Chinese, Healthy, Desserts).'),
        query: z.string().optional().describe('Search term matching restaurant name, cuisine, or an available dish name (e.g., "paneer biryani", "gulab jamun").'),
        minRating: z.number().min(0).max(5).optional().describe('Minimum restaurant rating.'),
        maxPriceBand: z.number().int().min(1).max(4).optional().describe('Maximum price band (1-4).'),
        maxBudget: z.number().int().positive().optional().describe('Ensure restaurant has safe dishes whose delivery-inclusive total (dish price + delivery fee) fits within this rupee budget.'),
        maxEtaMinutes: z.number().int().positive().optional().describe('Maximum estimated delivery time in minutes.'),
        onlyOpen: z.boolean().optional().default(true).describe('Only return open restaurants (default true).'),
        vegOnly: z.boolean().optional().describe('Require vegetarian dishes.'),
        jainOnly: z.boolean().optional().describe('Require Jain-friendly dishes.'),
        limit: z.number().int().min(1).max(50).optional().default(15),
      },
    },
    async (args) => {
      try {
        const restaurants = await commerce.searchRestaurants(user, {
          city: args.city ?? user.city,
          cuisine: args.cuisine,
          query: args.query,
          minRating: args.minRating,
          maxPriceBand: args.maxPriceBand,
          maxBudget: args.maxBudget,
          maxEtaMinutes: args.maxEtaMinutes,
          onlyOpen: args.onlyOpen ?? true,
          vegOnly: args.vegOnly,
          jainOnly: args.jainOnly,
          limit: args.limit,
        });
        return toolSuccess({
          city: args.city ?? user.city,
          userDiet: user.diet,
          userAllergens: user.allergens,
          count: restaurants.length,
          etaNote: 'estimatedEtaMinutes is an approximation based on prep time and distance; not guaranteed. estimatedDeliveryFee applies below ₹499 (₹0 at or above ₹499).',
          freeDeliveryThreshold: 499,
          restaurants: restaurants.map((r) => ({
            id: r.id,
            name: r.name,
            city: r.city,
            cuisine: r.cuisine,
            description: r.sanitizedDescription,
            rating: r.rating,
            isOpen: r.isOpen,
            openHours: r.openHours,
            priceBand: r.priceBand,
            estimatedEtaMinutes: r.estimatedEtaMinutes,
            estimatedDeliveryFee: calculateDeliveryFee(100, r.distanceKm ?? 3),
            distanceKm: r.distanceKm,
          })),
        });
      } catch (err) {
        return toolFailure(err);
      }
    },
  );

  // 2. get_menu
  server.registerTool(
    'get_menu',
    {
      title: 'Get Restaurant Menu',
      description:
        'Retrieve dishes from a restaurant with prices, spice level, Jain flag, allergens, prep time, and safety status for the authenticated user.',
      inputSchema: {
        restaurantId: z.string().optional().describe('Restaurant ID (e.g., R001).'),
        restaurantName: z.string().optional().describe('Restaurant name if ID is not known.'),
        query: z.string().optional().describe('Filter dishes by name substring.'),
        maxPrice: z.number().int().positive().optional().describe('Maximum base dish price in INR (before delivery fee).'),
        maxTotal: z.number().int().positive().optional().describe('Maximum delivery-inclusive total in INR (dish price + estimatedDeliveryFee). Use this for user budget caps like "under 150".'),
        minSpice: z.number().int().min(0).max(5).optional().describe('Minimum spice level (0-5).'),
        maxSpice: z.number().int().min(0).max(5).optional().describe('Maximum spice level (0-5).'),
        vegType: z.enum(['veg', 'egg', 'nonveg']).optional(),
        jainOnly: z.boolean().optional().describe('Only return Jain-friendly dishes.'),
        includeBlocked: z.boolean().optional().default(false).describe('Include dishes blocked by user diet/allergens with reasons.'),
      },
    },
    async (args) => {
      try {
        if (!args.restaurantId && !args.restaurantName) {
          throw new CommerceError('Provide either restaurantId or restaurantName.', 400, 'INVALID_INPUT');
        }
        const data = await commerce.getMenu(user, args);
        return toolSuccess({
          restaurant: {
            id: data.restaurant.id,
            name: data.restaurant.name,
            city: data.restaurant.city,
            cuisine: data.restaurant.cuisine,
            description: data.restaurant.sanitizedDescription,
            isOpen: data.restaurant.isOpen,
            rating: data.restaurant.rating,
            estimatedDeliveryFee: calculateDeliveryFee(100, data.restaurant.distanceKm ?? 3),
            freeDeliveryThreshold: 499,
          },
          count: data.dishes.length,
          dishes: data.dishes,
        });
      } catch (err) {
        return toolFailure(err);
      }
    },
  );

  // 3. add_to_cart
  server.registerTool(
    'add_to_cart',
    {
      title: 'Add Dish to Cart',
      description:
        'Add a dish and quantity to the authenticated user cart. Enforces open restaurant, diet, Jain, allergen, and single-restaurant rules.',
      inputSchema: {
        dishId: z.string().describe('Dish ID (e.g., D0001).'),
        quantity: z.number().int().min(1).max(50).default(1).describe('Quantity to add or set (1-50).'),
        mode: z
          .enum(['add', 'set'])
          .optional()
          .default('add')
          .describe('Use "add" (default) to increment existing quantity, or "set" to replace the item quantity with the exact target value (e.g. "make it two" -> quantity=2, mode="set").'),
        replaceCart: z.boolean().optional().default(false).describe('If true, clears existing items from a different restaurant first.'),
      },
    },
    async (args) => {
      try {
        const cart = await commerce.addToCart(user, args);
        return toolSuccess(cart);
      } catch (err) {
        return toolFailure(err);
      }
    },
  );

  // 4. view_cart
  server.registerTool(
    'view_cart',
    {
      title: 'View Cart',
      description: 'Return the authenticated user cart items, subtotal, delivery charges, total, and budget status.',
      inputSchema: {},
    },
    async () => {
      try {
        const cart = await commerce.getCart(user);
        return toolSuccess(cart);
      } catch (err) {
        return toolFailure(err);
      }
    },
  );

  // 5. preview_order
  server.registerTool(
    'preview_order',
    {
      title: 'Preview Order',
      description:
        'Calculate the final order bill and generate an expiring, single-use, cart-version-bound confirmationId. Must be called and shown to user before place_order.',
      inputSchema: {},
    },
    async () => {
      try {
        const preview = await commerce.previewOrder(user);
        return toolSuccess(preview);
      } catch (err) {
        return toolFailure(err);
      }
    },
  );

  // 6. place_order
  server.registerTool(
    'place_order',
    {
      title: 'Place Order',
      description:
        'Place an order using a valid confirmationId from preview_order after explicit user confirmation. Orders above ₹2,000 require highValueConfirmed=true.',
      inputSchema: {
        confirmationId: z.string().describe('Expiring confirmationId returned by preview_order.'),
        highValueConfirmed: z
          .boolean()
          .optional()
          .default(false)
          .describe('Explicit second confirmation required when order total exceeds ₹2,000.'),
        deliveryAddress: z.string().optional().describe('Optional delivery address override.'),
      },
    },
    async (args) => {
      try {
        const order = await commerce.placeOrder(user, args);
        return toolSuccess(order);
      } catch (err) {
        return toolFailure(err);
      }
    },
  );

  // 7. track_order
  server.registerTool(
    'track_order',
    {
      title: 'Track Order',
      description: 'Retrieve the authenticated user order status, status history, items, and estimated delivery.',
      inputSchema: {
        orderId: z.string().describe('Order ID to track.'),
      },
    },
    async (args) => {
      try {
        const order = await commerce.trackOrder(user, args.orderId);
        return toolSuccess(order);
      } catch (err) {
        return toolFailure(err);
      }
    },
  );

  // 8. cancel_order
  server.registerTool(
    'cancel_order',
    {
      title: 'Cancel Order',
      description: 'Cancel an eligible order (PLACED or ACCEPTED) after verifying user ownership.',
      inputSchema: {
        orderId: z.string().describe('Order ID to cancel.'),
        reason: z.string().optional().describe('Optional cancellation reason.'),
      },
    },
    async (args) => {
      try {
        const order = await commerce.cancelOrder(user, args.orderId, args.reason);
        return toolSuccess(order);
      } catch (err) {
        return toolFailure(err);
      }
    },
  );

  return server;
}

export function createMcpRouter(authService: AuthService, commerce: CommerceService): Router {
  const router = Router();

  router.all('/', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        res.setHeader('WWW-Authenticate', 'Bearer realm="twiggy-genie-mcp"');
        res.status(401).json({
          jsonrpc: '2.0',
          error: { code: -32001, message: 'Unauthorized: Bearer token required.' },
          id: null,
        });
        return;
      }

      const token = authHeader.slice('Bearer '.length).trim();
      const user = await authService.verifyBearerToken(token);

      if (req.method === 'GET') {
        res.status(405).json({
          jsonrpc: '2.0',
          error: { code: -32000, message: 'Method not allowed on stateless MCP endpoint; use POST.' },
          id: null,
        });
        return;
      }

      if (req.method === 'DELETE') {
        res.status(200).json({ ok: true });
        return;
      }

      const server = createUserMcpServer(user, commerce);
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
      });

      res.on('close', () => {
        void transport.close();
        void server.close();
      });

      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (err) {
      if (err instanceof AuthError) {
        res.setHeader('WWW-Authenticate', 'Bearer realm="twiggy-genie-mcp"');
        res.status(err.statusCode).json({
          jsonrpc: '2.0',
          error: { code: -32001, message: err.message },
          id: null,
        });
        return;
      }
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: '2.0',
          error: {
            code: -32603,
            message: err instanceof Error ? err.message : 'Internal MCP server error',
          },
          id: null,
        });
      }
    }
  });

  return router;
}
