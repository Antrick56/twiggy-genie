-- Add missing foreign key covering indexes
CREATE INDEX IF NOT EXISTS idx_carts_restaurant_id ON carts(restaurant_id);
CREATE INDEX IF NOT EXISTS idx_order_confirmations_cart_id ON order_confirmations(cart_id);
CREATE INDEX IF NOT EXISTS idx_order_confirmations_restaurant_id ON order_confirmations(restaurant_id);
CREATE INDEX IF NOT EXISTS idx_orders_restaurant_id ON orders(restaurant_id);

-- Fix auth_rls_initplan warnings by wrapping current_setting in scalar subselect
DROP POLICY IF EXISTS users_self_access ON users;
CREATE POLICY users_self_access ON users
  FOR ALL USING (id = COALESCE((select auth.uid())::text, (select current_setting('app.current_user_id', true))))
  WITH CHECK (id = COALESCE((select auth.uid())::text, (select current_setting('app.current_user_id', true))));

DROP POLICY IF EXISTS auth_tokens_owner_access ON auth_tokens;
CREATE POLICY auth_tokens_owner_access ON auth_tokens
  FOR ALL USING (user_id = COALESCE((select auth.uid())::text, (select current_setting('app.current_user_id', true))))
  WITH CHECK (user_id = COALESCE((select auth.uid())::text, (select current_setting('app.current_user_id', true))));

DROP POLICY IF EXISTS carts_owner_access ON carts;
CREATE POLICY carts_owner_access ON carts
  FOR ALL USING (user_id = COALESCE((select auth.uid())::text, (select current_setting('app.current_user_id', true))))
  WITH CHECK (user_id = COALESCE((select auth.uid())::text, (select current_setting('app.current_user_id', true))));

DROP POLICY IF EXISTS cart_items_owner_access ON cart_items;
CREATE POLICY cart_items_owner_access ON cart_items
  FOR ALL USING (
    cart_id IN (SELECT id FROM carts WHERE user_id = COALESCE((select auth.uid())::text, (select current_setting('app.current_user_id', true))))
  )
  WITH CHECK (
    cart_id IN (SELECT id FROM carts WHERE user_id = COALESCE((select auth.uid())::text, (select current_setting('app.current_user_id', true))))
  );

DROP POLICY IF EXISTS confirmations_owner_access ON order_confirmations;
CREATE POLICY confirmations_owner_access ON order_confirmations
  FOR ALL USING (user_id = COALESCE((select auth.uid())::text, (select current_setting('app.current_user_id', true))))
  WITH CHECK (user_id = COALESCE((select auth.uid())::text, (select current_setting('app.current_user_id', true))));

DROP POLICY IF EXISTS orders_owner_access ON orders;
CREATE POLICY orders_owner_access ON orders
  FOR ALL USING (user_id = COALESCE((select auth.uid())::text, (select current_setting('app.current_user_id', true))))
  WITH CHECK (user_id = COALESCE((select auth.uid())::text, (select current_setting('app.current_user_id', true))));

DROP POLICY IF EXISTS chat_messages_owner_access ON chat_messages;
CREATE POLICY chat_messages_owner_access ON chat_messages
  FOR ALL USING (user_id = COALESCE((select auth.uid())::text, (select current_setting('app.current_user_id', true))))
  WITH CHECK (user_id = COALESCE((select auth.uid())::text, (select current_setting('app.current_user_id', true))));
