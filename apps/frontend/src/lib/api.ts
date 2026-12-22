import type {
  CartView,
  Dish,
  OrderConfirmationView,
  OrderView,
  Restaurant,
  UserProfile,
} from '@twiggy/shared';

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');

const TOKEN_STORAGE_KEY = 'twiggy_genie_token';

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

export function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(init.headers);
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(apiUrl(path), { ...init, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(
      data.message || `Request failed (${res.status})`,
      res.status,
      data.error,
    );
  }
  return data as T;
}

export interface ToolTrace {
  id: string;
  toolName: string;
  args: Record<string, unknown>;
  status: 'running' | 'completed' | 'error';
  result?: unknown;
  error?: string;
  durationMs?: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  toolTraces: ToolTrace[];
  createdAt: string;
}

export type MenuDish = Dish & {
  safeForUser: boolean;
  blockedReasons: string[];
  estimatedEtaMinutes: number;
};

export const api = {
  health: () => request<{ status: string; restaurants: number; dishes: number; aiMode: string }>('/health'),

  register: (payload: {
    name: string;
    email: string;
    password: string;
    address: string;
    city: string;
    diet: string;
    allergens: string[];
    defaultBudget: number;
  }) => request<{ user: UserProfile; token: string }>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  }),

  login: (payload: { email: string; password: string }) =>
    request<{ user: UserProfile; token: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  getProfile: () => request<{ user: UserProfile }>('/api/profile'),

  updateProfile: (payload: {
    name?: string;
    address?: string;
    city?: string;
    diet?: string;
    allergens?: string[];
    defaultBudget?: number;
  }) =>
    request<{ user: UserProfile }>('/api/profile', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  getRestaurants: (params: {
    city?: string;
    cuisine?: string;
    query?: string;
    onlyOpen?: boolean;
    vegOnly?: boolean;
    jainOnly?: boolean;
    limit?: number;
  } = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== '') qs.set(k, String(v));
    });
    return request<{ restaurants: Restaurant[] }>(`/api/restaurants?${qs.toString()}`);
  },

  getMenu: (restaurantId: string) =>
    request<{ restaurant: Restaurant; dishes: MenuDish[] }>(`/api/restaurants/${restaurantId}/menu`),

  getCart: () => request<{ cart: CartView }>('/api/cart'),

  addToCart: (dishId: string, quantity = 1, replaceCart = false) =>
    request<{ cart: CartView }>('/api/cart/items', {
      method: 'POST',
      body: JSON.stringify({ dishId, quantity, replaceCart }),
    }),

  updateCartQuantity: (dishId: string, quantity: number) =>
    request<{ cart: CartView }>(`/api/cart/items/${dishId}`, {
      method: 'PATCH',
      body: JSON.stringify({ quantity }),
    }),

  clearCart: () => request<{ cart: CartView }>('/api/cart', { method: 'DELETE' }),

  previewOrder: () => request<{ preview: OrderConfirmationView }>('/api/orders/preview', { method: 'POST' }),

  placeOrder: (confirmationId: string, highValueConfirmed = false) =>
    request<{ order: OrderView }>('/api/orders', {
      method: 'POST',
      body: JSON.stringify({ confirmationId, highValueConfirmed }),
    }),

  listOrders: () => request<{ orders: OrderView[] }>('/api/orders'),

  trackOrder: (orderId: string) => request<{ order: OrderView }>(`/api/orders/${orderId}`),

  cancelOrder: (orderId: string, reason?: string) =>
    request<{ order: OrderView }>(`/api/orders/${orderId}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),

  advanceOrder: (orderId: string) =>
    request<{ order: OrderView }>(`/api/orders/${orderId}/advance`, { method: 'POST' }),

  getChatHistory: () => request<{ messages: ChatMessage[] }>('/api/chat/history'),

  clearChatHistory: () => request<{ ok: boolean }>('/api/chat/history', { method: 'DELETE' }),
};

export async function streamGenieChat(
  message: string,
  handlers: {
    onTrace: (trace: ToolTrace) => void;
    onTextDelta: (delta: string) => void;
    onState: (state: {
      cart?: CartView;
      preview?: OrderConfirmationView;
      order?: OrderView;
      restaurants?: Restaurant[];
      dishes?: Dish[];
      mode: 'llm' | 'deterministic';
      model: string;
    }) => void;
    onDone: (payload: {
      messageId: string;
      content: string;
      toolTraces: ToolTrace[];
      mode: 'llm' | 'deterministic';
      model: string;
      latencyMs: number;
    }) => void;
    onError: (errMsg: string) => void;
  },
): Promise<void> {
  const token = getStoredToken();
  const res = await fetch(apiUrl('/api/chat'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ message }),
  });

  if (!res.ok || !res.body) {
    const data = await res.json().catch(() => ({}));
    handlers.onError(data.message || `Chat failed (${res.status})`);
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const chunks = buffer.split('\n\n');
    buffer = chunks.pop() ?? '';

    for (const chunk of chunks) {
      const lines = chunk.split('\n');
      let eventType = 'message';
      let dataStr = '';
      for (const line of lines) {
        if (line.startsWith('event: ')) {
          eventType = line.slice(7).trim();
        } else if (line.startsWith('data: ')) {
          dataStr += line.slice(6);
        }
      }
      if (!dataStr) continue;
      try {
        const parsed = JSON.parse(dataStr);
        if (eventType === 'trace') handlers.onTrace(parsed);
        else if (eventType === 'text') handlers.onTextDelta(parsed.delta ?? '');
        else if (eventType === 'state') handlers.onState(parsed);
        else if (eventType === 'done') handlers.onDone(parsed);
        else if (eventType === 'error') handlers.onError(parsed.message ?? 'Stream error');
      } catch {
        // Ignore malformed partial chunk
      }
    }
  }
}
