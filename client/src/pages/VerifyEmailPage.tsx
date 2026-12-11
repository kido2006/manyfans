import React, { useEffect, useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { CheckCircle2, AlertCircle, RefreshCw } from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api';
import { useStore } from '../context/StoreContext';

/**
 * 4.4.1.8 Email Verification result page (S1) — matches Figma screenshot (120_87.png):
 * "Email verified" + "This link no longer works" with "Send a new link"
 */
export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { openAuth, pushToast } = useStore();
  const token = params.get('token') || '';

  const [state, setState] = useState<'loading' | 'verified' | 'error'>('loading');
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState('');
  const [resending, setResending] = useState(false);
  const [resentUrl, setResentUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!token) {
      setState('error');
      setMessage('The verification link is missing or incomplete.');
      return;
    }
    let cancelled = false;
    apiFetch<{ verified: boolean; email: string; message: string }>('/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ token }),
    })
      .then((res) => {
        if (!cancelled) {
          setState('verified');
          setEmail(res.email);
          setMessage(res.message);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setState('error');
          if (err instanceof ApiError) {
            setMessage(err.message);
            const det = err.details as { email?: string } | undefined;
            if (det?.email) setEmail(det.email);
          } else {
            setMessage('This link no longer works.');
          }
        }
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleSendNew = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setResending(true);
    setResentUrl(null);
    try {
      const res = await apiFetch<{ message: string; devVerifyUrl?: string }>('/auth/resend-verification', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim() }),
      });
      pushToast(res.message, 'success');
      if (res.devVerifyUrl) setResentUrl(res.devVerifyUrl);
    } catch (err) {
      pushToast(err instanceof ApiError ? err.message : 'Failed to send a new link.', 'error');
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="mx-auto max-w-lg px-4 py-20">
      <div className="rounded-3xl border border-neutral-200 bg-white p-8 shadow-sm">
        <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#0066FF]">
          S1 · EMAIL VERIFICATION
        </p>

        {state === 'loading' && (
          <div className="mt-4 py-8 text-center text-sm text-neutral-500">
            Verifying your single-use activation link...
          </div>
        )}

        {state === 'verified' && (
          <div className="mt-3">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="h-6 w-6 text-emerald-600" />
              <h1 className="text-2xl font-bold tracking-tight text-neutral-950">Email verified</h1>
            </div>
            <p className="mt-3 text-sm text-neutral-600 leading-relaxed">
              {message || 'Your account is active. Sign in with the email and password you used to register.'}
            </p>
            {email && (
              <p className="mt-2 font-mono text-xs text-neutral-400">Account: {email}</p>
            )}
            <button
              onClick={() => {
                navigate('/');
                openAuth('signin');
              }}
              className="mt-6 w-full rounded-xl bg-neutral-950 py-3 text-sm font-semibold text-white hover:bg-neutral-800 transition"
            >
              Go to sign in
            </button>
          </div>
        )}

        {state === 'error' && (
          <div className="mt-3">
            <div className="flex items-center gap-2.5">
              <AlertCircle className="h-6 w-6 text-amber-600" />
              <h1 className="text-2xl font-bold tracking-tight text-neutral-950">
                This link no longer works
              </h1>
            </div>
            <p className="mt-3 text-sm text-neutral-600 leading-relaxed">{message}</p>

            <form onSubmit={handleSendNew} className="mt-6 space-y-3">
              <div>
                <label className="block text-xs font-medium text-neutral-600 mb-1">
                  Registered email address
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-xl border border-neutral-200 px-3.5 py-2.5 text-sm focus:border-[#0066FF] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={resending}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#0066FF] py-3 text-sm font-semibold text-white hover:bg-[#0052CC] disabled:opacity-50 transition"
              >
                <RefreshCw className={`h-4 w-4 ${resending ? 'animate-spin' : ''}`} />
                {resending ? 'Sending...' : 'Send a new link'}
              </button>
            </form>

            {resentUrl && (
              <button
                onClick={() => navigate(resentUrl)}
                className="mt-3 w-full rounded-xl border border-blue-200 bg-blue-50 py-2.5 text-xs font-semibold text-[#0066FF] hover:bg-blue-100"
              >
                Open newly generated link (Dev Sandbox)
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
