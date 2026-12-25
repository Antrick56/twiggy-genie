import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Cpu,
  Flame,
  Loader2,
  Lock,
  MessageSquare,
  Minus,
  Plus,
  Search,
  Send,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Store,
  Trash2,
  X,
} from 'lucide-react';
import type { CartView, OrderConfirmationView, OrderView, Restaurant } from '@twiggy/shared';
import { Navbar } from '../components/Navbar';
import { FormattedText } from '../components/FormattedText';
import { useAuth } from '../context/AuthContext';
import { api, streamGenieChat, type ChatMessage, type MenuDish, type ToolTrace } from '../lib/api';

const SUGGESTED_PROMPTS = [
  'Order something spicy under ₹300 that arrives in 30 minutes',
  'Get me a light lunch within my budget',
  'Make it two',
  'Swap for something less spicy',
];

function TracePill({ trace }: { trace: ToolTrace }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-xl border border-[#E5E0D7] bg-[#FAF8F5] text-xs">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left"
      >
        <div className="flex items-center gap-2">
          {trace.status === 'running' ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#1B6B4A]" />
          ) : trace.status === 'error' ? (
            <AlertTriangle className="h-3.5 w-3.5 text-red-600" />
          ) : (
            <Cpu className="h-3.5 w-3.5 text-[#1B6B4A]" />
          )}
          <span className="font-mono font-medium text-[#1C1B18]">{trace.toolName}</span>
          <span
            className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
              trace.status === 'error'
                ? 'bg-red-100 text-red-700'
                : trace.status === 'running'
                  ? 'bg-amber-100 text-amber-800'
                  : 'bg-[#EAF3EE] text-[#1B6B4A]'
            }`}
          >
            {trace.status}
          </span>
        </div>
        <div className="flex items-center gap-2 text-[#5F5B53]">
          {trace.durationMs !== undefined && <span className="font-mono">{trace.durationMs}ms</span>}
          {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
        </div>
      </button>
      {open && (
        <div className="border-t border-[#E5E0D7] bg-white px-3 py-2 font-mono text-[11px] text-[#3F3C35]">
          <div className="mb-1 text-[10px] font-semibold uppercase text-[#5F5B53]">Arguments</div>
          <pre className="overflow-x-auto whitespace-pre-wrap">{JSON.stringify(trace.args, null, 2)}</pre>
          {trace.error && (
            <div className="mt-2 text-red-600">Error: {trace.error}</div>
          )}
          {trace.result !== undefined && (
            <>
              <div className="mb-1 mt-2 text-[10px] font-semibold uppercase text-[#5F5B53]">Result</div>
              <pre className="max-h-40 overflow-auto whitespace-pre-wrap">
                {JSON.stringify(trace.result, null, 2)}
              </pre>
            </>
          )}
        </div>
      )}
    </div>
  );
}

export function GenieAppPage() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<'chat' | 'discover'>('chat');
  const [mobileCartOpen, setMobileCartOpen] = useState(false);

  // Chat state
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [streamingTraces, setStreamingTraces] = useState<ToolTrace[]>([]);
  const [agentMode, setAgentMode] = useState<string>('MCP Streamable HTTP');
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // Cart & Checkout state
  const [cart, setCart] = useState<CartView | null>(null);
  const [preview, setPreview] = useState<OrderConfirmationView | null>(null);
  const [highValueConfirmed, setHighValueConfirmed] = useState(false);
  const [placedOrder, setPlacedOrder] = useState<OrderView | null>(null);
  const [cartLoading, setCartLoading] = useState(true);
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [banner, setBanner] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  // Discover state
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [selectedRest, setSelectedRest] = useState<Restaurant | null>(null);
  const [menuDishes, setMenuDishes] = useState<MenuDish[]>([]);
  const [menuLoading, setMenuLoading] = useState(false);
  const [restSearch, setRestSearch] = useState('');
  const [restCity, setRestCity] = useState(user?.city ?? 'Bengaluru');
  const [restCuisine, setRestCuisine] = useState('');
  const [onlyOpen, setOnlyOpen] = useState(true);

  const loadInitial = async () => {
    try {
      const [cartRes, histRes] = await Promise.all([api.getCart(), api.getChatHistory()]);
      setCart(cartRes.cart);
      setMessages(histRes.messages);
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Failed to load workspace' });
    } finally {
      setCartLoading(false);
    }
  };

  useEffect(() => {
    void loadInitial();
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingText, streamingTraces]);

  const loadRestaurants = async () => {
    try {
      const res = await api.getRestaurants({
        city: restCity === 'All' ? undefined : restCity,
        cuisine: restCuisine || undefined,
        query: restSearch || undefined,
        onlyOpen,
        limit: 60,
      });
      setRestaurants(res.restaurants);
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Failed to search restaurants' });
    }
  };

  useEffect(() => {
    if (activeTab === 'discover') {
      void loadRestaurants();
    }
  }, [activeTab, restCity, restCuisine, onlyOpen]);

  const openMenu = async (r: Restaurant) => {
    setSelectedRest(r);
    setMenuLoading(true);
    try {
      const res = await api.getMenu(r.id);
      setMenuDishes(res.dishes);
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Failed to load menu' });
    } finally {
      setMenuLoading(false);
    }
  };

  const handleSend = async (promptText?: string) => {
    const text = (promptText ?? input).trim();
    if (!text || streaming) return;
    if (!promptText) setInput('');
    setBanner(null);
    setPlacedOrder(null);

    const userMsg: ChatMessage = {
      id: `local_${Date.now()}`,
      role: 'user',
      content: text,
      toolTraces: [],
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setStreaming(true);
    setStreamingText('');
    setStreamingTraces([]);

    let accText = '';
    const tracesMap = new Map<string, ToolTrace>();

    await streamGenieChat(text, {
      onTrace: (trace) => {
        tracesMap.set(trace.id, trace);
        setStreamingTraces(Array.from(tracesMap.values()));
      },
      onTextDelta: (delta) => {
        accText += delta;
        setStreamingText(accText);
      },
      onState: (state) => {
        if (state.cart) setCart(state.cart);
        if (state.preview) {
          setPreview(state.preview);
          setHighValueConfirmed(false);
        }
        if (state.order) {
          setPlacedOrder(state.order);
          setPreview(null);
        }
        setAgentMode(`${state.model}`);
      },
      onDone: (payload) => {
        setMessages((prev) => [
          ...prev,
          {
            id: payload.messageId,
            role: 'assistant',
            content: payload.content,
            toolTraces: payload.toolTraces,
            createdAt: new Date().toISOString(),
          },
        ]);
        setStreaming(false);
        setStreamingText('');
        setStreamingTraces([]);
      },
      onError: (errMsg) => {
        setBanner({ type: 'error', text: errMsg });
        setStreaming(false);
        setStreamingText('');
        setStreamingTraces([]);
      },
    });
  };

  const handleAddDish = async (dishId: string, replaceCart = false) => {
    setBanner(null);
    try {
      const res = await api.addToCart(dishId, 1, replaceCart);
      setCart(res.cart);
      setPreview(null);
      setBanner({ type: 'success', text: 'Added item to cart.' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Cannot add item';
      if (msg.includes('replaceCart=true')) {
        if (window.confirm(`${msg}\n\nReplace your current cart with this restaurant?`)) {
          await handleAddDish(dishId, true);
        }
      } else {
        setBanner({ type: 'error', text: msg });
      }
    }
  };

  const handleUpdateQty = async (dishId: string, nextQty: number) => {
    setBanner(null);
    try {
      const res = await api.updateCartQuantity(dishId, nextQty);
      setCart(res.cart);
      setPreview(null);
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Failed to update cart' });
    }
  };

  const handleClearCart = async () => {
    setBanner(null);
    try {
      const res = await api.clearCart();
      setCart(res.cart);
      setPreview(null);
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Failed to clear cart' });
    }
  };

  const handlePreviewOrder = async () => {
    setBanner(null);
    setCheckoutBusy(true);
    try {
      const res = await api.previewOrder();
      setPreview(res.preview);
      setHighValueConfirmed(false);
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Preview failed' });
    } finally {
      setCheckoutBusy(false);
    }
  };

  const handlePlaceOrder = async () => {
    if (!preview) return;
    setBanner(null);
    setCheckoutBusy(true);
    try {
      const res = await api.placeOrder(preview.confirmationId, highValueConfirmed);
      setPlacedOrder(res.order);
      setPreview(null);
      setHighValueConfirmed(false);
      const cartRes = await api.getCart();
      setCart(cartRes.cart);
      setBanner({ type: 'success', text: `Order ${res.order.id} placed successfully!` });
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Order placement failed' });
    } finally {
      setCheckoutBusy(false);
    }
  };

  const handleClearHistory = async () => {
    await api.clearChatHistory();
    setMessages([]);
  };

  const CartPanel = (
    <div className="flex h-full flex-col rounded-2xl border border-[#E5E0D7] bg-white">
      <div className="flex items-center justify-between border-b border-[#EFECE4] px-5 py-4">
        <div className="flex items-center gap-2">
          <ShoppingBag className="h-4 w-4 text-[#1B6B4A]" />
          <h2 className="text-sm font-semibold text-[#1C1B18]">Live Cart</h2>
          {cart && cart.items.length > 0 && (
            <span className="rounded-full bg-[#EAF3EE] px-2 py-0.5 text-xs font-semibold text-[#1B6B4A]">
              {cart.items.reduce((s, i) => s + i.quantity, 0)}
            </span>
          )}
        </div>
        {cart && cart.items.length > 0 && (
          <button
            type="button"
            onClick={handleClearCart}
            className="text-xs font-medium text-[#5F5B53] hover:text-red-600"
          >
            Clear
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-5">
        {cartLoading ? (
          <div className="space-y-3">
            <div className="h-14 animate-pulse rounded-xl bg-[#F2EFE9]" />
            <div className="h-14 animate-pulse rounded-xl bg-[#F2EFE9]" />
          </div>
        ) : placedOrder ? (
          <div className="rounded-xl border border-[#D7E6DD] bg-[#EAF3EE]/60 p-4">
            <div className="flex items-center gap-2 text-[#1B6B4A]">
              <CheckCircle2 className="h-5 w-5" />
              <span className="text-sm font-semibold">Order Confirmed</span>
            </div>
            <p className="mt-2 text-xs text-[#2C2A25]">
              Order <span className="font-mono font-semibold">{placedOrder.id}</span> at{' '}
              <strong>{placedOrder.restaurantName}</strong> is <strong>{placedOrder.status}</strong>.
            </p>
            <Link
              to={`/orders?highlight=${placedOrder.id}`}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-[#1B6B4A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#145339]"
            >
              Track Live Order
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        ) : !cart || cart.items.length === 0 ? (
          <div className="py-12 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F2EFE9] text-[#5F5B53]">
              <ShoppingBag className="h-5 w-5" />
            </div>
            <p className="mt-3 text-sm font-medium text-[#1C1B18]">Your cart is empty</p>
            <p className="mt-1 text-xs text-[#5F5B53]">
              Ask Genie for a craving or browse verified menus to add safe dishes.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between rounded-xl bg-[#FAF8F5] px-3.5 py-2.5 text-xs">
              <div className="flex items-center gap-2 font-medium text-[#1C1B18]">
                <Store className="h-3.5 w-3.5 text-[#1B6B4A]" />
                <span>{cart.restaurantName}</span>
              </div>
              {cart.estimatedEtaMinutes && (
                <span className="inline-flex items-center gap-1 text-[#5F5B53]">
                  <Clock className="h-3 w-3" /> ~{cart.estimatedEtaMinutes}m
                </span>
              )}
            </div>

            <div className="divide-y divide-[#EFECE4]">
              {cart.items.map((item) => (
                <div key={item.id} className="flex items-start justify-between gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium text-[#1C1B18]">{item.dishName}</div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[#5F5B53]">
                      <span className="font-mono text-[10px] text-[#8A857C]">#{item.dishId}</span>
                      <span>·</span>
                      <span className="uppercase">{item.vegType}</span>
                      <span>·</span>
                      <span>₹{item.unitPrice}</span>
                      <span>·</span>
                      <span>{item.spiceLevel === 0 ? 'No spice' : `Spice ${item.spiceLevel}/5`}</span>
                      <span>·</span>
                      <span>~{item.prepMinutes}m</span>
                      {item.jainFriendly && (
                        <span className="rounded bg-[#EAF3EE] px-1.5 py-0.5 text-[10px] font-medium text-[#1B6B4A]">
                          Jain
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="flex items-center rounded-lg border border-[#E5E0D7] bg-[#FAF8F5]">
                      <button
                        type="button"
                        onClick={() => handleUpdateQty(item.dishId, item.quantity - 1)}
                        className="p-1.5 text-[#5F5B53] hover:text-[#1C1B18]"
                        aria-label="Decrease quantity"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="min-w-[20px] text-center text-xs font-semibold">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleUpdateQty(item.dishId, item.quantity + 1)}
                        className="p-1.5 text-[#5F5B53] hover:text-[#1C1B18]"
                        aria-label="Increase quantity"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                    <span className="w-12 text-right text-xs font-semibold text-[#1C1B18]">
                      ₹{item.lineTotal}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <div className="space-y-1.5 border-t border-[#EFECE4] pt-3 text-xs">
              <div className="flex justify-between text-[#5F5B53]">
                <span>Subtotal</span>
                <span>₹{cart.subtotal}</span>
              </div>
              <div className="flex justify-between text-[#5F5B53]">
                <span>Delivery charge</span>
                <span>{cart.deliveryFee === 0 ? 'FREE' : `₹${cart.deliveryFee}`}</span>
              </div>
              <div className="flex justify-between pt-1 text-sm font-semibold text-[#1C1B18]">
                <span>Total</span>
                <span>₹{cart.total}</span>
              </div>
              {!cart.withinDefaultBudget && (
                <div className="mt-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800">
                  Above your default budget of ₹{user?.defaultBudget}
                </div>
              )}
            </div>

            {/* Checkout Preview & Explicit Confirmation */}
            {preview ? (
              <div className="space-y-3 rounded-xl border border-[#1B6B4A]/30 bg-[#EAF3EE]/40 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1B6B4A]">
                    <Lock className="h-3.5 w-3.5" /> Checkout Preview Ready
                  </span>
                  <span className="font-mono text-[10px] text-[#5F5B53]">
                    v{preview.cartVersion}
                  </span>
                </div>
                <div className="rounded bg-white px-2.5 py-1.5 font-mono text-[11px] text-[#1C1B18] break-all">
                  ID: {preview.confirmationId}
                </div>
                <div className="flex items-center justify-between text-[11px] text-[#5F5B53]">
                  <span>
                    Expires {new Date(preview.expiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setPreview(null);
                      setHighValueConfirmed(false);
                    }}
                    className="font-medium underline hover:text-[#1C1B18]"
                  >
                    Cancel preview
                  </button>
                </div>
                <p className="text-[11px] leading-snug text-[#5F5B53]">{preview.etaDisclaimer}</p>

                {preview.requiresHighValueConfirmation && (
                  <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-900">
                    <input
                      type="checkbox"
                      checked={highValueConfirmed}
                      onChange={(e) => setHighValueConfirmed(e.target.checked)}
                      className="mt-0.5 accent-[#1B6B4A]"
                    />
                    <span>
                      <strong>High-value confirmation (&gt; ₹2,000):</strong> I explicitly confirm
                      placing this ₹{preview.orderTotal} order.
                    </span>
                  </label>
                )}

                <button
                  type="button"
                  disabled={
                    checkoutBusy || (preview.requiresHighValueConfirmation && !highValueConfirmed)
                  }
                  onClick={handlePlaceOrder}
                  className="w-full rounded-xl bg-[#1B6B4A] py-2.5 text-xs font-semibold text-white transition hover:bg-[#145339] disabled:opacity-50"
                >
                  {checkoutBusy ? 'Placing order...' : `Confirm & Place Order · ₹${preview.orderTotal}`}
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={checkoutBusy}
                onClick={handlePreviewOrder}
                className="w-full rounded-xl bg-[#1C1B18] py-2.5 text-xs font-semibold text-white transition hover:bg-[#33312C] disabled:opacity-50"
              >
                {checkoutBusy ? 'Generating preview...' : 'Preview Checkout'}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex h-screen flex-col bg-[#FAF8F5]">
      <Navbar />

      {banner && (
        <div
          className={`border-b px-4 py-2 text-center text-xs font-medium ${
            banner.type === 'error'
              ? 'border-red-200 bg-red-50 text-red-700'
              : 'border-[#D7E6DD] bg-[#EAF3EE] text-[#1B6B4A]'
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="ml-3 underline">
            Dismiss
          </button>
        </div>
      )}

      <div className="mx-auto flex w-full max-w-7xl flex-1 gap-6 overflow-hidden px-4 py-5 sm:px-6">
        {/* Left/Center Panel */}
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-[#E5E0D7] bg-white">
          {/* Sub-header tabs */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EFECE4] px-5 py-3">
            <div className="flex items-center gap-1 rounded-xl bg-[#F2EFE9] p-1">
              <button
                type="button"
                onClick={() => setActiveTab('chat')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  activeTab === 'chat' ? 'bg-white text-[#1C1B18] shadow-xs' : 'text-[#5F5B53]'
                }`}
              >
                <MessageSquare className="h-3.5 w-3.5" />
                Genie Chat
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('discover')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  activeTab === 'discover' ? 'bg-white text-[#1C1B18] shadow-xs' : 'text-[#5F5B53]'
                }`}
              >
                <Store className="h-3.5 w-3.5" />
                Discover Menus
              </button>
            </div>

            <div className="flex items-center gap-2">
              <span className="hidden rounded-full bg-[#FAF8F5] px-2.5 py-1 font-mono text-[11px] text-[#5F5B53] sm:inline">
                {agentMode}
              </span>
              {activeTab === 'chat' && messages.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearHistory}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#E5E0D7] px-2.5 py-1 text-xs text-[#5F5B53] hover:text-red-600"
                >
                  <Trash2 className="h-3 w-3" /> Clear chat
                </button>
              )}
              <button
                type="button"
                onClick={() => setMobileCartOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1B6B4A] px-3 py-1.5 text-xs font-semibold text-white lg:hidden"
              >
                <ShoppingBag className="h-3.5 w-3.5" />
                Cart ({cart?.items.reduce((s, i) => s + i.quantity, 0) ?? 0})
              </button>
            </div>
          </div>

          {activeTab === 'chat' ? (
            <>
              <div className="flex-1 space-y-5 overflow-y-auto p-5">
                {messages.length === 0 && !streaming && (
                  <div className="mx-auto max-w-xl py-8 text-center">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EAF3EE] text-[#1B6B4A]">
                      <Sparkles className="h-6 w-6" />
                    </div>
                    <h2 className="mt-4 font-serif text-2xl font-semibold text-[#1C1B18]">
                      What are you craving, {user?.name.split(' ')[0]}?
                    </h2>
                    <p className="mt-1.5 text-sm text-[#5F5B53]">
                      Active guardrails: <strong className="capitalize">{user?.diet}</strong> ·
                      Budget <strong>₹{user?.defaultBudget}</strong> ·{' '}
                      {user?.allergens.length
                        ? `Blocking ${user.allergens.join(', ')}`
                        : 'No declared allergens'}
                    </p>
                    <div className="mt-6 flex flex-wrap justify-center gap-2">
                      {SUGGESTED_PROMPTS.map((p) => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => handleSend(p)}
                          className="rounded-xl border border-[#E5E0D7] bg-[#FAF8F5] px-3.5 py-2 text-xs font-medium text-[#2C2A25] transition hover:border-[#1B6B4A] hover:bg-[#EAF3EE]/50"
                        >
                          {p}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {messages.map((m) => (
                  <div
                    key={m.id}
                    className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
                  >
                    {m.role === 'user' ? (
                      <div className="max-w-[82%] rounded-2xl rounded-br-sm bg-[#1C1B18] px-4 py-2.5 text-sm text-white">
                        {m.content}
                      </div>
                    ) : (
                      <div className="w-full max-w-[92%] space-y-2.5">
                        {m.toolTraces && m.toolTraces.length > 0 && (
                          <div className="space-y-1.5">
                            {m.toolTraces.map((t) => (
                              <TracePill key={t.id} trace={t} />
                            ))}
                          </div>
                        )}
                        <div className="rounded-2xl rounded-bl-sm border border-[#E5E0D7] bg-[#FAF8F5] px-4 py-3">
                          <FormattedText text={m.content} />
                        </div>
                      </div>
                    )}
                  </div>
                ))}

                {streaming && (
                  <div className="w-full max-w-[92%] space-y-2.5">
                    {streamingTraces.map((t) => (
                      <TracePill key={t.id} trace={t} />
                    ))}
                    <div className="rounded-2xl rounded-bl-sm border border-[#E5E0D7] bg-[#FAF8F5] px-4 py-3">
                      {streamingText ? (
                        <FormattedText text={streamingText} />
                      ) : (
                        <span className="inline-flex items-center gap-2 text-xs text-[#5F5B53]">
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#1B6B4A]" />
                          Genie is querying MCP tools...
                        </span>
                      )}
                    </div>
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSend();
                }}
                className="border-t border-[#EFECE4] bg-[#FAF8F5] p-3.5"
              >
                <div className="flex items-center gap-2 rounded-xl border border-[#DED8CC] bg-white px-3 py-2 focus-within:border-[#1B6B4A]">
                  <input
                    type="text"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder="Ask Genie (e.g., spicy vegetarian under ₹300 in 30 mins)..."
                    className="flex-1 bg-transparent text-sm text-[#1C1B18] outline-none placeholder:text-[#8E887C]"
                  />
                  <button
                    type="submit"
                    disabled={streaming || !input.trim()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#1B6B4A] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#145339] disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" />
                    Send
                  </button>
                </div>
              </form>
            </>
          ) : (
            /* Discover Restaurants & Menus */
            <div className="flex-1 overflow-y-auto p-5">
              {selectedRest ? (
                <div>
                  <button
                    type="button"
                    onClick={() => setSelectedRest(null)}
                    className="mb-4 text-xs font-semibold text-[#1B6B4A] hover:underline"
                  >
                    ← Back to restaurants
                  </button>
                  <div className="rounded-2xl border border-[#E5E0D7] bg-[#FAF8F5] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="font-serif text-xl font-semibold text-[#1C1B18]">
                          {selectedRest.name}
                        </h3>
                        <p className="text-xs text-[#5F5B53]">
                          {selectedRest.cuisine} · {selectedRest.city} · Rating {selectedRest.rating} ★ ·{' '}
                          {selectedRest.openHours}
                        </p>
                      </div>
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-semibold ${
                          selectedRest.isOpen
                            ? 'bg-[#EAF3EE] text-[#1B6B4A]'
                            : 'bg-red-100 text-red-700'
                        }`}
                      >
                        {selectedRest.isOpen ? 'Open' : 'Closed'}
                      </span>
                    </div>
                    <p className="mt-2 text-xs text-[#5F5B53]">{selectedRest.sanitizedDescription}</p>
                  </div>

                  {menuLoading ? (
                    <div className="mt-4 space-y-2">
                      <div className="h-16 animate-pulse rounded-xl bg-[#F2EFE9]" />
                      <div className="h-16 animate-pulse rounded-xl bg-[#F2EFE9]" />
                    </div>
                  ) : (
                    <div className="mt-4 grid gap-3 sm:grid-cols-2">
                      {menuDishes.map((d) => (
                        <div
                          key={d.id}
                          className={`flex flex-col justify-between rounded-xl border p-3.5 ${
                            d.safeForUser
                              ? 'border-[#E5E0D7] bg-white'
                              : 'border-red-200 bg-red-50/40 opacity-80'
                          }`}
                        >
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <h4 className="text-sm font-semibold text-[#1C1B18]">{d.name}</h4>
                                <span className="font-mono text-[10px] text-[#8A857C]">#{d.id}</span>
                              </div>
                              <span className="text-sm font-semibold text-[#1C1B18]">₹{d.price}</span>
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[#5F5B53]">
                              <span className="uppercase">{d.vegType}</span>
                              {d.jainFriendly && (
                                <span className="rounded bg-[#EAF3EE] px-1.5 py-0.5 text-[10px] font-medium text-[#1B6B4A]">
                                  Jain
                                </span>
                              )}
                              <span className="inline-flex items-center gap-0.5">
                                <Flame className="h-3 w-3 text-amber-600" />{' '}
                                {d.spiceLevel === 0 ? '0/5 (Non-spicy)' : `${d.spiceLevel}/5`}
                              </span>
                              <span>~{d.estimatedEtaMinutes}m</span>
                              <span>★ {d.rating.toFixed(1)}</span>
                            </div>
                            {d.inferredAllergens.length > 0 && (
                              <div className="mt-1.5 text-[11px] text-[#5F5B53]">
                                Allergens: {d.inferredAllergens.join(', ')}
                              </div>
                            )}
                            {!d.safeForUser && (
                              <div className="mt-2 rounded-lg bg-red-100/80 px-2 py-1 text-[11px] text-red-800">
                                {d.blockedReasons[0]}
                              </div>
                            )}
                          </div>

                          <button
                            type="button"
                            disabled={!selectedRest.isOpen || !d.safeForUser}
                            onClick={() => handleAddDish(d.id)}
                            className="mt-3 w-full rounded-lg bg-[#1B6B4A] py-2 text-xs font-semibold text-white transition hover:bg-[#145339] disabled:bg-[#D6D0C4] disabled:text-[#5F5B53]"
                          >
                            {!selectedRest.isOpen
                              ? 'Restaurant Closed'
                              : d.safeForUser
                                ? 'Add to Cart'
                                : 'Blocked by Profile'}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div>
                  <div className="mb-4 flex flex-wrap items-center gap-2">
                    <div className="flex flex-1 items-center gap-2 rounded-xl border border-[#DED8CC] bg-[#FAF8F5] px-3 py-2">
                      <Search className="h-4 w-4 text-[#5F5B53]" />
                      <input
                        type="text"
                        value={restSearch}
                        onChange={(e) => setRestSearch(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && void loadRestaurants()}
                        placeholder="Search restaurant or cuisine..."
                        className="w-full bg-transparent text-xs outline-none"
                      />
                    </div>
                    <select
                      value={restCity}
                      onChange={(e) => setRestCity(e.target.value)}
                      className="rounded-xl border border-[#DED8CC] bg-[#FAF8F5] px-3 py-2 text-xs"
                    >
                      {['All', 'Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'].map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <select
                      value={restCuisine}
                      onChange={(e) => setRestCuisine(e.target.value)}
                      className="rounded-xl border border-[#DED8CC] bg-[#FAF8F5] px-3 py-2 text-xs"
                    >
                      <option value="">All Cuisines</option>
                      {['South Indian', 'North Indian', 'Chinese', 'Biryani', 'Street Food', 'Healthy', 'Seafood', 'Desserts'].map(
                        (c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ),
                      )}
                    </select>
                    <label className="inline-flex items-center gap-1.5 text-xs text-[#5F5B53]">
                      <input
                        type="checkbox"
                        checked={onlyOpen}
                        onChange={(e) => setOnlyOpen(e.target.checked)}
                        className="accent-[#1B6B4A]"
                      />
                      Open only
                    </label>
                    <button
                      type="button"
                      onClick={() => void loadRestaurants()}
                      className="rounded-xl bg-[#1B6B4A] px-3.5 py-2 text-xs font-semibold text-white"
                    >
                      Filter
                    </button>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    {restaurants.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => void openMenu(r)}
                        className="rounded-xl border border-[#E5E0D7] bg-[#FAF8F5] p-4 text-left transition hover:border-[#1B6B4A] hover:bg-white"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="text-sm font-semibold text-[#1C1B18]">{r.name}</h3>
                            <p className="text-xs text-[#5F5B53]">
                              {r.cuisine} · {r.city}
                            </p>
                          </div>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              r.isOpen ? 'bg-[#EAF3EE] text-[#1B6B4A]' : 'bg-red-100 text-red-700'
                            }`}
                          >
                            {r.isOpen ? `${r.rating}★` : 'Closed'}
                          </span>
                        </div>
                        <p className="mt-2 line-clamp-2 text-xs text-[#5F5B53]">
                          {r.sanitizedDescription}
                        </p>
                        <div className="mt-2 flex items-center justify-between text-[11px] text-[#5F5B53]">
                          <span>Est. ~{r.estimatedEtaMinutes} mins</span>
                          <span className="inline-flex items-center gap-1 font-medium text-[#1B6B4A]">
                            <ShieldCheck className="h-3 w-3" /> View Menu →
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Desktop Live Cart */}
        <aside className="hidden w-96 shrink-0 lg:block">{CartPanel}</aside>
      </div>

      {/* Mobile Cart Drawer */}
      {mobileCartOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40 lg:hidden">
          <div className="relative h-full w-full max-w-sm bg-[#FAF8F5] p-4">
            <button
              type="button"
              onClick={() => setMobileCartOpen(false)}
              className="absolute right-6 top-6 z-10 rounded-lg bg-[#F2EFE9] p-1.5 text-[#5F5B53]"
              aria-label="Close cart"
            >
              <X className="h-4 w-4" />
            </button>
            {CartPanel}
          </div>
        </div>
      )}
    </div>
  );
}
