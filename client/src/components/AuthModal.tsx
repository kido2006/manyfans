import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { X, ArrowLeft, ArrowRight, RefreshCw, CheckCircle2, AlertCircle } from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useStore } from '../context/StoreContext';

/**
 * Combined clean modal for:
 * - 4.4.1.7 Customer Registration (+ S1 verification email + Retry loop from sd U1!)
 * - 4.4.1.9 Sign In
 * - 4.4.1.11a Reset Password request
 */
export function AuthModal() {
  const { authMode, authNotice, openAuth, closeAuth, pushToast, flushPendingCartAdd, setDevOpen } =
    useStore();
  const { login } = useAuth();
  const navigate = useNavigate();

  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingResendEmail, setPendingResendEmail] = useState<string | null>(null);

  // Registration result state (supports both happy path & S1 email failure retry loop!)
  const [regResult, setRegResult] = useState<{
    email: string;
    emailSent: boolean;
    message: string;
    devVerifyUrl?: string;
  } | null>(null);

  // Forgot password result state
  const [forgotResult, setForgotResult] = useState<{
    message: string;
    devResetUrl?: string;
  } | null>(null);

  useEffect(() => {
    setError(null);
    setPendingResendEmail(null);
    setRegResult(null);
    setForgotResult(null);
  }, [authMode]);

  useEffect(() => {
    if (!authMode) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeAuth();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [authMode, closeAuth]);

  if (!authMode) return null;

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setPendingResendEmail(null);
    try {
      const { user, redirectTo } = await login(email, password);
      closeAuth();
      pushToast(`Welcome back, ${user.display_name}.`, 'success');
      if (user.role === 'Customer') {
        await flushPendingCartAdd();
      } else {
        navigate(redirectTo);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        if (err.code === 'ACCOUNT_PENDING') {
          setPendingResendEmail(email);
        }
      } else {
        setError('Unable to sign in right now.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{
        email: string;
        emailSent: boolean;
        message: string;
        devVerifyUrl?: string;
      }>('/auth/register', {
        method: 'POST',
        body: JSON.stringify({ display_name: displayName, email, password }),
      });
      setRegResult(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Registration failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleResend = async (targetEmail: string) => {
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{
        emailSent: boolean;
        message: string;
        devVerifyUrl?: string;
      }>('/auth/resend-verification', {
        method: 'POST',
        body: JSON.stringify({ email: targetEmail }),
      });
      setRegResult({
        email: targetEmail,
        emailSent: res.emailSent,
        message: res.message,
        devVerifyUrl: res.devVerifyUrl,
      });
      pushToast(res.message, 'success');
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to resend verification email.';
      setError(msg);
      if (regResult) {
        setRegResult({ ...regResult, emailSent: false, message: msg });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ message: string; devResetUrl?: string }>('/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      setForgotResult(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to send reset link.');
    } finally {
      setBusy(false);
    }
  };

  const quickFill = async (demoEmail: string, demoPw: string) => {
    setEmail(demoEmail);
    setPassword(demoPw);
    setBusy(true);
    setError(null);
    try {
      const { user, redirectTo } = await login(demoEmail, demoPw);
      closeAuth();
      pushToast(`Signed in as ${user.display_name} (${user.role}).`, 'success');
      if (user.role === 'Customer') {
        await flushPendingCartAdd();
      } else {
        navigate(redirectTo);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Demo login failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[2px] p-4"
      onClick={closeAuth}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="relative w-full max-w-[420px] rounded-3xl border border-neutral-200 bg-white p-7 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={closeAuth}
          className="absolute right-4 top-4 rounded-full p-1.5 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
          aria-label="Close"
        >
          <X className="h-4.5 w-4.5" />
        </button>

        {/* SIGN IN (4.4.1.9) */}
        {authMode === 'signin' && (
          <div>
            <p className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-neutral-400">
              U2 · SIGN IN
            </p>
            <h2 className="mt-1 text-[22px] font-bold tracking-tight text-neutral-950">
              Welcome back to ManyFans
            </h2>

            {authNotice && (
              <div className="mt-3 rounded-xl border border-blue-100 bg-blue-50 px-3 py-2 text-[12.5px] text-[#0066FF]">
                {authNotice}
              </div>
            )}

            {error && (
              <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-[12.5px] text-rose-800 space-y-2">
                <div className="flex items-start gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-600" />
                  <span>{error}</span>
                </div>
                {pendingResendEmail && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleResend(pendingResendEmail)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-white border border-rose-200 px-2.5 py-1 text-xs font-semibold text-rose-800 hover:bg-rose-100"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Resend verification email
                  </button>
                )}
              </div>
            )}

            <form onSubmit={handleSignIn} className="mt-5 space-y-4">
              <div>
                <label className="block text-[12.5px] font-medium text-neutral-700 mb-1.5">Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="minhquan@manyfans.vn"
                  className="w-full rounded-xl border border-neutral-200 px-3.5 py-2.5 text-[13.5px] focus:border-[#0066FF] focus:ring-2 focus:ring-blue-100 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[12.5px] font-medium text-neutral-700 mb-1.5">Password</label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full rounded-xl border border-neutral-200 px-3.5 py-2.5 text-[13.5px] focus:border-[#0066FF] focus:ring-2 focus:ring-blue-100 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => openAuth('forgot')}
                  className="mt-1.5 text-[12px] text-neutral-500 hover:text-[#0066FF] transition"
                >
                  Forgot password?
                </button>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-xl bg-neutral-950 py-3 text-[13.5px] font-semibold text-white hover:bg-neutral-800 disabled:opacity-50 transition"
              >
                {busy ? 'Signing in...' : 'Sign in'}
              </button>
            </form>

            <div className="mt-4 text-center">
              <button
                type="button"
                onClick={() => openAuth('register')}
                className="inline-flex items-center gap-1 text-[12.5px] font-medium text-[#0066FF] hover:underline"
              >
                Don’t have an account? Register now
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Instant demo accounts helper */}
            <div className="mt-5 border-t border-neutral-100 pt-4">
              <p className="font-mono text-[10px] uppercase tracking-wider text-neutral-400 mb-2">
                Quick demo access
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => quickFill('minhquan@manyfans.vn', 'Customer@123')}
                  className="rounded-lg border border-neutral-200 bg-neutral-50 px-2.5 py-1.5 text-[11.5px] font-medium text-neutral-700 hover:bg-neutral-100 transition text-left"
                >
                  <span className="block font-semibold text-neutral-950">Customer</span>
                  <span className="text-[10.5px] text-neutral-400 truncate block">minhquan@manyfans.vn</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => quickFill('khoi.nguyen@manyfans.vn', 'Admin@12345')}
                  className="rounded-lg border border-neutral-200 bg-neutral-50 px-2.5 py-1.5 text-[11.5px] font-medium text-neutral-700 hover:bg-neutral-100 transition text-left"
                >
                  <span className="block font-semibold text-neutral-950">Administrator</span>
                  <span className="text-[10.5px] text-neutral-400 truncate block">khoi.nguyen@manyfans.vn</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* REGISTER (4.4.1.7 + S1 Retry loop) */}
        {authMode === 'register' && (
          <div>
            <p className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-neutral-400">
              U1 + S1 · REGISTER &amp; EMAIL VERIFICATION
            </p>
            <h2 className="mt-1 text-[22px] font-bold tracking-tight text-neutral-950">
              Create a customer account
            </h2>

            {error && !regResult && (
              <div className="mt-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-[12.5px] text-rose-800">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-600" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleRegister} className="mt-5 space-y-3.5">
              <div>
                <label className="block text-[12.5px] font-medium text-neutral-700 mb-1">Full name</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Nguyen Minh Quan"
                  className="w-full rounded-xl border border-neutral-200 px-3.5 py-2.5 text-[13.5px] focus:border-[#0066FF] focus:ring-2 focus:ring-blue-100 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[12.5px] font-medium text-neutral-700 mb-1">Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-xl border border-neutral-200 px-3.5 py-2.5 text-[13.5px] focus:border-[#0066FF] focus:ring-2 focus:ring-blue-100 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[12.5px] font-medium text-neutral-700 mb-1">Password</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="w-full rounded-xl border border-neutral-200 px-3.5 py-2.5 text-[13.5px] focus:border-[#0066FF] focus:ring-2 focus:ring-blue-100 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-xl bg-neutral-950 py-3 text-[13.5px] font-semibold text-white hover:bg-neutral-800 disabled:opacity-50 transition"
              >
                {busy ? 'Creating account...' : 'Create account'}
              </button>
            </form>

            {/* S1 Notice / Retry loop matching sd U1! */}
            {regResult ? (
              <div
                className={`mt-4 rounded-xl border p-3.5 text-[12.5px] ${
                  regResult.emailSent
                    ? 'border-blue-200 bg-blue-50 text-blue-900'
                    : 'border-amber-200 bg-amber-50 text-amber-900'
                }`}
              >
                <p className="font-mono text-[11px] font-bold flex items-center gap-1.5">
                  {regResult.emailSent ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#0066FF]" />
                  ) : (
                    <AlertCircle className="h-3.5 w-3.5 text-amber-600" />
                  )}
                  S1 · Email Verification ({regResult.emailSent ? 'Sent' : 'Delivery failed — Account Pending'})
                </p>
                <p className="mt-1 leading-relaxed">{regResult.message}</p>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {regResult.devVerifyUrl && (
                    <Link
                      to={regResult.devVerifyUrl}
                      onClick={closeAuth}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#0066FF] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0052CC]"
                    >
                      Open verification link
                      <ArrowRight className="h-3 w-3" />
                    </Link>
                  )}
                  {!regResult.emailSent && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleResend(regResult.email)}
                      className="inline-flex items-center gap-1 rounded-lg bg-neutral-950 px-3 py-1.5 text-xs font-semibold text-white hover:bg-neutral-800"
                    >
                      <RefreshCw className="h-3 w-3" />
                      Retry sending email
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      closeAuth();
                      setDevOpen(true);
                    }}
                    className="rounded-lg border border-current/20 bg-white/70 px-2.5 py-1.5 text-xs font-medium"
                  >
                    Open Dev Inbox
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-4 rounded-xl border border-blue-100 bg-blue-50/60 px-3.5 py-2.5 text-[12px] text-[#0066FF]">
                <span className="font-semibold block">S1 · Email Verification</span>
                A single-use verification link will be sent to activate your pending account.
              </div>
            )}

            <div className="mt-4 text-center">
              <button
                type="button"
                onClick={() => openAuth('signin')}
                className="inline-flex items-center gap-1 text-[12.5px] font-medium text-neutral-600 hover:text-neutral-950"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to sign in
              </button>
            </div>
          </div>
        )}

        {/* FORGOT PASSWORD (4.4.1.11a) */}
        {authMode === 'forgot' && (
          <div>
            <p className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-neutral-400">
              U4 · RESET PASSWORD
            </p>
            <h2 className="mt-1 text-[22px] font-bold tracking-tight text-neutral-950">
              Recover your password
            </h2>
            <p className="mt-1.5 text-[13px] text-neutral-500 leading-relaxed">
              Enter your registered email and we will send a secure password reset link.
            </p>

            {error && (
              <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[12.5px] text-rose-800">
                {error}
              </div>
            )}

            <form onSubmit={handleForgot} className="mt-5 space-y-4">
              <div>
                <label className="block text-[12.5px] font-medium text-neutral-700 mb-1.5">Account email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="minhquan@manyfans.vn"
                  className="w-full rounded-xl border border-neutral-200 px-3.5 py-2.5 text-[13.5px] focus:border-[#0066FF] focus:ring-2 focus:ring-blue-100 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-xl bg-[#0066FF] py-3 text-[13.5px] font-semibold text-white hover:bg-[#0052CC] disabled:opacity-50 transition"
              >
                {busy ? 'Sending...' : 'Send reset link'}
              </button>
            </form>

            {forgotResult && (
              <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-[12.5px] text-emerald-900">
                <p>{forgotResult.message}</p>
                {forgotResult.devResetUrl && (
                  <Link
                    to={forgotResult.devResetUrl}
                    onClick={closeAuth}
                    className="mt-2.5 inline-flex items-center gap-1 rounded-lg bg-[#0066FF] px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    Open reset link (Dev)
                    <ArrowRight className="h-3 w-3" />
                  </Link>
                )}
              </div>
            )}

            <div className="mt-4 text-center">
              <button
                type="button"
                onClick={() => openAuth('signin')}
                className="inline-flex items-center gap-1 text-[12.5px] font-medium text-neutral-600 hover:text-neutral-950"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to sign in
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
