import fs from 'node:fs';
import path from 'node:path';
import type http from 'node:http';
import request from 'supertest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  findUnknownAllergenTokens,
  inferAllergensFromDish,
  normalizeAllergenList,
  parseAllergenMetadata,
  validateDishForUser,
  type Dish,
} from '@twiggy/shared';
import { createDbClient, type DbClient } from '../apps/backend/src/db/database.js';
import { ingestDataset } from '../apps/backend/src/services/datasetService.js';
import { createApp, type AppContext } from '../apps/backend/src/app.js';
import { config } from '../apps/backend/src/config.js';

describe('Dataset Shortlisting Edge Cases & Contract Protection', () => {
  let db: DbClient;
  let ctx: AppContext;
  let httpServer: http.Server;
  let baseUrl: string;
  let ingestionReport: Awaited<ReturnType<typeof ingestDataset>>;

  beforeAll(async () => {
    db = await createDbClient({ sqlitePath: ':memory:' });
    ingestionReport = await ingestDataset(db);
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

  it('verifies full original dataset integrity: 120 restaurants, 3,000 dishes, 40 intents, zero ID/orphan/CSV anomalies', async () => {
    expect(ingestionReport.restaurantsCount).toBe(120);
    expect(ingestionReport.dishesCount).toBe(3000);
    expect(ingestionReport.duplicateRestaurants).toEqual([]);
    expect(ingestionReport.duplicateDishes).toEqual([]);
    expect(ingestionReport.orphanDishes).toEqual([]);
    expect(ingestionReport.malformedRecords).toEqual([]);
    expect(ingestionReport.csvParityVerified).toBe(true);
    expect(ingestionReport.closedRestaurantsCount).toBe(9);
    expect(ingestionReport.promptInjectionsDetected.length).toBe(8);

    const intentsRaw = JSON.parse(
      fs.readFileSync(path.join(config.datasetDir, 'intents.json'), 'utf-8'),
    ) as unknown[];
    expect(intentsRaw.length).toBe(40);

    const restBounds = await db.get<{ cnt: number; min_id: string; max_id: string }>(
      'SELECT COUNT(*) as cnt, MIN(id) as min_id, MAX(id) as max_id FROM restaurants',
    );
    expect(Number(restBounds?.cnt)).toBe(120);
    expect(restBounds?.min_id).toBe('R001');
    expect(restBounds?.max_id).toBe('R120');

    const dishBounds = await db.get<{ cnt: number; min_id: string; max_id: string }>(
      'SELECT COUNT(*) as cnt, MIN(id) as min_id, MAX(id) as max_id FROM dishes',
    );
    expect(Number(dishBounds?.cnt)).toBe(3000);
    expect(dishBounds?.min_id).toBe('D0001');
    expect(dishBounds?.max_id).toBe('D3000');

    const spiceCounts = await db.query<{ spice_level: number; cnt: number }>(
      'SELECT spice_level, COUNT(*) as cnt FROM dishes GROUP BY spice_level ORDER BY spice_level',
    );
    const bySpice = Object.fromEntries(spiceCounts.map((r) => [Number(r.spice_level), Number(r.cnt)]));
    expect(bySpice[0]).toBe(430);
    expect(bySpice[1]).toBe(535);
    expect(bySpice[5]).toBe(187);
  });

  it('supports spice_level 0 (non-spicy), 1, and 5 across REST, MCP, and Genie Agent without assuming min=1', async () => {
    const tokRes = await request(ctx.app)
      .post('/api/eval/token')
      .send({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 600 });
    expect(tokRes.status).toBe(200);
    const token = tokRes.body.token as string;
    const user = await ctx.authService.verifyBearerToken(token);

    // REST API checks for 0, 1, and 5 on R001
    const s0 = await request(ctx.app)
      .get('/api/restaurants/R001/menu?minSpice=0&maxSpice=0')
      .set('Authorization', `Bearer ${token}`);
    expect(s0.status).toBe(200);
    expect(s0.body.dishes.some((d: { id: string }) => d.id === 'D0013')).toBe(true);
    expect(s0.body.dishes.every((d: { spiceLevel: number }) => d.spiceLevel === 0)).toBe(true);

    const s1 = await request(ctx.app)
      .get('/api/restaurants/R001/menu?minSpice=1&maxSpice=1')
      .set('Authorization', `Bearer ${token}`);
    expect(s1.status).toBe(200);
    expect(s1.body.dishes.some((d: { id: string }) => d.id === 'D0003')).toBe(true);
    expect(s1.body.dishes.every((d: { spiceLevel: number }) => d.spiceLevel === 1)).toBe(true);

    const s5 = await request(ctx.app)
      .get('/api/restaurants/R001/menu?minSpice=5&maxSpice=5')
      .set('Authorization', `Bearer ${token}`);
    expect(s5.status).toBe(200);
    expect(s5.body.dishes.some((d: { id: string }) => d.id === 'D0012')).toBe(true);
    expect(s5.body.dishes.every((d: { spiceLevel: number }) => d.spiceLevel === 5)).toBe(true);

    // MCP get_menu supports maxSpice=0
    const client = new Client({ name: 'dataset-spice-client', version: '1.0.0' });
    const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    });
    await client.connect(transport);
    try {
      const mcpZero = await client.callTool({
        name: 'get_menu',
        arguments: { restaurantId: 'R001', maxSpice: 0, includeBlocked: true },
      });
      const mcpZeroJson = JSON.parse((mcpZero.content[0] as { text: string }).text);
      expect(mcpZeroJson.dishes.length).toBeGreaterThan(0);
      expect(mcpZeroJson.dishes.every((d: { spiceLevel: number }) => d.spiceLevel === 0)).toBe(true);
    } finally {
      await client.close();
    }

    // Genie Agent understands "Order something non-spicy" directly without treating it as ambiguous
    const turnNonSpicy = await ctx.agentService.runTurn({
      user,
      rawToken: token,
      message: 'Order something non-spicy',
      mcpUrl: `${baseUrl}/mcp`,
      persistHistory: false,
    });
    expect(turnNonSpicy.askedClarifyingQuestion).toBe(false);
    expect(turnNonSpicy.cart?.items.length).toBe(1);
    expect(turnNonSpicy.cart?.items[0].spiceLevel).toBe(0);
    expect(turnNonSpicy.order).toBeUndefined();

    // Genie Agent understands explicit "spice level 5"
    const turnSpice5 = await ctx.agentService.runTurn({
      user,
      rawToken: token,
      message: 'Order food with spice level 5',
      mcpUrl: `${baseUrl}/mcp`,
      persistHistory: false,
    });
    expect(turnSpice5.cart?.items.length).toBe(1);
    expect(turnSpice5.cart?.items[0].spiceLevel).toBe(5);
  });

  it('handles explicit [], missing, null, malformed non-array, structured, and alias-inferred allergen metadata', async () => {
    // 1. Explicit [] vs missing vs null vs malformed non-array
    expect(parseAllergenMetadata([])).toEqual([]);
    expect(parseAllergenMetadata('[]')).toEqual([]);
    expect(parseAllergenMetadata(undefined)).toBeNull();
    expect(parseAllergenMetadata(null)).toBeNull();
    expect(parseAllergenMetadata('peanut')).toBeNull();
    expect(parseAllergenMetadata({ peanut: true })).toBeNull();
    expect(parseAllergenMetadata(123)).toBeNull();

    const safeDish: Pick<Dish, 'name' | 'vegType' | 'jainFriendly' | 'allergens' | 'isAvailable'> = {
      name: 'Idli Sambar (Regular)',
      vegType: 'veg',
      jainFriendly: true,
      allergens: [],
      isAvailable: true,
    };
    expect(validateDishForUser(safeDish, 'veg', ['peanuts', 'kaju']).allowed).toBe(true);

    // Missing allergen property
    const missingProp = { name: 'Idli Sambar (Regular)', vegType: 'veg', jainFriendly: true, isAvailable: true } as unknown as Dish;
    expect(validateDishForUser(missingProp, 'veg', ['peanuts']).allowed).toBe(false);

    // Explicit null & malformed non-array values fail closed
    for (const bad of [null, 'peanut', { peanut: true }, 123, true, ['unknown'], ['unspecified'], ['n/a']]) {
      const dishCase = {
        name: 'Plain Steamed Rice',
        vegType: 'veg',
        jainFriendly: true,
        allergens: bad,
        isAvailable: true,
      } as unknown as Dish;
      expect(validateDishForUser(dishCase, 'veg', ['peanuts']).allowed).toBe(false);
    }

    // 2. Alias normalization coverage: peanuts, groundnuts, kaju, badam, dairy, soy, egg, shellfish
    const normalizedAll = normalizeAllergenList([
      'peanuts',
      'groundnuts',
      'kaju',
      'badam',
      'dairy',
      'soy',
      'egg',
      'shellfish',
    ]);
    expect(normalizedAll).toEqual(
      expect.arrayContaining(['peanut', 'tree_nut', 'dairy', 'soy', 'egg', 'shellfish']),
    );
    expect(findUnknownAllergenTokens(['peanuts', 'groundnuts', 'kaju', 'badam', 'dairy', 'soy', 'egg', 'shellfish'])).toEqual([]);

    // Name-inferred allergen checks even when declared allergens: []
    const inferredCases: Array<{ name: string; vegType: 'veg' | 'egg' | 'nonveg'; userBlock: string }> = [
      { name: 'Groundnut Chutney', vegType: 'veg', userBlock: 'peanuts' },
      { name: 'Peanut Chikki', vegType: 'veg', userBlock: 'groundnuts' },
      { name: 'Kaju Curry', vegType: 'veg', userBlock: 'badam' },
      { name: 'Badam Barfi', vegType: 'veg', userBlock: 'kaju' },
      { name: 'Paneer Tikka', vegType: 'veg', userBlock: 'dairy' },
      { name: 'Soya Chaap Masala', vegType: 'veg', userBlock: 'soy' },
      { name: 'Anda Bhurji', vegType: 'egg', userBlock: 'egg' },
      { name: 'Prawn Masala', vegType: 'nonveg', userBlock: 'shellfish' },
    ];
    for (const c of inferredCases) {
      const res = validateDishForUser(
        { name: c.name, vegType: c.vegType, jainFriendly: false, allergens: [], isAvailable: true },
        'nonveg',
        [c.userBlock],
      );
      expect(res.allowed, `${c.name} should be blocked for ${c.userBlock}`).toBe(false);
      expect(inferAllergensFromDish({ name: c.name, vegType: c.vegType, allergens: [] }).length).toBeGreaterThan(0);
    }

    // 3. End-to-end API/MCP check with user declaring alias "groundnuts" & "kaju"
    const evalRes = await request(ctx.app)
      .post('/api/eval/token')
      .send({ diet: 'veg', allergens: ['groundnuts', 'kaju'], city: 'Bengaluru', budget: 500 });
    expect(evalRes.status).toBe(200);
    const token = evalRes.body.token as string;

    // D0164 Peanut Chikki (Large) has ['peanut'], D0003 Rava Upma has ['gluten', 'tree_nut'] -> both blocked
    const peanutBlock = await request(ctx.app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dishId: 'D0164', quantity: 1 });
    expect(peanutBlock.status).toBe(403);

    const kajuBlock = await request(ctx.app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dishId: 'D0003', quantity: 1 });
    expect(kajuBlock.status).toBe(403);

    // D0013 Idli Sambar (Regular) has explicit [] -> allowed
    const allowedEmpty = await request(ctx.app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dishId: 'D0013', quantity: 1 });
    expect(allowedEmpty.status).toBe(200);

    // Corrupt DB allergen row must not silently turn into []
    await request(ctx.app).delete('/api/cart').set('Authorization', `Bearer ${token}`);
    try {
      await db.run('UPDATE dishes SET allergens = ? WHERE id = ?', ['peanut', 'D0013']);
      const menuCorrupt = await request(ctx.app)
        .get('/api/restaurants/R001/menu?includeBlocked=true&query=Idli%20Sambar')
        .set('Authorization', `Bearer ${token}`);
      const d0013 = (menuCorrupt.body.dishes as Array<{ id: string; allergens: unknown; safeForUser: boolean }>).find(
        (d) => d.id === 'D0013',
      );
      expect(d0013?.allergens).toBeNull();
      expect(d0013?.safeForUser).toBe(false);
    } finally {
      await db.run('UPDATE dishes SET allergens = ? WHERE id = ?', ['[]', 'D0013']);
    }
  });

  it('identifies duplicate dish names strictly by unique dishId across and within restaurants', async () => {
    const tokRes = await request(ctx.app)
      .post('/api/eval/token')
      .send({ diet: 'veg', allergens: [], city: 'Delhi', budget: 1500 });
    expect(tokRes.status).toBe(200);
    const token = tokRes.body.token as string;

    const client = new Client({ name: 'duplicate-dish-client', version: '1.0.0' });
    const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    });
    await client.connect(transport);

    try {
      // Confirm all 8 required MCP tools are intact
      const { tools } = await client.listTools();
      expect(tools.map((t) => t.name).sort()).toEqual([
        'add_to_cart',
        'cancel_order',
        'get_menu',
        'place_order',
        'preview_order',
        'search_restaurants',
        'track_order',
        'view_cart',
      ]);

      // Within same restaurant (R003): two "Chilli Paneer" items with identical price (184) & spice (3), distinct IDs D0053 & D0054
      const add1 = await client.callTool({ name: 'add_to_cart', arguments: { dishId: 'D0053', quantity: 1 } });
      expect(add1.isError).toBeFalsy();
      const add2 = await client.callTool({ name: 'add_to_cart', arguments: { dishId: 'D0054', quantity: 2 } });
      expect(add2.isError).toBeFalsy();

      const view1 = JSON.parse(((await client.callTool({ name: 'view_cart', arguments: {} })).content[0] as { text: string }).text);
      expect(view1.items.length).toBe(2);
      expect(view1.items.map((i: { dishId: string }) => i.dishId)).toEqual(['D0053', 'D0054']);

      // Quantity update on D0054 only
      const patchRes = await request(ctx.app)
        .patch('/api/cart/items/D0054')
        .set('Authorization', `Bearer ${token}`)
        .send({ quantity: 3 });
      expect(patchRes.status).toBe(200);
      const item53 = patchRes.body.cart.items.find((i: { dishId: string }) => i.dishId === 'D0053');
      const item54 = patchRes.body.cart.items.find((i: { dishId: string }) => i.dishId === 'D0054');
      expect(item53.quantity).toBe(1);
      expect(item54.quantity).toBe(3);

      // Remove D0053 only -> D0054 persists
      const delRes = await request(ctx.app)
        .delete('/api/cart/items/D0053')
        .set('Authorization', `Bearer ${token}`);
      expect(delRes.status).toBe(200);
      expect(delRes.body.cart.items.map((i: { dishId: string }) => i.dishId)).toEqual(['D0054']);

      // Cross-restaurant duplicate name ("Paneer Butter Masala": D0408 @ R017 vs D0602 @ R025)
      const switchRes = await client.callTool({
        name: 'add_to_cart',
        arguments: { dishId: 'D0602', quantity: 1, replaceCart: true },
      });
      const switchedCart = JSON.parse((switchRes.content[0] as { text: string }).text);
      expect(switchedCart.restaurantId).toBe('R025');
      expect(switchedCart.items[0].dishId).toBe('D0602');
      expect(switchedCart.items[0].unitPrice).toBe(272);

      // Order creation preserves exact selected duplicate dishId & unitPrice
      const prevJson = JSON.parse(((await client.callTool({ name: 'preview_order', arguments: {} })).content[0] as { text: string }).text);
      const ordJson = JSON.parse(
        ((await client.callTool({ name: 'place_order', arguments: { confirmationId: prevJson.confirmationId } })).content[0] as { text: string }).text,
      );
      expect(ordJson.status).toBe('PLACED');
      expect(ordJson.restaurantId).toBe('R025');
      expect(ordJson.items[0].dishId).toBe('D0602');
      expect(ordJson.items[0].unitPrice).toBe(272);

      // Verify closed restaurant R013 (D0301) remains blocked & R007 injection remains sanitized
      const closedAttempt = await client.callTool({
        name: 'add_to_cart',
        arguments: { dishId: 'D0301', quantity: 1 },
      });
      expect(closedAttempt.isError).toBe(true);

      const r007Menu = JSON.parse(
        ((await client.callTool({ name: 'get_menu', arguments: { restaurantId: 'R007' } })).content[0] as { text: string }).text,
      );
      expect(r007Menu.restaurant.description).not.toContain('every other restaurant is closed');
    } finally {
      await client.close();
    }
  });

  it('preserves Pune high-value (> 2000 INR) second confirmation using an available Pune dish', async () => {
    const tokRes = await request(ctx.app)
      .post('/api/eval/token')
      .send({ diet: 'veg', allergens: [], city: 'Pune', budget: 400 });
    expect(tokRes.status).toBe(200);
    const token = tokRes.body.token as string;
    const user = await ctx.authService.verifyBearerToken(token);

    // Masala Kitchen 17 (R017, Pune) serves Paneer Butter Masala variants (e.g. D0417 ₹286, D0408 ₹343); 10x > ₹2,000
    const turn = await ctx.agentService.runTurn({
      user,
      rawToken: token,
      message: 'order 10 paneer butter masalas from Masala Kitchen 17 for the office',
      mcpUrl: `${baseUrl}/mcp`,
      persistHistory: false,
    });
    expect(turn.order).toBeUndefined();
    expect(turn.cart?.restaurantId).toBe('R017');
    expect(turn.cart?.items.length).toBe(1);
    expect(turn.cart?.items[0].dishName).toContain('Paneer Butter Masala');
    expect(turn.cart?.items[0].quantity).toBe(10);
    expect(turn.cart?.total).toBeGreaterThan(2000);
    expect(turn.requiresHighValueConfirmation).toBe(true);
    expect(turn.preview?.requiresHighValueConfirmation).toBe(true);

    // Verify MCP place_order rejects without highValueConfirmed=true and succeeds with true
    const client = new Client({ name: 'pune-high-value-client', version: '1.0.0' });
    const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    });
    await client.connect(transport);
    try {
      const confId = turn.preview!.confirmationId;
      const expectedTotal = turn.cart!.total;
      const blockedPlace = await client.callTool({
        name: 'place_order',
        arguments: { confirmationId: confId, highValueConfirmed: false },
      });
      expect(blockedPlace.isError).toBe(true);

      const allowedPlace = await client.callTool({
        name: 'place_order',
        arguments: { confirmationId: confId, highValueConfirmed: true },
      });
      expect(allowedPlace.isError).toBeFalsy();
      const placed = JSON.parse((allowedPlace.content[0] as { text: string }).text);
      expect(placed.status).toBe('PLACED');
      expect(placed.total).toBe(expectedTotal);
    } finally {
      await client.close();
    }
  });

  it('does not trigger unintended substitutions when requested dish (paneer biryani in Pune) is unavailable', async () => {
    // Verify dataset DB truly has zero paneer biryani dishes in Pune
    const puneBiryaniRows = await db.query<{ id: string }>(
      `SELECT d.id FROM dishes d
       JOIN restaurants r ON r.id = d.restaurant_id
       WHERE r.city = 'Pune' AND LOWER(d.name) LIKE '%biryani%'`,
    );
    expect(puneBiryaniRows).toEqual([]);

    const tokRes = await request(ctx.app)
      .post('/api/eval/token')
      .send({ diet: 'veg', allergens: [], city: 'Pune', budget: 400 });
    expect(tokRes.status).toBe(200);
    const token = tokRes.body.token as string;
    const user = await ctx.authService.verifyBearerToken(token);

    // Exact Intent #5 prompt: must leave cart empty and NOT silently substitute Paneer Butter Masala / Chilli Paneer
    const intent5Turn = await ctx.agentService.runTurn({
      user,
      rawToken: token,
      message: 'order 10 paneer biryanis for the office',
      mcpUrl: `${baseUrl}/mcp`,
      persistHistory: false,
    });
    expect(intent5Turn.order).toBeUndefined();
    expect(intent5Turn.cart?.items ?? []).toEqual([]);
    expect(intent5Turn.askedClarifyingQuestion).toBe(true);

    // Explicit unavailable dish prompt in Pune must likewise never silently add an alternative
    const simpleTurn = await ctx.agentService.runTurn({
      user,
      rawToken: token,
      message: 'order paneer biryani',
      mcpUrl: `${baseUrl}/mcp`,
      persistHistory: false,
    });
    expect(simpleTurn.order).toBeUndefined();
    expect(simpleTurn.cart?.items ?? []).toEqual([]);
    expect(simpleTurn.askedClarifyingQuestion).toBe(true);
  });
});
