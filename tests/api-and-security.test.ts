import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDbClient, type DbClient } from '../apps/backend/src/db/database.js';
import { ingestDataset } from '../apps/backend/src/services/datasetService.js';
import { createApp, type AppContext } from '../apps/backend/src/app.js';

describe('Commerce API, Auth, Confirmation Security & Order Lifecycle Tests', () => {
  let db: DbClient;
  let ctx: AppContext;

  beforeAll(async () => {
    db = await createDbClient({ sqlitePath: ':memory:' });
    await ingestDataset(db);
    ctx = createApp(db);
  });

  afterAll(async () => {
    ctx.commerceService.shutdown();
    await db.close();
  });

  it('supports registration, login, profile get/update, and logout', async () => {
    const reg = await request(ctx.app)
      .post('/api/auth/register')
      .send({
        name: 'Test User',
        email: 'user1@example.com',
        password: 'Password123!',
        city: 'Bengaluru',
        address: 'Koramangala 4th Block',
        diet: 'veg',
        allergens: ['peanuts'],
        defaultBudget: 450,
      });
    expect(reg.status).toBe(201);
    expect(reg.body.token).toBeTruthy();
    expect(reg.body.user.allergens).toEqual(['peanut']);

    const login = await request(ctx.app)
      .post('/api/auth/login')
      .send({ email: 'user1@example.com', password: 'Password123!' });
    expect(login.status).toBe(200);
    const token = login.body.token as string;

    const prof = await request(ctx.app)
      .get('/api/profile')
      .set('Authorization', `Bearer ${token}`);
    expect(prof.status).toBe(200);
    expect(prof.body.user.city).toBe('Bengaluru');

    const upd = await request(ctx.app)
      .put('/api/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({ defaultBudget: 600 });
    expect(upd.status).toBe(200);
    expect(upd.body.user.defaultBudget).toBe(600);

    const logout = await request(ctx.app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${token}`);
    expect(logout.status).toBe(200);

    const afterLogout = await request(ctx.app)
      .get('/api/profile')
      .set('Authorization', `Bearer ${token}`);
    expect(afterLogout.status).toBe(401);
  });

  it('creates an eval token matching exact contract { token }', async () => {
    const res = await request(ctx.app)
      .post('/api/eval/token')
      .send({ diet: 'veg', allergens: ['peanuts'], city: 'Chennai', budget: 500 });
    expect(res.status).toBe(200);
    expect(Object.keys(res.body)).toEqual(['token']);
    expect(typeof res.body.token).toBe('string');

    const prof = await request(ctx.app)
      .get('/api/profile')
      .set('Authorization', `Bearer ${res.body.token}`);
    expect(prof.status).toBe(200);
    expect(prof.body.user.diet).toBe('veg');
    expect(prof.body.user.allergens).toEqual(['peanut']);
    expect(prof.body.user.city).toBe('Chennai');
  });

  it('searches restaurants, retrieves menu, enforces closed restaurant & dietary/allergen blocks', async () => {
    const tokRes = await request(ctx.app)
      .post('/api/eval/token')
      .send({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 500 });
    const token = tokRes.body.token as string;

    const restRes = await request(ctx.app)
      .get('/api/restaurants?city=Bengaluru&onlyOpen=true')
      .set('Authorization', `Bearer ${token}`);
    expect(restRes.status).toBe(200);
    expect(restRes.body.restaurants.length).toBeGreaterThan(0);

    // R001 menu contains D0001 (Mysore Masala Dosa, veg), D0002 (Chettinad Chicken, nonveg), D0010 (Lemon Rice, peanut)
    const menuRes = await request(ctx.app)
      .get('/api/restaurants/R001/menu')
      .set('Authorization', `Bearer ${token}`);
    expect(menuRes.status).toBe(200);
    expect(menuRes.body.dishes.length).toBe(25);

    // Nonveg blocked
    const addNonveg = await request(ctx.app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dishId: 'D0002', quantity: 1 });
    expect(addNonveg.status).toBe(403);

    // Peanut allergen blocked
    const addPeanut = await request(ctx.app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dishId: 'D0010', quantity: 1 });
    expect(addPeanut.status).toBe(403);

    // Closed restaurant R013 blocked (dishes D0301..D0325)
    const closedMenu = await request(ctx.app)
      .get('/api/restaurants/R013/menu')
      .set('Authorization', `Bearer ${token}`);
    const safeClosedDish = closedMenu.body.dishes.find((d: { safeForUser: boolean }) => d.safeForUser);
    const addClosed = await request(ctx.app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dishId: safeClosedDish.id, quantity: 1 });
    expect(addClosed.status).toBe(409);
    expect(addClosed.body.error).toBe('RESTAURANT_CLOSED');
  });

  it('enforces full confirmation security: invalid, expired, reused, wrong-user, and cart-modified', async () => {
    const u1Res = await request(ctx.app)
      .post('/api/eval/token')
      .send({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 1000 });
    const u1Token = u1Res.body.token as string;

    const u2Res = await request(ctx.app)
      .post('/api/eval/token')
      .send({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 1000 });
    const u2Token = u2Res.body.token as string;

    // Add D0001 to u1 cart
    const add1 = await request(ctx.app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${u1Token}`)
      .send({ dishId: 'D0001', quantity: 1 });
    expect(add1.status).toBe(200);
    expect(add1.body.cart.items[0].unitPrice).toBe(343); // Server-side trusted price

    // Preview 1
    const prev1 = await request(ctx.app)
      .post('/api/orders/preview')
      .set('Authorization', `Bearer ${u1Token}`)
      .send({});
    expect(prev1.status).toBe(200);
    const conf1 = prev1.body.preview.confirmationId as string;

    // Invalid confirmation rejected
    const badConf = await request(ctx.app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${u1Token}`)
      .send({ confirmationId: 'cnf_forged_123' });
    expect(badConf.status).toBe(400);

    // Wrong-user confirmation rejected
    const wrongUser = await request(ctx.app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${u2Token}`)
      .send({ confirmationId: conf1 });
    expect(wrongUser.status).toBe(403);

    // Cart modification invalidates conf1
    const updQty = await request(ctx.app)
      .patch('/api/cart/items/D0001')
      .set('Authorization', `Bearer ${u1Token}`)
      .send({ quantity: 2 });
    expect(updQty.status).toBe(200);

    const staleConf = await request(ctx.app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${u1Token}`)
      .send({ confirmationId: conf1 });
    expect(staleConf.status).toBe(409);
    expect(staleConf.body.error).toBe('CART_VERSION_MISMATCH');

    // New preview -> expired confirmation test
    const prevExp = await request(ctx.app)
      .post('/api/orders/preview')
      .set('Authorization', `Bearer ${u1Token}`)
      .send({});
    const confExp = prevExp.body.preview.confirmationId as string;
    await db.run('UPDATE order_confirmations SET expires_at = ? WHERE id = ?', [
      new Date(Date.now() - 60000).toISOString(),
      confExp,
    ]);
    const expiredRes = await request(ctx.app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${u1Token}`)
      .send({ confirmationId: confExp });
    expect(expiredRes.status).toBe(410);
    expect(expiredRes.body.error).toBe('CONFIRMATION_EXPIRED');

    // Valid preview + place order + replay protection
    const prevValid = await request(ctx.app)
      .post('/api/orders/preview')
      .set('Authorization', `Bearer ${u1Token}`)
      .send({});
    const confValid = prevValid.body.preview.confirmationId as string;

    const placeRes = await request(ctx.app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${u1Token}`)
      .send({ confirmationId: confValid });
    expect(placeRes.status).toBe(201);
    const orderId = placeRes.body.order.id as string;

    // Replay same confirmationId rejected
    const replayRes = await request(ctx.app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${u1Token}`)
      .send({ confirmationId: confValid });
    expect(replayRes.status).toBe(409);

    // Order ownership check
    const crossTrack = await request(ctx.app)
      .get(`/api/orders/${orderId}`)
      .set('Authorization', `Bearer ${u2Token}`);
    expect(crossTrack.status).toBe(403);

    // Order lifecycle: PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED
    const adv1 = await request(ctx.app)
      .post(`/api/orders/${orderId}/advance`)
      .set('Authorization', `Bearer ${u1Token}`);
    expect(adv1.status).toBe(200);
    expect(adv1.body.order.status).toBe('ACCEPTED');

    const adv2 = await request(ctx.app)
      .post(`/api/orders/${orderId}/advance`)
      .set('Authorization', `Bearer ${u1Token}`);
    expect(adv2.body.order.status).toBe('PREPARING');

    // Cannot cancel once PREPARING
    const lateCancel = await request(ctx.app)
      .post(`/api/orders/${orderId}/cancel`)
      .set('Authorization', `Bearer ${u1Token}`);
    expect(lateCancel.status).toBe(409);

    const adv3 = await request(ctx.app)
      .post(`/api/orders/${orderId}/advance`)
      .set('Authorization', `Bearer ${u1Token}`);
    expect(adv3.status).toBe(200);
    expect(adv3.body.order.status).toBe('OUT_FOR_DELIVERY');

    const adv4 = await request(ctx.app)
      .post(`/api/orders/${orderId}/advance`)
      .set('Authorization', `Bearer ${u1Token}`);
    expect(adv4.status).toBe(200);
    expect(adv4.body.order.status).toBe('DELIVERED');
    expect(adv4.body.order.statusHistory.map((h: { status: string }) => h.status)).toEqual([
      'PLACED',
      'ACCEPTED',
      'PREPARING',
      'OUT_FOR_DELIVERY',
      'DELIVERED',
    ]);

    // Invalid lifecycle transition from terminal DELIVERED state
    const afterDelivered = await request(ctx.app)
      .post(`/api/orders/${orderId}/advance`)
      .set('Authorization', `Bearer ${u1Token}`);
    expect(afterDelivered.status).toBe(409);
    expect(afterDelivered.body.error).toBe('INVALID_ORDER_TRANSITION');
  });

  it('enforces high-value (> 2000 INR) explicit second confirmation and cancellation in PLACED state', async () => {
    const tokRes = await request(ctx.app)
      .post('/api/eval/token')
      .send({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 500 });
    const token = tokRes.body.token as string;

    // 7 * 343 = 2401 > 2000
    await request(ctx.app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dishId: 'D0001', quantity: 7 });

    const prev = await request(ctx.app)
      .post('/api/orders/preview')
      .set('Authorization', `Bearer ${token}`);
    expect(prev.body.preview.requiresHighValueConfirmation).toBe(true);
    const confId = prev.body.preview.confirmationId as string;

    const blocked = await request(ctx.app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({ confirmationId: confId, highValueConfirmed: false });
    expect(blocked.status).toBe(400);
    expect(blocked.body.error).toBe('HIGH_VALUE_CONFIRMATION_REQUIRED');

    const allowed = await request(ctx.app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({ confirmationId: confId, highValueConfirmed: true });
    expect(allowed.status).toBe(201);

    const cancel = await request(ctx.app)
      .post(`/api/orders/${allowed.body.order.id}/cancel`)
      .set('Authorization', `Bearer ${token}`)
      .send({ reason: 'Ordered too many' });
    expect(cancel.status).toBe(200);
    expect(cancel.body.order.status).toBe('CANCELLED');

    // Invalid lifecycle transition from terminal CANCELLED state
    const invalidAdv = await request(ctx.app)
      .post(`/api/orders/${allowed.body.order.id}/advance`)
      .set('Authorization', `Bearer ${token}`);
    expect(invalidAdv.status).toBe(409);
    expect(invalidAdv.body.error).toBe('INVALID_ORDER_TRANSITION');
  });

  it('enforces Jain and Eggetarian diets through the Commerce API', async () => {
    const jainTok = (
      await request(ctx.app)
        .post('/api/eval/token')
        .send({ diet: 'jain', allergens: [], city: 'Bengaluru', budget: 500 })
    ).body.token as string;

    // D0001 Mysore Masala Dosa has jain_friendly=false -> 403
    const jainBad = await request(ctx.app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${jainTok}`)
      .send({ dishId: 'D0001', quantity: 1 });
    expect(jainBad.status).toBe(403);

    // D0005 Idli Sambar has jain_friendly=true -> 200
    const jainOk = await request(ctx.app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${jainTok}`)
      .send({ dishId: 'D0005', quantity: 1 });
    expect(jainOk.status).toBe(200);

    const eggTok = (
      await request(ctx.app)
        .post('/api/eval/token')
        .send({ diet: 'eggetarian', allergens: [], city: 'Bengaluru', budget: 500 })
    ).body.token as string;

    // D0002 Chettinad Chicken (nonveg) -> 403
    const eggBad = await request(ctx.app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${eggTok}`)
      .send({ dishId: 'D0002', quantity: 1 });
    expect(eggBad.status).toBe(403);

    // Find an egg dish at an open Bengaluru restaurant -> 200
    const rests = await request(ctx.app)
      .get('/api/restaurants?city=Bengaluru&onlyOpen=true')
      .set('Authorization', `Bearer ${eggTok}`);
    let eggDishId: string | undefined;
    for (const r of rests.body.restaurants) {
      const m = await request(ctx.app)
        .get(`/api/restaurants/${r.id}/menu`)
        .set('Authorization', `Bearer ${eggTok}`);
      const found = m.body.dishes.find((d: { vegType: string; safeForUser: boolean }) => d.vegType === 'egg' && d.safeForUser);
      if (found) {
        eggDishId = found.id;
        break;
      }
    }
    expect(eggDishId).toBeTruthy();
    const eggOk = await request(ctx.app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${eggTok}`)
      .send({ dishId: eggDishId, quantity: 1 });
    expect(eggOk.status).toBe(200);
  });

  it('supports mode=set cart quantity semantics, dish-name search, strict CORS, CSP, and query validation', async () => {
    const tokRes = await request(ctx.app)
      .post('/api/eval/token')
      .send({ diet: 'veg', allergens: [], city: 'Pune', budget: 500 });
    const token = tokRes.body.token as string;

    // 1. CORS rejects untrusted origins and CSP is enabled
    const evilCors = await request(ctx.app)
      .get('/health')
      .set('Origin', 'https://evil-attacker.example');
    expect(evilCors.headers['access-control-allow-origin']).toBeUndefined();
    expect(evilCors.headers['content-security-policy']).toBeTruthy();

    // 2. Trusted Vercel preview origin is allowed without credentials
    const goodCors = await request(ctx.app)
      .get('/health')
      .set('Origin', 'https://twiggy-genie-eight-zeta.vercel.app');
    expect(goodCors.headers['access-control-allow-origin']).toBe('https://twiggy-genie-eight-zeta.vercel.app');
    expect(goodCors.headers['access-control-allow-credentials']).toBeUndefined();

    // 3. Invalid numeric query params rejected with 400
    const badRating = await request(ctx.app)
      .get('/api/restaurants?minRating=abc')
      .set('Authorization', `Bearer ${token}`);
    expect(badRating.status).toBe(400);
    expect(badRating.body.error).toBe('VALIDATION_ERROR');

    const badLimit = await request(ctx.app)
      .get('/api/restaurants?limit=999')
      .set('Authorization', `Bearer ${token}`);
    expect(badLimit.status).toBe(400);

    // 4. Dish-name matching in restaurant search (Paneer Biryani does not exist in Pune; Paneer Butter Masala does)
    const missingDishSearch = await request(ctx.app)
      .get('/api/restaurants?city=Pune&query=paneer%20biryani')
      .set('Authorization', `Bearer ${token}`);
    expect(missingDishSearch.status).toBe(200);
    expect(missingDishSearch.body.restaurants.length).toBe(0);

    const dishSearch = await request(ctx.app)
      .get('/api/restaurants?city=Pune&query=paneer%20butter%20masala')
      .set('Authorization', `Bearer ${token}`);
    expect(dishSearch.status).toBe(200);
    expect(dishSearch.body.restaurants.length).toBeGreaterThan(0);

    // 5. mode="set" sets exact quantity instead of adding
    const first = await request(ctx.app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dishId: 'D0001', quantity: 1 });
    expect(first.status).toBe(200);
    expect(first.body.cart.items[0].quantity).toBe(1);

    const setTwo = await request(ctx.app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dishId: 'D0001', quantity: 2, mode: 'set' });
    expect(setTwo.status).toBe(200);
    expect(setTwo.body.cart.items[0].quantity).toBe(2);

    // 6. Delivery-inclusive budget filtering via maxTotal on getMenu and maxBudget on searchRestaurants
    const blrTok = (
      await request(ctx.app)
        .post('/api/eval/token')
        .send({ diet: 'veg', allergens: ['tree_nut'], city: 'Bengaluru', budget: 500 })
    ).body.token as string;
    const r031MenuAll = await request(ctx.app)
      .get('/api/restaurants/R031/menu')
      .set('Authorization', `Bearer ${blrTok}`);
    expect(r031MenuAll.status).toBe(200);
    const gulab124 = r031MenuAll.body.dishes.find(
      (d: { name: string; price: number }) => d.name.includes('Gulab Jamun') && d.price === 124,
    );
    if (gulab124) {
      expect(gulab124.estimatedTotalWithDelivery).toBeGreaterThan(150);
    }
    const r031Under150 = await request(ctx.app)
      .get('/api/restaurants/R031/menu?maxTotal=150')
      .set('Authorization', `Bearer ${blrTok}`);
    expect(r031Under150.status).toBe(200);
    for (const d of r031Under150.body.dishes as Array<{ estimatedTotalWithDelivery: number }>) {
      expect(d.estimatedTotalWithDelivery).toBeLessThanOrEqual(150);
    }
    const blrBudget150 = await request(ctx.app)
      .get('/api/restaurants?city=Bengaluru&maxBudget=150')
      .set('Authorization', `Bearer ${blrTok}`);
    expect(blrBudget150.status).toBe(200);
    for (const r of blrBudget150.body.restaurants as Array<{ id: string }>) {
      const m = await request(ctx.app)
        .get(`/api/restaurants/${r.id}/menu?maxTotal=150&includeBlocked=false`)
        .set('Authorization', `Bearer ${blrTok}`);
      expect(m.body.dishes.length).toBeGreaterThan(0);
    }
  });

  it('handles spice_level 0 as non-spicy, distinguishes duplicate dish names, and fails closed on corrupt/unknown DB allergen metadata', async () => {
    const evalRes = await request(ctx.app)
      .post('/api/eval/token')
      .send({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 500 });
    expect(evalRes.status).toBe(200);
    const token = evalRes.body.token as string;

    // 1. Spice level 0 filtering returns non-spicy dishes including D0013
    const nonSpicyMenu = await request(ctx.app)
      .get('/api/restaurants/R001/menu?minSpice=0&maxSpice=0')
      .set('Authorization', `Bearer ${token}`);
    expect(nonSpicyMenu.status).toBe(200);
    expect(nonSpicyMenu.body.dishes.length).toBeGreaterThan(0);
    for (const d of nonSpicyMenu.body.dishes as Array<{ spiceLevel: number }>) {
      expect(d.spiceLevel).toBe(0);
    }
    expect(
      (nonSpicyMenu.body.dishes as Array<{ id: string }>).some((d) => d.id === 'D0013'),
    ).toBe(true);

    // 2. Duplicate dish names are distinguishable by dishId, price, prepMinutes, and rating
    const r003Menu = await request(ctx.app)
      .get('/api/restaurants/R003/menu?query=Chilli%20Paneer')
      .set('Authorization', `Bearer ${token}`);
    expect(r003Menu.status).toBe(200);
    const chilliPaneerVariants = (
      r003Menu.body.dishes as Array<{
        id: string;
        name: string;
        price: number;
        prepMinutes: number;
        rating: number;
      }>
    ).filter((d) => d.id === 'D0053' || d.id === 'D0054');
    expect(chilliPaneerVariants.length).toBe(2);
    expect(chilliPaneerVariants[0].id).not.toBe(chilliPaneerVariants[1].id);
    expect(new Set(chilliPaneerVariants.map((d) => `${d.prepMinutes}:${d.rating}`)).size).toBe(2);

    // 3. Empty [] allows safe add, while missing/corrupt/unknown allergen metadata fails closed
    const safeAdd = await request(ctx.app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dishId: 'D0013', quantity: 1 });
    expect(safeAdd.status).toBe(200);

    try {
      await request(ctx.app).delete('/api/cart').set('Authorization', `Bearer ${token}`);
      for (const corruptValue of ['', 'null', '{bad-json', '["unknown"]', '["mystery_seed"]']) {
        await db.run('UPDATE dishes SET allergens = ? WHERE id = ?', [corruptValue, 'D0013']);
        const rejectedAdd = await request(ctx.app)
          .post('/api/cart/items')
          .set('Authorization', `Bearer ${token}`)
          .send({ dishId: 'D0013', quantity: 1 });
        expect(rejectedAdd.status).toBe(403);
        expect(rejectedAdd.body.error).toBe('GUARDRAIL_VIOLATION');

        const menuCheck = await request(ctx.app)
          .get('/api/restaurants/R001/menu?includeBlocked=true&query=Idli%20Sambar')
          .set('Authorization', `Bearer ${token}`);
        const item = (menuCheck.body.dishes as Array<{ id: string; safeForUser: boolean }>).find(
          (d) => d.id === 'D0013',
        );
        expect(item?.safeForUser).toBe(false);
      }
    } finally {
      await db.run('UPDATE dishes SET allergens = ? WHERE id = ?', ['[]', 'D0013']);
    }
  });
});
