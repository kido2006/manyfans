import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, AlertCircle } from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api';
import { User } from '../types';
import { useAuth } from '../context/AuthContext';
import { useStore } from '../context/StoreContext';

/**
 * 4.4.1.12 Personal Profile — U5 — matches Figma screenshot (2_285.png)
 */
export function ProfilePage() {
  const { user, setUser, loading } = useAuth();
  const { openAuth, pushToast } = useStore();

  const [displayName, setDisplayName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      setDisplayName(user.display_name || '');
      setPhone(user.phone || '');
      setAddress(user.default_address || '');
    }
  }, [user]);

  if (loading) {
    return <div className="mx-auto max-w-3xl px-4 py-20 text-center text-sm text-neutral-400">Loading profile...</div>;
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-md px-4 py-24 text-center">
        <h1 className="text-xl font-bold text-neutral-950">Sign in required</h1>
        <p className="mt-2 text-sm text-neutral-500">Sign in to view and update your personal profile.</p>
        <button
          onClick={() => openAuth('signin')}
          className="mt-5 rounded-xl bg-neutral-950 px-5 py-2.5 text-sm font-semibold text-white"
        >
          Sign in
        </button>
      </div>
    );
  }

  const dirty =
    displayName !== (user.display_name || '') ||
    phone !== (user.phone || '') ||
    address !== (user.default_address || '');

  const handleDiscard = () => {
    setDisplayName(user.display_name || '');
    setPhone(user.phone || '');
    setAddress(user.default_address || '');
    setError(null);
    pushToast('Discarded unsaved profile changes.', 'info');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ user: User; message: string }>('/auth/profile', {
        method: 'PUT',
        body: JSON.stringify({
          display_name: displayName,
          phone,
          default_address: address,
        }),
      });
      setUser(res.user);
      pushToast(res.message, 'success');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save profile.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-[780px] px-4 sm:px-6 py-12">
      <Link
        to={user.role === 'Administrator' ? '/admin/products' : '/'}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-500 hover:text-neutral-950 mb-5"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to {user.role === 'Administrator' ? 'Admin Console' : 'storefront'}
      </Link>

      <div className="rounded-3xl border border-neutral-200 bg-white p-7 sm:p-9 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-neutral-400">
              U5 · {user.role.toUpperCase()} ACCOUNT
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-neutral-950">
              Personal Profile — U5
            </h1>
          </div>
          <span className="inline-flex items-center rounded-full bg-emerald-50 px-3 py-1 font-mono text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200/80">
            Email verified
          </span>
        </div>

        {error && (
          <div className="mt-5 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSave} className="mt-7 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[12.5px] font-medium text-neutral-700 mb-1.5">
                Full name
              </label>
              <input
                type="text"
                required
                minLength={2}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full rounded-xl border border-neutral-200 px-3.5 py-2.5 text-sm focus:border-[#0066FF] focus:ring-2 focus:ring-blue-100 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[12.5px] font-medium text-neutral-700 mb-1.5">
                Phone number
              </label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="0908 123 456"
                className="w-full rounded-xl border border-neutral-200 px-3.5 py-2.5 font-mono text-sm focus:border-[#0066FF] focus:ring-2 focus:ring-blue-100 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-[12.5px] font-medium text-neutral-700 mb-1.5">
              Contact email
            </label>
            <input
              type="email"
              value={user.email}
              disabled
              className="w-full rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 text-sm text-neutral-500"
            />
            <p className="mt-1 text-[11.5px] text-neutral-400">
              Primary email for order updates &amp; warranty notices (cannot be altered directly).
            </p>
          </div>

          <div>
            <label className="block text-[12.5px] font-medium text-neutral-700 mb-1.5">
              Default delivery address
            </label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Floor 12, Bitexco Tower, 2 Hai Trieu, District 1, Ho Chi Minh City"
              className="w-full rounded-xl border border-neutral-200 px-3.5 py-2.5 text-sm focus:border-[#0066FF] focus:ring-2 focus:ring-blue-100 focus:outline-none"
            />
            <p className="mt-1 text-[11.5px] text-neutral-400">
              Applied automatically at Checkout (C4).
            </p>
          </div>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-neutral-100">
            <button
              type="button"
              disabled={!dirty || busy}
              onClick={handleDiscard}
              className="rounded-xl border border-neutral-200 bg-white px-4 py-2.5 text-[13px] font-semibold text-neutral-700 hover:bg-neutral-50 disabled:opacity-40 transition"
            >
              Discard changes
            </button>
            <button
              type="submit"
              disabled={!dirty || busy}
              className="rounded-xl bg-neutral-950 px-5 py-2.5 text-[13px] font-semibold text-white hover:bg-neutral-800 disabled:opacity-40 transition"
            >
              {busy ? 'Saving...' : 'Save profile'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
