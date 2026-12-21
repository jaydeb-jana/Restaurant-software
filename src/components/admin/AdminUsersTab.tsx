import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Power, Search } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useAppStore } from '../../store/useAppStore';
import { CustomSelect } from '../ui/CustomSelect';
import { SkeletonBlock } from '../ui/Primitives';
import {
  AdminToggleSwitch,
  capitalize,
  formatShortDate,
  statusTextClass,
  type AdminUserRow,
} from './adminTypes';

export function AdminUsersTab({ currentUserId }: { currentUserId: number }) {
  const queryClient = useQueryClient();
  const { addToast } = useAppStore();

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [pendingIds, setPendingIds] = useState<Record<number, boolean>>({});

  const { data, isLoading } = useQuery<{ users: AdminUserRow[] }>({
    queryKey: ['super-admin-users'],
    queryFn: () => apiFetch('/api/super-admin/users'),
  });

  const updateUserMutation = useMutation({
    mutationFn: ({
      id,
      patch,
    }: {
      id: number;
      patch: { status?: string; role?: string; isPlatformAdmin?: boolean };
    }) =>
      apiFetch<Partial<AdminUserRow>>(`/api/super-admin/users/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }),
    onMutate: async ({ id, patch }) => {
      setPendingIds((prev) => ({ ...prev, [id]: true }));
      await queryClient.cancelQueries({ queryKey: ['super-admin-users'] });
      const previous = queryClient.getQueryData<{ users: AdminUserRow[] }>(['super-admin-users']);
      queryClient.setQueryData<{ users: AdminUserRow[] }>(['super-admin-users'], (old) => {
        if (!old) return old;
        return {
          ...old,
          users: old.users.map((u) =>
            u.id === id
              ? {
                  ...u,
                  ...(patch.status !== undefined ? { status: patch.status } : {}),
                  ...(patch.role !== undefined ? { role: patch.role } : {}),
                  ...(patch.isPlatformAdmin !== undefined
                    ? { isPlatformAdmin: patch.isPlatformAdmin }
                    : {}),
                }
              : u
          ),
        };
      });
      return { previous };
    },
    onSuccess: (serverUser, { id, patch }) => {
      queryClient.setQueryData<{ users: AdminUserRow[] }>(['super-admin-users'], (old) => {
        if (!old) return old;
        return {
          ...old,
          users: old.users.map((u) =>
            u.id === id
              ? {
                  ...u,
                  ...(serverUser.status !== undefined ? { status: serverUser.status } : {}),
                  ...(serverUser.role !== undefined ? { role: serverUser.role } : {}),
                  ...(serverUser.isPlatformAdmin !== undefined
                    ? { isPlatformAdmin: serverUser.isPlatformAdmin }
                    : {}),
                }
              : u
          ),
        };
      });
      if (patch.status !== undefined) {
        addToast({
          type: 'success',
          title: patch.status === 'active' ? 'User activated' : 'User deactivated',
        });
      } else {
        addToast({ type: 'success', title: 'User updated' });
      }
    },
    onError: (err: Error, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(['super-admin-users'], context.previous);
      }
      addToast({ type: 'error', title: err.message });
    },
    onSettled: (_data, _err, { id }) => {
      setPendingIds((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
    },
  });

  const filtered = useMemo(() => {
    const rows = data?.users || [];
    const q = search.trim().toLowerCase();
    return rows.filter((u) => {
      if (roleFilter === 'admin' && !u.isPlatformAdmin) return false;
      if (roleFilter !== 'all' && roleFilter !== 'admin' && u.role !== roleFilter) return false;
      if (!q) return true;
      return (
        u.fullName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.tenantName.toLowerCase().includes(q)
      );
    });
  }, [data, search, roleFilter]);

  if (isLoading) {
    return <SkeletonBlock rows={6} />;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
        <div className="relative flex-1 sm:max-w-xs">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search users, email, shop..."
            className="w-full h-9 pl-8 pr-3 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] focus:outline-none focus:ring-2 focus:ring-slate-500/20 focus:border-slate-400"
          />
        </div>
        <CustomSelect
          ariaLabel="Filter by role"
          size="sm"
          value={roleFilter}
          onChange={setRoleFilter}
          className="w-full sm:w-44"
          options={[
            { value: 'all', label: 'All Roles' },
            { value: 'admin', label: 'Platform Admins' },
            { value: 'owner', label: 'Owner' },
            { value: 'manager', label: 'Manager' },
            { value: 'cashier', label: 'Cashier' },
            { value: 'chef', label: 'Chef' },
            { value: 'waiter', label: 'Waiter' },
            { value: 'staff', label: 'Staff' },
            { value: 'customer', label: 'Customer' },
          ]}
        />
        <span className="text-xs font-mono-num text-slate-500 sm:ml-auto">
          {filtered.length} users
        </span>
      </div>

      {/* Mobile Cards */}
      <div className="md:hidden bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
        {filtered.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500">No users found.</div>
        ) : (
          filtered.map((u) => {
            const isSelf = u.id === currentUserId;
            const isDeactivated = u.status === 'inactive';
            const isBusy = Boolean(pendingIds[u.id]);
            return (
              <div key={u.id} className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {u.fullName}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {u.email}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                      {u.tenantName} · {capitalize(u.role)} · {formatShortDate(u.createdAt)}
                    </div>
                  </div>
                  <span className={`text-xs font-semibold shrink-0 ${statusTextClass(u.status)}`}>
                    {capitalize(u.status)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                  <button
                    type="button"
                    disabled={isSelf || isBusy}
                    onClick={() =>
                      updateUserMutation.mutate({
                        id: u.id,
                        patch: { status: isDeactivated ? 'active' : 'inactive' },
                      })
                    }
                    className={`inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-lg border font-medium transition-colors disabled:opacity-45 ${
                      isDeactivated
                        ? 'border-emerald-200 dark:border-emerald-900/70 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30'
                        : 'border-amber-200 dark:border-amber-900/70 text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/30'
                    }`}
                  >
                    <Power className="w-3.5 h-3.5" />
                    <span>{isDeactivated ? 'Activate' : 'Deactivate'}</span>
                  </button>
                  <div className="flex items-center gap-2">
                    <span className="text-slate-600 dark:text-slate-400">Admin</span>
                    <AdminToggleSwitch
                      checked={u.isPlatformAdmin}
                      disabled={isSelf || isBusy}
                      label={`Platform admin for ${u.email}`}
                      onChange={(next) =>
                        updateUserMutation.mutate({
                          id: u.id,
                          patch: { isPlatformAdmin: next },
                        })
                      }
                    />
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop Table */}
      <div className="hidden md:block bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-4">User</th>
                <th className="py-2.5 px-3">Shop</th>
                <th className="py-2.5 px-3">Role</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-center">Admin</th>
                <th className="py-2.5 px-4 text-right">Joined</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    No users found.
                  </td>
                </tr>
              ) : (
                filtered.map((u) => {
                  const isSelf = u.id === currentUserId;
                  const isDeactivated = u.status === 'inactive';
                  const isBusy = Boolean(pendingIds[u.id]);
                  return (
                    <tr
                      key={u.id}
                      className="h-12 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-2 px-4 min-w-[200px]">
                        <div className="font-semibold text-slate-900 dark:text-slate-100 truncate max-w-[240px]">
                          {u.fullName}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate max-w-[240px]">
                          {u.email}
                        </div>
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap text-slate-600 dark:text-slate-300">
                        {u.tenantName}
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap text-slate-700 dark:text-slate-300">
                        {capitalize(u.role)}
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <span className={`font-semibold ${statusTextClass(u.status)}`}>
                            {capitalize(u.status)}
                          </span>
                          <button
                            type="button"
                            disabled={isSelf || isBusy}
                            onClick={() =>
                              updateUserMutation.mutate({
                                id: u.id,
                                patch: { status: isDeactivated ? 'active' : 'inactive' },
                              })
                            }
                            className={`inline-flex items-center gap-1 h-7 px-2 rounded-md border text-[11px] font-medium transition-colors disabled:opacity-40 ${
                              isDeactivated
                                ? 'border-emerald-200 dark:border-emerald-900/70 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30'
                                : 'border-amber-200 dark:border-amber-900/70 text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/30'
                            }`}
                          >
                            <Power className="w-3 h-3" />
                            <span>{isDeactivated ? 'Activate' : 'Deactivate'}</span>
                          </button>
                        </div>
                      </td>
                      <td className="py-2 px-3 text-center">
                        <AdminToggleSwitch
                          checked={u.isPlatformAdmin}
                          disabled={isSelf || isBusy}
                          label={`Platform admin for ${u.email}`}
                          onChange={(next) =>
                            updateUserMutation.mutate({
                              id: u.id,
                              patch: { isPlatformAdmin: next },
                            })
                          }
                        />
                      </td>
                      <td className="py-2 px-4 text-right font-mono-num whitespace-nowrap text-slate-500">
                        {formatShortDate(u.createdAt)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
