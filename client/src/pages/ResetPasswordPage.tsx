import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, AlertCircle } from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api';
import { useStore } from '../context/StoreContext';

/**
 * 4.4.1.11b Set a new password page (U4) — matches Figma screenshot (120_100.png)
 */
export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { openAuth } = useStore();
  const token = params.get('token') || '';

  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!token) {
      setError('Reset link token is missing. Please request a new reset email.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      await apiFetch('/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token, password }),
      });
      setDone(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to reset password.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-[440px] px-4 py-20">
      <div className="rounded-3xl border border-neutral-200 bg-white p-8 shadow-sm">
        <p className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-neutral-400">
          U4 · SET NEW PASSWORD
        </p>
        <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-neutral-950">
          Set a new password
        </h1>
        <p className="mt-1.5 text-[13px] text-neutral-500 leading-relaxed">
          Choose a new password to restore access to your account.
        </p>

        {done ? (
          <div className="mt-6 space-y-4">
            <div className="flex items-start gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600 mt-0.5" />
              <span>Your password has been updated and previous sessions were cleared.</span>
            </div>
            <button
              onClick={() => {
                navigate('/');
                openAuth('signin');
              }}
              className="w-full rounded-xl bg-neutral-950 py-3 text-sm font-semibold text-white hover:bg-neutral-800"
            >
              Sign in with new password
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-800">
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" />
                <span>{error}</span>
              </div>
            )}
            <div>
              <label className="block text-[12.5px] font-medium text-neutral-700 mb-1.5">
                New password
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 8 characters"
                className="w-full rounded-xl border border-neutral-200 px-3.5 py-2.5 text-sm focus:border-[#0066FF] focus:ring-2 focus:ring-blue-100 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[12.5px] font-medium text-neutral-700 mb-1.5">
                Confirm new password
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                placeholder="Repeat your new password"
                className="w-full rounded-xl border border-neutral-200 px-3.5 py-2.5 text-sm focus:border-[#0066FF] focus:ring-2 focus:ring-blue-100 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-[#0066FF] py-3 text-sm font-semibold text-white hover:bg-[#0052CC] disabled:opacity-50 transition"
            >
              {busy ? 'Saving...' : 'Save new password'}
            </button>
            <div className="text-center pt-1">
              <button
                type="button"
                onClick={() => {
                  navigate('/');
                  openAuth('signin');
                }}
                className="inline-flex items-center gap-1 text-xs font-medium text-neutral-500 hover:text-neutral-950"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Back to sign in
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
