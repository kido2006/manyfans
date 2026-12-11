import React, { useState } from 'react';
import { X, CheckCircle2 } from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api';
import { useStore } from '../context/StoreContext';

export function DossierModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { pushToast } = useStore();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  if (!open) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await apiFetch<{ message: string }>('/dossier', {
        method: 'POST',
        body: JSON.stringify({ name, email }),
      });
      setSent(true);
      pushToast(res.message, 'success');
    } catch (err) {
      pushToast(err instanceof ApiError ? err.message : 'Unable to send dossier.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[2px] p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="CAD/BIM Specification Package"
    >
      <div
        className="relative w-full max-w-md rounded-3xl border border-neutral-200 bg-white p-7 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          className="absolute right-4 top-4 rounded-full p-1.5 text-neutral-400 hover:bg-neutral-100"
        >
          <X className="h-4.5 w-4.5" />
        </button>
        <p className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[#0066FF]">
          SERIES 04 · ARCHITECTURAL DOSSIER
        </p>
        <h3 className="mt-1 text-xl font-bold text-neutral-950">CAD/BIM Specification Package</h3>
        {sent ? (
          <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
            <div className="flex items-center gap-2 font-semibold">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              Dossier delivered
            </div>
            <p className="mt-1 text-xs">
              We sent the Series 04 specification package to <strong>{email}</strong>.
            </p>
            <button
              onClick={() => {
                setSent(false);
                onClose();
              }}
              className="mt-3 rounded-xl bg-neutral-950 px-4 py-2 text-xs font-semibold text-white"
            >
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={submit} className="mt-4 space-y-3.5">
            <p className="text-xs text-neutral-500 leading-relaxed">
              Receive technical drawings, Revit/AutoCAD blocks, and acoustic lab reports for all ManyFans architectural fans.
            </p>
            <input
              required
              minLength={2}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your name or studio"
              className="w-full rounded-xl border border-neutral-200 px-3.5 py-2.5 text-sm focus:border-[#0066FF] focus:outline-none"
            />
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="studio@example.com"
              className="w-full rounded-xl border border-neutral-200 px-3.5 py-2.5 text-sm focus:border-[#0066FF] focus:outline-none"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-[#0066FF] py-2.5 text-sm font-semibold text-white hover:bg-[#0052CC] disabled:opacity-50"
            >
              {busy ? 'Sending...' : 'Send dossier'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
