import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Clock, Package, Play, RefreshCw, XCircle } from 'lucide-react';
import type { OrderStatus, OrderView } from '@twiggy/shared';
import { Navbar } from '../components/Navbar';
import { api, apiUrl, getStoredToken } from '../lib/api';

const LIFECYCLE_STEPS: OrderStatus[] = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
];

export function OrdersPage() {
  const [searchParams] = useSearchParams();
  const highlightId = searchParams.get('highlight');
  const [orders, setOrders] = useState<OrderView[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(highlightId);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadOrders = async () => {
    try {
      const res = await api.listOrders();
      setOrders(res.orders);
      if (!selectedId && res.orders.length > 0) {
        setSelectedId(res.orders[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load orders');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadOrders();
  }, []);

  const activeOrder = orders.find((o) => o.id === selectedId) ?? orders[0] ?? null;

  // Live SSE updates for active order
  useEffect(() => {
    if (!activeOrder) return;
    const token = getStoredToken();
    if (!token) return;
    const es = new EventSource(apiUrl(`/api/orders/${activeOrder.id}/stream?token=${encodeURIComponent(token)}`));
    es.onmessage = (evt) => {
      try {
        const updated = JSON.parse(evt.data) as OrderView;
        setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
      } catch {
        // Ignore parse error
      }
    };
    return () => es.close();
  }, [activeOrder?.id]);

  const handleAdvance = async (orderId: string) => {
    setBusy(true);
    setError(null);
    try {
      const res = await api.advanceOrder(orderId);
      setOrders((prev) => prev.map((o) => (o.id === orderId ? res.order : o)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cannot advance order');
    } finally {
      setBusy(false);
    }
  };

  const handleCancel = async (orderId: string) => {
    setBusy(true);
    setError(null);
    try {
      const res = await api.cancelOrder(orderId, 'Cancelled from order tracking');
      setOrders((prev) => prev.map((o) => (o.id === orderId ? res.order : o)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cannot cancel order');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF8F5]">
      <Navbar />
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-serif text-3xl font-semibold text-[#1C1B18]">Order Tracking</h1>
            <p className="mt-1 text-sm text-[#5F5B53]">
              Real-time status history, delivery estimates, and lifecycle controls.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadOrders()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#DED8CC] bg-white px-3.5 py-2 text-xs font-semibold text-[#1C1B18] hover:bg-[#F7F4EE]"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
        </div>

        {error && (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
            {error}
          </div>
        )}

        {loading ? (
          <div className="mt-8 h-48 animate-pulse rounded-2xl bg-[#EFECE4]" />
        ) : orders.length === 0 ? (
          <div className="mt-10 rounded-2xl border border-[#E5E0D7] bg-white p-12 text-center">
            <Package className="mx-auto h-10 w-10 text-[#5F5B53]" />
            <h2 className="mt-3 text-base font-semibold text-[#1C1B18]">No orders yet</h2>
            <p className="mt-1 text-sm text-[#5F5B53]">
              Start a conversation with Genie to place your first order.
            </p>
            <Link
              to="/app"
              className="mt-4 inline-flex rounded-xl bg-[#1B6B4A] px-5 py-2.5 text-xs font-semibold text-white"
            >
              Launch Genie
            </Link>
          </div>
        ) : (
          <div className="mt-6 grid gap-6 lg:grid-cols-12">
            {/* Order list */}
            <div className="space-y-3 lg:col-span-4">
              {orders.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => setSelectedId(o.id)}
                  className={`w-full rounded-2xl border p-4 text-left transition ${
                    activeOrder?.id === o.id
                      ? 'border-[#1B6B4A] bg-white shadow-xs'
                      : 'border-[#E5E0D7] bg-white/70 hover:bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-semibold text-[#1C1B18]">{o.id}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        o.status === 'CANCELLED'
                          ? 'bg-red-100 text-red-700'
                          : o.status === 'DELIVERED'
                            ? 'bg-[#EAF3EE] text-[#1B6B4A]'
                            : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {o.status}
                    </span>
                  </div>
                  <div className="mt-1.5 text-sm font-semibold text-[#1C1B18]">
                    {o.restaurantName}
                  </div>
                  <div className="mt-1 flex justify-between text-xs text-[#5F5B53]">
                    <span>
                      {(() => {
                        const qty = o.items.reduce((s, i) => s + i.quantity, 0);
                        return `${qty} ${qty === 1 ? 'item' : 'items'}`;
                      })()}
                    </span>
                    <span className="font-semibold text-[#1C1B18]">₹{o.total}</span>
                  </div>
                </button>
              ))}
            </div>

            {/* Active order details */}
            {activeOrder && (
              <div className="rounded-2xl border border-[#E5E0D7] bg-white p-6 lg:col-span-8">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#EFECE4] pb-4">
                  <div>
                    <div className="font-mono text-xs text-[#5F5B53]">{activeOrder.id}</div>
                    <h2 className="mt-1 font-serif text-2xl font-semibold text-[#1C1B18]">
                      {activeOrder.restaurantName}
                    </h2>
                    <p className="mt-1 text-xs text-[#5F5B53]">
                      Delivering to: {activeOrder.deliveryAddress} · Est. ETA ~
                      {activeOrder.estimatedEtaMinutes} mins
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {activeOrder.status !== 'DELIVERED' && activeOrder.status !== 'CANCELLED' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleAdvance(activeOrder.id)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B6B4A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#145339] disabled:opacity-50"
                      >
                        <Play className="h-3.5 w-3.5" /> Simulate Next Stage
                      </button>
                    )}
                    {(activeOrder.status === 'PLACED' || activeOrder.status === 'ACCEPTED') && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleCancel(activeOrder.id)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
                      >
                        <XCircle className="h-3.5 w-3.5" /> Cancel Order
                      </button>
                    )}
                  </div>
                </div>

                {/* Progress Bar */}
                {activeOrder.status === 'CANCELLED' ? (
                  <div className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-700">
                    This order was cancelled.
                  </div>
                ) : (
                  <div className="mt-6 grid grid-cols-5 gap-2">
                    {LIFECYCLE_STEPS.map((step, idx) => {
                      const currentIdx = LIFECYCLE_STEPS.indexOf(activeOrder.status);
                      const done = idx <= currentIdx;
                      return (
                        <div key={step} className="text-center">
                          <div
                            className={`mx-auto flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold ${
                              done ? 'bg-[#1B6B4A] text-white' : 'bg-[#F2EFE9] text-[#5F5B53]'
                            }`}
                          >
                            {done ? <CheckCircle2 className="h-4 w-4" /> : idx + 1}
                          </div>
                          <div className="mt-1.5 text-[10px] font-semibold tracking-tight text-[#2C2A25]">
                            {step.replace(/_/g, ' ')}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Items & History */}
                <div className="mt-6 grid gap-6 md:grid-cols-2">
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[#5F5B53]">
                      Order Items
                    </h3>
                    <div className="mt-2 divide-y divide-[#EFECE4] rounded-xl border border-[#E5E0D7] bg-[#FAF8F5] px-3.5">
                      {activeOrder.items.map((item) => (
                        <div key={item.id} className="flex justify-between py-2.5 text-xs">
                          <span>
                            {item.quantity}x {item.dishName}{' '}
                            <span className="font-mono text-[10px] text-[#8A857C]">#{item.dishId}</span>
                          </span>
                          <span className="font-semibold">₹{item.lineTotal}</span>
                        </div>
                      ))}
                      <div className="flex justify-between py-2.5 text-xs font-semibold text-[#1C1B18]">
                        <span>Total (incl. ₹{activeOrder.deliveryFee} delivery)</span>
                        <span>₹{activeOrder.total}</span>
                      </div>
                    </div>
                  </div>

                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[#5F5B53]">
                      Status History
                    </h3>
                    <div className="mt-2 space-y-2">
                      {activeOrder.statusHistory.map((ev, i) => (
                        <div
                          key={i}
                          className="flex items-start gap-2.5 rounded-xl border border-[#E5E0D7] bg-[#FAF8F5] p-3 text-xs"
                        >
                          <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#1B6B4A]" />
                          <div>
                            <div className="font-semibold text-[#1C1B18]">{ev.status}</div>
                            <div className="text-[#5F5B53]">{ev.note}</div>
                            <div className="mt-0.5 font-mono text-[10px] text-[#8E887C]">
                              {new Date(ev.timestamp).toLocaleString()}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
