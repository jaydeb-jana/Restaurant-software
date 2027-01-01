import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  UserPlus,
  Pencil,
  Trash2,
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
  X,
  ChevronDown,
  Shield,
  Languages,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { isSamePhoneNumber } from '../../lib/phone-utils';
import {
  ALL_PERMISSION_KEYS,
  AssignableTeamRoleId,
  PERMISSION_DEFINITIONS,
  PERMISSION_GROUPS,
  PermissionKey,
  TEAM_INVITE_TTL_HOURS,
  TEAM_ROLES,
  TeamRoleId,
  buildInviteUrl,
  buildWhatsAppInviteUrl,
  canEditOrRemoveTarget,
  getAssignableRoles,
  getDefaultPermissionsForRole,
  getRoleMeta,
  hasCustomPermissionsOverride,
  resolveEffectivePermissions,
} from '../../lib/team-roles';
import {
  ROLE_HELP_LANGUAGE_OPTIONS,
  ROLE_HELP_UI,
  RoleHelpLanguage,
  getPermissionCopy,
  getPermissionGroupLabel,
  getRoleHelpCopy,
  loadRoleHelpLanguage,
  saveRoleHelpLanguage,
} from '../../lib/team-roles-i18n';
import { useAppStore } from '../../store/useAppStore';
import { CustomSelect } from '../ui/CustomSelect';
import { EmptyState, ModalDialog, SkeletonBlock } from '../ui/Primitives';
import type { TeamInvitation, TeamMember } from '../../types/restaurant';

interface TeamResponse {
  members: TeamMember[];
  invitations: TeamInvitation[];
  maxStaff: number;
  currentUserId: number;
  currentUserRole: string;
  currentUserPermissions?: string[];
}

export function samePermissionSet(a: PermissionKey[], b: PermissionKey[]): boolean {
  if (a.length !== b.length) return false;
  const setA = new Set(a);
  return b.every((k) => setA.has(k));
}

