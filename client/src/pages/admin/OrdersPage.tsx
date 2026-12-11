import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Check, Lock, Search, Truck, PackageCheck } from 'lucide-react';
import { apiFetch, ApiError } from '../../lib/api';
import { SalesOrder } from '../../types';
import { formatDateTime, formatVnd } from '../../lib/format';
import { useStore } from '../../context/StoreContext';
import { StatusBadge } from '../../components/StatusBadge';

const FILTER_PILLS = [
  'All',
  'Awaiting payment',
  'Ready for dispatch',
  'Dispatched',
  'COD Pending',
  'Delivered',
  'Cancelled',
];

/**
 * 4.4.1.25 Order Management + 4.4.1.26 COD Collection After Delivery (UC-A3)
 * Master-detail layout matching Figma screenshots (3_423.png & 120_121.png)
 */
export function OrdersPage() {
  const { pushToast } = useStore();
  const [params] = useSearchParams();
  const initialFocus = params.get('order') || '';

  const [orders, setOrders] = useState<SalesOrder[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [statusFilter, setStatusFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [selectedNo, setSelectedNo] = useState<string>(initialFocus);
  const [loading, setLoading] = useState(true);

  const [stageRef, setStageRef] = useState('');
  const [codAmount, setCodAmount] = useState('');
  const [codRef, setCodRef] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (statusFilter !== 'All') qs.set('status', statusFilter);
      if (search.trim()) qs.set('q', search.trim());
      const res = await apiFetch<{ orders: SalesOrder[]; counts: Record<string, number> }>(
        `/admin/orders?${qs.toString()}`
      );
      setOrders(res.orders);
      setCounts(res.counts);
      if (res.orders.length > 0) {
        setSelectedNo((cur) =>
          cur && res.orders.some((o) => o.order_no === cur) ? cur : res.orders[0].order_no
        );
      }
    } catch (err) {
      pushToast(err instanceof ApiError ? err.message : 'Unable to load orders.', 'error');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search, pushToast]);

  useEffect(() => {
    const t = setTimeout(load, search ? 180 : 0);
    return () => clearTimeout(t);
  }, [load, search]);

  const selected = orders.find((o) => o.order_no === selectedNo) || orders[0] || null;

  useEffect(() => {
    if (selected) {
      setStageRef('');
      setCodAmount(String(selected.payment?.amount_due ?? selected.total));
      setCodRef(`COD-GHTK-${selected.order_no.slice(-4)}`);
    }
  }, [selected?.order_no, selected?.status, selected?.payment?.status]);

  const handleDispatch = async () => {
    if (!selected) return;
    setBusy(true);
    try {
      const res = await apiFetch<{ order: SalesOrder; message: string }>(
        `/admin/orders/${encodeURIComponent(selected.order_no)}/dispatch`,
        { method: 'POST', body: JSON.stringify({ event_ref: stageRef.trim() || undefined }) }
      );
      pushToast(res.message, 'success');
      await load();
    } catch (err) {
      pushToast(err instanceof ApiError ? err.message : 'Dispatch failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDeliver = async () => {
    if (!selected) return;
    setBusy(true);
    try {
      const res = await apiFetch<{ order: SalesOrder; message: string }>(
        `/admin/orders/${encodeURIComponent(selected.order_no)}/deliver`,
        { method: 'POST', body: JSON.stringify({ event_ref: stageRef.trim() || undefined }) }
      );
      pushToast(res.message, 'success');
      await load();
    } catch (err) {
      pushToast(err instanceof ApiError ? err.message : 'Confirm delivery failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCod = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setBusy(true);
    try {
      const res = await apiFetch<{ order: SalesOrder; message: string }>(
        `/admin/orders/${encodeURIComponent(selected.order_no)}/cod`,
        {
          method: 'POST',
          body: JSON.stringify({ amount: Number(codAmount), receipt_ref: codRef.trim() }),
        }
      );
      pushToast(res.message, 'success');
      await load();
    } catch (err) {
      pushToast(err instanceof ApiError ? err.message : 'COD collection failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const isCodPending = (o: SalesOrder) =>
    o.status === 'Delivered' && o.payment?.method === 'COD' && o.payment?.status === 'Pending';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#0066FF]">
            A3 · ORDER OPERATIONS
          </p>
          <h1 className="mt-1 text-2xl sm:text-[28px] font-extrabold tracking-tight text-neutral-950">
            Orders &amp; COD Collection
          </h1>
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-neutral-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search order no, recipient..."
            className="w-full rounded-xl border border-neutral-200 bg-white pl-9 pr-3 py-2 text-xs focus:border-[#0066FF] focus:outline-none"
          />
        </div>
      </div>

      {/* Filter pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {FILTER_PILLS.map((st) => {
          const active = statusFilter === st;
          const cnt = counts[st] ?? 0;
          return (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-semibold transition tabular-nums ${
                active
                  ? 'bg-neutral-950 text-white'
                  : st === 'COD Pending'
                  ? 'bg-amber-50 text-amber-700 hover:bg-amber-100'
                  : 'border border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50'
              }`}
            >
              {st} ({cnt})
            </button>
          );
        })}
      </div>

      {/* Master-detail split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-7 overflow-x-auto rounded-2xl border border-neutral-200 bg-white shadow-2xs">
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="border-b border-neutral-100 bg-neutral-50/70 text-[11.5px] font-semibold text-neutral-500">
                <th className="px-4 py-3">Order ID</th>
                <th className="px-3 py-3">Customer</th>
                <th className="px-3 py-3">Payment</th>
                <th className="px-3 py-3 text-right">Total</th>
                <th className="px-4 py-3 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {loading ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-neutral-400">
                    Loading orders...
                  </td>
                </tr>
              ) : orders.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-neutral-400">
                    No orders match this filter.
                  </td>
                </tr>
              ) : (
                orders.map((o) => {
                  const isSel = selected?.order_no === o.order_no;
                  return (
                    <tr
                      key={o.order_no}
                      onClick={() => setSelectedNo(o.order_no)}
                      className={`cursor-pointer transition ${
                        isSel ? 'bg-blue-50/70' : 'hover:bg-neutral-50'
                      }`}
                    >
                      <td className="px-4 py-3.5 font-mono text-xs font-bold text-[#0066FF] whitespace-nowrap">
                        {o.order_no}
                      </td>
                      <td className="px-3 py-3.5 font-semibold text-neutral-900 whitespace-nowrap">
                        {o.recipient}
                      </td>
                      <td className="px-3 py-3.5 text-xs text-neutral-500 whitespace-nowrap">
                        {o.payment?.method === 'Transfer' ? 'Bank transfer' : 'COD'}
                        <span className="ml-1 text-[10.5px]">
                          ({o.payment?.status})
                        </span>
                      </td>
                      <td className="px-3 py-3.5 text-right font-mono text-xs font-bold tabular-nums whitespace-nowrap">
                        {formatVnd(o.total)}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <StatusBadge label={isCodPending(o) ? 'COD Pending' : o.status} />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Right Detail Panel (4.4.1.25 + 4.4.1.26) */}
        <div className="xl:col-span-5 rounded-2xl border border-neutral-200 bg-white p-6 shadow-2xs sticky top-6">
          {!selected ? (
            <p className="py-10 text-center text-xs text-neutral-400">
              Select an order to update fulfillment or record COD collection.
            </p>
          ) : (
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="font-mono text-lg font-extrabold text-neutral-950">
                    {selected.order_no}
                  </h2>
                  <p className="text-xs text-neutral-500 mt-0.5">
                    {selected.recipient} · {selected.phone}
                  </p>
                  <p className="text-[11.5px] text-neutral-400 mt-0.5">{selected.address}</p>
                </div>
                <span className="rounded-full bg-blue-50 px-2.5 py-1 font-mono text-[10.5px] font-bold text-[#0066FF] shrink-0">
                  {selected.payment?.method} · {selected.status}
                </span>
              </div>

              {/* 4-step milestone visual matching Figma */}
              {(() => {
                const isCancelled = selected.status === 'Cancelled';
                const steps = [
                  {
                    label: selected.payment?.method === 'Transfer' ? 'Confirmed' : 'Ready',
                    done: ['Ready for dispatch', 'Dispatched', 'Delivered'].includes(selected.status),
                  },
                  {
                    label: 'Dispatched',
                    done: ['Dispatched', 'Delivered'].includes(selected.status),
                  },
                  {
                    label: 'Delivered',
                    done: selected.status === 'Delivered',
                  },
                  {
                    label: selected.payment?.method === 'COD' ? 'COD Paid' : 'Paid',
                    done: selected.payment?.status === 'Paid',
                  },
                ];
                return (
                  <div className="grid grid-cols-4 gap-2 rounded-2xl bg-neutral-50 border border-neutral-100 p-3 text-center">
                    {steps.map((s, i) => (
                      <div key={s.label} className="flex flex-col items-center gap-1">
                        <span
                          className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold ${
                            isCancelled
                              ? 'bg-neutral-200 text-neutral-500'
                              : s.done
                              ? 'bg-emerald-500 text-white'
                              : 'bg-neutral-200 text-neutral-600'
                          }`}
                        >
                          {s.done && !isCancelled ? <Check className="h-3.5 w-3.5" /> : i + 1}
                        </span>
                        <span className="text-[10.5px] font-medium text-neutral-600">{s.label}</span>
                      </div>
                    ))}
                  </div>
                );
              })()}

              {/* Order lines */}
              <div className="rounded-xl border border-neutral-100 bg-neutral-50/50 p-3 text-xs space-y-1.5">
                {selected.items.map((i) => (
                  <div key={i.sku} className="flex justify-between gap-2">
                    <span className="text-neutral-700">
                      <span className="font-mono font-semibold text-neutral-900">{i.sku}</span> × {i.qty}
                    </span>
                    <span className="font-mono font-semibold tabular-nums">{formatVnd(i.line_total)}</span>
                  </div>
                ))}
                <div className="border-t border-neutral-200/70 pt-1.5 flex justify-between font-bold text-neutral-950">
                  <span>Total (incl. {formatVnd(selected.shipping_fee)} ship)</span>
                  <span className="font-mono">{formatVnd(selected.total)}</span>
                </div>
              </div>

              {/* Fulfillment buttons */}
              {selected.status !== 'Cancelled' && (
                <div className="space-y-2.5">
                  <p className="text-xs font-bold text-neutral-900">Update Fulfillment Status</p>
                  {(selected.status === 'Ready for dispatch' || selected.status === 'Dispatched') && (
                    <input
                      value={stageRef}
                      onChange={(e) => setStageRef(e.target.value)}
                      placeholder={
                        selected.status === 'Ready for dispatch'
                          ? 'Carrier handover ref (optional, e.g. GHTK-88901)'
                          : 'Proof of delivery ref (optional, e.g. POD-88901)'
                      }
                      className="w-full rounded-xl border border-neutral-200 px-3 py-2 font-mono text-xs focus:border-[#0066FF] focus:outline-none"
                    />
                  )}
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      disabled={busy || selected.status !== 'Ready for dispatch'}
                      onClick={handleDispatch}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-semibold transition ${
                        selected.status === 'Ready for dispatch'
                          ? 'bg-neutral-950 text-white hover:bg-neutral-800'
                          : ['Dispatched', 'Delivered'].includes(selected.status)
                          ? 'border border-neutral-200 bg-neutral-100 text-neutral-500'
                          : 'border border-neutral-200 bg-neutral-50 text-neutral-400'
                      }`}
                    >
                      <Truck className="h-3.5 w-3.5" />
                      {['Dispatched', 'Delivered'].includes(selected.status)
                        ? '✓ Dispatched'
                        : 'Record Dispatch'}
                    </button>
                    <button
                      disabled={busy || selected.status !== 'Dispatched'}
                      onClick={handleDeliver}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-semibold transition ${
                        selected.status === 'Dispatched'
                          ? 'bg-neutral-950 text-white hover:bg-neutral-800'
                          : selected.status === 'Delivered'
                          ? 'border border-neutral-200 bg-neutral-100 text-neutral-500'
                          : 'border border-neutral-200 bg-neutral-50 text-neutral-400'
                      }`}
                    >
                      <PackageCheck className="h-3.5 w-3.5" />
                      {selected.status === 'Delivered' ? '✓ Delivered' : 'Confirm Delivery'}
                    </button>
                  </div>
                  {selected.status === 'Awaiting payment' && (
                    <p className="text-[11.5px] text-amber-700 bg-amber-50 rounded-xl px-3 py-2 border border-amber-100">
                      Waiting for verified bank transfer webhook before dispatch can be recorded.
                    </p>
                  )}
                </div>
              )}

              {/* 4.4.1.26 COD Collection Section */}
              {selected.payment?.method === 'COD' && selected.status !== 'Cancelled' && (
                <div className="border-t border-neutral-100 pt-4">
                  {selected.payment.status === 'Paid' ? (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-900">
                      <p className="font-bold">COD Collection Verified ✓</p>
                      <p className="font-mono mt-1">
                        {formatVnd(selected.payment.received)} · Ref: {selected.payment.receipt_ref}
                      </p>
                      <p className="text-[11px] text-emerald-700 mt-0.5">
                        Recorded {formatDateTime(selected.payment.received_at)}
                      </p>
                    </div>
                  ) : selected.status !== 'Delivered' ? (
                    <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3.5 text-xs text-neutral-600 flex items-start gap-2">
                      <Lock className="h-4 w-4 shrink-0 text-neutral-400 mt-0.5" />
                      <div>
                        <p className="font-bold text-neutral-900">COD collection locked</p>
                        <p className="mt-0.5 text-neutral-500">
                          Confirm delivery before recording the collected amount and carrier receipt.
                        </p>
                      </div>
                    </div>
                  ) : (
                    <form onSubmit={handleCod} className="space-y-3 text-xs">
                      <p className="font-bold text-neutral-950">Record COD Payment Collection</p>
                      <div>
                        <label className="block text-neutral-600 mb-1">
                          Collected Amount (must match exact total: {formatVnd(selected.payment.amount_due)})
                        </label>
                        <div className="relative">
                          <input
                            type="number"
                            required
                            value={codAmount}
                            onChange={(e) => setCodAmount(e.target.value)}
                            className="w-full rounded-xl border border-blue-200 px-3 py-2 pr-12 font-mono text-sm font-bold focus:border-[#0066FF] focus:outline-none"
                          />
                          <span className="absolute right-3 top-1/2 -translate-y-1/2 font-mono text-[11px] text-neutral-400">
                            VND
                          </span>
                        </div>
                      </div>
                      <div>
                        <label className="block text-neutral-600 mb-1">
                          COD Receipt / Carrier Reference *
                        </label>
                        <input
                          required
                          minLength={3}
                          value={codRef}
                          onChange={(e) => setCodRef(e.target.value)}
                          placeholder="COD-GHTK-88412"
                          className="w-full rounded-xl border border-neutral-200 px-3 py-2 font-mono text-sm focus:border-[#0066FF] focus:outline-none"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={busy}
                        className="w-full rounded-xl bg-[#0066FF] py-2.5 text-xs font-semibold text-white hover:bg-[#0052CC] disabled:opacity-50 transition"
                      >
                        {busy ? 'Recording...' : 'Confirm COD Collected'}
                      </button>
                    </form>
                  )}
                </div>
              )}

              {/* Bank transfer payment info */}
              {selected.payment?.method === 'Transfer' && selected.payment.status === 'Paid' && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-900">
                  <span className="font-bold">Bank transfer Paid</span> ·{' '}
                  <span className="font-mono">{selected.payment.receipt_ref}</span>
                </div>
              )}

              {/* Event log */}
              <div className="border-t border-neutral-100 pt-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-400 mb-1.5">
                  Event history
                </p>
                <div className="space-y-1 font-mono text-[11px] text-neutral-500">
                  {selected.events.map((ev) => (
                    <div key={ev.status} className="flex justify-between gap-2">
                      <span className="text-neutral-800 font-semibold">{ev.status}</span>
                      <span>{formatDateTime(ev.event_at)}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
