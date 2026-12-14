import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  UserPlus,
  Pencil,
  Trash2,
  Shield,
  Mail,
  Phone,
  Eye,
  EyeOff,
  Check,
  Search,
  AlertCircle,
  Lock,
  Copy,
  Link2,
  MessageCircle,
  Clock,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import {
  AssignableTeamRoleId,
  TEAM_ROLES,
  TeamRoleId,
  buildInviteUrl,
  buildWhatsAppInviteUrl,
  canEditOrRemoveTarget,
  getAssignableRoles,
  getRoleMeta,
} from '../../lib/team-roles';
import { useAppStore } from '../../store/useAppStore';
import {
  DataPanel,
  EmptyState,
  ModalDialog,
  SkeletonBlock,
} from '../ui/Primitives';
import type { TeamInvitation, TeamMember } from '../../types/restaurant';

interface TeamResponse {
  members: TeamMember[];
  invitations: TeamInvitation[];
  maxStaff: number;
  currentUserId: number;
  currentUserRole: string;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function TeamRolesPanel({
  tenantId,
  tenantName,
  fallbackUserRole,
}: {
  tenantId?: number;
  tenantName?: string;
  fallbackUserRole?: string;
}) {
  const queryClient = useQueryClient();
  const addToast = useAppStore((s) => s.addToast);

  const [roleFilter, setRoleFilter] = useState<'all' | TeamRoleId>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedToken, setCopiedToken] = useState<string | null>(null);

  // Invite Member modal state (strictly 3 fields: Role, Email, Phone)
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [inviteRole, setInviteRole] = useState<AssignableTeamRoleId>('manager');
  const [inviteEmail, setInviteEmail] = useState('');
  const [invitePhone, setInvitePhone] = useState('');
  const [inviteError, setInviteError] = useState('');
  const [createdInvite, setCreatedInvite] = useState<TeamInvitation | null>(null);