function RoleLanguageSwitcher({
  language,
  onChange,
  testIdPrefix,
}: {
  language: RoleHelpLanguage;
  onChange: (lang: RoleHelpLanguage) => void;
  testIdPrefix: string;
}) {
  const ui = ROLE_HELP_UI[language];
  return (
    <div
      role="group"
      aria-label={ui.languageAriaLabel}
      data-testid={`${testIdPrefix}-lang-switcher`}
      onClick={(e) => e.stopPropagation()}
      className="inline-flex items-center gap-0.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-100/90 dark:bg-stone-900 p-0.5 shrink-0"
    >
      <Languages
        className="w-3.5 h-3.5 text-stone-400 dark:text-stone-500 ml-1.5 mr-0.5 hidden sm:block shrink-0"
        aria-hidden="true"
      />
      {ROLE_HELP_LANGUAGE_OPTIONS.map((opt) => {
        const active = language === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            aria-pressed={active}
            data-testid={`${testIdPrefix}-lang-${opt.id}`}
            onClick={(e) => {
              e.stopPropagation();
              onChange(opt.id);
            }}
            className={`px-2 py-1 rounded-md text-[11px] sm:text-xs font-medium leading-none transition-colors whitespace-nowrap min-h-[28px] ${
              active
                ? 'bg-white dark:bg-stone-800 text-amber-800 dark:text-amber-300 shadow-2xs ring-1 ring-stone-200/80 dark:ring-stone-700'
                : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export function PermissionEditor({
  role,
  selected,
  actorAllowedSet,
  language,
  onLanguageChange,
  onChange,
  testIdPrefix,
}: {
  role: AssignableTeamRoleId;
  selected: PermissionKey[];
  actorAllowedSet: Set<PermissionKey>;
  language: RoleHelpLanguage;
  onLanguageChange: (lang: RoleHelpLanguage) => void;
  onChange: (next: PermissionKey[]) => void;
  testIdPrefix: string;
}) {
  const defaults = useMemo(() => getDefaultPermissionsForRole(role), [role]);
  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const isCustom = !samePermissionSet(selected, defaults);
  const ui = ROLE_HELP_UI.en;

  function togglePermission(key: PermissionKey) {
    if (!actorAllowedSet.has(key)) return;
    const next = new Set(selectedSet);
    if (next.has(key)) {
      next.delete(key);
    } else {
      next.add(key);
    }
    onChange(ALL_PERMISSION_KEYS.filter((k) => next.has(k)));
  }

  return (
    <div
      data-testid={`${testIdPrefix}-permission-editor`}
      className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/50 dark:bg-stone-900/25 overflow-hidden"
    >
      <div className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-stone-200/80 dark:border-stone-800/80 bg-white dark:bg-[#181F26]">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
          <span className="text-xs font-medium text-stone-700 dark:text-stone-200">
            {ui.enabledSummary(selected.length, ALL_PERMISSION_KEYS.length)}
          </span>
          {isCustom && (
            <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">
              · {ui.customBadge}
            </span>
          )}
          {isCustom && (
            <button
              type="button"
              onClick={() => onChange(defaults.filter((k) => actorAllowedSet.has(k)))}
              className="text-xs font-medium text-amber-700 dark:text-amber-400 hover:underline whitespace-nowrap"
            >
              {ui.resetDefaults}
            </button>
          )}
        </div>
        <RoleLanguageSwitcher
          language={language}
          onChange={onLanguageChange}
          testIdPrefix={`${testIdPrefix}-perm`}
        />
      </div>

      <div className="sm:max-h-[420px] sm:overflow-y-auto divide-y divide-stone-200/70 dark:divide-stone-800">
        {PERMISSION_GROUPS.map((group) => {
          const items = PERMISSION_DEFINITIONS.filter((p) => p.group === group);
          const groupLabel = getPermissionGroupLabel(group, 'en');
          return (
            <div key={group} className="bg-white dark:bg-[#181F26]">
              <div className="px-3.5 py-2 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400 bg-stone-50 dark:bg-stone-900/60 border-b border-stone-100 dark:border-stone-800/70">
                {groupLabel}
              </div>
              <div className="divide-y divide-stone-100 dark:divide-stone-800/70">
                {items.map((perm) => {
                  const enabled = selectedSet.has(perm.key);
                  const canAssign = actorAllowedSet.has(perm.key);
                  const copy = getPermissionCopy(perm.key, language);
                  return (
                    <button
                      key={perm.key}
                      type="button"
                      role="switch"
                      aria-checked={enabled}
                      disabled={!canAssign}
                      data-testid={`${testIdPrefix}-perm-${perm.key}`}
                      onClick={() => togglePermission(perm.key)}
                      className={`w-full px-3.5 py-3 flex items-center justify-between gap-3.5 text-left transition-colors border-l-[3px] ${
                        enabled
                          ? 'border-l-amber-600 bg-amber-50/35 dark:bg-amber-950/15'
                          : 'border-l-transparent bg-white dark:bg-[#181F26]'
                      } ${
                        canAssign
                          ? 'hover:bg-stone-50/80 dark:hover:bg-stone-900/40 cursor-pointer'
                          : 'opacity-50 cursor-not-allowed'
                      }`}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block text-[13px] sm:text-sm font-semibold text-stone-900 dark:text-stone-100 leading-snug">
                          {copy.label}
                        </span>
                        <span className="block text-xs sm:text-[13px] text-stone-600 dark:text-stone-300 leading-relaxed mt-0.5">
                          {copy.description}
                        </span>
                      </span>
                      <span
                        className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors ${
                          enabled ? 'bg-amber-700' : 'bg-stone-200 dark:bg-stone-700'
                        }`}
                      >
                        <span
                          className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                            enabled ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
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
  const [permissionsOpen, setPermissionsOpen] = useState(false);
  const [helpLang, setHelpLang] = useState<RoleHelpLanguage>(() => loadRoleHelpLanguage());

  function handleHelpLangChange(next: RoleHelpLanguage) {
    setHelpLang(next);
    saveRoleHelpLanguage(next);
  }
  const helpUi = ROLE_HELP_UI.en;

  // Invite Member modal state (Role, Email, Phone + optional custom permissions)
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [inviteRole, setInviteRole] = useState<AssignableTeamRoleId>('manager');
  const [inviteEmail, setInviteEmail] = useState('');
  const [invitePhone, setInvitePhone] = useState('');
  const [invitePermissions, setInvitePermissions] = useState<PermissionKey[]>(() =>
    getDefaultPermissionsForRole('manager')
  );
  const [invitePermsOpen, setInvitePermsOpen] = useState(false);
  const [inviteError, setInviteError] = useState('');
  const [createdInvite, setCreatedInvite] = useState<TeamInvitation | null>(null);

  // Edit Connected Staff modal state (never shown for Owner)
  const [editingMember, setEditingMember] = useState<TeamMember | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editRole, setEditRole] = useState<AssignableTeamRoleId>('staff');
  const [editStatus, setEditStatus] = useState<'active' | 'inactive'>('active');
  const [editPermissions, setEditPermissions] = useState<PermissionKey[]>([]);
  const [editPermsOpen, setEditPermsOpen] = useState(false);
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
  const assignableRoles = useMemo(
    () => getAssignableRoles(currentUserRole, data?.currentUserPermissions),
    [currentUserRole, data?.currentUserPermissions]
  );
  const actorAllowedSet = useMemo(() => {
    const lower = currentUserRole.trim().toLowerCase();
    if (lower === 'owner' || lower === 'super_admin') {
      return new Set<PermissionKey>(ALL_PERMISSION_KEYS);
    }
    return new Set<PermissionKey>(
      resolveEffectivePermissions(currentUserRole, data?.currentUserPermissions)
    );
  }, [currentUserRole, data?.currentUserPermissions]);

  const restaurantDisplayName = tenantName || 'Our Restaurant';
  const appOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const totalSeatsUsed = members.length + invitations.length;

  const roleFilterOptions = useMemo(() => {
    const opts: { value: string; label: string }[] = [
      { value: 'all', label: `All roles (${members.length})` },
    ];
    for (const r of TEAM_ROLES) {
      const count = members.filter((m) => getRoleMeta(m.role).id === r.id).length;
      if (count > 0 || roleFilter === r.id) {
        opts.push({ value: r.id, label: `${r.label} (${count})` });
      }
    }
    return opts;
  }, [members, roleFilter]);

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
        description: 'Share it directly or via WhatsApp.',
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
          permissions: invitePermissions,
        }),
      }),
    onSuccess: (invite) => {
      queryClient.invalidateQueries({ queryKey: ['team-members'] });
      setCreatedInvite(invite);
      setInviteError('');
      addToast({
        type: 'success',
        title: 'Invite link ready',
        description: `Share with ${invite.email}.`,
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
        payload.permissions = editPermissions;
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
    setInvitePermissions(
      getDefaultPermissionsForRole(defaultRole).filter((k) => actorAllowedSet.has(k))
    );
    setInvitePermsOpen(false);
    setInviteModalOpen(true);
  }

  function openEditModal(member: TeamMember) {
    setEditError('');
    setEditingMember(member);
    setEditName(member.fullName);
    setEditPhone(member.phone || '');
    const normalized = getRoleMeta(member.role).id;
    const effective =
      member.effectivePermissions && member.effectivePermissions.length > 0
        ? resolveEffectivePermissions(member.role, member.effectivePermissions)
        : resolveEffectivePermissions(member.role, member.permissionsJson);
    setEditRole(normalized === 'owner' ? 'manager' : normalized);
    setEditStatus(member.status === 'inactive' ? 'inactive' : 'active');
    setEditPermissions(effective);
    setEditPermsOpen(hasCustomPermissionsOverride(member.role, member.permissionsJson));
    setEditPassword('');
    setShowEditPassword(false);
  }

  const selectedInviteRoleCopy = getRoleHelpCopy(inviteRole, 'en');
  const selectedEditRoleCopy = getRoleHelpCopy(editRole, 'en');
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
    <div className="w-full space-y-6">
      {/* Minimal Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <h2 className="text-lg font-semibold tracking-tight text-stone-900 dark:text-stone-100">
            Team &amp; Roles
          </h2>
          <p className="text-xs text-stone-500 dark:text-stone-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span>
              <span className="font-mono-num font-medium text-stone-700 dark:text-stone-300">
                {totalSeatsUsed}
              </span>{' '}
              of{' '}
              <span className="font-mono-num font-medium text-stone-700 dark:text-stone-300">
                {maxStaff}
              </span>{' '}
              seats used
            </span>
            {invitations.length > 0 && (
              <span className="text-amber-700 dark:text-amber-400 font-medium">
                · <span className="font-mono-num">{invitations.length}</span> pending
              </span>
            )}
          </p>
        </div>

        {assignableRoles.length > 0 && (
          <button
            type="button"
            onClick={openInviteModal}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[38px]"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Add Member</span>
          </button>
        )}
      </div>

      {/* Search & Filter Row (only displayed when more than 1 member exists) */}
      {members.length > 1 && (
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              aria-label="Search team members"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by name, email, or phone..."
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] text-xs text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-amber-700/20 focus:border-amber-700 dark:focus:border-amber-500 min-h-[38px]"
            />
          </div>
          <div className="sm:w-44 shrink-0">
            <CustomSelect
              id="team-role-filter"
              ariaLabel="Filter by role"
              value={roleFilter}
              onChange={(val) => setRoleFilter(val as 'all' | TeamRoleId)}
              options={roleFilterOptions}
              triggerClassName="!text-xs !min-h-[38px] !bg-white dark:!bg-[#181F26] !border-stone-200 dark:!border-stone-800"
            />
          </div>
        </div>
      )}

      {/* Active Team Directory */}
      <section className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] overflow-hidden">
        {!isLoading && !error && filteredMembers.length > 0 && (
          <div className="hidden sm:flex items-center px-5 py-2.5 border-b border-stone-100 dark:border-stone-800/80 text-[11px] font-medium uppercase tracking-wider text-stone-400 dark:text-stone-500">
            <span className="flex-1 min-w-0">Member</span>
            <span className="w-32 shrink-0">Role</span>
            <span className="w-24 shrink-0 text-right">Actions</span>
          </div>
        )}

        {isLoading ? (
          <div className="p-5">
            <SkeletonBlock rows={3} />
          </div>
        ) : error ? (
          <div className="p-5 flex items-center gap-2 text-xs text-red-700 dark:text-red-300 bg-red-50/50 dark:bg-red-950/20">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error instanceof Error ? error.message : 'Unable to load team members.'}</span>
          </div>
        ) : filteredMembers.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No matching team members"
              description="Try clearing your search or switching the role filter."
            />
          </div>
        ) : (
          <div className="divide-y divide-stone-100 dark:divide-stone-800/80">
            {filteredMembers.map((member) => {
              const roleMeta = getRoleMeta(member.role);
              const isSelf = member.id === currentUserId;
              const isOwner = roleMeta.id === 'owner';
              const isInactive = member.status === 'inactive';

              const canEdit = canEditOrRemoveTarget({
                actorUserId: currentUserId,
                actorRole: currentUserRole,
                actorPermissions: data?.currentUserPermissions,
                targetUserId: member.id,
                targetRole: member.role,
                action: 'edit',
              }).allowed;

              const canDelete = canEditOrRemoveTarget({
                actorUserId: currentUserId,
                actorRole: currentUserRole,
                actorPermissions: data?.currentUserPermissions,
                targetUserId: member.id,
                targetRole: member.role,
                action: 'delete',
              }).allowed;

              return (
                <div
                  key={member.id}
                  data-testid={`team-member-row-${member.id}`}
                  className={`px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center gap-3 transition-colors hover:bg-stone-50/60 dark:hover:bg-stone-900/35 ${
                    isInactive ? 'opacity-65' : ''
                  }`}
                >
                  {/* Member identity */}
                  <div className="flex items-center gap-3 flex-1 min-w-0">
                    {member.avatarUrl ? (
                      <img
                        src={member.avatarUrl}
                        alt={member.fullName}
                        referrerPolicy="no-referrer"
                        className="w-9 h-9 rounded-full object-cover border border-stone-200 dark:border-stone-700 shrink-0"
                      />
                    ) : (
                      <div
                        className={`w-9 h-9 rounded-full text-xs font-semibold flex items-center justify-center shrink-0 ${
                          isOwner
                            ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 ring-1 ring-inset ring-amber-200/70 dark:ring-amber-900/50'
                            : 'bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-200'
                        }`}
                      >
                        {getInitials(member.fullName)}
                      </div>
                    )}

                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-sm font-medium text-stone-900 dark:text-stone-100 truncate">
                          {member.fullName}
                        </span>
                        {isSelf && (
                          <span className="text-[11px] font-normal text-stone-400 dark:text-stone-500 shrink-0">
                            (You)
                          </span>
                        )}
                        {isInactive && (
                          <span className="text-[11px] font-medium text-red-600 dark:text-red-400 shrink-0">
                            · Inactive
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-stone-500 dark:text-stone-400 min-w-0">
                        <span className="truncate max-w-full">{member.email}</span>
                        {member.phone && (
                          <>
                            <span className="text-stone-300 dark:text-stone-700 hidden sm:inline">
                              ·
                            </span>
                            <span className="font-mono-num whitespace-nowrap">{member.phone}</span>
                          </>
                        )}
                      </div>

                      {/* Mobile-only quiet role line */}
                      <div className="sm:hidden flex items-center gap-1.5 pt-0.5 text-xs">
                        {isOwner ? (
                          <span className="inline-flex items-center gap-1 font-medium text-amber-800 dark:text-amber-300">
                            <Lock className="w-3 h-3 shrink-0" />
                            <span>Primary Owner</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 font-medium text-stone-600 dark:text-stone-300">
                            <span>{roleMeta.label}</span>
                            {hasCustomPermissionsOverride(member.role, member.permissionsJson) && (
                              <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                                · Custom
                              </span>
                            )}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Desktop role column */}
                  <div className="hidden sm:flex items-center w-36 shrink-0">
                    {isOwner ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-800 dark:text-amber-300">
                        <Lock className="w-3 h-3 shrink-0" />
                        <span>{roleMeta.label}</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-stone-700 dark:text-stone-300 whitespace-nowrap">
                        <span>{roleMeta.label}</span>
                        {hasCustomPermissionsOverride(member.role, member.permissionsJson) && (
                          <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                            · Custom
                          </span>
                        )}
                      </span>
                    )}
                  </div>

                  {/* Row Actions: Owner row is strictly locked (NO Edit / NO Remove) */}
                  <div className="flex items-center sm:justify-end gap-1 sm:w-24 shrink-0 pl-12 sm:pl-0">
                    {isOwner ? (
                      <span className="hidden sm:inline-flex items-center text-[11px] text-stone-400 dark:text-stone-500">
                        Locked
                      </span>
                    ) : canEdit || canDelete ? (
                      <>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => openEditModal(member)}
                            aria-label={`Edit ${member.fullName}`}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors min-h-[34px]"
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
                            title="Remove member"
                            className="inline-flex items-center justify-center p-2 rounded-lg text-stone-400 dark:text-stone-500 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors min-w-[34px] min-h-[34px]"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Pending Invitations */}
      {invitations.length > 0 && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between gap-2 px-0.5">
            <h3 className="text-xs font-semibold text-stone-700 dark:text-stone-300">
              Pending Invitations{' '}
              <span className="font-mono-num text-stone-400 dark:text-stone-500 font-normal">
                ({invitations.length})
              </span>
            </h3>
            <span className="hidden sm:inline text-[11px] text-stone-400 dark:text-stone-500">
              Pre-fills email and phone on registration
            </span>
          </div>

          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] divide-y divide-stone-100 dark:divide-stone-800/80 overflow-hidden">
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
                  className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors hover:bg-stone-50/60 dark:hover:bg-stone-900/35"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-full bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
                      <Clock className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm min-w-0">
                        <span className="font-medium text-stone-900 dark:text-stone-100 truncate">
                          {invite.email}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-stone-500 dark:text-stone-400">
                        <span className="font-medium text-stone-700 dark:text-stone-300">
                          {roleMeta.label}
                          {hasCustomPermissionsOverride(invite.role, invite.permissionsJson) && (
                            <span className="text-amber-700 dark:text-amber-400 ml-1">· Custom</span>
                          )}
                        </span>
                        <span className="text-stone-300 dark:text-stone-700">·</span>
                        <span className="font-mono-num whitespace-nowrap">{invite.phone}</span>
                        <span className="text-stone-300 dark:text-stone-700">·</span>
                        <span className="text-amber-700 dark:text-amber-400">Invited</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 sm:shrink-0 pl-12 sm:pl-0">
                    <button
                      type="button"
                      onClick={() => copyInviteLink(invite.token)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800 text-xs font-medium text-stone-700 dark:text-stone-200 transition-colors min-h-[34px] whitespace-nowrap"
                    >
                      {isCopied ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5 text-stone-400" />
                          <span>Copy Link</span>
                        </>
                      )}
                    </button>

                    <a
                      href={whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/60 dark:bg-emerald-950/30 hover:bg-emerald-100/70 dark:hover:bg-emerald-950/50 text-xs font-medium text-emerald-700 dark:text-emerald-400 transition-colors min-h-[34px] whitespace-nowrap"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>WhatsApp</span>
                    </a>

                    <button
                      type="button"
                      disabled={revokeInviteMutation.isPending}
                      onClick={() => revokeInviteMutation.mutate(invite.id)}
                      aria-label={`Revoke invite for ${invite.email}`}
                      title="Revoke invitation"
                      className="inline-flex items-center justify-center p-2 rounded-lg text-stone-400 dark:text-stone-500 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors disabled:opacity-50 min-w-[34px] min-h-[34px]"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Collapsible Role Permissions Guide (collapsed by default to keep the view minimal) */}
      <section className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] overflow-hidden">
        <button
          type="button"
          onClick={() => setPermissionsOpen((prev) => !prev)}
          aria-expanded={permissionsOpen}
          className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-2.5 text-left hover:bg-stone-50/60 dark:hover:bg-stone-900/30 transition-colors cursor-pointer"
        >
          <span className="inline-flex items-center gap-2 text-[13px] font-semibold text-stone-800 dark:text-stone-100">
            <Shield className="w-4 h-4 text-stone-400 dark:text-stone-500 shrink-0" />
            <span>{helpUi.guideTitle}</span>
            <span className="font-normal text-xs text-stone-400 dark:text-stone-500">
              · {helpUi.rolesCount(TEAM_ROLES.length)}
            </span>
          </span>
          <ChevronDown
            className={`w-4 h-4 text-stone-400 transition-transform duration-200 shrink-0 ${
              permissionsOpen ? 'rotate-180' : ''
            }`}
          />
        </button>

        {permissionsOpen && (
          <div className="border-t border-stone-100 dark:border-stone-800/80 divide-y divide-stone-100 dark:divide-stone-800/80">
            {TEAM_ROLES.map((role) => {
              const roleCopy = getRoleHelpCopy(role.id, 'en');
              return (
                <div
                  key={role.id}
                  className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-start gap-1.5 sm:gap-6"
                >
                  <div className="sm:w-44 shrink-0 space-y-0.5">
                    <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-stone-900 dark:text-stone-100">
                      {role.id === 'owner' && (
                        <Lock className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
                      )}
                      <span>{roleCopy.label}</span>
                    </span>
                    <div className="text-[11px] font-medium text-stone-400 dark:text-stone-500">
                      {helpUi.permissionsCount(role.defaultPermissions.length)}
                    </div>
                  </div>
                  <p className="text-xs sm:text-[13px] text-stone-600 dark:text-stone-300 leading-relaxed flex-1">
                    {roleCopy.description}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Invite Member Modal (Strictly 3 fields: Role, Email, Phone -> Copy Link & Share on WhatsApp) */}
      <ModalDialog
        open={inviteModalOpen}
        onClose={() => setInviteModalOpen(false)}
        title={createdInvite ? 'Invitation Ready' : 'Invite Team Member'}
        subtitle={
          createdInvite
            ? 'Email and phone are locked to this private link.'
            : 'Choose a role and enter their email and phone number.'
        }
      >
        {createdInvite ? (
          <div className="space-y-4">
            <div className="rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/40 px-3.5 py-3 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-stone-900 dark:text-stone-100 truncate">
                  {createdInvite.email}
                </span>
                <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400 shrink-0">
                  {getRoleMeta(createdInvite.role).label}
                </span>
              </div>
              <div className="text-xs font-mono-num text-stone-500 dark:text-stone-400">
                {createdInvite.phone}
              </div>
            </div>

            <div>
              <label
                htmlFor="generated-invite-link"
                className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5"
              >
                Registration link
              </label>
              <div className="flex items-center gap-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3 py-2.5">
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
              <p className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] font-medium text-stone-500 dark:text-stone-400">
                <Clock className="w-3 h-3 text-amber-700 dark:text-amber-400 shrink-0" />
                <span>Expires in {TEAM_INVITE_TTL_HOURS} hours • Single-use link</span>
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => copyInviteLink(createdInvite.token)}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800 text-xs font-semibold text-stone-800 dark:text-stone-100 transition-colors min-h-[40px]"
              >
                {copiedToken === createdInvite.token ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-600" />
                    <span>Link Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4 text-stone-500" />
                    <span>Copy Link</span>
                  </>
                )}
              </button>

              <a
                href={createdWhatsAppUrl}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="share-whatsapp-link"
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-semibold transition-colors min-h-[40px]"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Share on WhatsApp</span>
              </a>
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setInviteModalOpen(false)}
                className="px-4 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold min-h-[38px]"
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
              if (members.some((m) => isSamePhoneNumber(m.phone, invitePhone))) {
                setInviteError(
                  'This mobile number is already registered to a team member. One mobile number cannot be used twice.'
                );
                return;
              }
              if (
                invitations.some(
                  (inv) =>
                    inv.status === 'pending' &&
                    new Date(inv.expiresAt).getTime() > Date.now() &&
                    isSamePhoneNumber(inv.phone, invitePhone)
                )
              ) {
                setInviteError(
                  'A pending invitation already exists for this mobile number. One mobile number cannot be used twice.'
                );
                return;
              }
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
              <label
                htmlFor="team-invite-role"
                className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1.5"
              >
                Role
              </label>
              <CustomSelect
                id="team-invite-role"
                ariaLabel="Role"
                value={inviteRole}
                onChange={(val) => {
                  const nextRole = val as AssignableTeamRoleId;
                  setInviteRole(nextRole);
                  setInvitePermissions(
                    getDefaultPermissionsForRole(nextRole).filter((k) => actorAllowedSet.has(k))
                  );
                }}
                options={assignableRoles.map((r) => {
                  const roleCopy = getRoleHelpCopy(r.id, 'en');
                  return {
                    value: r.id,
                    label: roleCopy.label,
                    description: roleCopy.accessSummary,
                  };
                })}
                triggerClassName="!min-h-[42px]"
              />
              <div className="mt-2 rounded-lg border border-stone-200/80 dark:border-stone-800 bg-stone-50/80 dark:bg-stone-900/50 px-3 py-2.5 text-xs sm:text-[13px] leading-relaxed text-stone-700 dark:text-stone-300">
                <span className="font-semibold text-stone-900 dark:text-stone-100">
                  {helpUi.defaultAccessHint}{' '}
                </span>
                {selectedInviteRoleCopy.description}
              </div>
            </div>

            <div className="space-y-2">
              <button
                type="button"
                aria-expanded={invitePermsOpen}
                onClick={() => setInvitePermsOpen((prev) => !prev)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50/70 dark:bg-stone-900/40 hover:bg-stone-100/70 dark:hover:bg-stone-800/60 flex items-center justify-between gap-2 text-xs sm:text-[13px] transition-colors"
              >
                <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 font-semibold text-stone-800 dark:text-stone-100 text-left">
                  <Shield className="w-4 h-4 text-stone-400 shrink-0" />
                  <span>{helpUi.customizePermissions}</span>
                  <span className="font-normal text-xs text-stone-500 dark:text-stone-400">
                    · {helpUi.enabledSummary(invitePermissions.length, ALL_PERMISSION_KEYS.length)}
                  </span>
                  {!samePermissionSet(
                    invitePermissions,
                    getDefaultPermissionsForRole(inviteRole)
                  ) && (
                    <span className="text-amber-700 dark:text-amber-400 text-xs font-semibold">
                      · {helpUi.customBadge}
                    </span>
                  )}
                </span>
                <ChevronDown
                  className={`w-4 h-4 text-stone-400 transition-transform shrink-0 ${
                    invitePermsOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {invitePermsOpen && (
                <PermissionEditor
                  role={inviteRole}
                  selected={invitePermissions}
                  actorAllowedSet={actorAllowedSet}
                  language={helpLang}
                  onLanguageChange={handleHelpLangChange}
                  onChange={setInvitePermissions}
                  testIdPrefix="invite"
                />
              )}
            </div>

            <div>
              <label
                htmlFor="team-invite-email"
                className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5"
              >
                Email address
              </label>
              <input
                id="team-invite-email"
                type="email"
                required
                placeholder="staff@example.com"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2.5 text-sm text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-amber-700/20 focus:border-amber-700 dark:focus:border-amber-500 min-h-[42px]"
              />
            </div>

            <div>
              <label
                htmlFor="team-invite-phone"
                className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5"
              >
                Phone number
              </label>
              <input
                id="team-invite-phone"
                type="tel"
                required
                minLength={7}
                placeholder="+91 98765 43210"
                value={invitePhone}
                onChange={(e) => setInvitePhone(e.target.value)}
                className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2.5 text-sm font-mono-num text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-amber-700/20 focus:border-amber-700 dark:focus:border-amber-500 min-h-[42px]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setInviteModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-medium text-stone-700 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800 min-h-[38px]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={createInviteMutation.isPending}
                className="px-4 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold disabled:opacity-50 min-h-[38px]"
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
        subtitle={
          editingMember
            ? `${getRoleMeta(editingMember.role).label} · ${editingMember.email}`
            : undefined
        }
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
                  className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5"
                >
                  Full name
                </label>
                <input
                  id="team-edit-name"
                  type="text"
                  required
                  minLength={2}
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2.5 text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-700/20 focus:border-amber-700 dark:focus:border-amber-500 min-h-[42px]"
                />
              </div>

              <div>
                <label
                  htmlFor="team-edit-phone"
                  className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5"
                >
                  Phone
                </label>
                <input
                  id="team-edit-phone"
                  type="tel"
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2.5 text-sm font-mono-num text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-700/20 focus:border-amber-700 dark:focus:border-amber-500 min-h-[42px]"
                />
              </div>
            </div>

            {editingMember.id !== currentUserId && (
              <>
                <div className="space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <label
                          htmlFor="team-edit-role"
                          className="block text-xs font-semibold text-stone-700 dark:text-stone-300"
                        >
                          Role
                        </label>
                      </div>
                      <CustomSelect
                        id="team-edit-role"
                        ariaLabel="Assigned Role"
                        value={editRole}
                        onChange={(val) => {
                          const nextRole = val as AssignableTeamRoleId;
                          setEditRole(nextRole);
                          setEditPermissions(
                            getDefaultPermissionsForRole(nextRole).filter((k) =>
                              actorAllowedSet.has(k)
                            )
                          );
                        }}
                        options={assignableRoles.map((r) => {
                          const roleCopy = getRoleHelpCopy(r.id, 'en');
                          return {
                            value: r.id,
                            label: roleCopy.label,
                            description: roleCopy.accessSummary,
                          };
                        })}
                        triggerClassName="!min-h-[42px]"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="team-edit-status"
                        className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1.5"
                      >
                        Status
                      </label>
                      <CustomSelect
                        id="team-edit-status"
                        ariaLabel="Account Status"
                        value={editStatus}
                        onChange={(val) => setEditStatus(val as 'active' | 'inactive')}
                        options={[
                          { value: 'active', label: 'Active' },
                          { value: 'inactive', label: 'Inactive' },
                        ]}
                        triggerClassName="!min-h-[42px]"
                      />
                    </div>
                  </div>

                  {/* Role explanation (English only; language switcher lives inside Permissions) */}
                  <div className="rounded-xl border border-stone-200/90 dark:border-stone-800 bg-stone-50/80 dark:bg-stone-900/50 p-3 space-y-1">
                    <span className="block text-xs font-semibold text-stone-800 dark:text-stone-100">
                      {selectedEditRoleCopy.label} ·{' '}
                      <span className="font-normal text-stone-500 dark:text-stone-400">
                        {helpUi.roleSummaryLabel}
                      </span>
                    </span>
                    <p className="text-xs sm:text-[13px] leading-relaxed text-stone-700 dark:text-stone-300">
                      {selectedEditRoleCopy.description}
                    </p>
                  </div>
                </div>

                <div className="space-y-2">
                  <button
                    type="button"
                    aria-expanded={editPermsOpen}
                    onClick={() => setEditPermsOpen((prev) => !prev)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50/70 dark:bg-stone-900/40 hover:bg-stone-100/70 dark:hover:bg-stone-800/60 flex items-center justify-between gap-2 text-xs sm:text-[13px] transition-colors"
                  >
                    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 font-semibold text-stone-800 dark:text-stone-100 text-left">
                      <Shield className="w-4 h-4 text-stone-400 shrink-0" />
                      <span>{helpUi.permissionsHeading}</span>
                      <span className="font-normal text-xs text-stone-500 dark:text-stone-400">
                        · {helpUi.enabledSummary(editPermissions.length, ALL_PERMISSION_KEYS.length)}
                      </span>
                      {!samePermissionSet(
                        editPermissions,
                        getDefaultPermissionsForRole(editRole)
                      ) && (
                        <span className="text-amber-700 dark:text-amber-400 text-xs font-semibold">
                          · {helpUi.customBadge}
                        </span>
                      )}
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 text-stone-400 transition-transform shrink-0 ${
                        editPermsOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {editPermsOpen && (
                    <PermissionEditor
                      role={editRole}
                      selected={editPermissions}
                      actorAllowedSet={actorAllowedSet}
                      language={helpLang}
                      onLanguageChange={handleHelpLangChange}
                      onChange={setEditPermissions}
                      testIdPrefix="edit"
                    />
                  )}
                </div>
              </>
            )}

            <div>
              <label
                htmlFor="team-edit-password"
                className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5"
              >
                Reset password <span className="font-normal text-stone-400">(optional)</span>
              </label>
              <div className="relative">
                <input
                  id="team-edit-password"
                  type={showEditPassword ? 'text' : 'password'}
                  minLength={8}
                  placeholder="Leave blank to keep current password"
                  value={editPassword}
                  onChange={(e) => setEditPassword(e.target.value)}
                  className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 pl-3 pr-10 py-2.5 text-sm text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-amber-700/20 focus:border-amber-700 dark:focus:border-amber-500 min-h-[42px]"
                />
                <button
                  type="button"
                  onClick={() => setShowEditPassword((v) => !v)}
                  aria-label={showEditPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
                >
                  {showEditPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingMember(null)}
                className="px-4 py-2 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-medium text-stone-700 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800 min-h-[38px]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={updateMemberMutation.isPending}
                className="px-4 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold disabled:opacity-50 min-h-[38px]"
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
        subtitle="They will immediately lose access to this workspace."
      >
        {removingMember && (
          <div className="space-y-4">
            <div className="rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/40 px-3.5 py-3 space-y-0.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium text-stone-900 dark:text-stone-100 truncate">
                  {removingMember.fullName}
                </span>
                <span className="text-[11px] font-medium text-stone-500 dark:text-stone-400 shrink-0">
                  {getRoleMeta(removingMember.role).label}
                </span>
              </div>
              <div className="text-xs text-stone-500 dark:text-stone-400 truncate">
                {removingMember.email}
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRemovingMember(null)}
                className="px-4 py-2 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-medium text-stone-700 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800 min-h-[38px]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteMemberMutation.isPending}
                onClick={() => deleteMemberMutation.mutate(removingMember.id)}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold disabled:opacity-50 min-h-[38px]"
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
