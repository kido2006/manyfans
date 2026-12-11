import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Copy, Check, RefreshCw, Zap, AlertTriangle } from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api';
import { SalesOrder } from '../types';
import { formatVnd } from '../lib/format';
import { useStore } from '../context/StoreContext';
import { StatusBadge } from '../components/StatusBadge';

/** Deterministic geometric QR matrix visual for demo VietQR payload */
function VietQrSvg({ seed }: { seed: string }) {
  const cells = useMemo(() => {
    const size = 21;
    let h = 2166136261;
    for (let i = 0; i < seed.length; i++) {
      h ^= seed.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    const grid: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));
    const drawFinder = (r0: number, c0: number) => {
      for (let r = 0; r < 7; r++) {
        for (let c = 0; c < 7; c++) {
          const border = r === 0 || r === 6 || c === 0 || c === 6;
          const center = r >= 2 && r <= 4 && c >= 2 && c <= 4;
          grid[r0 + r][c0 + c] = border || center;
        }
      }
    };
    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const inFinder =
          (r < 8 && c < 8) || (r < 8 && c >= size - 8) || (r >= size - 8 && c < 8);
        if (inFinder) continue;
        h ^= (r * 31 + c * 17) & 0xff;
        h = Math.imul(h, 16777619);
        grid[r][c] = (h >>> 28) % 2 === 0;
      }
    }
    return grid;
  }, [seed]);

  return (
    <svg viewBox="0 0 21 21" className="h-24 w-24 shrink-0 rounded-lg bg-white p-1.5 ring-1 ring-neutral-200">
      {cells.map((row, r) =>
        row.map((on, c) =>
          on ? <rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill="#0A0A0A" /> : null
        )
      )}
    </svg>
  );
}

/**
 * 4.4.1.14 Bank Transfer Instructions (C4) — matches Figma screenshot (120_32.png)
 */
