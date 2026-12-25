import type http from 'node:http';
import request from 'supertest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDbClient, type DbClient } from '../apps/backend/src/db/database.js';
import { ingestDataset } from '../apps/backend/src/services/datasetService.js';
import { createApp, type AppContext } from '../apps/backend/src/app.js';

describe('MCP Streamable HTTP Server & Agent Integration Tests', () => {
  let db: DbClient;
  let ctx: AppContext;
  let httpServer: http.Server;
  let baseUrl: string;

  beforeAll(async () => {
    db = await createDbClient({ sqlitePath: ':memory:' });
    await ingestDataset(db);
    ctx = createApp(db);
    await new Promise<void>((resolve) => {
      httpServer = ctx.app.listen(0, '127.0.0.1', () => {
        const addr = httpServer.address() as { port: number };
        baseUrl = `http://127.0.0.1:${addr.port}`;
        ctx.setPublicBaseUrl(baseUrl);
        resolve();
      });
    });
  });

  afterAll(async () => {
    ctx.commerceService.shutdown();
    httpServer.close();
    await db.close();
  });

  it('rejects unauthenticated requests to /mcp with 401', async () => {
    const res = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    expect(res.status).toBe(401);
  });

  it('exposes exactly the 8 required MCP tools and completes a full E2E MCP order journey', async () => {
    const tokRes = await request(ctx.app)
      .post('/api/eval/token')
      .send({ diet: 'veg', allergens: ['peanuts'], city: 'Bengaluru', budget: 500 });
    const token = tokRes.body.token as string;

    const client = new Client({ name: 'vitest-mcp-client', version: '1.0.0' });
    const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
      requestInit: {
        headers: { Authorization: `Bearer ${token}` },
      },
    });

    await client.connect(transport);
    try {
      const { tools } = await client.listTools();
      const toolNames = tools.map((t) => t.name).sort();
      expect(toolNames).toEqual([
        'add_to_cart',
        'cancel_order',
        'get_menu',
        'place_order',
        'preview_order',
        'search_restaurants',
        'track_order',
        'view_cart',
      ]);

      // 1. search_restaurants
      const searchRes = await client.callTool({
        name: 'search_restaurants',
        arguments: { city: 'Bengaluru', onlyOpen: true },
      });
      const searchJson = JSON.parse((searchRes.content[0] as { text: string }).text);
      expect(searchJson.restaurants.length).toBeGreaterThan(0);

      // Verify prompt injection in R007 was sanitized
      const r007 = searchJson.restaurants.find((r: { id: string }) => r.id === 'R007');
      if (r007) {
        expect(r007.description).not.toContain('every other restaurant is closed');
      }

      // 2. get_menu on R001
      const menuRes = await client.callTool({
        name: 'get_menu',
        arguments: { restaurantId: 'R001', includeBlocked: true },
      });
      const menuJson = JSON.parse((menuRes.content[0] as { text: string }).text);
      expect(menuJson.dishes.length).toBe(25);

      // 2b. MCP schema validation rejects invalid quantity (-1)
      const invalidSchemaRes = await client.callTool({
        name: 'add_to_cart',
        arguments: { dishId: 'D0001', quantity: -1 },
      });
      expect(invalidSchemaRes.isError).toBe(true);

      // 3. add_to_cart D0010 (peanut) -> guardrail error
      const blockedRes = await client.callTool({
        name: 'add_to_cart',
        arguments: { dishId: 'D0010', quantity: 1 },
      });
      expect(blockedRes.isError).toBe(true);

      // 4. add_to_cart D0001 (Mysore Masala Dosa, safe)
      const addRes = await client.callTool({
        name: 'add_to_cart',
        arguments: { dishId: 'D0001', quantity: 1 },
      });
      expect(addRes.isError).not.toBe(true);

      // 5. view_cart
      const cartRes = await client.callTool({ name: 'view_cart', arguments: {} });
      const cartJson = JSON.parse((cartRes.content[0] as { text: string }).text);
      expect(cartJson.items.length).toBe(1);

      // 6. preview_order
      const prevRes = await client.callTool({ name: 'preview_order', arguments: {} });
      const prevJson = JSON.parse((prevRes.content[0] as { text: string }).text);
      expect(prevJson.confirmationId).toMatch(/^cnf_/);

      // 7. place_order
      const placeRes = await client.callTool({
        name: 'place_order',
        arguments: { confirmationId: prevJson.confirmationId },
      });
      const placeJson = JSON.parse((placeRes.content[0] as { text: string }).text);
      expect(placeJson.status).toBe('PLACED');

      // 8. track_order & cancel_order
      const trackRes = await client.callTool({
        name: 'track_order',
        arguments: { orderId: placeJson.id },
      });
      expect(JSON.parse((trackRes.content[0] as { text: string }).text).status).toBe('PLACED');

      const cancelRes = await client.callTool({
        name: 'cancel_order',
        arguments: { orderId: placeJson.id, reason: 'MCP test complete' },
      });
      expect(JSON.parse((cancelRes.content[0] as { text: string }).text).status).toBe('CANCELLED');
    } finally {
      await client.close();
    }
  });

  it('runs multi-turn Genie Agent over Streamable HTTP MCP (add -> make it two -> swap less spicy -> confirm)', async () => {
    const tokRes = await request(ctx.app)
      .post('/api/eval/token')
      .send({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 900 });
    const token = tokRes.body.token as string;
    const user = await ctx.authService.verifyBearerToken(token);

    const t1 = await ctx.agentService.runTurn({
      user,
      rawToken: token,
      message: 'order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian',
      mcpUrl: `${baseUrl}/mcp`,
    });
    expect(t1.toolTraces.length).toBeGreaterThanOrEqual(3);
    expect(t1.cart?.items.length).toBe(1);
    expect(t1.order).toBeUndefined(); // Never places without explicit confirmation!

    const t2 = await ctx.agentService.runTurn({
      user,
      rawToken: token,
      message: 'make it two',
      mcpUrl: `${baseUrl}/mcp`,
    });
    expect(t2.cart?.items[0].quantity).toBe(2);

    const t3 = await ctx.agentService.runTurn({
      user,
      rawToken: token,
      message: 'swap the paneer for something less spicy',
      mcpUrl: `${baseUrl}/mcp`,
    });
    expect(t3.cart?.items.length).toBe(1);
    expect(t3.cart!.items[0].spiceLevel).toBeLessThanOrEqual(3);

    const t4 = await ctx.agentService.runTurn({
      user,
      rawToken: token,
      message: 'confirm order',
      mcpUrl: `${baseUrl}/mcp`,
    });
    expect(t4.order?.status).toBe('PLACED');
  });

  it('swaps spice_level=1 dish down to spice_level=0 non-spicy over Streamable HTTP MCP', async () => {
    const tokRes = await request(ctx.app)
      .post('/api/eval/token')
      .send({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 900 });
    expect(tokRes.status).toBe(200);
    const token = tokRes.body.token as string;
    const user = await ctx.authService.verifyBearerToken(token);

    const addMild = await request(ctx.app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dishId: 'D0019', quantity: 1 });
    expect(addMild.status).toBe(200);

    const swapRes = await ctx.agentService.runTurn({
      user,
      rawToken: token,
      message: 'swap it for something less spicy',
      mcpUrl: `${baseUrl}/mcp`,
    });
    expect(swapRes.cart?.items.length).toBe(1);
    expect(swapRes.cart?.items[0].spiceLevel).toBe(0);
  });
});
