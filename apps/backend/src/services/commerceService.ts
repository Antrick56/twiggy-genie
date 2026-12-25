import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import {
  calculateDeliveryFee,
  canTransitionOrderStatus,
  estimateTravelAndEta,
  inferAllergensFromDish,
  parseAllergenMetadata,
  requiresHighValueConfirmation,
  sanitizeCatalogText,
  validateDishForUser,
  type CartItemView,
  type CartView,
  type Dish,
  type OrderConfirmationView,
  type OrderStatus,
  type OrderStatusEvent,
  type OrderView,
  type Restaurant,
  type UserProfile,
  type VegType,
} from '@twiggy/shared';
import { config } from '../config.js';
import { parseJsonField, type DbClient, type DbExecutor } from '../db/database.js';

export class CommerceError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number = 400,
    public readonly code: string = 'COMMERCE_ERROR',
    public readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'CommerceError';
  }
}

interface RestaurantRow {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: number | boolean;
  price_band: number;
}

interface DishRow {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: VegType;
  jain_friendly: number | boolean;
  spice_level: number;
  allergens: string;
  price: number;
  prep_minutes: number;
  rating: number;
  is_available: number | boolean;
}

interface OrderRow {
  id: string;
  user_id: string;
  restaurant_id: string;
  restaurant_name: string;
  confirmation_id: string;
  status: OrderStatus;
  subtotal: number;
  delivery_fee: number;
  total: number;
  delivery_address: string;
  estimated_eta_minutes: number;
  items: string;
  status_history: string;
  created_at: string;
  updated_at: string;
}

function mapRestaurant(row: RestaurantRow, user?: UserProfile, minPrepMinutes = 15): Restaurant {
  const { sanitized, injectionDetected } = sanitizeCatalogText(row.description);
  const eta = estimateTravelAndEta(
    Number(row.lat),
    Number(row.lng),
    row.city,
    minPrepMinutes,
    user?.lat,
    user?.lng,
  );
  return {
    id: row.id,
    name: row.name,
    city: row.city,
    cuisine: row.cuisine,
    description: sanitized,
    sanitizedDescription: sanitized,
    injectionDetected,
    lat: Number(row.lat),
    lng: Number(row.lng),
    rating: Number(row.rating),
    openHours: row.open_hours,
    isOpen: Boolean(row.is_open),
    priceBand: Number(row.price_band),
    estimatedEtaMinutes: eta.totalEtaMinutes,
    distanceKm: eta.distanceKm,
  };
}

function mapDish(row: DishRow): Dish {
  const allergens = parseAllergenMetadata(row.allergens);
  const dish: Dish = {
    id: row.id,
    restaurantId: row.restaurant_id,
    name: row.name,
    vegType: row.veg_type,
    jainFriendly: Boolean(row.jain_friendly),
    spiceLevel: Number(row.spice_level),
    allergens,
    inferredAllergens: [],
    price: Number(row.price),
    prepMinutes: Number(row.prep_minutes),
    rating: Number(row.rating),
    isAvailable: Boolean(row.is_available),
  };
  dish.inferredAllergens = inferAllergensFromDish(dish);
  return dish;
}

