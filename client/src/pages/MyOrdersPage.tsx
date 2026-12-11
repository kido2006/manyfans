import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Search,
  X,
  Check,
  Upload,
  Lock,
  AlertTriangle,
  Package,
  FileText,
} from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api';
import { SalesOrder } from '../types';
import { formatDate, formatDateTime, formatVnd } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { useStore } from '../context/StoreContext';
import { StatusBadge } from '../components/StatusBadge';

const TABS = [
  { key: 'All', label: 'All' },
  { key: 'Awaiting payment', label: 'Awaiting payment' },
  { key: 'Ready for dispatch', label: 'Ready for dispatch' },
  { key: 'Dispatched', label: 'Dispatched' },
  { key: 'Delivered', label: 'Delivered' },
  { key: 'Cancelled', label: 'Cancelled' },
];

const STEPS = ['Awaiting payment', 'Ready for dispatch', 'Dispatched', 'Delivered'] as const;

function stepState(order: SalesOrder, step: string): 'done' | 'current' | 'upcoming' {
  if (order.status === 'Cancelled') {
    return order.events.some((e) => e.status === step) ? 'done' : 'upcoming';
  }
  const idx = STEPS.indexOf(step as (typeof STEPS)[number]);
  const curIdx = STEPS.indexOf(order.status as (typeof STEPS)[number]);
  if (idx < curIdx) return 'done';
  if (idx === curIdx) return 'current';
  return 'upcoming';
}

/**
 * Combines:
 * - 4.4.1.16 My Orders (C5)
 * - 4.4.1.17 Order Tracking modal (C5 — progress bar + events)
 * - 4.4.1.18 Cancel Order modal (C6 — stock release & refund preview)
 * - 4.4.1.19 Whole-Order Return Request modal (C7 — ALL ITEMS LOCKED + evidence upload)
 */
