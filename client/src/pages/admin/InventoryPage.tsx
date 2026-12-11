import React, { useCallback, useEffect, useState } from 'react';
import { Plus, SlidersHorizontal, X, AlertTriangle } from 'lucide-react';
import { apiFetch, ApiError } from '../../lib/api';
import { InventoryItem, StockMovement } from '../../types';
import { formatDateTime } from '../../lib/format';
import { useStore } from '../../context/StoreContext';
import { StatusBadge } from '../../components/StatusBadge';

/**
 * 4.4.1.22 Inventory & Stock + 4.4.1.23 Stock Receipt + 4.4.1.24 Stock Adjustment (UC-A2)
 */
export function InventoryPage() {
  const { pushToast } = useStore();
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [summary, setSummary] = useState({
    total_skus: 0,
    total_on_hand: 0,
    total_reserved: 0,
    total_available: 0,
    low_stock_count: 0,
    threshold: 10,
  });
  const [loading, setLoading] = useState(true);

  // Stock Receipt Modal (4.4.1.23)
  const [recOpen, setRecOpen] = useState(false);
  const [recSku, setRecSku] = useState('');
  const [recQty, setRecQty] = useState(10);
  const [recRef, setRecRef] = useState('');
  const [recNote, setRecNote] = useState('');

  // Stock Adjustment Modal (4.4.1.24)
  const [adjOpen, setAdjOpen] = useState(false);
  const [adjSku, setAdjSku] = useState('');
  const [adjDelta, setAdjDelta] = useState(-1);
  const [adjRef, setAdjRef] = useState('');
  const [adjReason, setAdjReason] = useState('');

  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{
        summary: typeof summary;
        items: InventoryItem[];
        movements: StockMovement[];
      }>('/admin/inventory?threshold=10');
      setSummary(res.summary);
      setItems(res.items);
      setMovements(res.movements);
    } catch (err) {
      pushToast(err instanceof ApiError ? err.message : 'Unable to load inventory.', 'error');
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    load();
  }, [load]);

  const openReceipt = (sku?: string) => {
    setRecSku(sku || items[0]?.sku || '');
    setRecQty(20);
    setRecRef(`REC-2026-${String(Date.now()).slice(-4)}`);
    setRecNote('');
    setRecOpen(true);
  };

  const openAdjustment = (sku?: string) => {
    setAdjSku(sku || items[0]?.sku || '');
    setAdjDelta(-1);
    setAdjRef(`ADJ-2026-${String(Date.now()).slice(-4)}`);
    setAdjReason('');
    setAdjOpen(true);
  };

  const recTarget = items.find((i) => i.sku === recSku);
  const adjTarget = items.find((i) => i.sku === adjSku);
  const adjNewOnHand = adjTarget ? adjTarget.on_hand + Number(adjDelta || 0) : 0;
  const adjViolatesReserved = adjTarget ? adjNewOnHand < adjTarget.reserved : false;

  const submitReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await apiFetch<{ message: string }>('/admin/inventory/receipt', {
        method: 'POST',
        body: JSON.stringify({
          sku: recSku,
          quantity: Number(recQty),
          event_ref: recRef,
          reason: recNote,
        }),
      });
      pushToast(res.message, 'success');
      setRecOpen(false);
      await load();
    } catch (err) {
      pushToast(err instanceof ApiError ? err.message : 'Failed to post receipt.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const submitAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await apiFetch<{ message: string }>('/admin/inventory/adjustment', {
        method: 'POST',
        body: JSON.stringify({
          sku: adjSku,
          delta: Number(adjDelta),
          event_ref: adjRef,
          reason: adjReason,
        }),
      });
      pushToast(res.message, 'success');
      setAdjOpen(false);
      await load();
    } catch (err) {
      pushToast(err instanceof ApiError ? err.message : 'Failed to post adjustment.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header matching Figma 3_231.png */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#0066FF]">
            A2 · INVENTORY MANAGEMENT
          </p>
          <h1 className="mt-1 text-2xl sm:text-[28px] font-extrabold tracking-tight text-neutral-950">
            Inventory &amp; Stock
          </h1>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            onClick={() => openAdjustment()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-4 py-2.5 text-[13px] font-semibold text-neutral-800 hover:bg-neutral-50 transition"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Stock Adjustment
          </button>
          <button
            onClick={() => openReceipt()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-neutral-950 px-4 py-2.5 text-[13px] font-semibold text-white hover:bg-neutral-800 transition"
          >
            <Plus className="h-4 w-4" />
            Stock Receipt
          </button>
        </div>
      </div>

      {/* 3 KPI cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-2xs">
          <p className="text-xs font-medium text-neutral-500">Total On-hand</p>
          <p className="mt-2 font-mono text-3xl font-extrabold text-neutral-950 tabular-nums">
            {summary.total_on_hand}
          </p>
          <p className="mt-1 text-[11.5px] text-neutral-400">
            Across {summary.total_skus} tracked SKUs
          </p>
        </div>
        <div className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-2xs">
          <p className="text-xs font-medium text-neutral-500">Reserved for Orders</p>
          <p className="mt-2 font-mono text-3xl font-extrabold text-[#0066FF] tabular-nums">
            {summary.total_reserved}
          </p>
          <p className="mt-1 text-[11.5px] text-neutral-400">Locked automatically at checkout (S2)</p>
        </div>
        <div className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-2xs">
          <p className="text-xs font-medium text-neutral-500">
            Low Stock Alert (≤ {summary.threshold})
          </p>
          <p className="mt-2 font-mono text-3xl font-extrabold text-amber-600 tabular-nums">
            {summary.low_stock_count} SKUs
          </p>
          <p className="mt-1 text-[11.5px] text-neutral-400">Stock receipt recommended soon</p>
        </div>
      </div>

      {/* Stock table */}
      <div className="overflow-x-auto rounded-2xl border border-neutral-200 bg-white shadow-2xs">
        <table className="w-full text-left text-[13px]">
          <thead>
            <tr className="border-b border-neutral-100 bg-neutral-50/70 text-[11.5px] font-semibold text-neutral-500">
              <th className="px-5 py-3.5">SKU</th>
              <th className="px-4 py-3.5">Product Name &amp; Finish</th>
              <th className="px-4 py-3.5 text-right">On-hand</th>
              <th className="px-4 py-3.5 text-right">Reserved</th>
              <th className="px-4 py-3.5 text-right">Available</th>
              <th className="px-4 py-3.5">Status</th>
              <th className="px-5 py-3.5 text-right">Quick actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {loading ? (
              <tr>
                <td colSpan={7} className="px-5 py-12 text-center text-neutral-400">
                  Loading stock balances...
                </td>
              </tr>
            ) : (
              items.map((it) => (
                <tr
                  key={it.sku}
                  className={it.low_stock ? 'bg-amber-50/35 hover:bg-amber-50/60' : 'hover:bg-neutral-50/70'}
                >
                  <td className="px-5 py-3 font-mono text-[12.5px] font-bold text-[#0066FF] whitespace-nowrap">
                    {it.sku}
                  </td>
                  <td className="px-4 py-3">
                    <span className="font-semibold text-neutral-950">{it.model_name}</span>
                    {it.finish && (
                      <span className="ml-1.5 text-xs text-neutral-400">· {it.finish}</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right font-mono font-bold tabular-nums text-neutral-950">
                    {it.on_hand}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-neutral-500">
                    {it.reserved}
                  </td>
                  <td
                    className={`px-4 py-3 text-right font-mono font-bold tabular-nums ${
                      !it.active
                        ? 'text-neutral-400'
                        : it.low_stock
                        ? 'text-amber-600'
                        : 'text-emerald-600'
                    }`}
                  >
                    {it.available}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge
                      label={!it.active ? 'Deactivated' : it.low_stock ? 'Low stock' : 'Healthy'}
                    />
                  </td>
                  <td className="px-5 py-3 text-right whitespace-nowrap">
                    <div className="inline-flex gap-1.5">
                      <button
                        onClick={() => openReceipt(it.sku)}
                        className="rounded-lg border border-neutral-200 bg-white px-2.5 py-1 text-xs font-semibold text-neutral-800 hover:bg-neutral-50"
                      >
                        + Receive
                      </button>
                      <button
                        onClick={() => openAdjustment(it.sku)}
                        className="rounded-lg border border-neutral-200 bg-white px-2.5 py-1 text-xs font-semibold text-neutral-600 hover:bg-neutral-50"
                      >
                        Adjust
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Stock Movement Log */}
      <div className="rounded-2xl border border-neutral-200 bg-white p-5 sm:p-6 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h2 className="text-[15px] font-bold text-neutral-950">Stock Movement Log</h2>
          <span className="font-mono text-[11px] text-neutral-400">
            Formula: Available = On-hand − Reserved
          </span>
        </div>
        <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
          {movements.slice(0, 25).map((mv) => (
            <div
              key={mv.movement_id}
              className="grid grid-cols-1 sm:grid-cols-[138px_100px_110px_64px_1fr] items-center gap-2 rounded-xl bg-neutral-50 px-3.5 py-2.5 text-xs"
            >
              <span className="font-mono text-[11px] text-neutral-400">
                {formatDateTime(mv.recorded_at)}
              </span>
              <div>
                <StatusBadge label={mv.kind} />
              </div>
              <span className="font-mono font-bold text-[#0066FF]">{mv.sku}</span>
              <span
                className={`font-mono font-bold tabular-nums ${
                  mv.delta > 0 ? 'text-emerald-600' : 'text-rose-600'
                }`}
              >
                {mv.delta > 0 ? `+${mv.delta}` : mv.delta}
              </span>
              <span className="text-neutral-600 truncate">
                <strong className="font-mono text-neutral-800">{mv.event_ref}</strong>
                {mv.reason ? ` · ${mv.reason}` : ''}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* 4.4.1.23 STOCK RECEIPT MODAL */}
      {recOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-[2px] p-4"
          onClick={() => setRecOpen(false)}
        >
          <form
            onSubmit={submitReceipt}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-[540px] rounded-3xl border border-neutral-200 bg-white p-7 shadow-2xl"
          >
            <button
              type="button"
              onClick={() => setRecOpen(false)}
              className="absolute right-4 top-4 rounded-full p-1.5 text-neutral-400 hover:bg-neutral-100"
            >
              <X className="h-4.5 w-4.5" />
            </button>
            <p className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-emerald-600">
              A2 · STOCK RECEIPT (+)
            </p>
            <h2 className="mt-1 text-xl font-bold text-neutral-950">Record Stock Receipt</h2>

            <div className="mt-5 space-y-4 text-xs">
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Target SKU Variant *</label>
                <select
                  value={recSku}
                  onChange={(e) => setRecSku(e.target.value)}
                  className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2.5 text-sm font-medium focus:border-[#0066FF] focus:outline-none"
                >
                  {items.map((i) => (
                    <option key={i.sku} value={i.sku}>
                      {i.sku} — {i.model_name} ({i.finish})
                    </option>
                  ))}
                </select>
              </div>

              {recTarget && (
                <div className="grid grid-cols-4 gap-2 rounded-2xl border border-neutral-200 bg-neutral-50 p-3.5 font-mono">
                  <div>
                    <span className="text-[10px] text-neutral-400 block">ON-HAND</span>
                    <span className="text-base font-bold text-neutral-950">{recTarget.on_hand}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-neutral-400 block">RESERVED</span>
                    <span className="text-base font-bold text-neutral-600">{recTarget.reserved}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-neutral-400 block">AVAILABLE</span>
                    <span className="text-base font-bold text-amber-600">{recTarget.available}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-emerald-600 block">AFTER RECEIPT</span>
                    <span className="text-base font-bold text-emerald-600">
                      {recTarget.on_hand + Math.max(0, Number(recQty || 0))} /{' '}
                      {recTarget.available + Math.max(0, Number(recQty || 0))} avail
                    </span>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">
                    Receipt Quantity (+) *
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={recQty}
                    onChange={(e) => setRecQty(Number(e.target.value))}
                    className="w-full rounded-xl border border-neutral-200 px-3 py-2 font-mono text-sm font-bold text-emerald-700"
                  />
                </div>
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">
                    Receipt Reference (Unique) *
                  </label>
                  <input
                    required
                    minLength={3}
                    value={recRef}
                    onChange={(e) => setRecRef(e.target.value)}
                    placeholder="REC-2026-090"
                    className="w-full rounded-xl border border-neutral-200 px-3 py-2 font-mono text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-neutral-700 mb-1">Batch / Receiving Notes</label>
                <input
                  value={recNote}
                  onChange={(e) => setRecNote(e.target.value)}
                  placeholder="Q4 production replenishment batch — Warehouse Bay B"
                  className="w-full rounded-xl border border-neutral-200 px-3 py-2 text-sm"
                />
              </div>

              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-[11.5px] text-emerald-900">
                <strong>Idempotency Rule (A2):</strong> Duplicate receipt references for the same SKU are rejected. Each validated receipt updates on-hand stock exactly once.
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setRecOpen(false)}
                className="rounded-xl border border-neutral-200 px-4 py-2.5 text-xs font-semibold text-neutral-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-neutral-950 px-5 py-2.5 text-xs font-semibold text-white hover:bg-neutral-800 disabled:opacity-50"
              >
                {busy ? 'Posting...' : `Confirm Stock Receipt (+${recQty || 0})`}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 4.4.1.24 STOCK ADJUSTMENT MODAL */}
      {adjOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-[2px] p-4"
          onClick={() => setAdjOpen(false)}
        >
          <form
            onSubmit={submitAdjustment}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-[540px] rounded-3xl border border-neutral-200 bg-white p-7 shadow-2xl"
          >
            <button
              type="button"
              onClick={() => setAdjOpen(false)}
              className="absolute right-4 top-4 rounded-full p-1.5 text-neutral-400 hover:bg-neutral-100"
            >
              <X className="h-4.5 w-4.5" />
            </button>
            <p className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-amber-600">
              A2 · STOCK ADJUSTMENT (±)
            </p>
            <h2 className="mt-1 text-xl font-bold text-neutral-950">Record Stock Adjustment</h2>

            <div className="mt-5 space-y-4 text-xs">
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Target SKU Variant *</label>
                <select
                  value={adjSku}
                  onChange={(e) => setAdjSku(e.target.value)}
                  className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2.5 text-sm font-medium focus:border-[#0066FF] focus:outline-none"
                >
                  {items.map((i) => (
                    <option key={i.sku} value={i.sku}>
                      {i.sku} — {i.model_name} ({i.finish})
                    </option>
                  ))}
                </select>
              </div>

              {adjTarget && (
                <div className="grid grid-cols-4 gap-2 rounded-2xl border border-neutral-200 bg-neutral-50 p-3.5 font-mono">
                  <div>
                    <span className="text-[10px] text-neutral-400 block">ON-HAND</span>
                    <span className="text-base font-bold text-neutral-950">{adjTarget.on_hand}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-neutral-400 block">RESERVED</span>
                    <span className="text-base font-bold text-[#0066FF]">{adjTarget.reserved}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-neutral-400 block">AVAILABLE</span>
                    <span className="text-base font-bold text-amber-600">{adjTarget.available}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-neutral-500 block">AFTER ADJUST</span>
                    <span
                      className={`text-base font-bold ${
                        adjViolatesReserved ? 'text-rose-600' : 'text-neutral-950'
                      }`}
                    >
                      {adjNewOnHand} / {adjNewOnHand - adjTarget.reserved} avail
                    </span>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">
                    Adjustment Delta (+ / −) *
                  </label>
                  <input
                    type="number"
                    required
                    value={adjDelta}
                    onChange={(e) => setAdjDelta(Number(e.target.value))}
                    className="w-full rounded-xl border border-neutral-200 px-3 py-2 font-mono text-sm font-bold"
                  />
                </div>
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Audit Reference *</label>
                  <input
                    required
                    minLength={3}
                    value={adjRef}
                    onChange={(e) => setAdjRef(e.target.value)}
                    placeholder="ADJ-2026-013"
                    className="w-full rounded-xl border border-neutral-200 px-3 py-2 font-mono text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-neutral-700 mb-1">
                  Reason for Adjustment *
                </label>
                <input
                  required
                  minLength={4}
                  value={adjReason}
                  onChange={(e) => setAdjReason(e.target.value)}
                  placeholder="Cycle count audit — 1 unit with damaged outer carton moved to QC"
                  className="w-full rounded-xl border border-neutral-200 px-3 py-2 text-sm"
                />
              </div>

              <div
                className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-[11.5px] ${
                  adjViolatesReserved
                    ? 'border-rose-300 bg-rose-50 text-rose-800'
                    : 'border-rose-100 bg-rose-50/60 text-rose-700'
                }`}
              >
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>
                  <strong>Reservation Guard (A2):</strong> On-hand stock cannot be reduced below Reserved stock
                  {adjTarget ? ` (minimum allowed On-hand: ${adjTarget.reserved} unit(s)).` : '.'}
                </span>
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setAdjOpen(false)}
                className="rounded-xl border border-neutral-200 px-4 py-2.5 text-xs font-semibold text-neutral-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy || adjDelta === 0 || adjViolatesReserved}
                className="rounded-xl bg-neutral-950 px-5 py-2.5 text-xs font-semibold text-white hover:bg-neutral-800 disabled:bg-neutral-300"
              >
                {busy ? 'Saving...' : `Save Stock Adjustment (${adjDelta > 0 ? `+${adjDelta}` : adjDelta})`}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
