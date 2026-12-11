import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FlaskConical, X, Mail, CreditCard, RefreshCw, ExternalLink, Trash2, Users } from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api';
import { DevEmail } from '../types';
import { formatDateTime, formatVnd } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { useStore } from '../context/StoreContext';
import { StatusBadge } from './StatusBadge';

interface PendingTransfer {
  order_no: string;
  total: number;
  recipient: string;
  placed_at: string;
}

interface PaymentAudit {
  audit_id: number;
  event_at: string;
  action: string;
  source_ref: string;
  new_value: Record<string, unknown> | null;
}

/**
 * Collapsible External Service Simulator Drawer (Email Service S1/U4 + Payment Service Webhook C4)
 * Lets developers & course evaluators test every external actor flow right inside the browser.
 */
export function DevSandboxDrawer() {
  const { devOpen, setDevOpen, pushToast } = useStore();
  const { login, user } = useAuth();
  const navigate = useNavigate();

  const [tab, setTab] = useState<'email' | 'payment' | 'accounts'>('email');
  const [emails, setEmails] = useState<DevEmail[]>([]);
  const [simFail, setSimFail] = useState(false);
  const [pending, setPending] = useState<PendingTransfer[]>([]);
  const [audit, setAudit] = useState<PaymentAudit[]>([]);
  const [loading, setLoading] = useState(false);
  const [disabled, setDisabled] = useState(false);

  // Manual webhook tester
  const [whOrder, setWhOrder] = useState('');
  const [whAmount, setWhAmount] = useState('');
  const [whRef, setWhRef] = useState('');
  const [whResult, setWhResult] = useState<string | null>(null);

  const loadSandbox = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{
        emailSim: { simulateFailure: boolean };
        emails: DevEmail[];
        pendingTransfers: PendingTransfer[];
        recentPaymentAudit: PaymentAudit[];
      }>('/dev/sandbox');
      setSimFail(res.emailSim.simulateFailure);
      setEmails(res.emails);
      setPending(res.pendingTransfers);
      setAudit(res.recentPaymentAudit);
      if (res.pendingTransfers[0] && !whOrder) {
        setWhOrder(res.pendingTransfers[0].order_no);
        setWhAmount(String(res.pendingTransfers[0].total));
        setWhRef(`VCB-${Date.now().toString().slice(-6)}`);
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setDisabled(true);
      }
    } finally {
      setLoading(false);
    }
  }, [whOrder]);

  useEffect(() => {
    if (devOpen) loadSandbox();
  }, [devOpen, loadSandbox]);

  if (disabled) return null;

  const toggleFail = async () => {
    const res = await apiFetch<{ simulateFailure: boolean }>('/dev/email-failure', {
      method: 'POST',
      body: JSON.stringify({ simulateFailure: !simFail }),
    });
    setSimFail(res.simulateFailure);
    pushToast(
      res.simulateFailure
        ? 'S1 Email Failure Simulation ON (registrations will stay Pending with Retry).'
        : 'S1 Email Failure Simulation OFF (emails deliver normally).',
      'info'
    );
  };

  const triggerWebhook = async (orderNo: string, amount: number, ref: string) => {
    setWhResult(null);
    try {
      const res = await apiFetch<{ outcome: string; message: string }>('/payments/webhook', {
        method: 'POST',
        body: JSON.stringify({ order_no: orderNo, amount, receipt_ref: ref }),
      });
      setWhResult(`[${res.outcome}] ${res.message}`);
      pushToast(res.message, res.outcome === 'verified' ? 'success' : 'info');
      await loadSandbox();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Webhook failed.';
      setWhResult(msg);
      pushToast(msg, 'error');
    }
  };

  const switchAccount = async (email: string, pw: string) => {
    try {
      const { user: u, redirectTo } = await login(email, pw);
      pushToast(`Switched to ${u.display_name} (${u.role}).`, 'success');
      setDevOpen(false);
      navigate(redirectTo);
    } catch (err) {
      pushToast(err instanceof ApiError ? err.message : 'Sign-in failed.', 'error');
    }
  };

  return (
    <>
      {!devOpen && (
        <button
          onClick={() => setDevOpen(true)}
          className="fixed bottom-4 right-4 z-40 hidden sm:inline-flex items-center gap-2 rounded-full border border-neutral-200 bg-white/95 backdrop-blur px-3.5 py-2 text-[12px] font-medium text-neutral-700 shadow-lg shadow-black/8 hover:border-neutral-400 hover:text-neutral-950 transition"
          title="Simulated Email Service (S1/U4) & Payment Webhook (C4)"
        >
          <FlaskConical className="h-3.5 w-3.5 text-[#0066FF]" />
          <span>Sandbox</span>
        </button>
      )}

      {devOpen && (
        <div
          className="fixed inset-0 z-[70] flex justify-start bg-black/30 backdrop-blur-[2px]"
          onClick={() => setDevOpen(false)}
        >
          <div
            className="flex h-full w-full max-w-[460px] flex-col bg-white shadow-2xl border-r border-neutral-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-neutral-200 px-5 py-4">
              <div className="flex items-center gap-2">
                <FlaskConical className="h-4.5 w-4.5 text-[#0066FF]" />
                <div>
                  <h3 className="text-sm font-bold text-neutral-950">External Services Sandbox</h3>
                  <p className="text-[11px] text-neutral-500">
                    Simulated Email (S1/U4) &amp; Payment Service (C4)
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  onClick={loadSandbox}
                  className="rounded-lg p-1.5 text-neutral-500 hover:bg-neutral-100"
                  title="Refresh"
                >
                  <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
                </button>
                <button
                  onClick={() => setDevOpen(false)}
                  className="rounded-lg p-1.5 text-neutral-500 hover:bg-neutral-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Tabs */}
            <div className="grid grid-cols-3 border-b border-neutral-200 bg-neutral-50 text-xs font-semibold">
              <button
                onClick={() => setTab('email')}
                className={`flex items-center justify-center gap-1.5 py-2.5 border-b-2 transition ${
                  tab === 'email' ? 'border-[#0066FF] text-[#0066FF] bg-white' : 'border-transparent text-neutral-500'
                }`}
              >
                <Mail className="h-3.5 w-3.5" />
                Email ({emails.length})
              </button>
              <button
                onClick={() => setTab('payment')}
                className={`flex items-center justify-center gap-1.5 py-2.5 border-b-2 transition ${
                  tab === 'payment' ? 'border-[#0066FF] text-[#0066FF] bg-white' : 'border-transparent text-neutral-500'
                }`}
              >
                <CreditCard className="h-3.5 w-3.5" />
                Payment ({pending.length})
              </button>
              <button
                onClick={() => setTab('accounts')}
                className={`flex items-center justify-center gap-1.5 py-2.5 border-b-2 transition ${
                  tab === 'accounts' ? 'border-[#0066FF] text-[#0066FF] bg-white' : 'border-transparent text-neutral-500'
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                Demo Users
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {tab === 'email' && (
                <>
                  <div className="flex items-center justify-between rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-2.5">
                    <div>
                      <p className="text-xs font-semibold text-neutral-900">Simulate S1 delivery failure</p>
                      <p className="text-[11px] text-neutral-500">Test the U1 Retry / Resend loop</p>
                    </div>
                    <button
                      onClick={toggleFail}
                      className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${
                        simFail ? 'bg-rose-600 text-white' : 'bg-neutral-200 text-neutral-700'
                      }`}
                    >
                      {simFail ? 'FAILING' : 'NORMAL'}
                    </button>
                  </div>

                  {emails.length > 0 && (
                    <div className="flex justify-end">
                      <button
                        onClick={async () => {
                          await apiFetch('/dev/emails', { method: 'DELETE' });
                          loadSandbox();
                        }}
                        className="inline-flex items-center gap-1 text-[11px] text-neutral-400 hover:text-rose-600"
                      >
                        <Trash2 className="h-3 w-3" /> Clear inbox
                      </button>
                    </div>
                  )}

                  {emails.length === 0 ? (
                    <p className="text-center text-xs text-neutral-400 py-10">No messages recorded yet.</p>
                  ) : (
                    emails.map((em) => (
                      <div key={em.email_id} className="rounded-xl border border-neutral-200 p-3.5 text-xs space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <StatusBadge label={em.status} />
                          <span className="font-mono text-[10.5px] text-neutral-400">
                            {formatDateTime(em.created_at)}
                          </span>
                        </div>
                        <p className="font-semibold text-neutral-950">{em.subject}</p>
                        <p className="font-mono text-[11px] text-neutral-500">To: {em.to_email}</p>
                        <p className="text-neutral-600 whitespace-pre-line leading-relaxed text-[11.5px]">
                          {em.body_text}
                        </p>
                        {em.error_message && (
                          <p className="text-rose-600 font-medium text-[11px]">{em.error_message}</p>
                        )}
                        {em.action_url && em.status === 'Sent' && (
                          <Link
                            to={em.action_url}
                            onClick={() => setDevOpen(false)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#0066FF] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#0052CC]"
                          >
                            Open link <ExternalLink className="h-3 w-3" />
                          </Link>
                        )}
                      </div>
                    ))
                  )}
                </>
              )}

              {tab === 'payment' && (
                <>
                  <div>
                    <p className="text-xs font-bold text-neutral-900 mb-2">
                      Awaiting bank transfer ({pending.length})
                    </p>
                    {pending.length === 0 ? (
                      <p className="rounded-xl border border-dashed border-neutral-200 p-4 text-xs text-neutral-400 text-center">
                        No unpaid bank-transfer orders.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {pending.map((p) => (
                          <div key={p.order_no} className="rounded-xl border border-neutral-200 p-3 text-xs space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="font-mono font-bold text-[#0066FF]">{p.order_no}</span>
                              <span className="font-mono font-bold">{formatVnd(p.total)}</span>
                            </div>
                            <p className="text-[11px] text-neutral-500">{p.recipient}</p>
                            <div className="flex flex-wrap gap-1.5">
                              <button
                                onClick={() =>
                                  triggerWebhook(
                                    p.order_no,
                                    p.total,
                                    `VCB-${p.order_no.slice(-4)}-${Date.now().toString().slice(-4)}`
                                  )
                                }
                                className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                              >
                                Send Exact Match
                              </button>
                              <button
                                onClick={() =>
                                  triggerWebhook(
                                    p.order_no,
                                    Math.max(1000, p.total - 100000),
                                    `VCB-SHORT-${Date.now().toString().slice(-4)}`
                                  )
                                }
                                className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100"
                              >
                                Test Shortfall (-100k)
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="border-t border-neutral-200 pt-4 space-y-2.5">
                    <p className="text-xs font-bold text-neutral-900">
                      Custom Webhook Payload{' '}
                      <code className="ml-1 rounded bg-neutral-100 px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-neutral-600">
                        POST /api/payments/webhook
                      </code>
                    </p>
                    <input
                      value={whOrder}
                      onChange={(e) => setWhOrder(e.target.value)}
                      placeholder="Order ref (e.g. MF-2026-0851)"
                      className="w-full rounded-lg border border-neutral-200 px-3 py-1.5 font-mono text-xs"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="number"
                        value={whAmount}
                        onChange={(e) => setWhAmount(e.target.value)}
                        placeholder="Amount VND"
                        className="rounded-lg border border-neutral-200 px-3 py-1.5 font-mono text-xs"
                      />
                      <input
                        value={whRef}
                        onChange={(e) => setWhRef(e.target.value)}
                        placeholder="Receipt ref"
                        className="rounded-lg border border-neutral-200 px-3 py-1.5 font-mono text-xs"
                      />
                    </div>
                    <button
                      onClick={() => triggerWebhook(whOrder, Number(whAmount), whRef)}
                      className="w-full rounded-lg bg-neutral-950 py-2 text-xs font-semibold text-white hover:bg-neutral-800"
                    >
                      Dispatch Webhook
                    </button>
                    {whResult && (
                      <div className="rounded-lg bg-neutral-100 p-2.5 font-mono text-[11px] text-neutral-800">
                        {whResult}
                      </div>
                    )}
                  </div>

                  {audit.length > 0 && (
                    <div className="border-t border-neutral-200 pt-4 space-y-1.5">
                      <p className="text-xs font-bold text-neutral-900">Recent Payment Audit Events</p>
                      {audit.map((a) => (
                        <div key={a.audit_id} className="rounded-lg bg-neutral-50 border border-neutral-100 p-2 text-[11px] font-mono">
                          <span className="font-bold text-neutral-900">{a.action}</span> · {a.source_ref}
                          <div className="text-neutral-500 text-[10px]">{formatDateTime(a.event_at)}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}

              {tab === 'accounts' && (
                <div className="space-y-2.5 text-xs">
                  <p className="text-neutral-500 leading-relaxed">
                    Current session: <strong className="text-neutral-900">{user ? `${user.email} (${user.role})` : 'Signed out (Visitor)'}</strong>
                  </p>
                  {[
                    {
                      label: 'Administrator — Nguyen Minh Khoi',
                      email: 'khoi.nguyen@manyfans.vn',
                      pw: 'Admin@12345',
                      note: 'Full Admin Console (A1–A7). Last active admin.',
                    },
                    {
                      label: 'Customer — Nguyen Minh Quan',
                      email: 'minhquan@manyfans.vn',
                      pw: 'Customer@123',
                      note: 'Cart (2) pre-filled + 5 orders across all stages (incl. C7 return-eligible MF-2026-0842).',
                    },
                    {
                      label: 'Customer — Tran Quoc Bao',
                      email: 'bao.tran@gmail.com',
                      pw: 'Customer@123',
                      note: 'Owns delivered COD order MF-2026-0841 & submitted return MF-2026-0833.',
                    },
                  ].map((acc) => (
                    <div key={acc.email} className="rounded-xl border border-neutral-200 p-3.5 space-y-1.5">
                      <p className="font-bold text-neutral-950">{acc.label}</p>
                      <p className="font-mono text-[11px] text-neutral-500">
                        {acc.email} / {acc.pw}
                      </p>
                      <p className="text-[11px] text-neutral-600">{acc.note}</p>
                      <button
                        onClick={() => switchAccount(acc.email, acc.pw)}
                        className="mt-1 rounded-lg bg-neutral-950 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-neutral-800"
                      >
                        Sign in instantly
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