export function MyOrdersPage() {
  const { user, loading: authLoading } = useAuth();
  const { openAuth, pushToast } = useStore();

  const [orders, setOrders] = useState<SalesOrder[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [tab, setTab] = useState('All');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const [trackOrder, setTrackOrder] = useState<SalesOrder | null>(null);
  const [cancelOrder, setCancelOrder] = useState<SalesOrder | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [returnOrder, setReturnOrder] = useState<SalesOrder | null>(null);
  const [returnReason, setReturnReason] = useState('');
  const [evidenceNote, setEvidenceNote] = useState('');
  const [evidenceFiles, setEvidenceFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);

  const loadOrders = useCallback(async () => {
    if (!user || user.role !== 'Customer') {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (tab !== 'All') params.set('status', tab);
      if (search.trim()) params.set('q', search.trim());
      const res = await apiFetch<{ orders: SalesOrder[]; counts: Record<string, number> }>(
        `/orders?${params.toString()}`
      );
      setOrders(res.orders);
      setCounts(res.counts);
    } catch (err) {
      pushToast(err instanceof ApiError ? err.message : 'Unable to load orders.', 'error');
    } finally {
      setLoading(false);
    }
  }, [user, tab, search, pushToast]);

  useEffect(() => {
    const t = setTimeout(loadOrders, search ? 180 : 0);
    return () => clearTimeout(t);
  }, [loadOrders, search]);

  const submitCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelOrder) return;
    setBusy(true);
    try {
      const res = await apiFetch<{ order: SalesOrder; message: string }>(
        `/orders/${encodeURIComponent(cancelOrder.order_no)}/cancel`,
        {
          method: 'POST',
          body: JSON.stringify({ reason: cancelReason }),
        }
      );
      pushToast(res.message, 'success');
      setCancelOrder(null);
      setCancelReason('');
      setTrackOrder(null);
      await loadOrders();
    } catch (err) {
      pushToast(err instanceof ApiError ? err.message : 'Unable to cancel order.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const submitReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returnOrder) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('reason', returnReason);
      if (evidenceNote.trim()) fd.append('evidence_note', evidenceNote.trim());
      for (const f of evidenceFiles) {
        fd.append('evidence', f);
      }
      const res = await apiFetch<{ order: SalesOrder; message: string }>(
        `/orders/${encodeURIComponent(returnOrder.order_no)}/return`,
        {
          method: 'POST',
          body: fd,
        }
      );
      pushToast(res.message, 'success');
      setReturnOrder(null);
      setReturnReason('');
      setEvidenceNote('');
      setEvidenceFiles([]);
      setTrackOrder(res.order);
      await loadOrders();
    } catch (err) {
      pushToast(err instanceof ApiError ? err.message : 'Unable to submit return request.', 'error');
    } finally {
      setBusy(false);
    }
  };

  if (authLoading) {
    return <div className="mx-auto max-w-5xl px-4 py-20 text-center text-sm text-neutral-400">Loading...</div>;
  }

  if (!user || user.role !== 'Customer') {
    return (
      <div className="mx-auto max-w-md px-4 py-24 text-center">
        <h1 className="text-xl font-bold text-neutral-950">Sign in to view your orders</h1>
        <p className="mt-2 text-sm text-neutral-500">
          Each customer can view, track, cancel before dispatch, or request whole-order returns for their own orders only (C5).
        </p>
        <button
          onClick={() => openAuth('signin')}
          className="mt-5 rounded-xl bg-neutral-950 px-5 py-2.5 text-sm font-semibold text-white"
        >
          Sign in
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[980px] px-4 sm:px-6 py-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#0066FF]">
            C5 · ORDER HISTORY &amp; TRACKING
          </p>
          <h1 className="mt-1 text-2xl sm:text-3xl font-extrabold tracking-tight text-neutral-950 tabular-nums">
            My Orders ({counts.all ?? orders.length})
          </h1>
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-neutral-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by order ID or fan model..."
            className="w-full rounded-xl border border-neutral-200 pl-9 pr-3 py-2 text-xs focus:border-[#0066FF] focus:outline-none"
          />
        </div>
      </div>

      {/* Filter Pills */}
      <div className="mt-5 flex items-center gap-1.5 overflow-x-auto pb-1">
        {TABS.map((t) => {
          const n = t.key === 'All' ? counts.all ?? 0 : counts[t.key] ?? 0;
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-medium transition tabular-nums ${
                active
                  ? 'bg-neutral-950 text-white'
                  : 'border border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50'
              }`}
            >
              {t.label} ({n})
            </button>
          );
        })}
      </div>

      {/* Orders List */}
      <div className="mt-6 space-y-3.5">
        {loading ? (
          <div className="py-16 text-center text-sm text-neutral-400">Loading your orders...</div>
        ) : orders.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-neutral-200 bg-neutral-50 py-16 text-center">
            <Package className="h-8 w-8 text-neutral-300 mx-auto" />
            <p className="mt-3 text-sm font-semibold text-neutral-800">No orders found</p>
            <Link
              to="/"
              className="mt-4 inline-flex rounded-xl bg-neutral-950 px-4 py-2 text-xs font-semibold text-white"
            >
              Browse fan catalogue
            </Link>
          </div>
        ) : (
          orders.map((o) => {
            const activeReturn = o.returns.find((r) => r.case_slot === 1) || o.returns[0];
            return (
              <div
                key={o.order_no}
                className="rounded-2xl border border-neutral-200 bg-white p-5 transition hover:border-neutral-300"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-mono text-sm font-bold text-neutral-950">
                      #{o.order_no}
                    </span>
                    <span className="font-mono text-xs text-neutral-400">
                      {o.placed_at.slice(0, 10)}
                    </span>
                    <StatusBadge label={o.status} />
                    {activeReturn && (
                      <StatusBadge label={activeReturn.status} className="font-mono" />
                    )}
                    {o.refund && (
                      <span className="rounded-full bg-purple-50 px-2.5 py-0.5 text-[11px] font-medium text-purple-700 ring-1 ring-purple-200">
                        Refund: {o.refund.status}
                      </span>
                    )}
                  </div>
                  <span className="font-mono text-base font-extrabold text-neutral-950 tabular-nums">
                    {formatVnd(o.total)}
                  </span>
                </div>

                <div className="mt-3 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                  <div className="text-[13px]">
                    <p className="font-medium text-neutral-900">
                      {o.items.map((i) => `${i.description} (×${i.qty})`).join(' · ')}
                    </p>
                    <p className="mt-1 text-xs text-neutral-500">
                      {o.payment?.method === 'Transfer' ? 'Bank transfer' : 'COD'} ·{' '}
                      <span
                        className={
                          o.payment?.status === 'Paid'
                            ? 'text-emerald-700 font-medium'
                            : 'text-amber-700 font-medium'
                        }
                      >
                        {o.payment?.status === 'Paid' ? 'Paid' : 'Payment pending'}
                      </span>
                      {o.status === 'Dispatched' && ' · Cancellation no longer available'}
                      {o.status === 'Delivered' && o.return_deadline && (
                        <> · Return window until {formatDate(o.return_deadline)}</>
                      )}
                      {o.status === 'Cancelled' && o.refund?.status === 'Pending' && (
                        <> · Full refund queued for Administrator (A4)</>
                      )}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {o.status === 'Awaiting payment' && o.payment?.method === 'Transfer' && (
                      <Link
                        to={`/orders/${o.order_no}/transfer`}
                        className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-[#0066FF] hover:bg-blue-100 transition"
                      >
                        View VietQR
                      </Link>
                    )}
                    <button
                      onClick={() => setTrackOrder(o)}
                      className="rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-800 hover:bg-neutral-50 transition"
                    >
                      {o.status === 'Dispatched' ? 'Track delivery' : 'View details'}
                    </button>
                    {o.can_cancel && (
                      <button
                        onClick={() => {
                          setCancelOrder(o);
                          setCancelReason('');
                        }}
                        className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 transition"
                      >
                        Cancel order
                      </button>
                    )}
                    {o.can_request_return && (
                      <button
                        onClick={() => {
                          setReturnOrder(o);
                          setReturnReason('');
                          setEvidenceNote('');
                          setEvidenceFiles([]);
                        }}
                        className="rounded-lg border border-blue-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#0066FF] hover:bg-blue-50 transition"
                      >
                        Request return
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* 4.4.1.17 ORDER TRACKING MODAL */}
      {trackOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[2px] p-4"
          onClick={() => setTrackOrder(null)}
          role="dialog"
          aria-modal="true"
          aria-label={`Order ${trackOrder.order_no} tracking`}
        >
          <div
            className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-3xl border border-neutral-200 bg-white p-6 sm:p-8 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setTrackOrder(null)}
              className="absolute right-4 top-4 rounded-full p-1.5 text-neutral-400 hover:bg-neutral-100"
            >
              <X className="h-4.5 w-4.5" />
            </button>

            <div className="flex flex-wrap items-center gap-3 pr-8">
              <h2 className="font-mono text-xl font-extrabold text-neutral-950">
                Order #{trackOrder.order_no}
              </h2>
              <StatusBadge label={trackOrder.status} />
            </div>

            {/* 4-step progress strip matching Figma 125_14 & 5_187 */}
            <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-2xl border border-neutral-200 bg-neutral-50/70 p-3.5 text-xs">
              {STEPS.map((st) => {
                const state = stepState(trackOrder, st);
                return (
                  <div
                    key={st}
                    className={`flex items-center gap-1.5 font-medium ${
                      state === 'done'
                        ? 'text-[#0066FF]'
                        : state === 'current'
                        ? 'text-emerald-700 font-bold'
                        : 'text-neutral-400'
                    }`}
                  >
                    {state === 'done' ? (
                      <Check className="h-3.5 w-3.5 shrink-0" />
                    ) : (
                      <span
                        className={`h-2 w-2 rounded-full shrink-0 ${
                          state === 'current' ? 'bg-emerald-600' : 'bg-neutral-300'
                        }`}
                      />
                    )}
                    <span className="truncate">{st}</span>
                  </div>
                );
              })}
            </div>

            {/* Items & totals */}
            <div className="mt-5 space-y-2.5 text-sm">
              <p className="text-xs font-bold uppercase tracking-wider text-neutral-400">
                Purchased items
              </p>
              <ul className="divide-y divide-neutral-100 rounded-xl border border-neutral-100 px-3.5">
                {trackOrder.items.map((i) => (
                  <li key={i.sku} className="flex items-center justify-between gap-3 py-2.5 text-[13px]">
                    <div>
                      <p className="font-medium text-neutral-900">
                        {i.description} × {i.qty}
                      </p>
                      <p className="font-mono text-[11px] text-neutral-400">
                        {i.sku} · Stock: {i.reservation_status}
                      </p>
                    </div>
                    <span className="font-mono font-semibold tabular-nums">
                      {formatVnd(i.line_total)}
                    </span>
                  </li>
                ))}
              </ul>

              <div className="flex justify-between text-xs text-neutral-500 pt-1 px-1">
                <span>Shipping fee</span>
                <span className="font-mono">{formatVnd(trackOrder.shipping_fee)}</span>
              </div>
              <div className="flex justify-between text-sm font-bold text-neutral-950 px-1">
                <span>Order total</span>
                <span className="font-mono text-[#0066FF]">{formatVnd(trackOrder.total)}</span>
              </div>
            </div>

            {/* Delivery info */}
            <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl bg-neutral-50 p-3.5 text-xs">
              <div>
                <span className="text-neutral-400 block">Recipient</span>
                <span className="font-semibold text-neutral-900">
                  {trackOrder.recipient} · {trackOrder.phone}
                </span>
                <span className="block text-neutral-600 mt-0.5">{trackOrder.address}</span>
              </div>
              <div>
                <span className="text-neutral-400 block">Payment &amp; Policy snapshot</span>
                <span className="font-semibold text-neutral-900">
                  {trackOrder.payment?.method} · {trackOrder.payment?.status}
                </span>
                {trackOrder.payment?.receipt_ref && (
                  <span className="block font-mono text-[11px] text-neutral-500">
                    Ref: {trackOrder.payment.receipt_ref}
                  </span>
                )}
                <span className="block text-neutral-500 mt-0.5">
                  Return window: {trackOrder.policy_snapshot?.return_days ?? 7} days from delivery
                  {trackOrder.return_deadline && ` (by ${formatDate(trackOrder.return_deadline)})`}
                </span>
              </div>
            </div>

            {/* Timeline events */}
            <div className="mt-5">
              <p className="text-xs font-bold uppercase tracking-wider text-neutral-400 mb-2">
                Status history
              </p>
              <ul className="space-y-1.5 text-xs">
                {trackOrder.events.map((ev) => (
                  <li key={ev.status} className="flex items-center justify-between gap-2 font-mono">
                    <span className="font-semibold text-neutral-800">{ev.status}</span>
                    <span className="text-neutral-400">
                      {formatDateTime(ev.event_at)}
                      {ev.event_ref ? ` · ${ev.event_ref}` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Return / Refund details if any */}
            {trackOrder.returns.length > 0 && (
              <div className="mt-5 rounded-xl border border-indigo-100 bg-indigo-50/50 p-3.5 text-xs space-y-1.5">
                <p className="font-bold text-indigo-950">Whole-Order Return History</p>
                {trackOrder.returns.map((rr) => (
                  <div key={rr.return_id} className="border-t border-indigo-100 pt-1.5 first:border-0 first:pt-0">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-bold">#RET-{rr.return_id}</span>
                      <StatusBadge label={rr.status} />
                    </div>
                    <p className="text-neutral-700 mt-1">{rr.reason}</p>
                    {rr.decision_note && (
                      <p className="text-neutral-500 mt-0.5">
                        Admin note: <span className="font-medium text-neutral-800">{rr.decision_note}</span>
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}

            {trackOrder.refund && (
              <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5 text-xs flex items-center justify-between">
                <div>
                  <p className="font-bold text-emerald-950">
                    Full-Order Refund ({trackOrder.refund.return_id ? 'Return' : 'Paid Cancellation'})
                  </p>
                  <p className="font-mono text-emerald-800 mt-0.5">
                    {formatVnd(trackOrder.refund.amount_due)}
                    {trackOrder.refund.payout_ref ? ` · Ref: ${trackOrder.refund.payout_ref}` : ''}
                  </p>
                </div>
                <StatusBadge label={trackOrder.refund.status} />
              </div>
            )}

            {/* Action footer */}
            <div className="mt-6 flex flex-wrap items-center justify-end gap-2.5 border-t border-neutral-100 pt-4">
              {trackOrder.status === 'Awaiting payment' && trackOrder.payment?.method === 'Transfer' && (
                <Link
                  to={`/orders/${trackOrder.order_no}/transfer`}
                  className="rounded-xl bg-[#0066FF] px-4 py-2 text-xs font-semibold text-white"
                >
                  Open VietQR Payment
                </Link>
              )}
              {trackOrder.can_cancel && (
                <button
                  onClick={() => {
                    setCancelOrder(trackOrder);
                    setCancelReason('');
                  }}
                  className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                >
                  Cancel order
                </button>
              )}
              {trackOrder.can_request_return && (
                <button
                  onClick={() => {
                    setReturnOrder(trackOrder);
                    setReturnReason('');
                    setEvidenceNote('');
                    setEvidenceFiles([]);
                  }}
                  className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-xs font-semibold text-[#0066FF] hover:bg-blue-100"
                >
                  Request whole-order return
                </button>
              )}
              <button
                onClick={() => setTrackOrder(null)}
                className="rounded-xl bg-neutral-950 px-4 py-2 text-xs font-semibold text-white"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4.4.1.18 CANCEL ORDER MODAL (C6) */}
      {cancelOrder && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/45 backdrop-blur-[2px] p-4"
          onClick={() => setCancelOrder(null)}
          role="dialog"
          aria-modal="true"
          aria-label={`Cancel order ${cancelOrder.order_no}`}
        >
          <form
            onSubmit={submitCancel}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-[460px] rounded-3xl border border-neutral-200 bg-white p-7 shadow-2xl"
          >
            <button
              type="button"
              onClick={() => setCancelOrder(null)}
              className="absolute right-4 top-4 rounded-full p-1.5 text-neutral-400 hover:bg-neutral-100"
            >
              <X className="h-4.5 w-4.5" />
            </button>
            <p className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-rose-600">
              C6 · CANCEL BEFORE DISPATCH
            </p>
            <h2 className="mt-1 text-xl font-bold text-neutral-950">
              Cancel order #{cancelOrder.order_no}?
            </h2>
            <p className="mt-1 text-xs text-neutral-500">
              Please review the cancellation impact below. This action cannot be undone once confirmed.
            </p>

            <div className="mt-4 rounded-xl border border-neutral-200 bg-neutral-50 p-3.5 text-xs">
              <div className="flex items-center justify-between font-mono font-bold text-neutral-950">
                <span>#{cancelOrder.order_no}</span>
                <span>{formatVnd(cancelOrder.total)}</span>
              </div>
              <p className="mt-1 text-neutral-600">
                {cancelOrder.items.map((i) => `${i.description} × ${i.qty}`).join(', ')}
              </p>
              <p className="mt-1 text-neutral-500">
                Payment: {cancelOrder.payment?.method} ({cancelOrder.payment?.status})
              </p>
            </div>

            <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950 space-y-1">
              <p className="font-bold flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                Automatic Stock &amp; Refund Rules
              </p>
              <p>
                • Reserved stock (
                {cancelOrder.items.map((i) => `${i.qty}× ${i.sku}`).join(', ')}) will be released once immediately.
              </p>
              {cancelOrder.payment?.status === 'Paid' ? (
                <p>
                  • Because this order is <strong>Paid</strong>, a full refund of{' '}
                  <strong className="font-mono">{formatVnd(cancelOrder.payment.received)}</strong>{' '}
                  will be queued automatically for Administrator payout (A4).
                </p>
              ) : (
                <p>• No payment has been collected yet, so no refund payout is required.</p>
              )}
            </div>

            <div className="mt-4">
              <label className="block text-xs font-medium text-neutral-700 mb-1">
                Cancellation reason (optional)
              </label>
              <input
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="e.g. Switching order to ManyFans P1 Pedestal"
                className="w-full rounded-xl border border-neutral-200 px-3 py-2 text-xs focus:border-[#0066FF] focus:outline-none"
              />
            </div>

            <div className="mt-5 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setCancelOrder(null)}
                className="rounded-xl border border-neutral-200 px-4 py-2.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50"
              >
                Keep order
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {busy ? 'Cancelling...' : 'Confirm cancellation'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 4.4.1.19 WHOLE-ORDER RETURN REQUEST MODAL (C7) */}
      {returnOrder && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/45 backdrop-blur-[2px] p-4"
          onClick={() => setReturnOrder(null)}
          role="dialog"
          aria-modal="true"
          aria-label={`Return request for ${returnOrder.order_no}`}
        >
          <form
            onSubmit={submitReturn}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-[560px] rounded-3xl border border-neutral-200 bg-white p-7 shadow-2xl"
          >
            <button
              type="button"
              onClick={() => setReturnOrder(null)}
              className="absolute right-4 top-4 rounded-full p-1.5 text-neutral-400 hover:bg-neutral-100"
            >
              <X className="h-4.5 w-4.5" />
            </button>

            <div className="flex flex-wrap items-center justify-between gap-2 pr-8">
              <h2 className="text-xl font-bold text-neutral-950">Whole-Order Return Request</h2>
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 font-mono text-[10px] font-bold text-amber-700 ring-1 ring-amber-200">
                <Lock className="h-3 w-3" /> ALL ITEMS LOCKED
              </span>
            </div>

            {/* Locked item set */}
            <div className="mt-4 rounded-2xl border border-neutral-200 bg-neutral-50 p-4 space-y-1.5 text-[13px]">
              {returnOrder.items.map((i) => (
                <div key={i.sku} className="flex items-center justify-between gap-2 text-neutral-800">
                  <span className="font-medium">
                    {i.description} — Qty: {i.qty} (Whole-order locked)
                  </span>
                  <span className="font-mono text-xs text-neutral-500">{formatVnd(i.line_total)}</span>
                </div>
              ))}
            </div>

            <div className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">
                  Reason for returning the entire order *
                </label>
                <textarea
                  required
                  minLength={8}
                  rows={3}
                  value={returnReason}
                  onChange={(e) => setReturnReason(e.target.value)}
                  placeholder="Describe the issue (e.g. Abnormal motor noise detected at speed 1)..."
                  className="w-full rounded-xl border border-neutral-200 px-3.5 py-2.5 text-sm focus:border-[#0066FF] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">
                  Supporting evidence (photos / video / PDF — up to 5 files, 10 MB each)
                </label>
                <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-neutral-300 bg-neutral-50 px-4 py-3 text-xs font-medium text-neutral-600 hover:border-[#0066FF] hover:text-[#0066FF] transition">
                  <Upload className="h-4 w-4" />
                  <span>
                    {evidenceFiles.length > 0
                      ? `${evidenceFiles.length} file(s) attached`
                      : 'Choose image, video, or PDF files'}
                  </span>
                  <input
                    type="file"
                    multiple
                    accept="image/*,video/*,application/pdf"
                    onChange={(e) => setEvidenceFiles(Array.from(e.target.files || []).slice(0, 5))}
                    className="hidden"
                  />
                </label>
                {evidenceFiles.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {evidenceFiles.map((f) => (
                      <span
                        key={f.name}
                        className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-mono text-[#0066FF]"
                      >
                        <FileText className="h-3 w-3" /> {f.name}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">
                  Optional evidence reference note
                </label>
                <input
                  value={evidenceNote}
                  onChange={(e) => setEvidenceNote(e.target.value)}
                  placeholder="e.g. video_14db_clip.mp4 or seal photo note"
                  className="w-full rounded-xl border border-neutral-200 px-3 py-2 text-xs focus:border-[#0066FF] focus:outline-none"
                />
              </div>
            </div>

            <p className="mt-4 text-xs font-medium text-indigo-700">
              Purchase policy snapshot: return the full order by{' '}
              <strong>{formatDate(returnOrder.return_deadline)}</strong> (
              {returnOrder.policy_snapshot?.return_days ?? 7}-day window).
            </p>

            <button
              type="submit"
              disabled={busy}
              className="mt-4 w-full rounded-xl bg-neutral-950 py-3 text-sm font-semibold text-white hover:bg-neutral-800 disabled:opacity-50 transition"
            >
              {busy ? 'Submitting return request...' : 'Submit whole-order return'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
