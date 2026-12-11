import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, AlertCircle } from 'lucide-react';
import { apiFetch, ApiError, downloadAuthorizedCsv } from '../../lib/api';
import { daysAgoIsoDate, formatDateTime, formatVnd, todayIsoDate } from '../../lib/format';
import { useStore } from '../../context/StoreContext';
import { StatusBadge } from '../../components/StatusBadge';

interface ReportPayload {
  filters: { from: string; to: string; threshold: number };
  sales: {
    gross_sales: number;
    completed_refunds: number;
    net_revenue: number;
    recognized_order_count: number;
    refund_count: number;
    excluded_cancellation_refunds: { count: number; total: number };
    recognized_orders: Array<{
      order_no: string;
      recipient: string;
      method: string;
      shipping_fee: number;
      total: number;
      delivered_at: string;
      received_at: string;
      recognized_at: string;
    }>;
    recognized_refunds: Array<{
      order_no: string;
      return_id: number;
      recipient: string;
      paid_amount: number;
      payout_ref: string;
      paid_at: string;
    }>;
  };
  orders_by_status: Array<{ status: string; order_count: number; total_value: number }>;
  total_orders_in_period: number;
  stock_by_sku: Array<{
    sku: string;
    model_name: string;
    finish: string;
    category: string;
    price: number;
    active: boolean;
    on_hand: number;
    reserved: number;
    available: number;
    units_sold: number;
    sku_revenue: number;
    alert: string;
  }>;
  low_stock_count: number;
}

/**
 * 4.4.1.30 Sales and Inventory Reports (UC-A7) — matches Figma screenshot (3_948.png)
 */
