import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { X, Minus, Plus, ArrowRight, ShoppingBag, AlertTriangle } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { formatVnd } from '../lib/format';

/**
 * 4.4.1.6 Shopping Cart slide-over drawer (C3) — matches Figma screenshot (5_113.png)
 */
export function CartDrawer() {
  const { cart, cartOpen, setCartOpen, updateCartQty, removeCartItem } = useStore();
  const navigate = useNavigate();

  useEffect(() => {
    if (!cartOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCartOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cartOpen, setCartOpen]);

  if (!cartOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/35 backdrop-blur-[2px]"
      onClick={() => setCartOpen(false)}
      role="dialog"
      aria-modal="true"
      aria-label="Shopping Cart"
    >
      <div
        className="flex h-full w-full max-w-[430px] flex-col bg-white shadow-2xl border-l border-neutral-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-5 border-b border-neutral-100">
          <h2 className="text-lg font-bold tracking-tight text-neutral-950 tabular-nums">
            Your Cart ({cart.itemCount})
          </h2>
          <button
            onClick={() => setCartOpen(false)}
            className="rounded-full p-1.5 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-800"
            aria-label="Close cart"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        {/* Shipping notice matching Figma */}
        <div className="px-6 pt-4">
          <div className="rounded-xl border border-blue-100 bg-blue-50/70 px-3.5 py-2.5 text-[12.5px] font-medium text-[#0066FF]">
            Shipping is calculated at checkout.
          </div>
        </div>

        {/* Cart items */}
        <div className="flex-1 overflow-y-auto px-6 py-4">
          {cart.items.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center py-12">
              <div className="rounded-2xl bg-neutral-100 p-4 text-neutral-400">
                <ShoppingBag className="h-7 w-7" />
              </div>
              <p className="mt-4 text-sm font-semibold text-neutral-900">Your cart is empty</p>
              <p className="mt-1 text-xs text-neutral-500 max-w-[240px]">
                Add an architectural fan variant from the catalogue to begin checkout.
              </p>
              <button
                onClick={() => setCartOpen(false)}
                className="mt-5 rounded-xl bg-neutral-950 px-4 py-2 text-xs font-semibold text-white"
              >
                Explore collection
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-neutral-100">
              {cart.items.map((item) => (
                <li key={item.sku} className="py-4 first:pt-1">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <img
                        src={item.image}
                        alt={item.model_name}
                        className="h-14 w-14 rounded-xl object-cover bg-neutral-100 shrink-0 border border-neutral-200/70"
                      />
                      <div className="min-w-0">
                        <p className="text-[13.5px] font-semibold text-neutral-950 leading-snug">
                          {item.model_name} ({item.finish})
                        </p>
                        <p className="mt-0.5 text-[11.5px] font-mono text-neutral-400">
                          {item.sku} ·{' '}
                          {item.active && item.available > 0 ? (
                            <span className="text-emerald-600 font-sans font-medium">
                              In stock ({item.available})
                            </span>
                          ) : (
                            <span className="text-rose-600 font-sans font-medium">Unavailable</span>
                          )}
                        </p>

                        <div className="mt-2.5 flex items-center gap-3">
                          <div className="inline-flex items-center rounded-lg border border-neutral-200 bg-neutral-50">
                            <button
                              onClick={() => updateCartQty(item.sku, item.qty - 1)}
                              className="px-2 py-1 text-neutral-600 hover:text-neutral-950"
                              aria-label="Decrease quantity"
                            >
                              <Minus className="h-3 w-3" />
                            </button>
                            <span className="min-w-[28px] text-center font-mono text-xs font-semibold tabular-nums">
                              {item.qty}
                            </span>
                            <button
                              onClick={() => updateCartQty(item.sku, item.qty + 1)}
                              disabled={!item.active || item.qty >= item.available}
                              className="px-2 py-1 text-neutral-600 hover:text-neutral-950 disabled:opacity-35"
                              aria-label="Increase quantity"
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                          </div>

                          <button
                            onClick={() => removeCartItem(item.sku)}
                            className="text-[12px] font-medium text-neutral-400 hover:text-rose-600 transition"
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    </div>

                    <p className="font-mono text-[13px] font-bold text-neutral-950 tabular-nums whitespace-nowrap">
                      {formatVnd(item.line_total)}
                    </p>
                  </div>

                  {item.issue && (
                    <div className="mt-2 flex items-center gap-1.5 rounded-lg bg-rose-50 px-2.5 py-1.5 text-[11.5px] text-rose-700">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      <span>{item.issue}</span>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}

          {cart.items.length > 0 && (
            <p className="mt-3 text-[11.5px] font-medium text-amber-600">
              Stock is reserved when you place the order (S2).
            </p>
          )}
        </div>

        {/* Footer */}
        <div className="border-t border-neutral-200 px-6 py-5 bg-white">
          <div className="flex items-center justify-between">
            <span className="text-[14px] font-semibold text-neutral-900">Merchandise subtotal</span>
            <span className="font-mono text-[17px] font-bold text-neutral-950 tabular-nums">
              {formatVnd(cart.subtotal)}
            </span>
          </div>

          <button
            disabled={cart.items.length === 0 || cart.hasIssues}
            onClick={() => {
              setCartOpen(false);
              navigate('/checkout');
            }}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-neutral-950 px-5 py-3 text-[13.5px] font-semibold text-white hover:bg-neutral-800 disabled:bg-neutral-300 transition"
          >
            Proceed to checkout
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
