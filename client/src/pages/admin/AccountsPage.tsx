import React, { useCallback, useEffect, useState } from 'react';
import { Plus, ShieldAlert, X } from 'lucide-react';
import { apiFetch, ApiError } from '../../lib/api';
import { AccountStatus, Role, User } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { useStore } from '../../context/StoreContext';
import { StatusBadge } from '../../components/StatusBadge';

/**
 * 4.4.1.28 Account and Role Management (UC-A5) — matches Figma screenshot (3_836.png)
 * Protects the last active Administrator and immediately revokes affected sessions on change.
 */
export function AccountsPage() {
  const { user: currentUser } = useAuth();
  const { pushToast } = useStore();
  const [accounts, setAccounts] = useState<User[]>([]);
  const [activeAdminCount, setActiveAdminCount] = useState(1);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);

  // Invite modal
  const [inviteOpen, setInviteOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<Role>('Administrator');
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ accounts: User[]; activeAdminCount: number }>('/admin/accounts');
      setAccounts(res.accounts);
      setActiveAdminCount(res.activeAdminCount);
    } catch (err) {
      pushToast(err instanceof ApiError ? err.message : 'Unable to load accounts.', 'error');
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    load();
  }, [load]);

  const updateAccess = async (accountId: number, patch: { role?: Role; status?: AccountStatus }) => {
    setBusyId(accountId);
    try {
      const res = await apiFetch<{ message: string }>(`/admin/accounts/${accountId}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      pushToast(res.message, 'success');
      await load();
    } catch (err) {
      pushToast(err instanceof ApiError ? err.message : 'Access update rejected.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const res = await apiFetch<{ message: string }>('/admin/accounts', {
        method: 'POST',
        body: JSON.stringify({
          display_name: newName,
          email: newEmail,
          password: newPassword,
          role: newRole,
        }),
      });
      pushToast(res.message, 'success');
      setInviteOpen(false);
      setNewName('');
      setNewEmail('');
      setNewPassword('');
      await load();
    } catch (err) {
      pushToast(err instanceof ApiError ? err.message : 'Could not create account.', 'error');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#0066FF]">
            A5 · ACCESS CONTROL
          </p>
          <h1 className="mt-1 text-2xl sm:text-[28px] font-extrabold tracking-tight text-neutral-950">
            Account &amp; Role Management
          </h1>
        </div>
        <button
          onClick={() => setInviteOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-4 py-2.5 text-[13px] font-semibold text-neutral-900 hover:bg-neutral-50 shadow-2xs transition"
        >
          <Plus className="h-4 w-4" /> Invite Administrator
        </button>
      </div>

      {/* Safeguard banner matching Figma 3_836.png */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs text-amber-900">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2 py-0.5 font-mono text-[10.5px] font-bold text-amber-800">
            <ShieldAlert className="h-3 w-3" /> PROTECTED
          </span>
          <span>
            System safeguard: cannot suspend or demote the last active Administrator account. Any role or status change immediately revokes active sessions.
          </span>
        </div>
        <span className="font-mono font-bold text-amber-800 whitespace-nowrap">
          {activeAdminCount} Active Admin{activeAdminCount === 1 ? '' : 's'}
        </span>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-neutral-200 bg-white shadow-2xs">
        <table className="w-full text-left text-[13px]">
          <thead>
            <tr className="border-b border-neutral-100 bg-neutral-50/70 text-[11.5px] font-semibold text-neutral-500">
              <th className="px-5 py-3.5">Account</th>
              <th className="px-4 py-3.5">Role</th>
              <th className="px-4 py-3.5">Status</th>
              <th className="px-4 py-3.5">Created</th>
              <th className="px-4 py-3.5 text-center">Sessions</th>
              <th className="px-5 py-3.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {loading ? (
              <tr>
                <td colSpan={6} className="py-12 text-center text-neutral-400">
                  Loading accounts...
                </td>
              </tr>
            ) : (
              accounts.map((acc) => {
                const isSelf = currentUser?.account_id === acc.account_id;
                const locked = Boolean(acc.is_last_active_admin);
                const busy = busyId === acc.account_id;
                return (
                  <tr key={acc.account_id} className="hover:bg-neutral-50/70">
                    <td className="px-5 py-3.5">
                      <p className="font-mono text-[12.5px] font-bold text-neutral-950">
                        {acc.email}
                        {isSelf && (
                          <span className="ml-1.5 rounded bg-blue-50 px-1.5 py-0.5 font-sans text-[10px] font-semibold text-[#0066FF]">
                            You
                          </span>
                        )}
                      </p>
                      <p className="text-[11.5px] text-neutral-400">{acc.display_name}</p>
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge label={acc.role} />
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge label={acc.status} />
                    </td>
                    <td className="px-4 py-3.5 font-mono text-xs text-neutral-500 whitespace-nowrap">
                      {acc.created_at.slice(0, 10)}
                    </td>
                    <td className="px-4 py-3.5 text-center font-mono text-xs text-neutral-600">
                      {acc.active_sessions ?? 0}
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      {locked ? (
                        <span className="font-mono text-[11px] font-bold text-amber-600">
                          Last Active Admin
                        </span>
                      ) : (
                        <div className="inline-flex items-center gap-1.5">
                          {acc.status === 'Pending' && (
                            <button
                              disabled={busy}
                              onClick={() => updateAccess(acc.account_id, { status: 'Active' })}
                              className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                            >
                              Approve
                            </button>
                          )}
                          {acc.status !== 'Disabled' ? (
                            <button
                              disabled={busy}
                              onClick={() => updateAccess(acc.account_id, { status: 'Disabled' })}
                              className="rounded-lg border border-rose-200 px-2.5 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-50"
                            >
                              Disable
                            </button>
                          ) : (
                            <button
                              disabled={busy}
                              onClick={() => updateAccess(acc.account_id, { status: 'Active' })}
                              className="rounded-lg border border-neutral-200 px-2.5 py-1 text-xs font-semibold text-neutral-800 hover:bg-neutral-50"
                            >
                              Reactivate
                            </button>
                          )}
                          <button
                            disabled={busy}
                            onClick={() =>
                              updateAccess(acc.account_id, {
                                role: acc.role === 'Administrator' ? 'Customer' : 'Administrator',
                              })
                            }
                            className="rounded-lg border border-neutral-200 px-2.5 py-1 text-xs font-medium text-neutral-600 hover:bg-neutral-50"
                          >
                            {acc.role === 'Administrator' ? 'Demote' : 'Make Admin'}
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Invite Administrator Modal */}
      {inviteOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-[2px] p-4"
          onClick={() => setInviteOpen(false)}
        >
          <form
            onSubmit={handleInvite}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-md rounded-3xl border border-neutral-200 bg-white p-7 shadow-2xl space-y-4"
          >
            <button
              type="button"
              onClick={() => setInviteOpen(false)}
              className="absolute right-4 top-4 rounded-full p-1.5 text-neutral-400 hover:bg-neutral-100"
            >
              <X className="h-4.5 w-4.5" />
            </button>
            <div>
              <p className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-[#0066FF]">
                A5 · CREATE ACCOUNT
              </p>
              <h2 className="mt-1 text-xl font-bold text-neutral-950">Invite Administrator / Staff</h2>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Full name *</label>
                <input
                  required
                  minLength={2}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Le Thu Ha"
                  className="w-full rounded-xl border border-neutral-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Email *</label>
                <input
                  type="email"
                  required
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="ha.le@manyfans.vn"
                  className="w-full rounded-xl border border-neutral-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Temporary password *</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="w-full rounded-xl border border-neutral-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block font-medium text-neutral-700 mb-1">Role</label>
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as Role)}
                  className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-sm"
                >
                  <option value="Administrator">Administrator</option>
                  <option value="Customer">Customer</option>
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setInviteOpen(false)}
                className="rounded-xl border border-neutral-200 px-4 py-2 text-xs font-semibold text-neutral-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating}
                className="rounded-xl bg-neutral-950 px-5 py-2 text-xs font-semibold text-white hover:bg-neutral-800 disabled:opacity-50"
              >
                {creating ? 'Creating...' : 'Create active account'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
