import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch, ApiError } from '../lib/api';
import { CartState, StorePolicy } from '../types';
import { useAuth } from './AuthContext';

export type AuthModalMode = 'signin' | 'register' | 'forgot' | null;

export interface ToastItem {
  id: number;
  message: string;
  tone: 'success' | 'error' | 'info';
}

interface StoreContextValue {
  cart: CartState;
  policy: StorePolicy | null;
  compareIds: number[];
  cartOpen: boolean;
  compareOpen: boolean;
  authMode: AuthModalMode;
  authNotice: string | null;
  devOpen: boolean;
  toasts: ToastItem[];
  setCartOpen: (v: boolean) => void;
  setCompareOpen: (v: boolean) => void;
  setDevOpen: (v: boolean) => void;
  openAuth: (mode: Exclude<AuthModalMode, null>, notice?: string) => void;
  closeAuth: () => void;
  refreshCart: () => Promise<void>;
  refreshPolicy: () => Promise<void>;
  addToCart: (sku: string, qty?: number) => Promise<boolean>;
  updateCartQty: (sku: string, qty: number) => Promise<void>;
  removeCartItem: (sku: string) => Promise<void>;
  toggleCompare: (modelId: number, modelName?: string) => void;
  removeCompare: (modelId: number) => void;
  clearCompare: () => void;
  pushToast: (message: string, tone?: 'success' | 'error' | 'info') => void;
  dismissToast: (id: number) => void;
  pendingAddSku: string | null;
  flushPendingCartAdd: () => Promise<void>;
}

const emptyCart: CartState = { items: [], itemCount: 0, subtotal: 0, hasIssues: false };

const StoreContext = createContext<StoreContextValue | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [cart, setCart] = useState<CartState>(emptyCart);
  const [policy, setPolicy] = useState<StorePolicy | null>(null);
  const [compareIds, setCompareIds] = useState<number[]>([1, 2]); // Matches Figma header "Compare (2)" on arrival!
  const [cartOpen, setCartOpen] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  const [authMode, setAuthMode] = useState<AuthModalMode>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [devOpen, setDevOpen] = useState(false);
  const [pendingAddSku, setPendingAddSku] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const pushToast = useCallback((message: string, tone: 'success' | 'error' | 'info' = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const refreshPolicy = useCallback(async () => {
    try {
      const res = await apiFetch<{ policy: StorePolicy }>('/policy/active');
      setPolicy(res.policy);
    } catch {
      // ignore initial error
    }
  }, []);

  const refreshCart = useCallback(async () => {
    if (!user || user.role !== 'Customer') {
      setCart(emptyCart);
      return;
    }
    try {
      const res = await apiFetch<CartState>('/cart');
      setCart(res);
    } catch {
      setCart(emptyCart);
    }
  }, [user]);

  useEffect(() => {
    refreshPolicy();
  }, [refreshPolicy]);

  useEffect(() => {
    refreshCart();
  }, [refreshCart]);

  const openAuth = useCallback((mode: Exclude<AuthModalMode, null>, notice?: string) => {
    setAuthMode(mode);
    setAuthNotice(notice || null);
  }, []);

  const closeAuth = useCallback(() => {
    setAuthMode(null);
    setAuthNotice(null);
  }, []);

  const addToCart = useCallback(
    async (sku: string, qty = 1) => {
      if (!user) {
        setPendingAddSku(sku);
        openAuth('signin', 'Please sign in as a customer to add fans to your cart.');
        return false;
      }
      if (user.role !== 'Customer') {
        pushToast('Administrator accounts cannot place customer orders. Sign in with a customer account to test shopping.', 'info');
        return false;
      }
      try {
        const next = await apiFetch<CartState>('/cart/items', {
          method: 'POST',
          body: JSON.stringify({ sku, qty }),
        });
        setCart(next);
        setCartOpen(true);
        pushToast(`Added ${sku} to your cart.`, 'success');
        return true;
      } catch (err) {
        const msg = err instanceof ApiError ? err.message : 'Could not add item to cart.';
        pushToast(msg, 'error');
        return false;
      }
    },
    [user, openAuth, pushToast]
  );

  const flushPendingCartAdd = useCallback(async () => {
    if (!pendingAddSku) return;
    const sku = pendingAddSku;
    setPendingAddSku(null);
    try {
      const next = await apiFetch<CartState>('/cart/items', {
        method: 'POST',
        body: JSON.stringify({ sku, qty: 1 }),
      });
      setCart(next);
      setCartOpen(true);
      pushToast(`Added ${sku} to your cart.`, 'success');
    } catch (err) {
      if (err instanceof ApiError) pushToast(err.message, 'error');
    }
  }, [pendingAddSku, pushToast]);

  const updateCartQty = useCallback(
    async (sku: string, qty: number) => {
      try {
        const next = await apiFetch<CartState>(`/cart/items/${encodeURIComponent(sku)}`, {
          method: 'PATCH',
          body: JSON.stringify({ qty }),
        });
        setCart(next);
      } catch (err) {
        pushToast(err instanceof ApiError ? err.message : 'Could not update quantity.', 'error');
      }
    },
    [pushToast]
  );

  const removeCartItem = useCallback(
    async (sku: string) => {
      try {
        const next = await apiFetch<CartState>(`/cart/items/${encodeURIComponent(sku)}`, {
          method: 'DELETE',
        });
        setCart(next);
        pushToast(`Removed ${sku} from cart.`, 'info');
      } catch (err) {
        pushToast(err instanceof ApiError ? err.message : 'Could not remove item.', 'error');
      }
    },
    [pushToast]
  );

  const toggleCompare = useCallback(
    (modelId: number, modelName?: string) => {
      setCompareIds((prev) => {
        if (prev.includes(modelId)) {
          return prev.filter((id) => id !== modelId);
        }
        if (prev.length >= 3) {
          pushToast('You can compare up to 3 distinct fan models at once (C2).', 'info');
          return prev;
        }
        if (modelName) pushToast(`Added ${modelName} to comparison.`, 'info');
        return [...prev, modelId];
      });
    },
    [pushToast]
  );

  const removeCompare = useCallback((modelId: number) => {
    setCompareIds((prev) => prev.filter((id) => id !== modelId));
  }, []);

  const clearCompare = useCallback(() => setCompareIds([]), []);

  return (
    <StoreContext.Provider
      value={{
        cart,
        policy,
        compareIds,
        cartOpen,
        compareOpen,
        authMode,
        authNotice,
        devOpen,
        toasts,
        setCartOpen,
        setCompareOpen,
        setDevOpen,
        openAuth,
        closeAuth,
        refreshCart,
        refreshPolicy,
        addToCart,
        updateCartQty,
        removeCartItem,
        toggleCompare,
        removeCompare,
        clearCompare,
        pushToast,
        dismissToast,
        pendingAddSku,
        flushPendingCartAdd,
      }}
    >
      {children}
    </StoreContext.Provider>
  );
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used within StoreProvider');
  return ctx;
}
