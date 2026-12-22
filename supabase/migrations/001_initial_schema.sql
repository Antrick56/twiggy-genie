-- Twiggy Genie PostgreSQL / Supabase Schema + Row Level Security

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  address TEXT NOT NULL DEFAULT 'MG Road, Central District',
  city TEXT NOT NULL DEFAULT 'Bengaluru',
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  diet TEXT NOT NULL CHECK (diet IN ('veg', 'nonveg', 'jain', 'eggetarian')),
  allergens TEXT NOT NULL DEFAULT '[]',
  default_budget INTEGER NOT NULL DEFAULT 500,
  is_eval_user SMALLINT NOT NULL DEFAULT 0 CHECK (is_eval_user IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS auth_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label TEXT NOT NULL DEFAULT 'session',
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_auth_tokens_user_id ON auth_tokens(user_id);

CREATE TABLE IF NOT EXISTS restaurants (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  cuisine TEXT NOT NULL,
  description TEXT NOT NULL,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  rating DOUBLE PRECISION NOT NULL,
  open_hours TEXT NOT NULL,
  is_open SMALLINT NOT NULL CHECK (is_open IN (0, 1)),
  price_band INTEGER NOT NULL CHECK (price_band BETWEEN 1 AND 4)
);

CREATE INDEX IF NOT EXISTS idx_restaurants_city ON restaurants(city);
CREATE INDEX IF NOT EXISTS idx_restaurants_cuisine ON restaurants(cuisine);

CREATE TABLE IF NOT EXISTS dishes (
  id TEXT PRIMARY KEY,
  restaurant_id TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  veg_type TEXT NOT NULL CHECK (veg_type IN ('veg', 'egg', 'nonveg')),
  jain_friendly SMALLINT NOT NULL CHECK (jain_friendly IN (0, 1)),
  spice_level INTEGER NOT NULL CHECK (spice_level BETWEEN 0 AND 5),
  allergens TEXT NOT NULL DEFAULT '[]',
  price INTEGER NOT NULL CHECK (price > 0),
  prep_minutes INTEGER NOT NULL CHECK (prep_minutes > 0),
  rating DOUBLE PRECISION NOT NULL,
  is_available SMALLINT NOT NULL DEFAULT 1 CHECK (is_available IN (0, 1))
);

CREATE INDEX IF NOT EXISTS idx_dishes_restaurant_id ON dishes(restaurant_id);
CREATE INDEX IF NOT EXISTS idx_dishes_veg_type ON dishes(veg_type);

CREATE TABLE IF NOT EXISTS carts (
  id TEXT PRIMARY KEY,
  user_id TEXT UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  restaurant_id TEXT REFERENCES restaurants(id),
  version INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS cart_items (
  id TEXT PRIMARY KEY,
  cart_id TEXT NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
  dish_id TEXT NOT NULL REFERENCES dishes(id),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  UNIQUE(cart_id, dish_id)
);

CREATE INDEX IF NOT EXISTS idx_cart_items_cart_id ON cart_items(cart_id);
CREATE INDEX IF NOT EXISTS idx_cart_items_dish_id ON cart_items(dish_id);

CREATE TABLE IF NOT EXISTS order_confirmations (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  cart_id TEXT NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
  cart_version INTEGER NOT NULL,
  restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
  subtotal INTEGER NOT NULL,
  delivery_fee INTEGER NOT NULL,
  order_total INTEGER NOT NULL,
  requires_high_value_confirm SMALLINT NOT NULL DEFAULT 0 CHECK (requires_high_value_confirm IN (0, 1)),
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_order_confirmations_user_id ON order_confirmations(user_id);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
  restaurant_name TEXT NOT NULL,
  confirmation_id TEXT UNIQUE NOT NULL REFERENCES order_confirmations(id),
  status TEXT NOT NULL CHECK (status IN ('PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED')),
  subtotal INTEGER NOT NULL,
  delivery_fee INTEGER NOT NULL,
  total INTEGER NOT NULL,
  delivery_address TEXT NOT NULL,
  estimated_eta_minutes INTEGER NOT NULL,
  items TEXT NOT NULL,
  status_history TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders(user_id);

CREATE TABLE IF NOT EXISTS chat_messages (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content TEXT NOT NULL,
  tool_traces TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_chat_messages_user_id ON chat_messages(user_id);

-- Row Level Security (Supabase / PostgreSQL)
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE carts ENABLE ROW LEVEL SECURITY;
ALTER TABLE cart_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_confirmations ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE restaurants ENABLE ROW LEVEL SECURITY;
ALTER TABLE dishes ENABLE ROW LEVEL SECURITY;

-- Public read access to catalog
CREATE POLICY restaurants_public_read ON restaurants
  FOR SELECT TO anon, authenticated USING (true);

CREATE POLICY dishes_public_read ON dishes
  FOR SELECT TO anon, authenticated USING (true);

-- User-isolated policies (for Supabase Auth JWT or app.current_user_id session setting)
CREATE POLICY users_self_access ON users
  FOR ALL TO authenticated
  USING (id = COALESCE((select auth.uid())::text, current_setting('app.current_user_id', true)))
  WITH CHECK (id = COALESCE((select auth.uid())::text, current_setting('app.current_user_id', true)));

CREATE POLICY auth_tokens_owner_access ON auth_tokens
  FOR ALL TO authenticated
  USING (user_id = COALESCE((select auth.uid())::text, current_setting('app.current_user_id', true)))
  WITH CHECK (user_id = COALESCE((select auth.uid())::text, current_setting('app.current_user_id', true)));

CREATE POLICY carts_owner_access ON carts
  FOR ALL TO authenticated
  USING (user_id = COALESCE((select auth.uid())::text, current_setting('app.current_user_id', true)))
  WITH CHECK (user_id = COALESCE((select auth.uid())::text, current_setting('app.current_user_id', true)));

CREATE POLICY cart_items_owner_access ON cart_items
  FOR ALL TO authenticated
  USING (
    cart_id IN (
      SELECT id FROM carts WHERE user_id = COALESCE((select auth.uid())::text, current_setting('app.current_user_id', true))
    )
  )
  WITH CHECK (
    cart_id IN (
      SELECT id FROM carts WHERE user_id = COALESCE((select auth.uid())::text, current_setting('app.current_user_id', true))
    )
  );

CREATE POLICY confirmations_owner_access ON order_confirmations
  FOR ALL TO authenticated
  USING (user_id = COALESCE((select auth.uid())::text, current_setting('app.current_user_id', true)))
  WITH CHECK (user_id = COALESCE((select auth.uid())::text, current_setting('app.current_user_id', true)));

CREATE POLICY orders_owner_access ON orders
  FOR ALL TO authenticated
  USING (user_id = COALESCE((select auth.uid())::text, current_setting('app.current_user_id', true)))
  WITH CHECK (user_id = COALESCE((select auth.uid())::text, current_setting('app.current_user_id', true)));

CREATE POLICY chat_messages_owner_access ON chat_messages
  FOR ALL TO authenticated
  USING (user_id = COALESCE((select auth.uid())::text, current_setting('app.current_user_id', true)))
  WITH CHECK (user_id = COALESCE((select auth.uid())::text, current_setting('app.current_user_id', true)));
