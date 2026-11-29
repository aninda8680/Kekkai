'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { updateUserRole, toggleUserLock, deleteAdminUser } from '../../actions';
import { Shield, ShieldAlert, Lock, Unlock, Search, Check, AlertCircle, Trash2 } from 'lucide-react';

interface UserItem {
  id: string;
  email: string;
  username: string | null;
  role: 'USER' | 'SUPERADMIN';
  emailVerified: boolean;
  isLocked: boolean;
  createdAt: string;
  ownedProjectsCount: number;
  membershipsCount: number;
}

interface Pagination {
  page: number;
  limit: number;
  totalCount: number;
  totalPages: number;
}

export function UsersClient({
  initialUsers,
  initialPagination,
  currentUserId,
}: {
  initialUsers: UserItem[];
  initialPagination: Pagination;
  currentUserId: string;
}) {
  const router = useRouter();
  const [users, setUsers] = useState<UserItem[]>(initialUsers);
  const [search, setSearch] = useState('');
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  const handleRoleToggle = async (user: UserItem) => {
    const nextRole = user.role === 'SUPERADMIN' ? 'USER' : 'SUPERADMIN';
    const confirmText =
      nextRole === 'SUPERADMIN'
        ? `Grant SUPERADMIN privileges to @${user.username || user.email}? They will gain full administrative authority over the platform.`
        : `Demote @${user.username || user.email} to standard USER role?`;

    if (!window.confirm(confirmText)) return;

    setLoadingId(user.id);
    setMessage(null);

    const res = await updateUserRole(user.id, nextRole);
    setLoadingId(null);

    if (res?.error) {
      setMessage({ text: res.error, type: 'error' });
    } else {
      setMessage({
        text: `Successfully changed role for @${user.username || user.email} to ${nextRole}`,
        type: 'success',
      });
      setUsers((prev) =>
        prev.map((u) => (u.id === user.id ? { ...u, role: nextRole } : u))
      );
      router.refresh();
    }
  };

  const handleLockToggle = async (user: UserItem) => {
    const nextLocked = !user.isLocked;
    const confirmText = nextLocked
      ? `Lock account @${user.username || user.email}? The user will be blocked from logging in.`
      : `Unlock account @${user.username || user.email}?`;

    if (!window.confirm(confirmText)) return;

    setLoadingId(user.id);
    setMessage(null);

    const res = await toggleUserLock(user.id, nextLocked);
    setLoadingId(null);

    if (res?.error) {
      setMessage({ text: res.error, type: 'error' });
    } else {
      setMessage({
        text: `Account for @${user.username || user.email} has been ${nextLocked ? 'locked' : 'unlocked'}.`,
        type: 'success',
      });
      setUsers((prev) =>
        prev.map((u) => (u.id === user.id ? { ...u, isLocked: nextLocked } : u))
      );
      router.refresh();
    }
  };

  const handleDeleteUser = async (user: UserItem) => {
    const confirmText = `PERMANENT DELETION: Are you sure you want to permanently delete user @${
      user.username || user.email
    } (${user.email}) from the database?\n\nThis will permanently remove:\n• Their user account and auth credentials\n• ${
      user.ownedProjectsCount
    } owned projects and associated secrets\n• All active web sessions and CLI devices\n\nThis action cannot be undone.`;

    if (!window.confirm(confirmText)) return;

    setLoadingId(user.id);
    setMessage(null);

    const res = await deleteAdminUser(user.id);
    setLoadingId(null);

    if (res?.error) {
      setMessage({ text: res.error, type: 'error' });
    } else {
      setMessage({
        text: `User @${user.username || user.email} was permanently deleted from the database.`,
        type: 'success',
      });
      setUsers((prev) => prev.filter((u) => u.id !== user.id));
      router.refresh();
    }
  };

  const filteredUsers = users.filter((u) => {
    if (!search) return true;
    const term = search.toLowerCase();
    return (
      u.email.toLowerCase().includes(term) ||
      (u.username && u.username.toLowerCase().includes(term))
    );
  });

  return (
    <div className="space-y-6">
      {/* Alert Banner */}
      {message && (
        <div
          className={`p-4 rounded border font-mono text-xs flex items-center justify-between ${
            message.type === 'success'
              ? 'bg-[#7CFFB2]/10 border-[#7CFFB2]/30 text-[#7CFFB2]'
              : 'bg-red-500/10 border-red-500/30 text-red-400'
          }`}
        >
          <div className="flex items-center gap-2">
            {message.type === 'success' ? (
              <Check className="w-4 h-4" />
            ) : (
              <AlertCircle className="w-4 h-4" />
            )}
            <span>{message.text}</span>
          </div>
          <button
            onClick={() => setMessage(null)}
            className="text-[10px] uppercase font-bold hover:opacity-80"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Search Bar */}
      <div className="flex items-center gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#8A8A8F]" />
          <input
            type="text"
            placeholder="Search by username or email..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-[#0d0d0e] border border-white/[.08] rounded pl-9 pr-4 py-2 text-xs font-mono text-[#EDEDED] placeholder-[#8A8A8F] focus:outline-none focus:border-violet-500"
          />
        </div>
        <div className="text-xs font-mono text-[#8A8A8F]">
          Showing {filteredUsers.length} user{filteredUsers.length === 1 ? '' : 's'}
        </div>
      </div>

      {/* Users Table */}
      <div className="border border-white/[.08] rounded overflow-hidden bg-[#0d0d0e]">
        <table className="w-full text-left font-mono text-xs">
          <thead className="bg-white/[.03] text-[#8A8A8F] border-b border-white/[.08]">
            <tr>
              <th className="py-3 px-4">User</th>
              <th className="py-3 px-4">Role</th>
              <th className="py-3 px-4">Account Status</th>
              <th className="py-3 px-4">Vaults</th>
              <th className="py-3 px-4">Joined</th>
              <th className="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[.06]">
            {filteredUsers.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-8 text-center text-[#8A8A8F]">
                  No users match the search query.
                </td>
              </tr>
            ) : (
              filteredUsers.map((u) => {
                const isSelf = u.id === currentUserId;
                const isBusy = loadingId === u.id;

                return (
                  <tr key={u.id} className="hover:bg-white/[.02]">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-[#EDEDED] flex items-center gap-2">
                        <span>@{u.username || 'unnamed'}</span>
                        {isSelf && (
                          <span className="text-[10px] px-1.5 py-0.2 bg-violet-500/20 text-violet-300 rounded border border-violet-500/40">
                            YOU
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[#8A8A8F]">{u.email}</div>
                    </td>

                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-bold ${
                          u.role === 'SUPERADMIN'
                            ? 'bg-violet-500/20 text-violet-300 border border-violet-500/40'
                            : 'bg-white/[.06] text-[#8A8A8F] border border-white/[.1]'
                        }`}
                      >
                        {u.role === 'SUPERADMIN' && <Shield className="w-3 h-3 text-violet-400" />}
                        {u.role}
                      </span>
                    </td>

                    <td className="py-3 px-4">
                      {u.isLocked ? (
                        <span className="inline-flex items-center gap-1 text-red-400 font-semibold text-[11px]">
                          <Lock className="w-3 h-3" />
                          <span>Locked</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[#7CFFB2] text-[11px]">
                          <Check className="w-3 h-3" />
                          <span>Active</span>
                        </span>
                      )}
                    </td>

                    <td className="py-3 px-4 text-[#8A8A8F]">
                      <span>{u.ownedProjectsCount} owned</span>
                      <span className="mx-1.5">·</span>
                      <span>{u.membershipsCount} shared</span>
                    </td>

                    <td className="py-3 px-4 text-[#8A8A8F] text-[11px]">
                      {new Date(u.createdAt).toLocaleDateString()}
                    </td>

                    <td className="py-3 px-4 text-right space-x-2">
                      {/* Role Toggle Button */}
                      <button
                        onClick={() => handleRoleToggle(u)}
                        disabled={isBusy}
                        className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer border ${
                          u.role === 'SUPERADMIN'
                            ? 'bg-white/[.04] text-[#8A8A8F] hover:text-red-400 border-white/[.08] hover:border-red-400/40'
                            : 'bg-violet-600/20 text-violet-300 hover:bg-violet-600/30 border-violet-500/40'
                        } disabled:opacity-50`}
                      >
                        {u.role === 'SUPERADMIN' ? 'Demote to User' : 'Make Superadmin'}
                      </button>

                      {/* Lock Toggle Button */}
                      {!isSelf && (
                        <button
                          onClick={() => handleLockToggle(u)}
                          disabled={isBusy}
                          className={`p-1 rounded text-[11px] transition-colors cursor-pointer border ${
                            u.isLocked
                              ? 'bg-[#7CFFB2]/10 text-[#7CFFB2] border-[#7CFFB2]/30 hover:bg-[#7CFFB2]/20'
                              : 'bg-white/[.04] text-[#8A8A8F] hover:text-red-400 border-white/[.08] hover:border-red-400/30'
                          } disabled:opacity-50`}
                          title={u.isLocked ? 'Unlock account' : 'Lock account'}
                        >
                          {u.isLocked ? (
                            <Unlock className="w-3.5 h-3.5" />
                          ) : (
                            <Lock className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}

                      {/* Delete User Button */}
                      {!isSelf && (
                        <button
                          onClick={() => handleDeleteUser(u)}
                          disabled={isBusy}
                          className="p-1 rounded text-[11px] transition-colors cursor-pointer border bg-white/[.04] text-[#8A8A8F] hover:text-red-400 border-white/[.08] hover:border-red-500/40 hover:bg-red-500/10 disabled:opacity-50 inline-flex items-center justify-center align-middle"
                          title="Permanently delete user from database"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