export function BankTransferPage() {
  const { orderNo } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { pushToast } = useStore();

  const initialOrder = (location.state as { order?: SalesOrder } | null)?.order || null;
  const [order, setOrder] = useState<SalesOrder | null>(initialOrder);
  const [loading, setLoading] = useState(!initialOrder);
  const [copied, setCopied] = useState(false);
  const [simBusy, setSimBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const loadOrder = useCallback(async () => {
    if (!orderNo) return;
    try {
      const res = await apiFetch<{ order: SalesOrder }>(`/orders/${encodeURIComponent(orderNo)}`);
      setOrder(res.order);
      if (res.order.payment?.status === 'Paid' && res.order.status !== 'Cancelled') {
        navigate(`/orders/${res.order.order_no}/confirmed`, {
          replace: true,
          state: { order: res.order },
        });
      }
    } catch (err) {
      pushToast(err instanceof ApiError ? err.message : 'Unable to load order.', 'error');
    } finally {
      setLoading(false);
    }
  }, [orderNo, navigate, pushToast]);

  useEffect(() => {
    loadOrder();
  }, [loadOrder]);

  const copyRef = async () => {
    if (!order) return;
    await navigator.clipboard?.writeText(order.order_no);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const simulateTransfer = async (exact: boolean) => {
    if (!order) return;
    setSimBusy(true);
    setNotice(null);
    const amount = exact ? order.total : Math.max(1000, order.total - 100000);
    const ref = `VCB-${order.order_no.slice(-4)}-${Date.now().toString().slice(-4)}`;
    try {
      const res = await apiFetch<{ outcome: string; message: string; order?: SalesOrder }>(
        '/payments/webhook',
        {
          method: 'POST',
          body: JSON.stringify({ order_no: order.order_no, amount, receipt_ref: ref }),
        }
      );
      if (res.outcome === 'verified' && res.order) {
        pushToast(res.message, 'success');
        navigate(`/orders/${order.order_no}/confirmed`, {
          replace: true,
          state: { order: res.order },
        });
      } else {
        setNotice(res.message);
        pushToast(res.message, 'info');
      }
    } catch (err) {
      pushToast(err instanceof ApiError ? err.message : 'Simulation failed.', 'error');
    } finally {
      setSimBusy(false);
    }
  };

  if (loading) {
    return <div className="mx-auto max-w-2xl px-4 py-20 text-center text-sm text-neutral-400">Loading payment instructions...</div>;
  }

  if (!order) {
    return (
      <div className="mx-auto max-w-md px-4 py-24 text-center">
        <p className="text-sm font-semibold text-neutral-800">Order not found.</p>
        <Link to="/orders" className="mt-4 inline-flex rounded-xl bg-neutral-950 px-4 py-2 text-xs font-semibold text-white">
          Go to My Orders
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[680px] px-4 py-12">
      <div className="rounded-3xl border border-neutral-200 bg-white p-7 sm:p-9 shadow-sm">
        <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#0066FF]">
          C4 · PAYMENT
        </p>
        <h1 className="mt-1.5 text-2xl sm:text-[28px] font-extrabold tracking-tight text-neutral-950">
          Complete your bank transfer
        </h1>
        <div className="mt-3">
          <StatusBadge label={order.status} />
        </div>

        <dl className="mt-6 divide-y divide-neutral-100 border-t border-b border-neutral-100 text-sm">
          <div className="flex items-center justify-between py-3.5">
            <dt className="text-neutral-500">Order reference</dt>
            <dd className="flex items-center gap-2 font-mono font-bold text-neutral-950">
              {order.order_no}
              <button
                onClick={copyRef}
                className="rounded-md border border-neutral-200 p-1 text-neutral-500 hover:bg-neutral-50 hover:text-neutral-900"
                title="Copy reference"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              </button>
            </dd>
          </div>
          <div className="flex items-center justify-between py-3.5">
            <dt className="text-neutral-500">Beneficiary bank</dt>
            <dd className="font-mono text-xs sm:text-sm font-semibold text-neutral-900 text-right">
              Vietcombank · 0071 0088 6868 · MANYFANS JSC
            </dd>
          </div>
          <div className="flex items-center justify-between py-3.5">
            <dt className="text-neutral-500">Amount due</dt>
            <dd className="font-mono text-lg font-extrabold text-neutral-950 tabular-nums">
              {formatVnd(order.total)}
            </dd>
          </div>
        </dl>

        {/* VietQR card matching Figma */}
        <div className="mt-6 flex flex-col sm:flex-row items-center gap-5 rounded-2xl border border-blue-200/80 bg-blue-50/50 p-5">
          <VietQrSvg seed={`VIETQR|VCB|007100886868|${order.total}|${order.order_no}`} />
          <div className="text-center sm:text-left">
            <span className="inline-block rounded-md bg-white px-2 py-0.5 font-mono text-[10.5px] font-bold text-[#0066FF] ring-1 ring-blue-200">
              VietQR · NAPAS 247
            </span>
            <p className="mt-2 font-mono text-sm font-bold text-neutral-950">
              Transfer reference: {order.order_no}
            </p>
            <p className="mt-0.5 font-mono text-xs text-[#0066FF]">
              Enter the exact amount: {formatVnd(order.total)}
            </p>
          </div>
        </div>

        <p className="mt-5 text-[13px] text-neutral-500 leading-relaxed">
          We will confirm your order automatically after the reference and the full amount match. You can always reopen these instructions in My Orders.
        </p>

        {notice && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
            <span>{notice}</span>
          </div>
        )}

        {/* Simulated Payment Service Webhook controls for instant demo */}
        {order.status === 'Awaiting payment' && (
          <div className="mt-6 rounded-2xl border border-dashed border-neutral-300 bg-neutral-50 p-4">
            <p className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-neutral-500">
              Simulated Payment Service (Prototype Demo)
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <button
                disabled={simBusy}
                onClick={() => simulateTransfer(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 transition"
              >
                <Zap className="h-3.5 w-3.5" />
                {simBusy ? 'Verifying...' : 'Simulate Verified Full Transfer'}
              </button>
              <button
                disabled={simBusy}
                onClick={() => simulateTransfer(false)}
                className="rounded-xl border border-amber-300 bg-white px-3.5 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-50 disabled:opacity-50 transition"
              >
                Test Short Transfer (-100k)
              </button>
              <button
                type="button"
                onClick={loadOrder}
                className="inline-flex items-center gap-1 rounded-xl border border-neutral-200 bg-white px-3 py-2 text-xs font-medium text-neutral-600 hover:bg-neutral-100"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Check status
              </button>
            </div>
          </div>
        )}

        <Link
          to="/orders"
          className="mt-6 flex w-full items-center justify-center rounded-xl bg-neutral-950 py-3.5 text-sm font-semibold text-white hover:bg-neutral-800 transition"
        >
          View My Orders
        </Link>
      </div>
    </div>
  );
}