  // Edit Connected Staff modal state (never shown for Owner)
  const [editingMember, setEditingMember] = useState<TeamMember | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editRole, setEditRole] = useState<AssignableTeamRoleId>('staff');
  const [editStatus, setEditStatus] = useState<'active' | 'inactive'>('active');
  const [editPassword, setEditPassword] = useState('');
  const [showEditPassword, setShowEditPassword] = useState(false);
  const [editError, setEditError] = useState('');

  // Remove confirmation modal state
  const [removingMember, setRemovingMember] = useState<TeamMember | null>(null);

  const { data, isLoading, error } = useQuery<TeamResponse>({
    queryKey: ['team-members', tenantId],
    queryFn: () => apiFetch('/api/team'),
    enabled: Boolean(tenantId),
  });

  const members = data?.members ?? [];
  const invitations = data?.invitations ?? [];
  const maxStaff = data?.maxStaff ?? 25;
  const currentUserId = data?.currentUserId ?? -1;
  const currentUserRole = data?.currentUserRole || fallbackUserRole || 'staff';
  const assignableRoles = useMemo(() => getAssignableRoles(currentUserRole), [currentUserRole]);

  const restaurantDisplayName = tenantName || 'Our Restaurant';
  const appOrigin = typeof window !== 'undefined' ? window.location.origin : '';

  const filteredMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...members]
      .sort((a, b) => {
        const orderDiff = getRoleMeta(a.role).sortOrder - getRoleMeta(b.role).sortOrder;
        if (orderDiff !== 0) return orderDiff;
        return a.fullName.localeCompare(b.fullName);
      })
      .filter((m) => {
        if (roleFilter !== 'all' && getRoleMeta(m.role).id !== roleFilter) return false;
        if (!q) return true;
        return (
          m.fullName.toLowerCase().includes(q) ||
          m.email.toLowerCase().includes(q) ||
          m.phone.toLowerCase().includes(q) ||
          getRoleMeta(m.role).label.toLowerCase().includes(q)
        );
      });
  }, [members, roleFilter, searchQuery]);

  async function copyInviteLink(token: string) {
    const url = buildInviteUrl(appOrigin, token);
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(url);
      } else {
        const tempInput = document.createElement('input');
        tempInput.value = url;
        document.body.appendChild(tempInput);
        tempInput.select();
        document.execCommand('copy');
        document.body.removeChild(tempInput);
      }
      setCopiedToken(token);
      addToast({
        type: 'success',
        title: 'Invite link copied',
        description: 'Share it directly or via WhatsApp to connect them.',
      });
      setTimeout(() => {
        setCopiedToken((prev) => (prev === token ? null : prev));
      }, 2200);
    } catch {
      addToast({
        type: 'error',
        title: 'Could not copy automatically',
        description: 'Select and copy the invite link manually.',
      });
    }
  }

  const createInviteMutation = useMutation({
    mutationFn: () =>
      apiFetch<TeamInvitation>('/api/team/invites', {
        method: 'POST',
        body: JSON.stringify({
          role: inviteRole,
          email: inviteEmail.trim(),
          phone: invitePhone.trim(),
        }),
      }),
    onSuccess: (invite) => {
      queryClient.invalidateQueries({ queryKey: ['team-members'] });
      setCreatedInvite(invite);
      setInviteError('');
      addToast({
        type: 'success',
        title: 'Invite link ready',
        description: `Copy or share via WhatsApp with ${invite.email}.`,
      });
    },
    onError: (err: Error) => {
      setInviteError(err.message);
    },
  });

  const revokeInviteMutation = useMutation({
    mutationFn: (inviteId: number) =>
      apiFetch(`/api/team/invites/${inviteId}`, {
        method: 'DELETE',
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['team-members'] });
      addToast({
        type: 'info',
        title: 'Invitation revoked',
        description: 'That invite link can no longer be used.',
      });
    },
    onError: (err: Error) => {
      addToast({ type: 'error', title: 'Could not revoke invite', description: err.message });
    },
  });

  const updateMemberMutation = useMutation({
    mutationFn: (memberId: number) => {
      const payload: Record<string, unknown> = {
        fullName: editName.trim(),
        phone: editPhone.trim(),
      };
      if (editingMember && editingMember.id !== currentUserId) {
        payload.role = editRole;
        payload.status = editStatus;
      }
      if (editPassword.trim().length > 0) {
        payload.newPassword = editPassword;
      }
      return apiFetch<TeamMember>(`/api/team/${memberId}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
    },
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ['team-members'] });
      queryClient.invalidateQueries({ queryKey: ['bootstrap'] });
      setEditingMember(null);
      setEditPassword('');
      setEditError('');
      setShowEditPassword(false);
      addToast({
        type: 'success',
        title: 'Team member updated',
        description: `${updated.fullName} · ${getRoleMeta(updated.role).label}`,
      });
    },
    onError: (err: Error) => {
      setEditError(err.message);
    },
  });

  const deleteMemberMutation = useMutation({
    mutationFn: (memberId: number) =>
      apiFetch(`/api/team/${memberId}`, {
        method: 'DELETE',
      }),
    onSuccess: () => {
      const removedName = removingMember?.fullName || 'Team member';
      queryClient.invalidateQueries({ queryKey: ['team-members'] });
      setRemovingMember(null);
      addToast({
        type: 'info',
        title: `${removedName} removed`,
        description: 'Their workspace access has been revoked.',
      });
    },
    onError: (err: Error) => {
      addToast({ type: 'error', title: 'Could not remove member', description: err.message });
    },
  });

  function openInviteModal() {
    setInviteError('');
    setInviteEmail('');
    setInvitePhone('');
    setCreatedInvite(null);
    const defaultRole =
      (assignableRoles.find((r) => r.id === 'manager')?.id as AssignableTeamRoleId | undefined) ||
      (assignableRoles[0]?.id as AssignableTeamRoleId | undefined) ||
      'staff';
    setInviteRole(defaultRole);
    setInviteModalOpen(true);
  }

  function openEditModal(member: TeamMember) {
    setEditError('');
    setEditingMember(member);
    setEditName(member.fullName);
    setEditPhone(member.phone || '');
    const normalized = getRoleMeta(member.role).id;
    setEditRole(normalized === 'owner' ? 'manager' : normalized);
    setEditStatus(member.status === 'inactive' ? 'inactive' : 'active');
    setEditPassword('');
    setShowEditPassword(false);
  }

  const createdInviteUrl = createdInvite ? buildInviteUrl(appOrigin, createdInvite.token) : '';
  const createdWhatsAppUrl = createdInvite
    ? buildWhatsAppInviteUrl({
        phone: createdInvite.phone,
        restaurantName: restaurantDisplayName,
        roleLabel: getRoleMeta(createdInvite.role).label,
        inviteUrl: createdInviteUrl,
      })
    : '';

  return (
    <div className="space-y-5 max-w-4xl">
      <DataPanel
        title="Team & Roles"
        subtitle="Invite managers, cashiers, chefs, waiters, or staff via a private invite link. Only one locked Owner account exists per restaurant."
        action={
          assignableRoles.length > 0 ? (
            <button
              type="button"
              onClick={openInviteModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Add Member</span>
            </button>
          ) : undefined
        }
      >
        {/* Capacity & Filter Controls */}
        <div className="space-y-3 pb-4 mb-4 border-b border-stone-200/80 dark:border-stone-800">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-600 dark:text-stone-400">
              <span className="inline-flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
                <span>
                  <strong className="font-semibold text-stone-900 dark:text-stone-100 font-mono-num">
                    {members.length + invitations.length}
                  </strong>{' '}
                  of{' '}
                  <strong className="font-semibold text-stone-900 dark:text-stone-100 font-mono-num">
                    {maxStaff}
                  </strong>{' '}
                  team seats used
                </span>
              </span>
              {invitations.length > 0 && (
                <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                  · {invitations.length} pending invite{invitations.length > 1 ? 's' : ''}
                </span>
              )}
            </div>

            {members.length > 1 && (
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  aria-label="Search team members"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search by name, email, or role..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs"
                />
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setRoleFilter('all')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                roleFilter === 'all'
                  ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900'
                  : 'bg-stone-100 dark:bg-stone-800/80 text-stone-600 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-stone-800'
              }`}
            >
              All ({members.length})
            </button>
            {TEAM_ROLES.map((r) => {
              const count = members.filter((m) => getRoleMeta(m.role).id === r.id).length;
              if (count === 0 && roleFilter !== r.id) return null;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setRoleFilter(r.id)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                    roleFilter === r.id
                      ? 'bg-amber-700 text-white'
                      : 'bg-stone-100 dark:bg-stone-800/80 text-stone-600 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-stone-800'
                  }`}
                >
                  {r.label} ({count})
                </button>
              );
            })}
          </div>
        </div>

        {/* Connected Team Members List */}
        {isLoading ? (
          <SkeletonBlock rows={3} />
        ) : error ? (
          <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50/60 dark:bg-red-950/20 p-4 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error instanceof Error ? error.message : 'Unable to load team members.'}</span>
          </div>
        ) : filteredMembers.length === 0 ? (
          <EmptyState
            title="No matching team members"
            description="Try clearing your search or switching the role filter."
          />
        ) : (
          <div className="divide-y divide-stone-200/80 dark:divide-stone-800">
            {filteredMembers.map((member) => {
              const roleMeta = getRoleMeta(member.role);
              const isSelf = member.id === currentUserId;
              const isOwner = roleMeta.id === 'owner';
              const isInactive = member.status === 'inactive';

              const canEdit = canEditOrRemoveTarget({
                actorUserId: currentUserId,
                actorRole: currentUserRole,
                targetUserId: member.id,
                targetRole: member.role,
                action: 'edit',
              }).allowed;

              const canDelete = canEditOrRemoveTarget({
                actorUserId: currentUserId,
                actorRole: currentUserRole,
                targetUserId: member.id,
                targetRole: member.role,
                action: 'delete',
              }).allowed;

              return (
                <div
                  key={member.id}
                  data-testid={`team-member-row-${member.id}`}
                  className={`py-3.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    isInactive ? 'opacity-65' : ''
                  }`}
                >
                  <div className="flex items-start sm:items-center gap-3 min-w-0">
                    {member.avatarUrl ? (
                      <img
                        src={member.avatarUrl}
                        alt={member.fullName}
                        referrerPolicy="no-referrer"
                        className="w-10 h-10 rounded-full object-cover border border-stone-200 dark:border-stone-700 shrink-0"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-full bg-amber-700/15 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 text-xs font-bold flex items-center justify-center shrink-0">
                        {getInitials(member.fullName)}
                      </div>
                    )}

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                          {member.fullName}
                        </span>
                        {isSelf && (
                          <span className="text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded bg-stone-200/80 dark:bg-stone-800 text-stone-600 dark:text-stone-300">
                            You
                          </span>
                        )}
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold ${roleMeta.badgeClass}`}
                        >
                          {isOwner && <Lock className="w-2.5 h-2.5 shrink-0" />}
                          <span>{roleMeta.label}</span>
                        </span>
                        {isInactive && (
                          <span className="text-[11px] font-semibold text-red-600 dark:text-red-400">
                            · Inactive
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-stone-500 dark:text-stone-400">
                        <span className="inline-flex items-center gap-1 min-w-0 truncate">
                          <Mail className="w-3 h-3 shrink-0" />
                          <span className="truncate">{member.email}</span>
                        </span>
                        {member.phone && (
                          <span className="inline-flex items-center gap-1 font-mono-num">
                            <Phone className="w-3 h-3 shrink-0" />
                            <span>{member.phone}</span>
                          </span>
                        )}
                      </div>

                      <div className="text-[11px] text-stone-500 dark:text-stone-400">
                        Access: {roleMeta.accessSummary}
                      </div>
                    </div>
                  </div>

                  {/* Row Actions: Owner row is strictly locked (NO Edit / NO Remove) */}
                  {isOwner ? (
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-stone-500 dark:text-stone-400 sm:shrink-0 pl-13 sm:pl-0">
                      <Lock className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
                      <span>Primary Owner</span>
                    </div>
                  ) : (canEdit || canDelete) ? (
                    <div className="flex items-center gap-2 sm:shrink-0 pl-13 sm:pl-0">
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => openEditModal(member)}
                          aria-label={`Edit ${member.fullName}`}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800 text-xs font-semibold text-stone-700 dark:text-stone-200 transition-colors"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => setRemovingMember(member)}
                          aria-label={`Remove ${member.fullName}`}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-white dark:bg-stone-900 hover:bg-red-50 dark:hover:bg-red-950/30 text-xs font-semibold text-red-600 dark:text-red-400 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remove</span>
                        </button>
                      )}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </DataPanel>

      {/* Pending Invitations Panel */}
      {invitations.length > 0 && (
        <DataPanel
          title={`Pending Invitations (${invitations.length})`}
          subtitle="Share the invite link via Copy Link or WhatsApp. Staff members automatically connect once they finish registration through their link."
        >
          <div className="divide-y divide-stone-200/80 dark:divide-stone-800">
            {invitations.map((invite) => {
              const roleMeta = getRoleMeta(invite.role);
              const inviteUrl = buildInviteUrl(appOrigin, invite.token);
              const whatsappUrl = buildWhatsAppInviteUrl({
                phone: invite.phone,
                restaurantName: restaurantDisplayName,
                roleLabel: roleMeta.label,
                inviteUrl,
              });
              const isCopied = copiedToken === invite.token;

              return (
                <div
                  key={invite.id}
                  data-testid={`pending-invite-row-${invite.id}`}
                  className="py-3.5 first:pt-0 last:pb-0 flex flex-col md:flex-row md:items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold ${roleMeta.badgeClass}`}
                      >
                        {roleMeta.label}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                        <Clock className="w-3 h-3" />
                        <span>Waiting to register</span>
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-stone-700 dark:text-stone-300">
                      <span className="inline-flex items-center gap-1 min-w-0 truncate font-medium">
                        <Mail className="w-3 h-3 text-stone-400 shrink-0" />
                        <span className="truncate">{invite.email}</span>
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono-num text-stone-500 dark:text-stone-400">
                        <Phone className="w-3 h-3 shrink-0" />
                        <span>{invite.phone}</span>
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 md:shrink-0">
                    <button
                      type="button"
                      onClick={() => copyInviteLink(invite.token)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800 text-xs font-semibold text-stone-800 dark:text-stone-100 transition-colors"
                    >
                      {isCopied ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy Link</span>
                        </>
                      )}
                    </button>

                    <a
                      href={whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-semibold transition-colors"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>WhatsApp</span>
                    </a>

                    <button
                      type="button"
                      disabled={revokeInviteMutation.isPending}
                      onClick={() => revokeInviteMutation.mutate(invite.id)}
                      aria-label={`Revoke invite for ${invite.email}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-white dark:bg-stone-900 hover:bg-red-50 dark:hover:bg-red-950/30 text-xs font-semibold text-red-600 dark:text-red-400 transition-colors disabled:opacity-50"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Revoke</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </DataPanel>
      )}

      {/* Role Access Reference Card */}
      <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] p-5">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400 mb-3">
          Role Permissions Guide
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {TEAM_ROLES.map((role) => (
            <div
              key={role.id}
              className="rounded-lg border border-stone-200/80 dark:border-stone-800 p-3 space-y-1.5 bg-stone-50/50 dark:bg-stone-900/30"
            >
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold ${role.badgeClass}`}
              >
                {role.id === 'owner' && <Lock className="w-2.5 h-2.5 shrink-0" />}
                <span>{role.label}</span>
              </span>
              <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                {role.description}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Invite Member Modal (Strictly 3 fields: Role, Email, Phone -> then Copy Link & Share on WhatsApp) */}
      <ModalDialog
        open={inviteModalOpen}
        onClose={() => setInviteModalOpen(false)}
        title={createdInvite ? 'Invitation Link Ready' : 'Invite Team Member'}
        subtitle={
          createdInvite
            ? 'Share this private registration link. Their email and phone number will be pre-filled and locked.'
            : 'Choose their role and enter only their email address and phone number.'
        }
      >
        {createdInvite ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-3.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                  Private Invite Created
                </span>
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold ${
                    getRoleMeta(createdInvite.role).badgeClass
                  }`}
                >
                  {getRoleMeta(createdInvite.role).label}
                </span>
              </div>
              <div className="text-xs text-stone-700 dark:text-stone-300 space-y-0.5">
                <div className="flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                  <span className="font-medium truncate">{createdInvite.email}</span>
                </div>
                <div className="flex items-center gap-1.5 font-mono-num">
                  <Phone className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                  <span>{createdInvite.phone}</span>
                </div>
              </div>
            </div>

            <div>
              <label
                htmlFor="generated-invite-link"
                className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1.5"
              >
                Registration Link
              </label>
              <div className="flex items-center gap-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3 py-2">
                <Link2 className="w-4 h-4 text-stone-400 shrink-0" />
                <input
                  id="generated-invite-link"
                  data-testid="generated-invite-url"
                  type="text"
                  readOnly
                  value={createdInviteUrl}
                  onFocus={(e) => e.currentTarget.select()}
                  className="w-full bg-transparent text-xs font-mono-num text-stone-700 dark:text-stone-200 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => copyInviteLink(createdInvite.token)}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800 text-xs font-semibold text-stone-900 dark:text-stone-100 transition-colors"
              >
                {copiedToken === createdInvite.token ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-600" />
                    <span>Link Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    <span>Copy Link</span>
                  </>
                )}
              </button>

              <a
                href={createdWhatsAppUrl}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="share-whatsapp-link"
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-semibold transition-colors"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Share on WhatsApp</span>
              </a>
            </div>

            <p className="text-[11px] text-stone-500 dark:text-stone-400 leading-relaxed">
              Once they open this link, their email and phone number will be pre-filled and locked.
              As soon as they finish setting their name and password, they will automatically connect
              to your restaurant team.
            </p>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setInviteModalOpen(false)}
                className="px-4 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setInviteError('');
              createInviteMutation.mutate();
            }}
            className="space-y-4"
          >
            {inviteError && (
              <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-3 py-2.5 text-xs font-medium text-red-700 dark:text-red-300 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{inviteError}</span>
              </div>
            )}

            <div>
              <span className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-2">
                Select Role
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {assignableRoles.map((role) => {
                  const selected = inviteRole === role.id;
                  return (
                    <button
                      key={role.id}
                      type="button"
                      onClick={() => setInviteRole(role.id as AssignableTeamRoleId)}
                      aria-pressed={selected}
                      className={`text-left rounded-lg border p-2.5 transition-all ${
                        selected
                          ? 'border-amber-700 bg-amber-50/60 dark:border-amber-500 dark:bg-amber-950/30 ring-1 ring-amber-700/20'
                          : 'border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 hover:border-stone-300 dark:hover:border-stone-600'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                          {role.label}
                        </span>
                        {selected && (
                          <Check className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
                        )}
                      </div>
                      <div className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">
                        {role.accessSummary}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label
                htmlFor="team-invite-email"
                className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1"
              >
                Email Address
              </label>
              <input
                id="team-invite-email"
                type="email"
                required
                placeholder="staff@example.com"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="team-invite-phone"
                className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1"
              >
                Phone Number
              </label>
              <input
                id="team-invite-phone"
                type="tel"
                required
                minLength={7}
                placeholder="+91 98765 43210"
                value={invitePhone}
                onChange={(e) => setInvitePhone(e.target.value)}
                className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-sm font-mono-num"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setInviteModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={createInviteMutation.isPending}
                className="px-4 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold disabled:opacity-50"
              >
                {createInviteMutation.isPending ? 'Generating...' : 'Generate Invite Link'}
              </button>
            </div>
          </form>
        )}
      </ModalDialog>

      {/* Edit Connected Staff Modal (Never available for Owner) */}
      <ModalDialog
        open={Boolean(editingMember)}
        onClose={() => setEditingMember(null)}
        title="Edit Team Member"
        subtitle={editingMember ? editingMember.email : undefined}
      >
        {editingMember && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setEditError('');
              updateMemberMutation.mutate(editingMember.id);
            }}
            className="space-y-4"
          >
            {editError && (
              <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-3 py-2.5 text-xs font-medium text-red-700 dark:text-red-300 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{editError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="team-edit-name"
                  className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1"
                >
                  Full Name
                </label>
                <input
                  id="team-edit-name"
                  type="text"
                  required
                  minLength={2}
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label
                  htmlFor="team-edit-phone"
                  className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1"
                >
                  Phone
                </label>
                <input
                  id="team-edit-phone"
                  type="tel"
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-sm"
                />
              </div>
            </div>

            {editingMember.id !== currentUserId && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="team-edit-role"
                    className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1"
                  >
                    Assigned Role
                  </label>
                  <select
                    id="team-edit-role"
                    value={editRole}
                    onChange={(e) => setEditRole(e.target.value as AssignableTeamRoleId)}
                    className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-sm"
                  >
                    {assignableRoles.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.label} — {r.accessSummary}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="team-edit-status"
                    className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1"
                  >
                    Account Status
                  </label>
                  <select
                    id="team-edit-status"
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as 'active' | 'inactive')}
                    className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-sm"
                  >
                    <option value="active">Active (Can sign in)</option>
                    <option value="inactive">Inactive (Access paused)</option>
                  </select>
                </div>
              </div>
            )}

            <div>
              <label
                htmlFor="team-edit-password"
                className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1"
              >
                Reset Password (Optional)
              </label>
              <div className="relative">
                <input
                  id="team-edit-password"
                  type={showEditPassword ? 'text' : 'password'}
                  minLength={8}
                  placeholder="Leave blank to keep existing password"
                  value={editPassword}
                  onChange={(e) => setEditPassword(e.target.value)}
                  className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 pl-3 pr-10 py-2 text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowEditPassword((v) => !v)}
                  aria-label={showEditPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
                >
                  {showEditPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingMember(null)}
                className="px-4 py-2 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={updateMemberMutation.isPending}
                className="px-4 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold disabled:opacity-50"
              >
                {updateMemberMutation.isPending ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        )}
      </ModalDialog>

      {/* Remove Member Confirmation Modal */}
      <ModalDialog
        open={Boolean(removingMember)}
        onClose={() => setRemovingMember(null)}
        title="Remove Team Member"
        subtitle="They will immediately lose access to this restaurant workspace."
      >
        {removingMember && (
          <div className="space-y-4">
            <div className="rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900/50 p-3.5 text-xs space-y-1">
              <div className="font-semibold text-stone-900 dark:text-stone-100 text-sm">
                {removingMember.fullName}
              </div>
              <div className="text-stone-500">{removingMember.email}</div>
              <div className="pt-1">
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold ${
                    getRoleMeta(removingMember.role).badgeClass
                  }`}
                >
                  {getRoleMeta(removingMember.role).label}
                </span>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRemovingMember(null)}
                className="px-4 py-2 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteMemberMutation.isPending}
                onClick={() => deleteMemberMutation.mutate(removingMember.id)}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold disabled:opacity-50"
              >
                {deleteMemberMutation.isPending ? 'Removing...' : 'Remove Member'}
              </button>
            </div>
          </div>
        )}
      </ModalDialog>
    </div>
  );
}
