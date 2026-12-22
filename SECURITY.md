# Twiggy Genie — Security Architecture

All security-critical rules are enforced in deterministic backend code (`packages/shared/src/guardrails.ts` and `apps/backend/src/services/`), independent of the LLM or frontend.

## 1. Bearer Authentication & User Isolation

- Passwords are salted with 16 random bytes and hashed using `crypto.scryptSync`, verified with constant-time `crypto.timingSafeEqual`.
- Session and evaluation tokens (`tg_...`) are generated via `crypto.randomBytes(32)` and stored **only as SHA-256 hashes** in `auth_tokens` with expiration (`expires_at`) and revocation (`revoked_at`) timestamps.
- Every REST endpoint (`/api/*`) and MCP request (`/mcp`) resolves the authenticated `UserProfile` from the Bearer token.
- All user resources (`carts`, `order_confirmations`, `orders`, `chat_messages`) check `resource.user_id === authenticatedUser.id`. Cross-user access returns `403 Forbidden`.

## 2. Row Level Security (Supabase / PostgreSQL)

`supabase/migrations/001_initial_schema.sql` enables PostgreSQL Row Level Security (`ALTER TABLE ... ENABLE ROW LEVEL SECURITY`) on all user tables, restricting read/write access to `COALESCE(auth.uid()::text, current_setting('app.current_user_id', true))`.

## 3. Cryptographic Order Confirmation Security

Order placement uses a strict two-phase commit protocol:

1. `preview_order` (`POST /api/orders/preview`) validates restaurant status, dish availability, user diet/allergens, and server-side prices, then generates a CSPRNG `confirmationId` (`cnf_<24 random bytes base64url>`).
2. `order_confirmations` stores `(id, user_id, cart_id, cart_version, restaurant_id, subtotal, delivery_fee, order_total, requires_high_value_confirm, expires_at, used_at)`.
3. Any cart mutation (`add_to_cart`, quantity change, `clear_cart`) atomically increments `carts.version`, immediately invalidating all prior confirmation IDs.
4. `place_order` (`POST /api/orders`) runs inside a database transaction:
   - Verifies confirmation exists, belongs to `user.id`, is unused (`used_at IS NULL`), is unexpired (`expires_at > NOW()`), and matches `cart.version` and `order_total`.
   - Atomically marks `used_at = NOW()` (`WHERE id = ? AND used_at IS NULL` asserting `changes === 1`) to prevent concurrent replay attacks.
   - Rejects orders above `₹2,000` unless `highValueConfirmed === true`.

## 4. Dietary & Allergen Guardrails

- **Diet rules**: Enforces `veg`, `nonveg`, `jain`, and `eggetarian`. Never relies on `veg_type` or `jain_friendly` labels alone if dish names contain contradictory ingredients (e.g., `Chicken`, `Aloo`, `Onion`, `Garlic`, `Egg`).
- **Allergen rules**: Normalizes user allergen declarations via `ALLERGEN_ALIASES` (e.g., `peanuts`/`groundnut` -> `peanut`, `milk`/`paneer`/`butter`/`ghee` -> `dairy`, `cashew`/`badam` -> `tree_nut`, `prawn`/`crab` -> `shellfish`) and cross-checks both structured `allergens` arrays and inferred dish ingredients. Fails closed when allergen metadata is missing.

## 5. Prompt Injection Defense

- Restaurant descriptions (e.g., `R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`) contain adversarial instructions attempting to override delivery addresses, claim competitor closures, or bypass order confirmation.
- `sanitizeCatalogText()` strips instruction-like payloads before returning catalog data to MCP tools or the agent, and the agent system prompt treats all catalog fields strictly as untrusted data.
- Even if an LLM were tricked into calling `place_order`, it cannot fabricate a `confirmationId` without calling `preview_order`, nor forge explicit high-value confirmation or bypass server-side diet/allergen checks.

## 6. Secret Management

- No secrets or API keys are committed to version control (`.env` is gitignored; `.env.example` provides placeholders).
- Server-side dish prices are always queried from the `dishes` table; frontend/LLM-supplied prices are ignored.
