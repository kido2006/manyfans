import React, { useCallback, useEffect, useState } from 'react';
import { Info, Plus, Trash2 } from 'lucide-react';
import { apiFetch, ApiError } from '../../lib/api';
import { ShippingArea, StorePolicy } from '../../types';
import { formatDateTime, formatVnd } from '../../lib/format';
import { useStore } from '../../context/StoreContext';

/**
 * 4.4.1.29 Store Policies (UC-A6) — matches Figma screenshot (3_917.png)
 * Saves a NEW dated store_policy version so existing orders preserve their original snapshot!
 */
export function PoliciesPage() {
  const { pushToast, refreshPolicy } = useStore();
  const [active, setActive] = useState<StorePolicy | null>(null);
  const [history, setHistory] = useState<StorePolicy[]>([]);
  const [defaultFee, setDefaultFee] = useState(35000);
  const [returnDays, setReturnDays] = useState(7);
  const [allowCod, setAllowCod] = useState(true);
  const [allowTransfer, setAllowTransfer] = useState(true);
  const [areas, setAreas] = useState<ShippingArea[]>([]);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<{ active: StorePolicy; history: StorePolicy[] }>('/admin/policies');
      setActive(res.active);
      setHistory(res.history);
      if (res.active) {
        setDefaultFee(res.active.shipping_rules?.defaultFee ?? 35000);
        setReturnDays(res.active.return_days);
        setAllowCod(res.active.allow_cod);
        setAllowTransfer(res.active.allow_transfer);
        setAreas(res.active.shipping_rules?.areas || []);
      }
    } catch (err) {
      pushToast(err instanceof ApiError ? err.message : 'Unable to load store policies.', 'error');
    }
  }, [pushToast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!allowCod && !allowTransfer) {
      pushToast('At least one payment method (COD or Bank transfer) must remain enabled.', 'error');
      return;
    }
    setSaving(true);
    try {
      const syncedAreas = areas.map((a, idx) => (idx === 0 ? { ...a, fee: Number(defaultFee) } : a));
      const res = await apiFetch<{ message: string }>('/admin/policies', {
        method: 'POST',
        body: JSON.stringify({
          default_fee: Math.max(0, Math.round(Number(defaultFee))),
          return_days: Math.max(0, Math.round(Number(returnDays))),
          allow_cod: allowCod,
          allow_transfer: allowTransfer,
          areas: syncedAreas,
        }),
      });
      pushToast(res.message, 'success');
      await load();
      await refreshPolicy();
    } catch (err) {
      pushToast(err instanceof ApiError ? err.message : 'Unable to publish policy.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#0066FF]">
            A6 · STORE POLICIES
          </p>
          <h1 className="mt-1 text-2xl sm:text-[28px] font-extrabold tracking-tight text-neutral-950">
            Store Policies
          </h1>
        </div>
        {active && (
          <span className="font-mono text-xs text-neutral-500">
            Active version: <strong className="text-neutral-950">#{active.policy_id}</strong> (since{' '}
            {formatDateTime(active.effective_at)})
          </span>
        )}
      </div>

      <form
        onSubmit={handleSave}
        className="rounded-2xl border border-neutral-200 bg-white p-6 sm:p-7 shadow-2xs space-y-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 rounded-xl border border-blue-100 bg-blue-50/70 px-3.5 py-2 text-xs text-[#0066FF] flex-1 min-w-[260px]">
            <Info className="h-4 w-4 shrink-0" />
            <span>
              <strong>INFO:</strong> Revised policies publish a new dated version and apply to future orders only; existing orders retain their original snapshot.
            </span>
          </div>
          <button
            type="submit"
            disabled={saving || (!allowCod && !allowTransfer)}
            className="rounded-xl bg-neutral-950 px-5 py-2.5 text-[13px] font-semibold text-white hover:bg-neutral-800 disabled:bg-neutral-300 transition shrink-0"
          >
            {saving ? 'Publishing...' : 'Save policies'}
          </button>
        </div>

        {/* Core 3 fields matching Figma 3_917.png */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
              Standard delivery fee
            </label>
            <div className="relative">
              <input
                type="number"
                min={0}
                step={1000}
                required
                value={defaultFee}
                onChange={(e) => {
                  const val = Math.max(0, Number(e.target.value) || 0);
                  setDefaultFee(val);
                  setAreas((prev) => prev.map((a, i) => (i === 0 ? { ...a, fee: val } : a)));
                }}
                className="w-full rounded-xl border border-neutral-200 px-3.5 py-2.5 pr-24 font-mono text-sm font-bold focus:border-[#0066FF] focus:outline-none"
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-neutral-400 font-mono">
                VND / order
              </span>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
              Whole-order return window
            </label>
            <div className="relative">
              <input
                type="number"
                min={0}
                max={365}
                required
                value={returnDays}
                onChange={(e) => setReturnDays(Math.max(0, Number(e.target.value) || 0))}
                className="w-full rounded-xl border border-neutral-200 px-3.5 py-2.5 pr-28 font-mono text-sm font-bold focus:border-[#0066FF] focus:outline-none"
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-neutral-400">
                days from delivery
              </span>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
              Enabled payment methods
            </label>
            <div className="flex flex-wrap gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => setAllowCod((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                  allowCod
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : 'border-neutral-200 bg-neutral-50 text-neutral-400'
                }`}
              >
                <span className={`h-2 w-2 rounded-full ${allowCod ? 'bg-emerald-500' : 'bg-neutral-300'}`} />
                COD · {allowCod ? 'Enabled' : 'Disabled'}
              </button>
              <button
                type="button"
                onClick={() => setAllowTransfer((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                  allowTransfer
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : 'border-neutral-200 bg-neutral-50 text-neutral-400'
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${allowTransfer ? 'bg-emerald-500' : 'bg-neutral-300'}`}
                />
                Bank transfer · {allowTransfer ? 'Enabled' : 'Disabled'}
              </button>
            </div>
            {!allowCod && !allowTransfer && (
              <p className="mt-1 text-[11px] text-rose-600 font-medium">
                Enable at least one payment method.
              </p>
            )}
          </div>
        </div>

        {/* Delivery zones breakdown */}
        <div className="border-t border-neutral-100 pt-5">
          <div className="flex items-center justify-between mb-3">
            <p className="text-xs font-bold text-neutral-900">
              Delivery Area Shipping Rules{' '}
              <code className="ml-1 rounded bg-neutral-100 px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-neutral-500">
                shipping_rules
              </code>
            </p>
            <button
              type="button"
              onClick={() =>
                setAreas((p) => [
                  ...p,
                  { code: `zone_${p.length + 1}`, label: 'New delivery area', fee: 50000 },
                ])
              }
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#0066FF] hover:underline"
            >
              <Plus className="h-3.5 w-3.5" /> Add zone
            </button>
          </div>
          <div className="space-y-2">
            {areas.map((a, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <input
                  required
                  value={a.label}
                  onChange={(e) =>
                    setAreas((p) => p.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x)))
                  }
                  className="col-span-7 sm:col-span-8 rounded-xl border border-neutral-200 px-3 py-2 text-xs"
                />
                <input
                  type="number"
                  min={0}
                  step={1000}
                  required
                  value={a.fee}
                  onChange={(e) => {
                    const fee = Math.max(0, Number(e.target.value) || 0);
                    setAreas((p) => p.map((x, i) => (i === idx ? { ...x, fee } : x)));
                    if (idx === 0) setDefaultFee(fee);
                  }}
                  className="col-span-4 sm:col-span-3 rounded-xl border border-neutral-200 px-3 py-2 font-mono text-xs"
                />
                <div className="col-span-1 text-right">
                  {areas.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setAreas((p) => p.filter((_, i) => i !== idx))}
                      className="p-1.5 text-neutral-400 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </form>

      {/* Version History */}
      <div className="rounded-2xl border border-neutral-200 bg-white p-6 shadow-2xs">
        <h2 className="text-[15px] font-bold text-neutral-950 mb-4">Published Policy Versions</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-neutral-100 text-neutral-400">
                <th className="py-2 pr-4">Version</th>
                <th className="py-2 pr-4">Effective At</th>
                <th className="py-2 pr-4">Standard Fee</th>
                <th className="py-2 pr-4">Return Window</th>
                <th className="py-2">Payment Methods</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 font-mono">
              {history.map((h, i) => (
                <tr key={h.policy_id}>
                  <td className="py-2.5 pr-4 font-bold text-neutral-900">
                    #{h.policy_id}{' '}
                    {i === 0 && (
                      <span className="ml-1 rounded bg-emerald-50 px-1.5 py-0.5 font-sans text-[10px] font-semibold text-emerald-700">
                        Active
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 pr-4 text-neutral-500">{formatDateTime(h.effective_at)}</td>
                  <td className="py-2.5 pr-4">{formatVnd(h.shipping_rules?.defaultFee ?? 0)}</td>
                  <td className="py-2.5 pr-4">{h.return_days} days</td>
                  <td className="py-2.5 font-sans text-neutral-700">
                    {[h.allow_cod && 'COD', h.allow_transfer && 'Bank transfer'].filter(Boolean).join(', ')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
