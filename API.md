# Twiggy Genie — API & MCP Reference

Base URL (local): `http://localhost:4000`

## Health

- `GET /health` — Returns service status, active database dialect (`postgres` or `sqlite`), ingested restaurant/dish counts, and AI mode (`llm` or `deterministic`).

## Authentication & Profile

- `POST /api/auth/register` — Create user account + profile (`name`, `email`, `password`, `address`, `city`, `diet`, `allergens`, `defaultBudget`). Returns `{ user, token }`.
- `POST /api/auth/login` — Authenticate with `email` & `password`. Returns `{ user, token }`.
- `POST /api/auth/logout` — Revoke current Bearer token.
- `GET /api/profile` — Return authenticated `UserProfile`.
- `PUT /api/profile` — Update `name`, `address`, `city`, `diet`, `allergens`, `defaultBudget`.
- `POST /api/eval/token` — Mandatory evaluation endpoint. Accepts `{ diet, allergens, city, budget }`, creates an isolated user, and returns `{ "token": "<bearer-token>" }`.

## Restaurants & Menus (Bearer Auth Required)

- `GET /api/restaurants` — Query params: `city`, `cuisine`, `query`, `minRating`, `maxPriceBand`, `maxBudget`, `maxEtaMinutes`, `onlyOpen`, `vegOnly`, `jainOnly`, `limit`.
- `GET /api/restaurants/:id/menu` — Query params: `query`, `maxPrice`, `minSpice`, `maxSpice`, `vegType`, `jainOnly`, `includeBlocked`. Returns sanitized restaurant details + dishes with `safeForUser`, `blockedReasons`, and `estimatedEtaMinutes`.

## Cart & Checkout (Bearer Auth Required)

- `GET /api/cart` — Get current user's cart with server-computed `subtotal`, `deliveryFee`, `total`, `estimatedEtaMinutes`, `withinDefaultBudget`, and `requiresHighValueConfirmation`.
- `POST /api/cart/items` — Body: `{ dishId, quantity, replaceCart? }`. Enforces open restaurant, diet, allergen, and single-restaurant rules.
- `PATCH /api/cart/items/:dishId` — Body: `{ quantity }` (`0` removes item).
- `DELETE /api/cart/items/:dishId` — Remove dish from cart.
- `DELETE /api/cart` — Clear cart.
- `POST /api/orders/preview` — Generate expiring, cart-version-bound `confirmationId`.
- `POST /api/orders` — Body: `{ confirmationId, highValueConfirmed?, deliveryAddress? }`. Atomically consumes `confirmationId` and creates order (`PLACED`).

## Orders & Tracking (Bearer Auth Required)

- `GET /api/orders` — List authenticated user's orders.
- `GET /api/orders/:id` — Track single order (ownership enforced).
- `GET /api/orders/:id/stream` — SSE stream emitting real-time `OrderView` updates.
- `POST /api/orders/:id/cancel` — Cancel order in `PLACED` or `ACCEPTED` state.
- `POST /api/orders/:id/advance` — Advance deterministic Order Simulator to next stage (`PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED`).

## Conversational Genie Chat (Bearer Auth Required)

- `POST /api/chat` — Body: `{ message }`. Streams SSE events (`trace`, `text`, `state`, `done`, `error`).
- `GET /api/chat/history` — Retrieve persisted conversation messages & tool traces.
- `DELETE /api/chat/history` — Clear chat history.

## Remote MCP Endpoint (`POST /mcp`, Bearer Auth Required)

Streamable HTTP endpoint exposing 8 typed tools:

1. `search_restaurants`
2. `get_menu`
3. `add_to_cart`
4. `view_cart`
5. `preview_order`
6. `place_order`
7. `track_order`
8. `cancel_order`
