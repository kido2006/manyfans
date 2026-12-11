import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { CheckCircle2 } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { SalesOrder } from '../types';
import { formatVnd } from '../lib/format';

/**
 * 4.4.1.15 Order Confirmation (C4) — matches Figma screenshot (120_52.png)
 * Handles both verified Bank Transfer ("Bank transfer · Paid") and COD ("COD · Payment pending")
 */
export function OrderConfirmationPage() {
  const { orderNo } = useParams();
  const location = useLocation();
  const initialOrder = (location.state as { order?: SalesOrder } | null)?.order || null;
  const [order, setOrder] = useState<SalesOrder | null>(initialOrder);

  useEffect(() => {
    if (!orderNo) return;
    apiFetch<{ order: SalesOrder }>(`/orders/${encodeURIComponent(orderNo)}`)
      .then((res) => setOrder(res.order))
      .catch(() => {});
  }, [orderNo]);

  if (!order) {
    return <div className="mx-auto max-w-lg px-4 py-20 text-center text-sm text-neutral-400">Loading confirmation...</div>;
  }

  const isTransferPaid = order.payment?.method === 'Transfer' && order.payment?.status === 'Paid';

  return (
    <div className="mx-auto max-w-[540px] px-4 py-14">
      <div className="rounded-3xl border border-neutral-200 bg-white p-8 shadow-sm">
        <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#0066FF]">
          C4 · ORDER CONFIRMATION
        </p>
        <div className="mt-2 flex items-center gap-2.5">
          <CheckCircle2 className="h-6 w-6 text-emerald-600" />
          <h1 className="text-2xl font-extrabold tracking-tight text-neutral-950">
            Order confirmed
          </h1>
        </div>

        <div className="mt-3">
          <span className="inline-flex items-center rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200/80">
            {order.status}
          </span>
        </div>

        <dl className="mt-6 divide-y divide-neutral-100 border-t border-b border-neutral-100 text-sm">
          <div className="flex items-center justify-between py-3">
            <dt className="text-neutral-500">Order reference</dt>
            <dd className="font-mono font-bold text-neutral-950">{order.order_no}</dd>
          </div>
          <div className="flex items-center justify-between py-3">
            <dt className="text-neutral-500">Order total</dt>
            <dd className="font-mono font-bold text-neutral-950 tabular-nums">
              {formatVnd(order.total)}
            </dd>
          </div>
          <div className="flex items-center justify-between py-3">
            <dt className="text-neutral-500">Payment</dt>
            <dd className="font-semibold text-neutral-950">
              {isTransferPaid
                ? 'Bank transfer · Paid'
                : order.payment?.method === 'COD'
                ? 'COD · Payment pending'
                : `${order.payment?.method} · ${order.payment?.status}`}
            </dd>
          </div>
          {order.payment?.receipt_ref && (
            <div className="flex items-center justify-between py-3">
              <dt className="text-neutral-500">Receipt reference</dt>
              <dd className="font-mono text-xs font-medium text-neutral-700">
                {order.payment.receipt_ref}
              </dd>
            </div>
          )}
        </dl>

        <p className="mt-5 text-[13px] text-neutral-500 leading-relaxed">
          {isTransferPaid
            ? 'The payment reference and full amount matched. Your order is ready for dispatch.'
            : 'Your order is ready for dispatch. Please pay the full amount on delivery.'}
        </p>

        <div className="mt-6 flex flex-col sm:flex-row gap-2.5">
          <Link
            to="/orders"
            className="flex-1 inline-flex items-center justify-center rounded-xl bg-neutral-950 py-3 text-sm font-semibold text-white hover:bg-neutral-800 transition"
          >
            View My Orders
          </Link>
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-xl border border-neutral-200 px-4 py-3 text-sm font-semibold text-neutral-700 hover:bg-neutral-50 transition"
          >
            Storefront
          </Link>
        </div>
      </div>
    </div>
  );
}