function mapOrderRow(row: OrderRow): OrderView {
  return {
    id: row.id,
    userId: row.user_id,
    restaurantId: row.restaurant_id,
    restaurantName: row.restaurant_name,
    confirmationId: row.confirmation_id,
    status: row.status,
    subtotal: Number(row.subtotal),
    deliveryFee: Number(row.delivery_fee),
    total: Number(row.total),
    deliveryAddress: row.delivery_address,
    estimatedEtaMinutes: Number(row.estimated_eta_minutes),
    items: parseJsonField<CartItemView[]>(row.items, []),
    statusHistory: parseJsonField<OrderStatusEvent[]>(row.status_history, []),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export interface SearchRestaurantsParams {
  city?: string;
  cuisine?: string;
  query?: string;
  minRating?: number;
  maxPriceBand?: number;
  maxBudget?: number;
  maxEtaMinutes?: number;
  onlyOpen?: boolean;
  vegOnly?: boolean;
  jainOnly?: boolean;
  limit?: number;
}

export interface GetMenuParams {
  restaurantId?: string;
  restaurantName?: string;
  query?: string;
  maxPrice?: number;
  maxTotal?: number;
  minSpice?: number;
  maxSpice?: number;
  vegType?: VegType;
  jainOnly?: boolean;
  includeBlocked?: boolean;
}

export class CommerceService {
  public readonly events = new EventEmitter();
  private readonly simTimers = new Map<string, NodeJS.Timeout[]>();

  constructor(private readonly db: DbClient) {}

  async searchRestaurants(user: UserProfile, params: SearchRestaurantsParams = {}): Promise<Restaurant[]> {
    const conditions: string[] = [];
    const values: Array<string | number | boolean | null> = [];

    if (params.city && params.city.toLowerCase() !== 'all') {
      conditions.push('LOWER(r.city) = LOWER(?)');
      values.push(params.city.trim());
    }
    if (params.cuisine) {
      conditions.push('LOWER(r.cuisine) LIKE LOWER(?)');
      values.push(`%${params.cuisine.trim()}%`);
    }
    if (params.minRating !== undefined) {
      conditions.push('r.rating >= ?');
      values.push(params.minRating);
    }
    if (params.maxPriceBand !== undefined) {
      conditions.push('r.price_band <= ?');
      values.push(params.maxPriceBand);
    }
    if (params.onlyOpen) {
      conditions.push('r.is_open = 1');
    }
    if (params.query) {
      const q = `%${params.query.trim()}%`;
      conditions.push(
        '(LOWER(r.name) LIKE LOWER(?) OR LOWER(r.cuisine) LIKE LOWER(?) OR EXISTS (SELECT 1 FROM dishes d WHERE d.restaurant_id = r.id AND d.is_available = 1 AND LOWER(d.name) LIKE LOWER(?)))',
      );
      values.push(q, q, q);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = await this.db.query<RestaurantRow & { min_prep: number | null }>(
      `SELECT r.*, (SELECT MIN(d.prep_minutes) FROM dishes d WHERE d.restaurant_id = r.id) as min_prep
       FROM restaurants r
       ${whereClause}
       ORDER BY r.is_open DESC, r.rating DESC`,
      values,
    );

    let results = rows.map((row) => mapRestaurant(row, user, Number(row.min_prep ?? 15)));

    if (params.maxEtaMinutes !== undefined) {
      results = results.filter((r) => (r.estimatedEtaMinutes ?? 999) <= params.maxEtaMinutes!);
    }

    if (params.vegOnly || params.jainOnly || params.maxBudget !== undefined) {
      const dishRows = await this.db.query<DishRow>('SELECT * FROM dishes WHERE is_available = 1');
      const byRestaurant = new Map<string, Dish[]>();
      for (const dr of dishRows) {
        const d = mapDish(dr);
        const list = byRestaurant.get(d.restaurantId) ?? [];
        list.push(d);
        byRestaurant.set(d.restaurantId, list);
      }

      results = results.filter((r) => {
        const menu = byRestaurant.get(r.id) ?? [];
        return menu.some((dish) => {
          const guard = validateDishForUser(dish, user.diet, user.allergens);
          if (!guard.allowed) return false;
          if (params.vegOnly && dish.vegType !== 'veg') return false;
          if (params.jainOnly && !dish.jainFriendly) return false;
          if (params.maxBudget !== undefined) {
            const estDeliveryFee = calculateDeliveryFee(dish.price, r.distanceKm ?? 3);
            if (dish.price + estDeliveryFee > params.maxBudget) return false;
          }
          return true;
        });
      });
    }

    const limit = Math.min(Math.max(params.limit ?? 20, 1), 120);
    return results.slice(0, limit);
  }

  async getMenu(
    user: UserProfile,
    params: GetMenuParams,
  ): Promise<{
    restaurant: Restaurant;
    dishes: Array<
      Dish & {
        safeForUser: boolean;
        blockedReasons: string[];
        estimatedEtaMinutes: number;
        estimatedDeliveryFee: number;
        estimatedTotalWithDelivery: number;
      }
    >;
  }> {
    let restaurantRow: RestaurantRow | undefined;
    if (params.restaurantId) {
      restaurantRow = await this.db.get<RestaurantRow>('SELECT * FROM restaurants WHERE id = ?', [
        params.restaurantId.trim(),
      ]);
    } else if (params.restaurantName) {
      restaurantRow = await this.db.get<RestaurantRow>(
        'SELECT * FROM restaurants WHERE LOWER(name) LIKE LOWER(?) ORDER BY is_open DESC, rating DESC LIMIT 1',
        [`%${params.restaurantName.trim()}%`],
      );
    }

    if (!restaurantRow) {
      throw new CommerceError('Restaurant not found.', 404, 'RESTAURANT_NOT_FOUND');
    }

    const restaurant = mapRestaurant(restaurantRow, user);
    const dishRows = await this.db.query<DishRow>(
      'SELECT * FROM dishes WHERE restaurant_id = ? ORDER BY rating DESC, price ASC, id ASC',
      [restaurant.id],
    );

    const dishes = dishRows
      .map((row) => {
        const dish = mapDish(row);
        const guard = validateDishForUser(dish, user.diet, user.allergens);
        const eta = estimateTravelAndEta(
          restaurant.lat,
          restaurant.lng,
          restaurant.city,
          dish.prepMinutes,
          user.lat,
          user.lng,
        );
        const estimatedDeliveryFee = calculateDeliveryFee(dish.price, restaurant.distanceKm ?? 3);
        const estimatedTotalWithDelivery = dish.price + estimatedDeliveryFee;
        return {
          ...dish,
          safeForUser: guard.allowed,
          blockedReasons: guard.reasons,
          estimatedEtaMinutes: eta.totalEtaMinutes,
          estimatedDeliveryFee,
          estimatedTotalWithDelivery,
        };
      })
      .filter((d) => {
        if (!params.includeBlocked && !d.safeForUser) return false;
        if (params.query && !d.name.toLowerCase().includes(params.query.trim().toLowerCase())) return false;
        if (params.maxPrice !== undefined && d.price > params.maxPrice) return false;
        if (params.maxTotal !== undefined && d.estimatedTotalWithDelivery > params.maxTotal) return false;
        if (params.minSpice !== undefined && d.spiceLevel < params.minSpice) return false;
        if (params.maxSpice !== undefined && d.spiceLevel > params.maxSpice) return false;
        if (params.vegType && d.vegType !== params.vegType) return false;
        if (params.jainOnly && !d.jainFriendly) return false;
        return true;
      });

    return { restaurant, dishes };
  }

  private async ensureCartRow(tx: DbExecutor, userId: string): Promise<{
    id: string;
    user_id: string;
    restaurant_id: string | null;
    version: number;
    updated_at: string;
  }> {
    let cart = await tx.get<{
      id: string;
      user_id: string;
      restaurant_id: string | null;
      version: number;
      updated_at: string;
    }>('SELECT * FROM carts WHERE user_id = ?', [userId]);

    if (!cart) {
      const id = `cart_${crypto.randomUUID()}`;
      const now = new Date().toISOString();
      await tx.run(
        'INSERT INTO carts (id, user_id, restaurant_id, version, updated_at) VALUES (?, ?, NULL, 1, ?)',
        [id, userId, now],
      );
      cart = { id, user_id: userId, restaurant_id: null, version: 1, updated_at: now };
    }
    return cart;
  }

  private async buildCartView(tx: DbExecutor, user: UserProfile): Promise<CartView> {
    const cart = await this.ensureCartRow(tx, user.id);
    const rows = await tx.query<{
      cart_item_id: string;
      dish_id: string;
      quantity: number;
      name: string;
      veg_type: VegType;
      jain_friendly: number | boolean;
      spice_level: number;
      allergens: string;
      price: number;
      prep_minutes: number;
      restaurant_id: string;
    }>(
      `SELECT ci.id as cart_item_id, ci.dish_id, ci.quantity,
              d.name, d.veg_type, d.jain_friendly, d.spice_level, d.allergens, d.price, d.prep_minutes, d.restaurant_id
       FROM cart_items ci
       JOIN dishes d ON d.id = ci.dish_id
       WHERE ci.cart_id = ?
       ORDER BY d.name ASC, ci.dish_id ASC`,
      [cart.id],
    );

    let restaurant: RestaurantRow | undefined;
    if (cart.restaurant_id) {
      restaurant = await tx.get<RestaurantRow>('SELECT * FROM restaurants WHERE id = ?', [cart.restaurant_id]);
    }

    const items: CartItemView[] = rows.map((r) => {
      const unitPrice = Number(r.price);
      const quantity = Number(r.quantity);
      const parsedAllergens = parseAllergenMetadata(r.allergens);
      const dishAllergens = inferAllergensFromDish({
        name: r.name,
        vegType: r.veg_type,
        allergens: parsedAllergens,
      });
      return {
        id: r.cart_item_id,
        dishId: r.dish_id,
        dishName: r.name,
        vegType: r.veg_type,
        jainFriendly: Boolean(r.jain_friendly),
        spiceLevel: Number(r.spice_level),
        allergens: dishAllergens,
        unitPrice,
        quantity,
        lineTotal: unitPrice * quantity,
        prepMinutes: Number(r.prep_minutes),
      };
    });

    const subtotal = items.reduce((sum, item) => sum + item.lineTotal, 0);
    const maxPrep = items.reduce((max, item) => Math.max(max, item.prepMinutes), 0);

    let distanceKm = 3;
    let estimatedEtaMinutes: number | null = null;
    if (restaurant && items.length > 0) {
      const eta = estimateTravelAndEta(
        Number(restaurant.lat),
        Number(restaurant.lng),
        restaurant.city,
        maxPrep,
        user.lat,
        user.lng,
      );
      distanceKm = eta.distanceKm;
      estimatedEtaMinutes = eta.totalEtaMinutes;
    }

    const deliveryFee = calculateDeliveryFee(subtotal, distanceKm);
    const total = subtotal + deliveryFee;

    return {
      id: cart.id,
      userId: user.id,
      restaurantId: restaurant ? restaurant.id : null,
      restaurantName: restaurant ? restaurant.name : null,
      restaurantIsOpen: restaurant ? Boolean(restaurant.is_open) : null,
      version: Number(cart.version),
      items,
      subtotal,
      deliveryFee,
      total,
      estimatedEtaMinutes,
      withinDefaultBudget: total <= user.defaultBudget,
      requiresHighValueConfirmation: requiresHighValueConfirmation(total),
      updatedAt: cart.updated_at,
    };
  }

  async getCart(user: UserProfile): Promise<CartView> {
    return this.db.transaction((tx) => this.buildCartView(tx, user));
  }

  async addToCart(
    user: UserProfile,
    input: { dishId: string; quantity?: number; replaceCart?: boolean; mode?: 'add' | 'set' },
  ): Promise<CartView> {
    const quantity = input.quantity ?? 1;
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 50) {
      throw new CommerceError('Quantity must be an integer between 1 and 50.', 400, 'INVALID_QUANTITY');
    }

    return this.db.transaction(async (tx) => {
      const dishRow = await tx.get<DishRow>('SELECT * FROM dishes WHERE id = ?', [input.dishId.trim()]);
      if (!dishRow) {
        throw new CommerceError(`Dish "${input.dishId}" not found.`, 404, 'DISH_NOT_FOUND');
      }
      const dish = mapDish(dishRow);

      const restaurant = await tx.get<RestaurantRow>('SELECT * FROM restaurants WHERE id = ?', [
        dish.restaurantId,
      ]);
      if (!restaurant) {
        throw new CommerceError('Restaurant for this dish was not found.', 404, 'RESTAURANT_NOT_FOUND');
      }
      if (!Boolean(restaurant.is_open)) {
        throw new CommerceError(
          `Restaurant "${restaurant.name}" is currently closed and cannot accept orders.`,
          409,
          'RESTAURANT_CLOSED',
        );
      }

      const guard = validateDishForUser(dish, user.diet, user.allergens);
      if (!guard.allowed) {
        throw new CommerceError(guard.reasons.join(' '), 403, 'GUARDRAIL_VIOLATION', {
          reasons: guard.reasons,
          dishId: dish.id,
        });
      }

      const cart = await this.ensureCartRow(tx, user.id);
      if (cart.restaurant_id && cart.restaurant_id !== dish.restaurantId) {
        if (!input.replaceCart) {
          const existingRest = await tx.get<{ name: string }>('SELECT name FROM restaurants WHERE id = ?', [
            cart.restaurant_id,
          ]);
          throw new CommerceError(
            `Your cart already contains items from "${existingRest?.name ?? cart.restaurant_id}". Clear your cart first or set replaceCart=true to switch restaurants.`,
            409,
            'MIXED_RESTAURANT_NOT_ALLOWED',
          );
        }
        await tx.run('DELETE FROM cart_items WHERE cart_id = ?', [cart.id]);
      }

      const existingItem = await tx.get<{ id: string; quantity: number }>(
        'SELECT id, quantity FROM cart_items WHERE cart_id = ? AND dish_id = ?',
        [cart.id, dish.id],
      );

      if (existingItem) {
        const nextQty = input.mode === 'set' ? quantity : Number(existingItem.quantity) + quantity;
        if (nextQty > 50) {
          throw new CommerceError('Maximum quantity per dish is 50.', 400, 'INVALID_QUANTITY');
        }
        await tx.run('UPDATE cart_items SET quantity = ? WHERE id = ?', [nextQty, existingItem.id]);
      } else {
        await tx.run(
          'INSERT INTO cart_items (id, cart_id, dish_id, quantity) VALUES (?, ?, ?, ?)',
          [`ci_${crypto.randomUUID()}`, cart.id, dish.id, quantity],
        );
      }

      const now = new Date().toISOString();
      await tx.run(
        'UPDATE carts SET restaurant_id = ?, version = version + 1, updated_at = ? WHERE id = ?',
        [dish.restaurantId, now, cart.id],
      );

      return this.buildCartView(tx, user);
    });
  }

  async updateCartItemQuantity(
    user: UserProfile,
    input: { dishId: string; quantity: number },
  ): Promise<CartView> {
    if (!Number.isInteger(input.quantity) || input.quantity < 0 || input.quantity > 50) {
      throw new CommerceError('Quantity must be an integer between 0 and 50.', 400, 'INVALID_QUANTITY');
    }

    return this.db.transaction(async (tx) => {
      const cart = await this.ensureCartRow(tx, user.id);
      const existing = await tx.get<{ id: string }>(
        'SELECT id FROM cart_items WHERE cart_id = ? AND dish_id = ?',
        [cart.id, input.dishId.trim()],
      );
      if (!existing) {
        throw new CommerceError(`Dish "${input.dishId}" is not in your cart.`, 404, 'CART_ITEM_NOT_FOUND');
      }

      if (input.quantity === 0) {
        await tx.run('DELETE FROM cart_items WHERE id = ?', [existing.id]);
      } else {
        await tx.run('UPDATE cart_items SET quantity = ? WHERE id = ?', [input.quantity, existing.id]);
      }

      const remaining = await tx.get<{ cnt: number | string }>(
        'SELECT COUNT(*) as cnt FROM cart_items WHERE cart_id = ?',
        [cart.id],
      );
      const nextRestId = Number(remaining?.cnt ?? 0) === 0 ? null : cart.restaurant_id;
      const now = new Date().toISOString();

      await tx.run(
        'UPDATE carts SET restaurant_id = ?, version = version + 1, updated_at = ? WHERE id = ?',
        [nextRestId, now, cart.id],
      );

      return this.buildCartView(tx, user);
    });
  }

  async clearCart(user: UserProfile): Promise<CartView> {
    return this.db.transaction(async (tx) => {
      const cart = await this.ensureCartRow(tx, user.id);
      await tx.run('DELETE FROM cart_items WHERE cart_id = ?', [cart.id]);
      await tx.run(
        'UPDATE carts SET restaurant_id = NULL, version = version + 1, updated_at = ? WHERE id = ?',
        [new Date().toISOString(), cart.id],
      );
      return this.buildCartView(tx, user);
    });
  }

  async previewOrder(user: UserProfile): Promise<OrderConfirmationView> {
    return this.db.transaction(async (tx) => {
      const cartView = await this.buildCartView(tx, user);
      if (cartView.items.length === 0 || !cartView.restaurantId) {
        throw new CommerceError('Your cart is empty. Add dishes before previewing an order.', 400, 'EMPTY_CART');
      }

      const restaurant = await tx.get<RestaurantRow>('SELECT * FROM restaurants WHERE id = ?', [
        cartView.restaurantId,
      ]);
      if (!restaurant || !Boolean(restaurant.is_open)) {
        throw new CommerceError(
          `Restaurant "${cartView.restaurantName ?? cartView.restaurantId}" is currently closed.`,
          409,
          'RESTAURANT_CLOSED',
        );
      }

      // Re-validate every dish in cart against current user diet & allergens
      for (const item of cartView.items) {
        const dishRow = await tx.get<DishRow>('SELECT * FROM dishes WHERE id = ?', [item.dishId]);
        if (!dishRow) {
          throw new CommerceError(`Dish "${item.dishName}" is no longer available.`, 409, 'DISH_UNAVAILABLE');
        }
        const guard = validateDishForUser(mapDish(dishRow), user.diet, user.allergens);
        if (!guard.allowed) {
          throw new CommerceError(guard.reasons.join(' '), 403, 'GUARDRAIL_VIOLATION', {
            reasons: guard.reasons,
          });
        }
      }

      const confirmationId = `cnf_${crypto.randomBytes(24).toString('base64url')}`;
      const now = new Date();
      const expiresAt = new Date(now.getTime() + config.confirmationTtlSeconds * 1000);
      const highValue = requiresHighValueConfirmation(cartView.total);

      await tx.run(
        `INSERT INTO order_confirmations (
          id, user_id, cart_id, cart_version, restaurant_id,
          subtotal, delivery_fee, order_total, requires_high_value_confirm, expires_at, used_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)`,
        [
          confirmationId,
          user.id,
          cartView.id,
          cartView.version,
          cartView.restaurantId,
          cartView.subtotal,
          cartView.deliveryFee,
          cartView.total,
          highValue ? 1 : 0,
          expiresAt.toISOString(),
          now.toISOString(),
        ],
      );

      return {
        confirmationId,
        cartId: cartView.id,
        cartVersion: cartView.version,
        restaurantId: cartView.restaurantId,
        restaurantName: restaurant.name,
        subtotal: cartView.subtotal,
        deliveryFee: cartView.deliveryFee,
        orderTotal: cartView.total,
        estimatedEtaMinutes: cartView.estimatedEtaMinutes ?? 30,
        requiresHighValueConfirmation: highValue,
        expiresAt: expiresAt.toISOString(),
        items: cartView.items,
        etaDisclaimer:
          'Estimated delivery time is calculated from kitchen preparation time and approximate distance; it is not a guaranteed arrival time.',
      };
    });
  }

  async placeOrder(
    user: UserProfile,
    input: { confirmationId: string; highValueConfirmed?: boolean; deliveryAddress?: string },
  ): Promise<OrderView> {
    if (!input.confirmationId || !input.confirmationId.trim()) {
      throw new CommerceError('A valid confirmationId from preview_order is required.', 400, 'CONFIRMATION_REQUIRED');
    }

    const order = await this.db.transaction(async (tx) => {
      const conf = await tx.get<{
        id: string;
        user_id: string;
        cart_id: string;
        cart_version: number;
        restaurant_id: string;
        subtotal: number;
        delivery_fee: number;
        order_total: number;
        requires_high_value_confirm: number | boolean;
        expires_at: string;
        used_at: string | null;
      }>('SELECT * FROM order_confirmations WHERE id = ?', [input.confirmationId.trim()]);

      if (!conf) {
        throw new CommerceError('Invalid confirmation ID.', 400, 'INVALID_CONFIRMATION');
      }
      if (conf.user_id !== user.id) {
        throw new CommerceError('Confirmation ID does not belong to the authenticated user.', 403, 'CONFIRMATION_FORBIDDEN');
      }
      if (conf.used_at !== null) {
        throw new CommerceError('This confirmation ID has already been used.', 409, 'CONFIRMATION_REPLAYED');
      }
      if (new Date(conf.expires_at).getTime() <= Date.now()) {
        throw new CommerceError('This confirmation ID has expired. Please preview your order again.', 410, 'CONFIRMATION_EXPIRED');
      }

      const cartView = await this.buildCartView(tx, user);
      if (cartView.id !== conf.cart_id || cartView.version !== Number(conf.cart_version)) {
        throw new CommerceError(
          'Your cart changed after the order preview was generated. Please preview your order again.',
          409,
          'CART_VERSION_MISMATCH',
        );
      }
      if (cartView.items.length === 0 || !cartView.restaurantId) {
        throw new CommerceError('Cart is empty.', 400, 'EMPTY_CART');
      }

      const restaurant = await tx.get<RestaurantRow>('SELECT * FROM restaurants WHERE id = ?', [
        cartView.restaurantId,
      ]);
      if (!restaurant || !Boolean(restaurant.is_open)) {
        throw new CommerceError(
          `Restaurant "${cartView.restaurantName ?? cartView.restaurantId}" is currently closed.`,
          409,
          'RESTAURANT_CLOSED',
        );
      }

      for (const item of cartView.items) {
        const dishRow = await tx.get<DishRow>('SELECT * FROM dishes WHERE id = ?', [item.dishId]);
        if (!dishRow) {
          throw new CommerceError(`Dish "${item.dishName}" is unavailable.`, 409, 'DISH_UNAVAILABLE');
        }
        const guard = validateDishForUser(mapDish(dishRow), user.diet, user.allergens);
        if (!guard.allowed) {
          throw new CommerceError(guard.reasons.join(' '), 403, 'GUARDRAIL_VIOLATION');
        }
      }

      if (cartView.total !== Number(conf.order_total)) {
        throw new CommerceError('Order total mismatch detected. Please preview again.', 409, 'TOTAL_MISMATCH');
      }

      if (requiresHighValueConfirmation(cartView.total) && !input.highValueConfirmed) {
        throw new CommerceError(
          `Orders above ₹2,000 (current total: ₹${cartView.total}) require additional explicit high-value confirmation.`,
          400,
          'HIGH_VALUE_CONFIRMATION_REQUIRED',
          { orderTotal: cartView.total },
        );
      }

      const now = new Date().toISOString();
      const markUsed = await tx.run(
        'UPDATE order_confirmations SET used_at = ? WHERE id = ? AND used_at IS NULL',
        [now, conf.id],
      );
      if (markUsed.changes !== 1) {
        throw new CommerceError('Confirmation ID has already been consumed.', 409, 'CONFIRMATION_REPLAYED');
      }

      const orderId = `ord_${crypto.randomUUID().slice(0, 12)}`;
      const history: OrderStatusEvent[] = [
        {
          status: 'PLACED',
          timestamp: now,
          note: 'Order placed with verified confirmation.',
        },
      ];

      await tx.run(
        `INSERT INTO orders (
          id, user_id, restaurant_id, restaurant_name, confirmation_id, status,
          subtotal, delivery_fee, total, delivery_address, estimated_eta_minutes,
          items, status_history, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 'PLACED', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          orderId,
          user.id,
          restaurant.id,
          restaurant.name,
          conf.id,
          cartView.subtotal,
          cartView.deliveryFee,
          cartView.total,
          input.deliveryAddress?.trim() || `${user.address}, ${user.city}`,
          cartView.estimatedEtaMinutes ?? 30,
          JSON.stringify(cartView.items),
          JSON.stringify(history),
          now,
          now,
        ],
      );

      // Reset cart cleanly
      await tx.run('DELETE FROM cart_items WHERE cart_id = ?', [cartView.id]);
      await tx.run(
        'UPDATE carts SET restaurant_id = NULL, version = version + 1, updated_at = ? WHERE id = ?',
        [now, cartView.id],
      );

      const created = await tx.get<OrderRow>('SELECT * FROM orders WHERE id = ?', [orderId]);
      return mapOrderRow(created!);
    });

    this.emitOrderEvent(order);
    if (config.orderSimAutoAdvance) {
      this.scheduleSimulation(user, order.id);
    }
    return order;
  }

  async listOrders(user: UserProfile): Promise<OrderView[]> {
    const rows = await this.db.query<OrderRow>(
      'SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC',
      [user.id],
    );
    return rows.map(mapOrderRow);
  }

  async trackOrder(user: UserProfile, orderId: string): Promise<OrderView> {
    const row = await this.db.get<OrderRow>('SELECT * FROM orders WHERE id = ?', [orderId.trim()]);
    if (!row) {
      throw new CommerceError(`Order "${orderId}" not found.`, 404, 'ORDER_NOT_FOUND');
    }
    if (row.user_id !== user.id) {
      throw new CommerceError('You do not have permission to access this order.', 403, 'ORDER_FORBIDDEN');
    }
    return mapOrderRow(row);
  }

  async transitionOrder(
    user: UserProfile,
    orderId: string,
    targetStatus: OrderStatus,
    note?: string,
  ): Promise<OrderView> {
    const updated = await this.db.transaction(async (tx) => {
      const row = await tx.get<OrderRow>('SELECT * FROM orders WHERE id = ?', [orderId.trim()]);
      if (!row) {
        throw new CommerceError(`Order "${orderId}" not found.`, 404, 'ORDER_NOT_FOUND');
      }
      if (row.user_id !== user.id) {
        throw new CommerceError('You do not have permission to modify this order.', 403, 'ORDER_FORBIDDEN');
      }

      if (!canTransitionOrderStatus(row.status, targetStatus)) {
        throw new CommerceError(
          `Invalid order status transition from ${row.status} to ${targetStatus}.`,
          409,
          'INVALID_ORDER_TRANSITION',
        );
      }

      const now = new Date().toISOString();
      const history = parseJsonField<OrderStatusEvent[]>(row.status_history, []);
      history.push({
        status: targetStatus,
        timestamp: now,
        note: note ?? `Order moved to ${targetStatus}.`,
      });

      await tx.run(
        'UPDATE orders SET status = ?, status_history = ?, updated_at = ? WHERE id = ?',
        [targetStatus, JSON.stringify(history), now, row.id],
      );

      const nextRow = await tx.get<OrderRow>('SELECT * FROM orders WHERE id = ?', [row.id]);
      return mapOrderRow(nextRow!);
    });

    if (targetStatus === 'CANCELLED' || targetStatus === 'DELIVERED') {
      this.clearSimulation(orderId);
    }
    this.emitOrderEvent(updated);
    return updated;
  }

  async cancelOrder(user: UserProfile, orderId: string, reason?: string): Promise<OrderView> {
    return this.transitionOrder(
      user,
      orderId,
      'CANCELLED',
      reason ? `Cancelled: ${reason}` : 'Cancelled by customer.',
    );
  }

  async advanceOrder(user: UserProfile, orderId: string): Promise<OrderView> {
    const current = await this.trackOrder(user, orderId);
    const progression: Record<OrderStatus, OrderStatus | null> = {
      PLACED: 'ACCEPTED',
      ACCEPTED: 'PREPARING',
      PREPARING: 'OUT_FOR_DELIVERY',
      OUT_FOR_DELIVERY: 'DELIVERED',
      DELIVERED: null,
      CANCELLED: null,
    };
    const next = progression[current.status];
    if (!next) {
      throw new CommerceError(
        `Order is already in terminal state "${current.status}".`,
        409,
        'INVALID_ORDER_TRANSITION',
      );
    }
    const notes: Record<string, string> = {
      ACCEPTED: 'Restaurant accepted your order.',
      PREPARING: 'Kitchen is preparing your dishes.',
      OUT_FOR_DELIVERY: 'Delivery partner picked up your order.',
      DELIVERED: 'Order delivered. Enjoy your meal!',
    };
    return this.transitionOrder(user, orderId, next, notes[next]);
  }

  private emitOrderEvent(order: OrderView): void {
    this.events.emit(`order:${order.id}`, order);
  }

  private clearSimulation(orderId: string): void {
    const timers = this.simTimers.get(orderId);
    if (timers) {
      timers.forEach(clearTimeout);
      this.simTimers.delete(orderId);
    }
  }

  private scheduleSimulation(user: UserProfile, orderId: string): void {
    const steps: Array<{ delayMs: number; status: OrderStatus; note: string }> = [
      { delayMs: 4000, status: 'ACCEPTED', note: 'Restaurant accepted your order.' },
      { delayMs: 9000, status: 'PREPARING', note: 'Kitchen is preparing your dishes.' },
      { delayMs: 15000, status: 'OUT_FOR_DELIVERY', note: 'Delivery partner is on the way.' },
      { delayMs: 22000, status: 'DELIVERED', note: 'Order delivered.' },
    ];
    const timers = steps.map((step) =>
      setTimeout(() => {
        void this.transitionOrder(user, orderId, step.status, step.note).catch(() => {
          // Ignore if already cancelled or DB closed
        });
      }, step.delayMs),
    );
    timers.forEach((t) => t.unref?.());
    this.simTimers.set(orderId, timers);
  }

  shutdown(): void {
    for (const timers of this.simTimers.values()) {
      timers.forEach(clearTimeout);
    }
    this.simTimers.clear();
  }
}