export function ReportsPage() {
  const { pushToast } = useStore();
  const [from, setFrom] = useState(daysAgoIsoDate(30));
  const [to, setTo] = useState(todayIsoDate());
  const [threshold, setThreshold] = useState('10');
  const [tab, setTab] = useState<'stock' | 'revenue' | 'orders'>('stock');
  const [data, setData] = useState<ReportPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(
    async (f = from, t = to, th = threshold) => {
      setLoading(true);
      setError(null);
      try {
        const qs = new URLSearchParams({ from: f, to: t, threshold: th });
        const res = await apiFetch<ReportPayload>(`/admin/reports?${qs.toString()}`);
        setData(res);
      } catch (err) {
        const msg = err instanceof ApiError ? err.message : 'Unable to generate report.';
        setError(msg);
        pushToast(msg, 'error');
      } finally {
        setLoading(false);
      }
    },
    [from, to, threshold, pushToast]
  );

  useEffect(() => {
    load();
  }, []);

  const applyFilters = (e: React.FormEvent) => {
    e.preventDefault();
    load(from, to, threshold);
  };

  const maxStatusCount = Math.max(
    1,
    ...(data?.orders_by_status.map((r) => r.order_count) || [1])
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#0066FF]">
            A7 · SALES &amp; INVENTORY REPORTS
          </p>
          <h1 className="mt-1 text-2xl sm:text-[28px] font-extrabold tracking-tight text-neutral-950">
            Reports &amp; Analytics
          </h1>
        </div>
        <button
          onClick={() => {
            const type = tab === 'revenue' ? 'sales' : tab;
            downloadAuthorizedCsv(
              `/admin/reports/export?type=${type}&from=${from}&to=${to}&threshold=${threshold}`,
              `manyfans-report-${type}-${from}-to-${to}.csv`
            );
          }}
          className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-4 py-2.5 text-[13px] font-semibold text-neutral-800 hover:bg-neutral-50 transition"
        >
          <Download className="h-3.5 w-3.5" /> Export CSV
        </button>
      </div>

      {/* Filter bar */}
      <form
        onSubmit={applyFilters}
        className="flex flex-wrap items-end justify-between gap-3 rounded-2xl border border-neutral-200 bg-white px-5 py-4 shadow-2xs text-xs"
      >
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="block text-neutral-500 mb-1">From date</label>
            <input
              type="date"
              required
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="rounded-xl border border-neutral-200 px-3 py-1.5 font-mono text-xs"
            />
          </div>
          <div>
            <label className="block text-neutral-500 mb-1">To date</label>
            <input
              type="date"
              required
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="rounded-xl border border-neutral-200 px-3 py-1.5 font-mono text-xs"
            />
          </div>
          <div>
            <label className="block text-neutral-500 mb-1">Low-stock threshold (≤ units)</label>
            <input
              type="number"
              min={0}
              required
              value={threshold}
              onChange={(e) => setThreshold(e.target.value)}
              className="w-28 rounded-xl border border-neutral-200 px-3 py-1.5 font-mono text-xs font-bold"
            />
          </div>
        </div>
        <button
          type="submit"
          className="rounded-xl bg-neutral-950 px-5 py-2 text-xs font-semibold text-white hover:bg-neutral-800 transition"
        >
          Apply filters
        </button>
      </form>

      {error && (
        <div className="flex items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* 3 KPI Cards matching Figma 3_948.png */}
      {data && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-2xl border border-neutral-200 bg-white p-6 shadow-2xs">
              <p className="text-xs font-medium text-neutral-500">Gross Sales</p>
              <p className="mt-2 font-mono text-[28px] font-extrabold text-neutral-950 tabular-nums">
                {formatVnd(data.sales.gross_sales)}
              </p>
              <p className="mt-1 text-[11.5px] text-neutral-400">
                {data.sales.recognized_order_count} paid &amp; delivered order(s), incl. shipping
              </p>
            </div>
            <div className="rounded-2xl border border-neutral-200 bg-white p-6 shadow-2xs">
              <p className="text-xs font-medium text-neutral-500">Refunds on Recognized Sales</p>
              <p className="mt-2 font-mono text-[28px] font-extrabold text-rose-600 tabular-nums">
                {formatVnd(data.sales.completed_refunds)}
              </p>
              <p className="mt-1 text-[11.5px] text-neutral-400">
                {data.sales.refund_count} return refund(s) · excludes pre-dispatch cancellations
                {data.sales.excluded_cancellation_refunds.count > 0 &&
                  ` (${data.sales.excluded_cancellation_refunds.count} excluded: ${formatVnd(
                    data.sales.excluded_cancellation_refunds.total
                  )})`}
              </p>
            </div>
            <div className="rounded-2xl border border-blue-200 bg-blue-50/40 p-6 shadow-2xs">
              <p className="text-xs font-semibold text-[#0066FF]">Net Revenue</p>
              <p className="mt-2 font-mono text-[28px] font-extrabold text-[#0066FF] tabular-nums">
                {formatVnd(data.sales.net_revenue)}
              </p>
              <p className="mt-1 text-[11.5px] text-neutral-500">
                Gross sales minus completed return refunds
              </p>
            </div>
          </div>

          {/* Sub-report Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-full border border-neutral-200 bg-white p-1 text-xs font-semibold">
              {[
                { key: 'revenue', label: 'Revenue & Refunds' },
                { key: 'orders', label: `Orders by Status (${data.total_orders_in_period})` },
                { key: 'stock', label: 'Stock by SKU' },
              ].map((t) => (
                <button
                  key={t.key}
                  onClick={() => setTab(t.key as typeof tab)}
                  className={`rounded-full px-4 py-1.5 transition ${
                    tab === t.key ? 'bg-neutral-950 text-white' : 'text-neutral-600 hover:text-neutral-950'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            {tab === 'stock' && (
              <span className="font-mono text-xs font-bold text-amber-600">
                {data.low_stock_count} SKU(s) at or below threshold (≤ {data.filters.threshold})
              </span>
            )}
          </div>

          {/* TAB: STOCK BY SKU */}
          {tab === 'stock' && (
            <div className="overflow-x-auto rounded-2xl border border-neutral-200 bg-white shadow-2xs">
              <table className="w-full text-left text-[13px]">
                <thead>
                  <tr className="border-b border-neutral-100 bg-neutral-50/70 text-[11.5px] font-semibold text-neutral-500">
                    <th className="px-5 py-3">SKU</th>
                    <th className="px-4 py-3">Product Name</th>
                    <th className="px-4 py-3 text-right">Units Sold</th>
                    <th className="px-4 py-3 text-right">SKU Revenue</th>
                    <th className="px-4 py-3 text-right">On-hand / Res</th>
                    <th className="px-4 py-3 text-right">Available</th>
                    <th className="px-5 py-3 text-right">Alert</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {data.stock_by_sku.map((s) => (
                    <tr
                      key={s.sku}
                      className={s.alert === 'Low stock' ? 'bg-amber-50/40' : 'hover:bg-neutral-50/70'}
                    >
                      <td className="px-5 py-3 font-mono text-xs font-bold text-[#0066FF]">
                        <Link to="/admin/inventory" className="hover:underline">
                          {s.sku}
                        </Link>
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-semibold text-neutral-950">{s.model_name}</span>
                        <span className="ml-1.5 text-xs text-neutral-400">{s.finish}</span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                        {s.units_sold}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums">
                        {formatVnd(s.sku_revenue)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-neutral-500 tabular-nums">
                        {s.on_hand} / {s.reserved}
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-mono text-xs font-bold tabular-nums ${
                          s.alert === 'Low stock'
                            ? 'text-amber-600'
                            : s.alert === 'Healthy'
                            ? 'text-emerald-600'
                            : 'text-neutral-400'
                        }`}
                      >
                        {s.available}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <StatusBadge
                          label={s.alert === 'Low stock' ? 'Low stock' : s.alert}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* TAB: REVENUE & REFUNDS */}
          {tab === 'revenue' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-2xs">
                <h3 className="text-sm font-bold text-neutral-950 mb-3">
                  Recognized Sales ({data.sales.recognized_orders.length})
                </h3>
                {data.sales.recognized_orders.length === 0 ? (
                  <p className="py-8 text-center text-xs text-neutral-400">
                    No paid &amp; delivered orders recognized in this date range.
                  </p>
                ) : (
                  <div className="divide-y divide-neutral-100 text-xs">
                    {data.sales.recognized_orders.map((o) => (
                      <div key={o.order_no} className="flex items-center justify-between py-2.5 gap-2">
                        <div>
                          <Link
                            to={`/admin/orders?order=${o.order_no}`}
                            className="font-mono font-bold text-[#0066FF] hover:underline"
                          >
                            {o.order_no}
                          </Link>
                          <span className="ml-2 text-neutral-600">{o.recipient}</span>
                          <p className="font-mono text-[10.5px] text-neutral-400">
                            {o.method} · Recognized {formatDateTime(o.recognized_at)}
                          </p>
                        </div>
                        <span className="font-mono font-bold text-neutral-950 tabular-nums">
                          {formatVnd(o.total)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-2xs">
                <h3 className="text-sm font-bold text-neutral-950 mb-3">
                  Completed Return Refunds ({data.sales.recognized_refunds.length})
                </h3>
                {data.sales.recognized_refunds.length === 0 ? (
                  <p className="py-8 text-center text-xs text-neutral-400">
                    No completed refunds on recognized sales in this period.
                  </p>
                ) : (
                  <div className="divide-y divide-neutral-100 text-xs">
                    {data.sales.recognized_refunds.map((rf) => (
                      <div key={rf.order_no} className="flex items-center justify-between py-2.5 gap-2">
                        <div>
                          <Link
                            to={`/admin/orders?order=${rf.order_no}`}
                            className="font-mono font-bold text-[#0066FF] hover:underline"
                          >
                            {rf.order_no}
                          </Link>
                          <span className="ml-1.5 font-mono text-[11px] text-neutral-500">
                            (#RET-{rf.return_id})
                          </span>
                          <p className="font-mono text-[10.5px] text-neutral-400">
                            Ref {rf.payout_ref} · Paid {formatDateTime(rf.paid_at)}
                          </p>
                        </div>
                        <span className="font-mono font-bold text-rose-600 tabular-nums">
                          −{formatVnd(rf.paid_amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB: ORDERS BY STATUS */}
          {tab === 'orders' && (
            <div className="rounded-2xl border border-neutral-200 bg-white p-6 shadow-2xs space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-neutral-950">
                  Orders Placed Between {data.filters.from} and {data.filters.to}
                </h3>
                <span className="font-mono text-xs text-neutral-500">
                  Total: {data.total_orders_in_period} order(s)
                </span>
              </div>
              <div className="space-y-3">
                {data.orders_by_status.map((row) => {
                  const pct = Math.round((row.order_count / maxStatusCount) * 100);
                  return (
                    <div key={row.status} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2">
                          <StatusBadge label={row.status} />
                          <span className="font-mono font-bold text-neutral-900">
                            {row.order_count} order{row.order_count === 1 ? '' : 's'}
                          </span>
                        </div>
                        <span className="font-mono font-semibold text-neutral-700 tabular-nums">
                          {formatVnd(row.total_value)}
                        </span>
                      </div>
                      <div className="h-2.5 w-full rounded-full bg-neutral-100 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#0066FF] transition-all duration-300"
                          style={{ width: `${row.order_count === 0 ? 0 : Math.max(4, pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}

      {loading && !data && (
        <div className="py-16 text-center text-sm text-neutral-400">Calculating report metrics...</div>
      )}
    </div>
  );
}
