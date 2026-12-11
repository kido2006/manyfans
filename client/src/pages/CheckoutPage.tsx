import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, AlertCircle, ShieldCheck } from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api';
import { PaymentMethod, SalesOrder } from '../types';
import { formatVnd } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { useStore } from '../context/StoreContext';

/**
 * 4.4.1.13 Checkout (C4 + S2 atomic stock reservation) — matches Figma screenshot (5_139.png)
 */
export function CheckoutPage() {
  const { user, loading } = useAuth();
  const { cart, policy, refreshCart, refreshPolicy, openAuth, pushToast } = useStore();
  const navigate = useNavigate();

  const [recipient, setRecipient] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [areaCode, setAreaCode] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('Transfer');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    refreshPolicy();
    refreshCart();
  }, [refreshPolicy, refreshCart]);

  useEffect(() => {
    if (user) {
      setRecipient((prev) => prev || user.display_name || '');
      setPhone((prev) => prev || user.phone || '');
      setAddress((prev) => prev || user.default_address || '');
    }
  }, [user]);

  useEffect(() => {
    if (!policy) return;
    if (!areaCode && policy.shipping_rules?.areas?.length) {
      setAreaCode(policy.shipping_rules.areas[0].code);
    }
    if (method === 'Transfer' && !policy.allow_transfer && policy.allow_cod) {
      setMethod('COD');
    } else if (method === 'COD' && !policy.allow_cod && policy.allow_transfer) {
      setMethod('Transfer');
    }
  }, [policy, areaCode, method]);

  if (loading) {
    return <div className="mx-auto max-w-5xl px-4 py-20 text-center text-sm text-neutral-400">Loading checkout...</div>;
  }

  if (!user || user.role !== 'Customer') {
    return (
      <div className="mx-auto max-w-md px-4 py-24 text-center">
        <h1 className="text-xl font-bold text-neutral-950">Customer sign-in required</h1>
        <p className="mt-2 text-sm text-neutral-500">
          Please sign in with a customer account to review shipping and place an order.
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

  if (cart.items.length === 0) {
    return (
      <div className="mx-auto max-w-md px-4 py-24 text-center">
        <h1 className="text-xl font-bold text-neutral-950">Your cart is empty</h1>
        <p className="mt-2 text-sm text-neutral-500">
          Add at least one fan variant before proceeding to checkout.
        </p>
        <Link
          to="/"
          className="mt-5 inline-flex rounded-xl bg-neutral-950 px-5 py-2.5 text-sm font-semibold text-white"
        >
          Explore collection
        </Link>
      </div>
    );
  }

  const areas = policy?.shipping_rules?.areas || [];
  const selectedArea = areas.find((a) => a.code === areaCode) || areas[0];
  const shippingFee = selectedArea
    ? selectedArea.fee
    : policy?.shipping_rules?.defaultFee ?? 35000;
  const total = cart.subtotal + shippingFee;

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ order: SalesOrder }>('/orders', {
        method: 'POST',
        body: JSON.stringify({
          recipient,
          phone,
          address,
          shipping_area: selectedArea?.code,
          payment_method: method,
        }),
      });
      await refreshCart();
      pushToast(`Order ${res.order.order_no} placed and stock reserved.`, 'success');
      if (method === 'Transfer') {
        navigate(`/orders/${res.order.order_no}/transfer`, { state: { order: res.order } });
      } else {
        navigate(`/orders/${res.order.order_no}/confirmed`, { state: { order: res.order } });
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to place order.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8 py-10">
      <Link
        to="/"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-500 hover:text-neutral-950 mb-5"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Continue shopping
      </Link>

      <div className="mb-6">
        <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#0066FF]">
          C4 + S2 · CHECKOUT &amp; ATOMIC STOCK RESERVATION
        </p>
        <h1 className="mt-1 text-2xl sm:text-3xl font-extrabold tracking-tight text-neutral-950">
          Checkout
        </h1>
      </div>

      {error && (
        <div className="mb-6 flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <AlertCircle className="h-4.5 w-4.5 shrink-0 text-rose-600 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handlePlaceOrder} className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
        {/* Left: Delivery Details & Payment Method */}
        <div className="lg:col-span-7 space-y-6 rounded-3xl border border-neutral-200 bg-white p-6 sm:p-8 shadow-2xs">
          <div>
            <h2 className="text-[16px] font-bold text-neutral-950">1. Delivery Details</h2>
            <div className="mt-4 space-y-4">
              <div>
                <label className="block text-[12px] font-medium text-neutral-600 mb-1">Full name</label>
                <input
                  required
                  minLength={2}
                  value={recipient}
                  onChange={(e) => setRecipient(e.target.value)}
                  placeholder="Nguyen Minh Quan"
                  className="w-full rounded-xl border border-neutral-200 px-3.5 py-2.5 text-sm focus:border-[#0066FF] focus:ring-2 focus:ring-blue-100 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[12px] font-medium text-neutral-600 mb-1">
                    Phone number
                  </label>
                  <input
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="0908 123 456"
                    className="w-full rounded-xl border border-neutral-200 px-3.5 py-2.5 font-mono text-sm focus:border-[#0066FF] focus:ring-2 focus:ring-blue-100 focus:outline-none"
                  />
                </div>
                {areas.length > 0 && (
                  <div>
                    <label className="block text-[12px] font-medium text-neutral-600 mb-1">
                      Delivery zone
                    </label>
                    <select
                      value={selectedArea?.code || ''}
                      onChange={(e) => setAreaCode(e.target.value)}
                      className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2.5 text-sm focus:border-[#0066FF] focus:outline-none"
                    >
                      {areas.map((a) => (
                        <option key={a.code} value={a.code}>
                          {a.label} ({a.fee === 0 ? 'Free' : formatVnd(a.fee)})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[12px] font-medium text-neutral-600 mb-1">
                  Delivery address
                </label>
                <input
                  required
                  minLength={6}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="42 Street 12, Thao Dien Ward, Thu Duc City, HCMC"
                  className="w-full rounded-xl border border-neutral-200 px-3.5 py-2.5 text-sm focus:border-[#0066FF] focus:ring-2 focus:ring-blue-100 focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="border-t border-neutral-100 pt-6">
            <h2 className="text-[16px] font-bold text-neutral-950">2. Payment Method</h2>
            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {/* COD */}
              <label
                className={`flex flex-col rounded-2xl border p-4 transition ${
                  !policy?.allow_cod
                    ? 'border-neutral-100 bg-neutral-50 opacity-50 cursor-not-allowed'
                    : method === 'COD'
                    ? 'border-[#0066FF] bg-blue-50/60 ring-1 ring-[#0066FF] cursor-pointer'
                    : 'border-neutral-200 hover:border-neutral-300 cursor-pointer'
                }`}
              >
                <span className="flex items-center gap-2 text-[13.5px] font-semibold text-neutral-950">
                  <input
                    type="radio"
                    name="payment_method"
                    value="COD"
                    disabled={!policy?.allow_cod}
                    checked={method === 'COD'}
                    onChange={() => setMethod('COD')}
                    className="accent-[#0066FF]"
                  />
                  Cash on Delivery (COD)
                </span>
                <span className="mt-1 pl-5 text-[11.5px] text-neutral-500">
                  {policy?.allow_cod
                    ? 'Confirmed immediately. Pay the full order total on delivery.'
                    : 'Currently disabled by store policy.'}
                </span>
              </label>

              {/* Instant Bank Transfer (VietQR) */}
              <label
                className={`flex flex-col rounded-2xl border p-4 transition ${
                  !policy?.allow_transfer
                    ? 'border-neutral-100 bg-neutral-50 opacity-50 cursor-not-allowed'
                    : method === 'Transfer'
                    ? 'border-[#0066FF] bg-blue-50/60 ring-1 ring-[#0066FF] cursor-pointer'
                    : 'border-neutral-200 hover:border-neutral-300 cursor-pointer'
                }`}
              >
                <span className="flex items-center gap-2 text-[13.5px] font-semibold text-[#0066FF]">
                  <input
                    type="radio"
                    name="payment_method"
                    value="Transfer"
                    disabled={!policy?.allow_transfer}
                    checked={method === 'Transfer'}
                    onChange={() => setMethod('Transfer')}
                    className="accent-[#0066FF]"
                  />
                  Instant Bank Transfer (VietQR)
                </span>
                <span className="mt-1 pl-5 text-[11.5px] text-neutral-500">
                  {policy?.allow_transfer
                    ? 'Payment instructions appear after you place the order.'
                    : 'Currently disabled by store policy.'}
                </span>
              </label>
            </div>
          </div>
        </div>

        {/* Right: Order Summary */}
        <aside className="lg:col-span-5 rounded-3xl border border-neutral-200 bg-white p-6 sm:p-7 shadow-2xs sticky top-24">
          <h2 className="text-[16px] font-bold text-neutral-950">Order Summary</h2>

          <ul className="mt-4 divide-y divide-neutral-100 text-[13px]">
            {cart.items.map((item) => (
              <li key={item.sku} className="flex items-start justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="font-medium text-neutral-900">
                    {item.model_name} × {item.qty}
                  </p>
                  <p className="font-mono text-[11px] text-neutral-400">
                    {item.sku} · {item.finish}
                  </p>
                </div>
                <span className="font-mono font-semibold text-neutral-900 tabular-nums whitespace-nowrap">
                  {formatVnd(item.line_total)}
                </span>
              </li>
            ))}
          </ul>

          <div className="mt-2 border-t border-neutral-100 pt-3 space-y-2 text-[13px]">
            <div className="flex justify-between text-neutral-600">
              <span>Merchandise subtotal</span>
              <span className="font-mono tabular-nums">{formatVnd(cart.subtotal)}</span>
            </div>
            <div className="flex justify-between text-neutral-600">
              <span>Shipping fee</span>
              <span className="font-mono tabular-nums">
                {shippingFee === 0 ? 'Free' : formatVnd(shippingFee)}
              </span>
            </div>
          </div>

          <div className="mt-4 border-t border-neutral-200 pt-4 flex items-center justify-between">
            <span className="text-[15px] font-bold text-neutral-950">Total due</span>
            <span className="font-mono text-[22px] font-extrabold text-[#0066FF] tabular-nums">
              {formatVnd(total)}
            </span>
          </div>

          <button
            type="submit"
            disabled={busy || cart.hasIssues}
            className="mt-5 w-full rounded-xl bg-neutral-950 py-3.5 text-[14px] font-semibold text-white hover:bg-neutral-800 disabled:bg-neutral-300 transition"
          >
            {busy ? 'Reserving stock & saving order...' : 'Place order'}
          </button>

          <div className="mt-4 flex items-start gap-2 rounded-xl bg-neutral-50 border border-neutral-100 p-3 text-[11.5px] text-neutral-500">
            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
            <span>
              Policy snapshot #{policy?.policy_id ?? 1} locked at purchase: {policy?.return_days ?? 7}-day whole-order return window from delivery. Stock is atomically reserved on submission (S2).
            </span>
          </div>
        </aside>
      </form>
    </div>
  );
}
