import React, { useCallback, useEffect, useState } from 'react';
import { ExternalLink, FileText, CheckCircle2, AlertTriangle } from 'lucide-react';
import { apiFetch, ApiError, resolveAssetUrl } from '../../lib/api';
import { ReturnCase } from '../../types';
import { formatDate, formatDateTime, formatVnd } from '../../lib/format';
import { useStore } from '../../context/StoreContext';
import { StatusBadge } from '../../components/StatusBadge';

/**
 * 4.4.1.27 Returns & Refunds (UC-A4) — matches Figma screenshot (3_621.png)
 * 3-step processor:
 *   1. Approve / Reject whole-order return (decided_at + mandatory reason on reject)
 *   2. Inspect ALL purchased SKUs & restock saleable units ONCE (stays open if any units missing!)
 *   3. Record full-order refund payout proof keyed by order_no (handles both returns & paid cancellations)
 */
export function ReturnsPage() {
  const { pushToast } = useStore();
  const [cases, setCases] = useState<ReturnCase[]>([]);
  const [tab, setTab] = useState<'all' | 'whole_order_return' | 'paid_cancellation'>('all');
  const [selectedId, setSelectedId] = useState<string>('');
  const [loading, setLoading] = useState(true);

  const [decisionNote, setDecisionNote] = useState('');
  const [inspLines, setInspLines] = useState<Record<string, { received: number; saleable: number }>>({});
  const [payoutRef, setPayoutRef] = useState('');
  const [payoutAmount, setPayoutAmount] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ cases: ReturnCase[] }>('/admin/returns');
      setCases(res.cases);
      if (res.cases.length > 0) {
        setSelectedId((cur) => (cur && res.cases.some((c) => c.case_id === cur) ? cur : res.cases[0].case_id));
      }
    } catch (err) {
      pushToast(err instanceof ApiError ? err.message : 'Unable to load returns & refunds.', 'error');
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = cases.filter((c) => (tab === 'all' ? true : c.case_type === tab));
  const selected = filtered.find((c) => c.case_id === selectedId) || filtered[0] || null;

  useEffect(() => {
    if (!selected) return;
    setDecisionNote(selected.return_request?.decision_note || '');
    const map: Record<string, { received: number; saleable: number }> = {};
    for (const item of selected.order.items) {
      const prev = selected.return_request?.inspections?.find((i) => i.sku === item.sku);
      map[item.sku] = {
        received: prev ? prev.received_qty : item.qty,
        saleable: prev ? prev.saleable_qty : item.qty,
      };
    }
    setInspLines(map);
    setPayoutAmount(String(selected.refund?.amount_due ?? selected.amount_due));
    setPayoutRef(`REF-VCB-${selected.order_no.slice(-4)}${String(Date.now()).slice(-2)}`);
  }, [selected?.case_id, selected?.return_status, selected?.refund_status]);

  const handleDecision = async (decision: 'Approved' | 'Rejected') => {
    if (!selected?.return_id) return;
    setBusy(true);
    try {
      const res = await apiFetch<{ message: string }>(`/admin/returns/${selected.return_id}/decision`, {
        method: 'POST',
        body: JSON.stringify({ decision, decision_note: decisionNote }),
      });
      pushToast(res.message, 'success');
      await load();
    } catch (err) {
      pushToast(err instanceof ApiError ? err.message : 'Decision failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleInspect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected?.return_id) return;
    setBusy(true);
    try {
      const lines = selected.order.items.map((i) => ({
        sku: i.sku,
        received_qty: Number(inspLines[i.sku]?.received ?? 0),
        saleable_qty: Number(inspLines[i.sku]?.saleable ?? 0),
      }));
      const res = await apiFetch<{ completed: boolean; message: string }>(
        `/admin/returns/${selected.return_id}/inspect`,
        {
          method: 'POST',
          body: JSON.stringify({ lines }),
        }
      );
      pushToast(res.message, res.completed ? 'success' : 'info');
      await load();
    } catch (err) {
      pushToast(err instanceof ApiError ? err.message : 'Inspection save failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setBusy(true);
    try {
      const res = await apiFetch<{ message: string }>(
        `/admin/refunds/${encodeURIComponent(selected.order_no)}`,
        {
          method: 'POST',
          body: JSON.stringify({
            paid_amount: Number(payoutAmount),
            payout_ref: payoutRef.trim(),
          }),
        }
      );
      pushToast(res.message, 'success');
      await load();
    } catch (err) {
      pushToast(err instanceof ApiError ? err.message : 'Refund payout failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const retCount = cases.filter((c) => c.case_type === 'whole_order_return').length;
  const canCount = cases.filter((c) => c.case_type === 'paid_cancellation').length;

  return (
    <div className="space-y-6">
      <div>
        <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#0066FF]">
          A4 · RETURNS &amp; FULL REFUNDS
        </p>
        <h1 className="mt-1 text-2xl sm:text-[28px] font-extrabold tracking-tight text-neutral-950">
          Returns &amp; Refunds
        </h1>
      </div>

      {/* Filter pills */}
      <div className="flex flex-wrap items-center gap-2">
        {[
          { key: 'all', label: `All requests (${cases.length})` },
          { key: 'whole_order_return', label: `Whole-order returns (${retCount})` },
          { key: 'paid_cancellation', label: `Paid cancellations (${canCount})` },
        ].map((p) => (
          <button
            key={p.key}
            onClick={() => setTab(p.key as typeof tab)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
              tab === p.key
                ? 'bg-neutral-950 text-white'
                : 'border border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left Table */}
        <div className="xl:col-span-7 overflow-x-auto rounded-2xl border border-neutral-200 bg-white shadow-2xs">
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="border-b border-neutral-100 bg-neutral-50/70 text-[11.5px] font-semibold text-neutral-500">
                <th className="px-4 py-3">Case ID</th>
                <th className="px-3 py-3">Order No</th>
                <th className="px-3 py-3">Type</th>
                <th className="px-3 py-3 text-right">Refund Amount</th>
                <th className="px-4 py-3 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {loading ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-neutral-400">
                    Loading return &amp; refund queue...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-neutral-400">
                    No cases in this queue.
                  </td>
                </tr>
              ) : (
                filtered.map((c) => {
                  const isSel = selected?.case_id === c.case_id;
                  const displayBadge =
                    c.refund_status === 'Refunded'
                      ? 'Refunded'
                      : c.case_type === 'paid_cancellation'
                      ? 'Pending'
                      : c.return_status === 'Inspected' && c.refund_status === 'Pending'
                      ? 'Pending'
                      : c.return_status || 'Pending';
                  return (
                    <tr
                      key={c.case_id}
                      onClick={() => setSelectedId(c.case_id)}
                      className={`cursor-pointer transition ${
                        isSel ? 'bg-blue-50/70' : 'hover:bg-neutral-50'
                      }`}
                    >
                      <td className="px-4 py-3.5 font-mono text-xs font-bold text-[#0066FF] whitespace-nowrap">
                        {c.case_id}
                      </td>
                      <td className="px-3 py-3.5 font-mono text-xs text-neutral-700 whitespace-nowrap">
                        {c.order_no}
                      </td>
                      <td className="px-3 py-3.5 text-xs text-neutral-600 whitespace-nowrap">
                        {c.case_type === 'whole_order_return' ? 'Whole-order return' : 'Paid cancellation'}
                      </td>
                      <td className="px-3 py-3.5 text-right font-mono text-xs font-bold tabular-nums whitespace-nowrap">
                        {formatVnd(c.amount_due)}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <StatusBadge label={displayBadge} />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Right 3-Step Processor */}
        <div className="xl:col-span-5 rounded-2xl border border-neutral-200 bg-white p-6 shadow-2xs sticky top-6">
          {!selected ? (
            <p className="py-10 text-center text-xs text-neutral-400">
              Select a return request or pending refund to process.
            </p>
          ) : (
            <div className="space-y-4 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="font-mono text-lg font-extrabold text-neutral-950">
                    Process {selected.case_id}
                  </h2>
                  <p className="text-neutral-500 mt-0.5">
                    Order <strong className="font-mono text-neutral-800">{selected.order_no}</strong> ·{' '}
                    {selected.customer_name}
                  </p>
                  <p className="text-[11px] text-neutral-400 mt-0.5">
                    Payment: {selected.payment_method} ({selected.payment_status}) · Policy:{' '}
                    {selected.order.policy_snapshot?.return_days ?? 7}-day return window
                  </p>
                </div>
                <span className="font-mono font-bold text-neutral-950">
                  {formatVnd(selected.amount_due)}
                </span>
              </div>

              {/* WHOLE-ORDER RETURN STEPS 1 & 2 */}
              {selected.case_type === 'whole_order_return' && selected.return_request && (
                <>
                  {/* Step 1: Approve / Reject */}
                  <div className="rounded-2xl border border-neutral-200 p-4 space-y-2.5 bg-neutral-50/60">
                    <div className="flex items-center justify-between">
                      <p className="font-bold text-neutral-950">1. Approve / Reject Request</p>
                      <StatusBadge label={selected.return_request.status} />
                    </div>
                    <p className="text-neutral-700 leading-relaxed">
                      <strong>Reason:</strong> {selected.return_request.reason}
                    </p>
                    <p className="text-[11px] text-neutral-400">
                      Submitted: {formatDateTime(selected.return_request.submitted_at)}
                      {selected.order.delivered_at && ` · Delivered: ${formatDate(selected.order.delivered_at)}`}
                    </p>

                    {selected.return_request.evidence_refs?.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {selected.return_request.evidence_refs.map((ev, i) =>
                          ev.url ? (
                            <a
                              key={i}
                              href={resolveAssetUrl(ev.url)}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 rounded-md bg-white border border-blue-200 px-2 py-1 text-[11px] font-mono text-[#0066FF] hover:bg-blue-50"
                            >
                              <FileText className="h-3 w-3" /> {ev.name} <ExternalLink className="h-2.5 w-2.5" />
                            </a>
                          ) : (
                            <span
                              key={i}
                              className="inline-flex items-center gap-1 rounded-md bg-white border border-neutral-200 px-2 py-1 text-[11px] font-mono text-neutral-600"
                            >
                              <FileText className="h-3 w-3" /> {ev.name}
                            </span>
                          )
                        )}
                      </div>
                    )}

                    {selected.return_request.status === 'Submitted' ? (
                      <div className="space-y-2 pt-2">
                        <input
                          value={decisionNote}
                          onChange={(e) => setDecisionNote(e.target.value)}
                          placeholder="Decision note (optional for approval, required for rejection)..."
                          className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-xs focus:border-[#0066FF] focus:outline-none"
                        />
                        <div className="flex gap-2">
                          <button
                            disabled={busy}
                            onClick={() => handleDecision('Approved')}
                            className="flex-1 rounded-xl bg-emerald-600 py-2 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                          >
                            Approve request
                          </button>
                          <button
                            disabled={busy}
                            onClick={() => handleDecision('Rejected')}
                            className="rounded-xl border border-rose-200 bg-white px-4 py-2 font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                          >
                            Reject
                          </button>
                        </div>
                      </div>
                    ) : (
                      selected.return_request.decision_note && (
                        <p className="text-[11.5px] text-neutral-600 border-t border-neutral-200/70 pt-2">
                          <strong>Decision note:</strong> {selected.return_request.decision_note}
                          {selected.return_request.decided_at && (
                            <span className="text-neutral-400">
                              {' '}({formatDateTime(selected.return_request.decided_at)})
                            </span>
                          )}
                        </p>
                      )
                    )}
                  </div>

                  {/* Step 2: Inspect all units & restock once */}
                  {selected.return_request.status !== 'Rejected' && (
                    <form
                      onSubmit={handleInspect}
                      className={`rounded-2xl border p-4 space-y-3 ${
                        selected.return_request.status === 'Approved'
                          ? 'border-blue-200 bg-blue-50/30'
                          : 'border-neutral-200 bg-neutral-50/40'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <p className="font-bold text-neutral-950">2. Inspect All Units &amp; Restock</p>
                        <StatusBadge
                          label={
                            selected.return_request.status === 'Inspected'
                              ? 'Inspected'
                              : selected.return_request.status === 'Approved'
                              ? 'Approved'
                              : 'Pending'
                          }
                        />
                      </div>

                      {selected.return_request.status === 'Submitted' ? (
                        <p className="text-neutral-500">Approve the request first to inspect returned goods.</p>
                      ) : selected.return_request.status === 'Inspected' ? (
                        <div className="space-y-1 text-neutral-700">
                          {selected.return_request.inspections.map((ri) => (
                            <div key={ri.sku} className="flex justify-between font-mono text-[11px]">
                              <span>{ri.sku}</span>
                              <span>
                                Recv {ri.received_qty} · Restocked {ri.saleable_qty} saleable
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <>
                          <p className="text-[11px] text-neutral-600">
                            Enter received &amp; saleable counts per SKU. If any purchased unit is missing, the case stays open without restocking.
                          </p>
                          <div className="space-y-2">
                            {selected.order.items.map((item) => {
                              const st = inspLines[item.sku] || { received: 0, saleable: 0 };
                              return (
                                <div
                                  key={item.sku}
                                  className="rounded-xl bg-white border border-neutral-200 p-2.5 flex flex-wrap items-center justify-between gap-2"
                                >
                                  <div>
                                    <p className="font-mono font-bold text-neutral-900">{item.sku}</p>
                                    <p className="text-[10.5px] text-neutral-400">
                                      Purchased qty: {item.qty}
                                    </p>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <label className="text-[10.5px] text-neutral-500">
                                      Recv
                                      <input
                                        type="number"
                                        min={0}
                                        max={item.qty}
                                        value={st.received}
                                        onChange={(e) => {
                                          const rec = Math.max(0, Math.min(item.qty, Number(e.target.value) || 0));
                                          setInspLines((p) => ({
                                            ...p,
                                            [item.sku]: {
                                              received: rec,
                                              saleable: Math.min(p[item.sku]?.saleable ?? rec, rec),
                                            },
                                          }));
                                        }}
                                        className="ml-1 w-14 rounded-lg border border-neutral-200 px-2 py-1 font-mono text-xs"
                                      />
                                    </label>
                                    <label className="text-[10.5px] text-neutral-500">
                                      Saleable
                                      <input
                                        type="number"
                                        min={0}
                                        max={st.received}
                                        value={st.saleable}
                                        onChange={(e) => {
                                          const sal = Math.max(0, Math.min(st.received, Number(e.target.value) || 0));
                                          setInspLines((p) => ({
                                            ...p,
                                            [item.sku]: { ...st, saleable: sal },
                                          }));
                                        }}
                                        className="ml-1 w-14 rounded-lg border border-neutral-200 px-2 py-1 font-mono text-xs"
                                      />
                                    </label>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                          <button
                            type="submit"
                            disabled={busy}
                            className="w-full rounded-xl bg-neutral-950 py-2.5 font-semibold text-white hover:bg-neutral-800 disabled:opacity-50"
                          >
                            {busy ? 'Saving inspection...' : 'Save Inspection & Restock Saleable'}
                          </button>
                        </>
                      )}
                    </form>
                  )}
                </>
              )}

              {/* PAID CANCELLATION NOTE */}
              {selected.case_type === 'paid_cancellation' && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-950">
                  <strong>Pre-dispatch Paid Cancellation:</strong> Reserved stock was already released at cancellation — no goods inspection is needed. Note: excluded from net revenue deductions in Reports (A7).
                </div>
              )}

              {/* STEP 3: FULL ORDER REFUND PAYOUT (keyed by order_no!) */}
              {selected.return_status !== 'Rejected' && (
                <div className="rounded-2xl border border-neutral-200 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="font-bold text-neutral-950">
                      {selected.case_type === 'whole_order_return' ? '3. ' : ''}Record Full Refund Proof
                    </p>
                    {selected.refund && <StatusBadge label={selected.refund.status} />}
                  </div>

                  {selected.payment_status !== 'Paid' ? (
                    <div className="flex items-start gap-2 text-amber-800 bg-amber-50 rounded-xl p-3">
                      <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                      <span>
                        Original {selected.payment_method} payment is still <strong>Pending</strong>. Verify payment collection in Orders &amp; COD first before issuing any refund.
                      </span>
                    </div>
                  ) : !selected.refund ? (
                    <p className="text-neutral-500">
                      Complete full whole-order inspection above to generate the refund obligation for{' '}
                      <span className="font-mono">{selected.order_no}</span>.
                    </p>
                  ) : selected.refund.status === 'Refunded' ? (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-emerald-900">
                      <p className="font-bold flex items-center gap-1.5">
                        <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                        Full Refund Completed
                      </p>
                      <p className="font-mono mt-1">
                        {formatVnd(selected.refund.paid_amount)} · Ref: {selected.refund.payout_ref}
                      </p>
                      <p className="text-[11px] text-emerald-700 mt-0.5">
                        Paid {formatDateTime(selected.refund.paid_at)}
                      </p>
                    </div>
                  ) : (
                    <form onSubmit={handleRefund} className="space-y-2.5">
                      <div>
                        <label className="block text-neutral-600 mb-1">
                          Exact Full Refund Amount (VND)
                        </label>
                        <input
                          type="number"
                          required
                          value={payoutAmount}
                          onChange={(e) => setPayoutAmount(e.target.value)}
                          className="w-full rounded-xl border border-neutral-200 px-3 py-2 font-mono text-sm font-bold"
                        />
                      </div>
                      <div>
                        <label className="block text-neutral-600 mb-1">
                          Refund Transaction / Proof Reference *
                        </label>
                        <input
                          required
                          minLength={3}
                          value={payoutRef}
                          onChange={(e) => setPayoutRef(e.target.value)}
                          placeholder="REF-VCB-992054"
                          className="w-full rounded-xl border border-neutral-200 px-3 py-2 font-mono text-sm"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={busy}
                        className="w-full rounded-xl bg-[#0066FF] py-2.5 font-semibold text-white hover:bg-[#0052CC] disabled:opacity-50"
                      >
                        {busy
                          ? 'Recording refund...'
                          : `Complete Refund ${formatVnd(selected.refund.amount_due)}`}
                      </button>
                    </form>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
