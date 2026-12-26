import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  AlertTriangle,
  Bell,
  CalendarClock,
  Check,
  Clock,
  Loader2,
  Mail,
  MessageCircle,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings,
  Trash2,
  Zap,
} from 'lucide-react';
import type { PlatformMessagingSettingsDto } from './AdminConnectTab';
import { apiFetch } from '../../lib/api';
import { useAppStore } from '../../store/useAppStore';
import { ModalDialog } from '../ui/Primitives';
import { CustomSelect } from '../ui/CustomSelect';
import {
  BROADCAST_AUDIENCES,
  BROADCAST_CHANNELS,
  BROADCAST_TYPES,
  BROADCAST_VARIABLES,
  formatBroadcastAudienceLabel,
  formatBroadcastChannelLabel,
  formatBroadcastTypeLabel,
  formatTimeRemaining,
  getAutoBroadcastRuleMeta,
  matchesBroadcastAudience,
  renderBroadcastTemplate,
  type AutoBroadcastTriggerKey,
  type AutoBroadcastTriggerMode,
  type BroadcastAudience,
  type BroadcastCampaignStatus,
  type BroadcastChannel,
  type BroadcastDeliveryStatus,
  type BroadcastType,
} from '../../lib/broadcast-templates';
import { formatCompactDateTime, type AdminTenantRow } from './adminTypes';

interface AutoBroadcastRuleRow {
  id: number;
  triggerKey: AutoBroadcastTriggerKey;
  mode: AutoBroadcastTriggerMode;
  sortOrder: number;
  name: string;
  description: string;
  isEnabled: boolean;
  type: BroadcastType;
  titleTemplate: string;
  bodyTemplate: string;
  channelsJson: BroadcastChannel[];
  totalSentCount: number;
  lastTriggeredAt: string | null;
  updatedByEmail: string;
  updatedAt: string;
}

interface BroadcastStats {
  totalDeliveries: number;
  queued: number;
  sent: number;
  read: number;
  skipped: number;
  failed: number;
  byChannel: Record<
    string,
    { total: number; queued: number; sent: number; read: number; skipped: number; failed: number }
  >;
}

interface BroadcastCampaignRow {
  id: number;
  announcementId: number | null;
  templateId: number | null;
  title: string;
  body: string;
  type: BroadcastType;
  channelsJson: BroadcastChannel[];
  audienceType: BroadcastAudience | string;
  targetTenantIdsJson: number[];
  totalRecipients: number;
  status?: BroadcastCampaignStatus;
  scheduledAt?: string | null;
  createdByEmail: string;
  createdAt: string;
  stats: BroadcastStats;
}

function toLocalDatetimeInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

interface BroadcastDeliveryRow {
  id: number;
  campaignId: number;
  tenantId: number | null;
  tenantName: string;
  ownerName: string;
  recipientEmail: string;
  recipientPhone: string;
  channel: BroadcastChannel;
  renderedTitle: string;
  renderedBody: string;
  notificationId: number | null;
  status: BroadcastDeliveryStatus;
  statusNote: string;
  sentAt: string | null;
  readAt: string | null;
  createdAt: string;
  updatedAt: string;
}

function channelIcon(channel: string) {
  if (channel === 'whatsapp') return <MessageCircle className="w-3.5 h-3.5" />;
  if (channel === 'email') return <Mail className="w-3.5 h-3.5" />;
  return <Bell className="w-3.5 h-3.5" />;
}

function deliveryStatusBadge(status: string): { label: string; className: string } {
  switch (status) {
    case 'sent':
    case 'read':
      return {
        label: 'Sent',
        className:
          'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200/80 dark:border-emerald-900/70',
      };
    case 'queued':
      return {
        label: 'Pending',
        className:
          'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200/80 dark:border-amber-900/70',
      };
    case 'failed':
      return {
        label: 'Failed',
        className:
          'bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 border-red-200/80 dark:border-red-900/70',
      };
    case 'skipped':
    default:
      return {
        label: 'Not Sent',
        className:
          'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700',
      };
  }
}

function typeBadgeClass(type: string): string {
  switch (type) {
    case 'maintenance':
    case 'alert':
      return 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border-red-200/70 dark:border-red-900/60';
    case 'payment':
      return 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200/70 dark:border-amber-900/60';
    case 'offer':
    case 'feature':
      return 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200/70 dark:border-emerald-900/60';
    case 'welcome':
    case 'update':
      return 'bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 border-sky-200/70 dark:border-sky-900/60';
    default:
      return 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700';
  }
}

function hasPaidPlan(t: AdminTenantRow): boolean {
  return t.status === 'active' && Boolean(t.planId) && t.mrrInr > 0;
}

function resolveCampaignAudienceLabel(audienceType: string): string {
  const autoMeta = getAutoBroadcastRuleMeta(audienceType);
  if (autoMeta) return autoMeta.name;
  return formatBroadcastAudienceLabel(audienceType);
}

export function AdminBroadcastsTab({ tenants }: { tenants: AdminTenantRow[] }) {
  const queryClient = useQueryClient();
  const { addToast } = useAppStore();

  const [subTab, setSubTab] = useState<'campaigns' | 'auto'>('campaigns');

  // Manual broadcast composer modal state
  const [composeOpen, setComposeOpen] = useState(false);
  const [editingCampaignId, setEditingCampaignId] = useState<number | null>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [type, setType] = useState<BroadcastType>('info');
  const [channels, setChannels] = useState<BroadcastChannel[]>(['in_app']);
  const [audienceType, setAudienceType] = useState<BroadcastAudience>('all');
  const [selectedTenantIds, setSelectedTenantIds] = useState<number[]>([]);
  const [previewTenantId, setPreviewTenantId] = useState<string>('');
  const [activeField, setActiveField] = useState<'title' | 'body'>('body');
  const bodyRef = useRef<HTMLTextAreaElement | null>(null);
  const titleRef = useRef<HTMLInputElement | null>(null);
  const [formError, setFormError] = useState('');
  const [scheduleMode, setScheduleMode] = useState(false);
  const [scheduledAtInput, setScheduledAtInput] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Auto broadcast rule editor modal state
  const [editingRule, setEditingRule] = useState<AutoBroadcastRuleRow | null>(null);
  const [ruleEnabled, setRuleEnabled] = useState(false);
  const [ruleType, setRuleType] = useState<BroadcastType>('info');
  const [ruleTitle, setRuleTitle] = useState('');
  const [ruleBody, setRuleBody] = useState('');
  const [ruleChannels, setRuleChannels] = useState<BroadcastChannel[]>(['in_app']);
  const [ruleActiveField, setRuleActiveField] = useState<'title' | 'body'>('body');
  const ruleTitleRef = useRef<HTMLInputElement | null>(null);
  const ruleBodyRef = useRef<HTMLTextAreaElement | null>(null);
  const [ruleError, setRuleError] = useState('');
  const [togglingRuleId, setTogglingRuleId] = useState<number | null>(null);

  // Tracking modal state (separate per messaging system)
  const [trackCampaignId, setTrackCampaignId] = useState<number | null>(null);
  const [trackChannelTab, setTrackChannelTab] = useState<BroadcastChannel>('in_app');
  const [trackStatusFilter, setTrackStatusFilter] = useState<'all' | 'sent' | 'failed'>('all');
  const [deleteTargetCampaign, setDeleteTargetCampaign] = useState<BroadcastCampaignRow | null>(null);

  // Search filter for broadcasts list
  const [campaignSearch, setCampaignSearch] = useState('');

  // Standalone Schedule modal (for rescheduling or shortcut Publish Now)
  const [scheduleModalCampaign, setScheduleModalCampaign] = useState<BroadcastCampaignRow | null>(null);
  const [scheduleModalInput, setScheduleModalInput] = useState('');
  const [scheduleModalError, setScheduleModalError] = useState('');

  // Delivery pacing & typing simulation settings modal
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [inAppDelaySeconds, setInAppDelaySeconds] = useState(1);
  const [emailDelaySeconds, setEmailDelaySeconds] = useState(3);
  const [whatsappIntervalMinutes, setWhatsappIntervalMinutes] = useState(10);
  const [whatsappTypingMode, setWhatsappTypingMode] = useState<'auto' | 'manual'>('auto');
  const [whatsappTypingSeconds, setWhatsappTypingSeconds] = useState(4);

  const { data, isLoading, refetch } = useQuery<{
    campaigns: BroadcastCampaignRow[];
  }>({
    queryKey: ['super-admin-broadcasts'],
    queryFn: () => apiFetch('/api/super-admin/broadcasts'),
  });

  const { data: autoData, isLoading: autoLoading } = useQuery<{ rules: AutoBroadcastRuleRow[] }>({
    queryKey: ['super-admin-auto-broadcasts'],
    queryFn: () => apiFetch('/api/super-admin/auto-broadcasts'),
  });

  const campaigns = data?.campaigns || [];
  const autoRules = autoData?.rules || [];

  const hasPendingSchedules = useMemo(
    () => campaigns.some((c) => c.status === 'scheduled' && Boolean(c.scheduledAt)),
    [campaigns]
  );

  const { data: msgSettingsData } = useQuery<{ settings: PlatformMessagingSettingsDto }>({
    queryKey: ['super-admin-messaging-settings'],
    queryFn: () => apiFetch('/api/super-admin/messaging-settings'),
  });

  useEffect(() => {
    const s = msgSettingsData?.settings;
    if (!s) return;
    setInAppDelaySeconds(s.inAppDelaySeconds);
    setEmailDelaySeconds(s.emailDelaySeconds);
    setWhatsappIntervalMinutes(s.whatsappIntervalMinutes);
    setWhatsappTypingMode(s.whatsappTypingMode);
    setWhatsappTypingSeconds(s.whatsappTypingSeconds);
  }, [msgSettingsData]);

  // Keep countdown live (15s tick) only when scheduling UI or scheduled broadcasts exist
  useEffect(() => {
    if (!hasPendingSchedules && !scheduleMode && !scheduleModalCampaign) return;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [hasPendingSchedules, scheduleMode, scheduleModalCampaign]);

  // Auto-refresh right when a scheduled broadcast reaches its publish time
  useEffect(() => {
    const dueNow = campaigns.some(
      (c) =>
        c.status === 'scheduled' &&
        c.scheduledAt &&
        new Date(c.scheduledAt).getTime() <= nowMs
    );
    if (!dueNow) return;
    const timer = window.setTimeout(() => {
      void refetch();
      void queryClient.invalidateQueries({ queryKey: ['super-admin-overview'] });
    }, 1_500);
    return () => window.clearTimeout(timer);
  }, [campaigns, nowMs, refetch, queryClient]);

  const {
    data: trackData,
    isLoading: trackLoading,
    isFetching: trackFetching,
    refetch: refetchTrack,
  } = useQuery<{ campaign: BroadcastCampaignRow; deliveries: BroadcastDeliveryRow[] }>({
    queryKey: ['super-admin-broadcast-detail', trackCampaignId],
    queryFn: () => apiFetch(`/api/super-admin/broadcasts/${trackCampaignId}`),
    enabled: Boolean(trackCampaignId),
  });

  const audienceCount = useMemo(
    () =>
      tenants.filter((t) =>
        matchesBroadcastAudience(
          {
            id: t.id,
            status: t.status,
            planId: t.planId,
            billingCycle: t.billingCycle,
            mrrInr: t.mrrInr,
            trialEndsAt: t.trialEndsAt,
            subscriptionRenewsAt: t.subscriptionRenewsAt,
            createdAt: t.createdAt,
          },
          audienceType,
          selectedTenantIds
        )
      ).length,
    [tenants, audienceType, selectedTenantIds]
  );

  const previewTenant = useMemo(() => {
    if (previewTenantId) {
      const found = tenants.find((t) => String(t.id) === previewTenantId);
      if (found) return found;
    }
    return tenants[0] || null;
  }, [tenants, previewTenantId]);

  const previewContext = useMemo(
    () =>
      previewTenant
        ? {
            ownerName: previewTenant.ownerName || previewTenant.name,
            shopName: previewTenant.name,
            email: previewTenant.ownerEmail || previewTenant.email,
            phone: previewTenant.ownerPhone || previewTenant.phone,
            balanceInr: previewTenant.mrrInr,
            planName: hasPaidPlan(previewTenant) ? previewTenant.planName : 'No Plan',
            expiryDate: previewTenant.subscriptionRenewsAt || previewTenant.trialEndsAt || null,
            status: previewTenant.status,
            orderCount: previewTenant.orderCount,
            gmvInr: previewTenant.gmvInr,
          }
        : {
            ownerName: 'Rajesh Sharma',
            shopName: 'Spice House',
            email: 'owner@spicehouse.in',
            phone: '+91 9876543210',
            balanceInr: 2499,
            planName: 'Starter Cafe',
            expiryDate: new Date(Date.now() + 3 * 86400000).toISOString(),
            status: 'active',
            orderCount: 120,
            gmvInr: 48500,
          },
    [previewTenant]
  );

  const autoCounts = useMemo(() => {
    const enabled = autoRules.filter((r) => r.isEnabled).length;
    const totalSent = autoRules.reduce((sum, r) => sum + Number(r.totalSentCount || 0), 0);
    const eventCount = autoRules.filter((r) => r.mode === 'event').length;
    const scheduleCount = autoRules.filter((r) => r.mode === 'schedule').length;
    return { total: autoRules.length, enabled, totalSent, eventCount, scheduleCount };
  }, [autoRules]);

  const eventRules = useMemo(() => autoRules.filter((r) => r.mode === 'event'), [autoRules]);
  const scheduleRules = useMemo(() => autoRules.filter((r) => r.mode === 'schedule'), [autoRules]);

  function toggleChannel(list: BroadcastChannel[], value: BroadcastChannel): BroadcastChannel[] {
    if (list.includes(value)) {
      if (list.length === 1) return list;
      return list.filter((c) => c !== value);
    }
    return [...list, value];
  }

  function insertToken(token: string, target: 'composer' | 'rule') {
    if (target === 'rule') {
      if (ruleActiveField === 'title') {
        const el = ruleTitleRef.current;
        if (!el) {
          setRuleTitle((prev) => `${prev}${token}`);
          return;
        }
        const start = el.selectionStart ?? ruleTitle.length;
        const end = el.selectionEnd ?? ruleTitle.length;
        setRuleTitle(`${ruleTitle.slice(0, start)}${token}${ruleTitle.slice(end)}`);
        setTimeout(() => {
          el.focus();
          el.setSelectionRange(start + token.length, start + token.length);
        }, 0);
        return;
      }
      const el = ruleBodyRef.current;
      if (!el) {
        setRuleBody((prev) => `${prev}${token}`);
        return;
      }
      const start = el.selectionStart ?? ruleBody.length;
      const end = el.selectionEnd ?? ruleBody.length;
      setRuleBody(`${ruleBody.slice(0, start)}${token}${ruleBody.slice(end)}`);
      setTimeout(() => {
        el.focus();
        el.setSelectionRange(start + token.length, start + token.length);
      }, 0);
      return;
    }

    if (activeField === 'title') {
      const el = titleRef.current;
      if (!el) {
        setTitle((prev) => `${prev}${token}`);
        return;
      }
      const start = el.selectionStart ?? title.length;
      const end = el.selectionEnd ?? title.length;
      setTitle(`${title.slice(0, start)}${token}${title.slice(end)}`);
      return;
    }
    const el = bodyRef.current;
    if (!el) {
      setBody((prev) => `${prev}${token}`);
      return;
    }
    const start = el.selectionStart ?? body.length;
    const end = el.selectionEnd ?? body.length;
    setBody(`${body.slice(0, start)}${token}${body.slice(end)}`);
    setTimeout(() => {
      el.focus();
      el.setSelectionRange(start + token.length, start + token.length);
    }, 0);
  }

  function openNewBroadcast() {
    setFormError('');
    setEditingCampaignId(null);
    setSelectedTenantIds([]);
    setAudienceType('all');
    setTitle('');
    setBody('');
    setType('info');
    setChannels(['in_app']);
    setScheduleMode(false);
    setScheduledAtInput('');
    setNowMs(Date.now());
    setComposeOpen(true);
  }

  function openEditScheduled(c: BroadcastCampaignRow) {
    setFormError('');
    setEditingCampaignId(c.id);
    setTitle(c.title);
    setBody(c.body);
    setType(c.type);
    setChannels(c.channelsJson?.length ? c.channelsJson : ['in_app']);
    setAudienceType((c.audienceType as BroadcastAudience) || 'all');
    setSelectedTenantIds(c.targetTenantIdsJson || []);
    setScheduleMode(false);
    setScheduledAtInput(
      c.scheduledAt
        ? toLocalDatetimeInputValue(new Date(c.scheduledAt))
        : toLocalDatetimeInputValue(new Date(Date.now() + 60 * 60 * 1000))
    );
    setNowMs(Date.now());
    setComposeOpen(true);
  }

  function openScheduleModal(c: BroadcastCampaignRow) {
    setScheduleModalError('');
    setScheduleModalCampaign(c);
    setScheduleModalInput(
      c.scheduledAt
        ? toLocalDatetimeInputValue(new Date(c.scheduledAt))
        : toLocalDatetimeInputValue(new Date(Date.now() + 60 * 60 * 1000))
    );
    setNowMs(Date.now());
  }

  function openEditRule(rule: AutoBroadcastRuleRow) {
    setRuleError('');
    setEditingRule(rule);
    setRuleEnabled(rule.isEnabled);
    setRuleType(rule.type);
    setRuleTitle(rule.titleTemplate);
    setRuleBody(rule.bodyTemplate);
    setRuleChannels(rule.channelsJson?.length ? rule.channelsJson : ['in_app']);
    setRuleActiveField('body');
  }

  const submitBroadcastMutation = useMutation({
    mutationFn: async (targetStatus: BroadcastCampaignStatus) => {
      const payload: Record<string, unknown> = {
        title: title.trim(),
        body: body.trim(),
        type,
        channels,
        audienceType,
        targetTenantIds: audienceType === 'selected' ? selectedTenantIds : [],
        status: targetStatus,
      };
      if (targetStatus === 'scheduled' && scheduledAtInput) {
        payload.scheduledAt = new Date(scheduledAtInput).toISOString();
      }

      if (editingCampaignId) {
        return apiFetch<{ campaign: BroadcastCampaignRow; deliveryCount: number }>(
          `/api/super-admin/broadcasts/${editingCampaignId}`,
          { method: 'PATCH', body: JSON.stringify(payload) }
        );
      }

      return apiFetch<{ campaign: BroadcastCampaignRow; deliveryCount: number }>(
        '/api/super-admin/broadcasts',
        { method: 'POST', body: JSON.stringify(payload) }
      );
    },
    onSuccess: (res, targetStatus) => {
      queryClient.invalidateQueries({ queryKey: ['super-admin-broadcasts'] });
      queryClient.invalidateQueries({ queryKey: ['super-admin-overview'] });
      queryClient.invalidateQueries({ queryKey: ['bootstrap'] });
      setComposeOpen(false);
      setEditingCampaignId(null);
      setScheduleMode(false);
      setScheduledAtInput('');
      if (targetStatus === 'scheduled') {
        const remaining = formatTimeRemaining(res.campaign.scheduledAt, Date.now());
        addToast({
          type: 'success',
          title: remaining
            ? `Scheduled to publish in ${remaining}`
            : 'Broadcast scheduled',
        });
      } else {
        setTrackCampaignId(res.campaign.id);
        setTrackChannelTab(res.campaign.channelsJson?.[0] || 'in_app');
        setTrackStatusFilter('all');
        addToast({
          type: 'success',
          title: `Broadcast published (${res.campaign.totalRecipients} shops)`,
        });
      }
    },
    onError: (err: Error) => {
      setFormError(err.message);
      addToast({ type: 'error', title: err.message });
    },
  });

  const publishDraftMutation = useMutation({
    mutationFn: (id: number) =>
      apiFetch<{ campaign: BroadcastCampaignRow; deliveryCount: number }>(
        `/api/super-admin/broadcasts/${id}/publish`,
        { method: 'POST' }
      ),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['super-admin-broadcasts'] });
      queryClient.invalidateQueries({ queryKey: ['super-admin-overview'] });
      queryClient.invalidateQueries({ queryKey: ['bootstrap'] });
      setTrackCampaignId(res.campaign.id);
      setTrackChannelTab(res.campaign.channelsJson?.[0] || 'in_app');
      setTrackStatusFilter('all');
      addToast({
        type: 'success',
        title: `Broadcast published (${res.campaign.totalRecipients} shops)`,
      });
    },
    onError: (err: Error) => addToast({ type: 'error', title: err.message }),
  });

  const toggleRuleMutation = useMutation({
    mutationFn: ({ id, isEnabled }: { id: number; isEnabled: boolean }) =>
      apiFetch<{ rule: AutoBroadcastRuleRow }>(`/api/super-admin/auto-broadcasts/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isEnabled }),
      }),
    onMutate: ({ id }) => setTogglingRuleId(id),
    onSettled: () => setTogglingRuleId(null),
    onSuccess: (res) => {
      queryClient.setQueryData<{ rules: AutoBroadcastRuleRow[] }>(
        ['super-admin-auto-broadcasts'],
        (prev) =>
          prev
            ? {
                rules: prev.rules.map((r) => (r.id === res.rule.id ? res.rule : r)),
              }
            : { rules: [res.rule] }
      );
      addToast({
        type: 'success',
        title: `${res.rule.name} turned ${res.rule.isEnabled ? 'ON' : 'OFF'}`,
      });
    },
    onError: (err: Error) => addToast({ type: 'error', title: err.message }),
  });

  const saveRuleMutation = useMutation({
    mutationFn: () => {
      if (!editingRule) throw new Error('No rule selected.');
      return apiFetch<{ rule: AutoBroadcastRuleRow }>(
        `/api/super-admin/auto-broadcasts/${editingRule.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            isEnabled: ruleEnabled,
            type: ruleType,
            titleTemplate: ruleTitle.trim(),
            bodyTemplate: ruleBody.trim(),
            channels: ruleChannels,
          }),
        }
      );
    },
    onSuccess: (res) => {
      queryClient.setQueryData<{ rules: AutoBroadcastRuleRow[] }>(
        ['super-admin-auto-broadcasts'],
        (prev) =>
          prev
            ? {
                rules: prev.rules.map((r) => (r.id === res.rule.id ? res.rule : r)),
              }
            : { rules: [res.rule] }
      );
      setEditingRule(null);
      addToast({ type: 'success', title: `${res.rule.name} template saved` });
    },
    onError: (err: Error) => {
      setRuleError(err.message);
      addToast({ type: 'error', title: err.message });
    },
  });

  const deleteCampaignMutation = useMutation({
    mutationFn: (id: number) =>
      apiFetch(`/api/super-admin/broadcasts/${id}`, { method: 'DELETE' }),
    onSuccess: (_d, id) => {
      setDeleteTargetCampaign(null);
      if (trackCampaignId === id) setTrackCampaignId(null);
      queryClient.invalidateQueries({ queryKey: ['super-admin-broadcasts'] });
      queryClient.invalidateQueries({ queryKey: ['super-admin-overview'] });
      queryClient.invalidateQueries({ queryKey: ['bootstrap'] });
      addToast({ type: 'success', title: 'Broadcast deleted' });
    },
    onError: (err: Error) => addToast({ type: 'error', title: err.message }),
  });

  const updateScheduleOnlyMutation = useMutation({
    mutationFn: ({ campaign, iso }: { campaign: BroadcastCampaignRow; iso: string }) =>
      apiFetch(`/api/super-admin/broadcasts/${campaign.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: campaign.title,
          body: campaign.body,
          type: campaign.type,
          channels: campaign.channelsJson?.length ? campaign.channelsJson : ['in_app'],
          audienceType: campaign.audienceType,
          targetTenantIds: campaign.targetTenantIdsJson || [],
          status: 'scheduled',
          scheduledAt: iso,
        }),
      }),
    onSuccess: (_res, vars) => {
      const remaining = formatTimeRemaining(vars.iso, Date.now());
      setScheduleModalCampaign(null);
      queryClient.invalidateQueries({ queryKey: ['super-admin-broadcasts'] });
      queryClient.invalidateQueries({ queryKey: ['super-admin-overview'] });
      addToast({
        type: 'success',
        title: remaining ? `Rescheduled — publishes in ${remaining}` : 'Schedule updated',
      });
    },
    onError: (err: Error) => setScheduleModalError(err.message),
  });

  const savePacingMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ settings: PlatformMessagingSettingsDto }>('/api/super-admin/messaging-settings', {
        method: 'PATCH',
        body: JSON.stringify({
          inAppDelaySeconds: Math.max(0, Math.min(300, Math.floor(Number(inAppDelaySeconds) || 0))),
          emailDelaySeconds: Math.max(1, Math.min(600, Math.floor(Number(emailDelaySeconds) || 1))),
          whatsappIntervalMinutes: Math.max(1, Math.min(120, Math.floor(Number(whatsappIntervalMinutes) || 1))),
          whatsappTypingMode,
          whatsappTypingSeconds: Math.max(0, Math.min(60, Math.floor(Number(whatsappTypingSeconds) || 0))),
        }),
      }),
    onSuccess: (res) => {
      queryClient.setQueryData(['super-admin-messaging-settings'], res);
      setSettingsOpen(false);
      addToast({ type: 'success', title: 'Delivery delay settings saved' });
    },
    onError: (err: Error) => addToast({ type: 'error', title: err.message }),
  });

  const trackDeliveries = trackData?.deliveries || [];
  const trackCampaignChannels: BroadcastChannel[] = useMemo(() => {
    const raw = trackData?.campaign?.channelsJson;
    if (Array.isArray(raw) && raw.length > 0) return raw;
    const found = Array.from(new Set(trackDeliveries.map((d) => d.channel)));
    return found.length > 0 ? found : ['in_app'];
  }, [trackData, trackDeliveries]);

  const channelDeliveries = useMemo(
    () => trackDeliveries.filter((d) => d.channel === trackChannelTab),
    [trackDeliveries, trackChannelTab]
  );

  const channelSummary = useMemo(() => {
    const s = { total: channelDeliveries.length, sent: 0, queued: 0, failed: 0 };
    for (const d of channelDeliveries) {
      if (d.status === 'sent' || d.status === 'read') s.sent += 1;
      else if (d.status === 'queued') s.queued += 1;
      else s.failed += 1;
    }
    return s;
  }, [channelDeliveries]);

  // Show only completed API outcomes (Sent or Failed/Not Sent) — no Pending rows
  const filteredTrackDeliveries = useMemo(
    () =>
      channelDeliveries.filter((d) => {
        if (d.status === 'queued') return false;
        if (trackStatusFilter === 'sent') return d.status === 'sent' || d.status === 'read';
        if (trackStatusFilter === 'failed') return d.status === 'failed' || d.status === 'skipped';
        return true;
      }),
    [channelDeliveries, trackStatusFilter]
  );

  const filteredCampaigns = useMemo(() => {
    const q = campaignSearch.trim().toLowerCase();
    if (!q) return campaigns;
    return campaigns.filter((c) => {
      const hay = [
        c.title,
        c.body,
        formatBroadcastTypeLabel(c.type),
        resolveCampaignAudienceLabel(c.audienceType),
        c.status || 'published',
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [campaigns, campaignSearch]);

  const campaignCounts = useMemo(() => {
    let published = 0;
    let scheduled = 0;
    for (const c of campaigns) {
      if (c.status === 'scheduled' || c.status === 'draft') scheduled += 1;
      else published += 1;
    }
    return { total: campaigns.length, published, scheduled };
  }, [campaigns]);

  function renderAutoRuleCard(rule: AutoBroadcastRuleRow) {
    const busy = togglingRuleId === rule.id;
    return (
      <article
        key={rule.id}
        className={`bg-white dark:bg-[#111827] border rounded-2xl p-4 flex flex-col gap-3 transition-colors ${
          rule.isEnabled
            ? 'border-emerald-200/90 dark:border-emerald-900/60'
            : 'border-slate-200/90 dark:border-slate-800'
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {rule.name}
              </h4>
              <span
                className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-semibold whitespace-nowrap ${
                  rule.isEnabled
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200/80 dark:border-emerald-900/60'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                }`}
              >
                {rule.isEnabled ? 'ON' : 'OFF'}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {rule.description}
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={rule.isEnabled}
            aria-label={`Toggle ${rule.name}`}
            disabled={busy}
            onClick={() => toggleRuleMutation.mutate({ id: rule.id, isEnabled: !rule.isEnabled })}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus:outline-none focus:ring-2 focus:ring-slate-500/20 disabled:opacity-50 ${
              rule.isEnabled ? 'bg-slate-900 dark:bg-emerald-500' : 'bg-slate-200 dark:bg-slate-700'
            }`}
          >
            <span
              className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                rule.isEnabled ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-semibold ${typeBadgeClass(rule.type)}`}
          >
            {formatBroadcastTypeLabel(rule.type)}
          </span>
          {(rule.channelsJson || ['in_app']).map((ch) => (
            <span
              key={ch}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-medium text-slate-600 dark:text-slate-300"
            >
              {channelIcon(ch)}
              {formatBroadcastChannelLabel(ch)}
            </span>
          ))}
        </div>

        <div className="rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-100 dark:border-slate-800 p-3 space-y-1 flex-1">
          <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
            {rule.titleTemplate}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 whitespace-pre-wrap">
            {rule.bodyTemplate}
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="text-[11px] text-slate-500 font-mono-num">
            <span>{rule.totalSentCount} sent</span>
            {rule.lastTriggeredAt && (
              <>
                <span className="mx-1.5">·</span>
                <span>{formatCompactDateTime(rule.lastTriggeredAt)}</span>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={() => openEditRule(rule)}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap"
          >
            <Pencil className="w-3.5 h-3.5" />
            <span>Edit Template</span>
          </button>
        </div>
      </article>
    );
  }

  return (
    <div className="space-y-4">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="inline-flex p-0.5 rounded-lg bg-slate-200/70 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => setSubTab('campaigns')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
              subTab === 'campaigns'
                ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Broadcasts ({campaigns.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('auto')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
              subTab === 'auto'
                ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Auto Broadcast ({autoCounts.enabled}/{autoCounts.total})
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap"
          >
            <Settings className="w-3.5 h-3.5" />
            <span>Settings</span>
          </button>

          {subTab === 'campaigns' && (
            <button
              type="button"
              onClick={openNewBroadcast}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-semibold whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Broadcast</span>
            </button>
          )}
        </div>
      </div>

      {/* Broadcast Search Bar */}
      {subTab === 'campaigns' && campaigns.length > 0 && (
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={campaignSearch}
            onChange={(e) => setCampaignSearch(e.target.value)}
            placeholder="Search broadcasts by title, message, audience, or status..."
            className="w-full h-9 pl-8 pr-3 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] focus:outline-none focus:ring-2 focus:ring-slate-500/20"
          />
        </div>
      )}

      {/* Broadcast Count Strip */}
      {subTab === 'campaigns' && campaigns.length > 0 && (
        <div className="grid grid-cols-3 gap-2.5">
          {[
            { label: 'Total Broadcasts', value: campaignCounts.total },
            { label: 'Published', value: campaignCounts.published },
            { label: 'Scheduled', value: campaignCounts.scheduled },
          ].map((stat) => (
            <div
              key={stat.label}
              className="bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-xl px-4 py-3"
            >
              <div className="text-[11px] font-medium text-slate-500">{stat.label}</div>
              <div className="text-lg font-bold font-mono-num text-slate-900 dark:text-slate-100 mt-0.5">
                {stat.value.toLocaleString('en-IN')}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Auto Broadcast Summary Strip */}
      {subTab === 'auto' && autoRules.length > 0 && (
        <div className="grid grid-cols-3 gap-2.5">
          {[
            { label: 'Active Rules', value: autoCounts.enabled },
            { label: 'Total Rules', value: autoCounts.total },
            { label: 'Auto Sent', value: autoCounts.totalSent },
          ].map((stat) => (
            <div
              key={stat.label}
              className="bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-xl px-4 py-3"
            >
              <div className="text-[11px] font-medium text-slate-500">{stat.label}</div>
              <div className="text-lg font-bold font-mono-num text-slate-900 dark:text-slate-100 mt-0.5">
                {stat.value.toLocaleString('en-IN')}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Main Content */}
      {subTab === 'campaigns' ? (
        isLoading ? (
          <div className="space-y-3">
            {[1, 2].map((i) => (
              <div key={i} className="h-28 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
                <div className="h-4 w-44 rounded-md rc-skeleton" />
                <div className="h-3 w-3/4 rounded-md rc-skeleton-soft" />
                <div className="h-3 w-1/3 rounded-md rc-skeleton-soft" />
              </div>
            ))}
          </div>
        ) : campaigns.length === 0 ? (
          <div className="bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-2xl py-12 px-6 text-center space-y-2">
            <div className="w-10 h-10 mx-auto rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center">
              <Send className="w-4 h-4" />
            </div>
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              No broadcasts yet
            </div>
            <p className="text-xs text-slate-500 max-w-sm mx-auto">
              Send a manual broadcast to selected audiences or enable automatic rules in Auto Broadcast.
            </p>
          </div>
        ) : filteredCampaigns.length === 0 ? (
          <div className="bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-2xl py-10 px-6 text-center text-xs text-slate-500">
            No broadcasts match "{campaignSearch}".
          </div>
        ) : (
          <div className="space-y-3">
            {filteredCampaigns.map((c) => {
              const s = c.stats;
              const isScheduled = c.status === 'scheduled' || c.status === 'draft';
              const isAuto = c.createdByEmail === 'auto-system';
              const doneCount = s.sent + s.read;
              const failedOrSkipped = s.failed + s.skipped;
              const progressPct =
                s.totalDeliveries > 0 ? Math.round((doneCount / s.totalDeliveries) * 100) : 0;
              const scheduledCountdown =
                isScheduled && c.scheduledAt ? formatTimeRemaining(c.scheduledAt, nowMs) : '';

              return (
                <article
                  key={c.id}
                  className="bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {c.title}
                        </h3>
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-semibold whitespace-nowrap ${typeBadgeClass(c.type)}`}
                        >
                          {formatBroadcastTypeLabel(c.type)}
                        </span>
                        {isAuto && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 text-[10px] font-semibold whitespace-nowrap">
                            <Zap className="w-2.5 h-2.5" />
                            Auto
                          </span>
                        )}
                        {isScheduled && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 text-[10px] font-semibold whitespace-nowrap">
                            <CalendarClock className="w-2.5 h-2.5" />
                            Scheduled
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 font-mono-num">
                        <span>{formatCompactDateTime(c.createdAt)}</span>
                        <span>·</span>
                        <span className="font-sans">
                          {resolveCampaignAudienceLabel(c.audienceType)}
                        </span>
                        <span>·</span>
                        <span>{c.totalRecipients} shops</span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1.5 font-sans">
                          {(c.channelsJson || []).map((ch) => (
                            <span
                              key={ch}
                              className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 font-medium"
                            >
                              {channelIcon(ch)}
                              {formatBroadcastChannelLabel(ch)}
                            </span>
                          ))}
                        </span>
                      </div>
                    </div>

                    <div className="shrink-0">
                      <button
                        type="button"
                        aria-label="Delete broadcast"
                        onClick={() => setDeleteTargetCampaign(c)}
                        className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2 whitespace-pre-wrap">
                    {c.body}
                  </p>

                  {isScheduled ? (
                    <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2.5 border-t border-slate-100 dark:border-slate-800">
                      <div className="text-[11px] text-amber-700 dark:text-amber-300 font-medium flex items-center gap-1.5 min-w-0">
                        <Clock className="w-3.5 h-3.5 shrink-0" />
                        {c.scheduledAt ? (
                          <span className="truncate">
                            {formatCompactDateTime(c.scheduledAt)} ·{' '}
                            <span className="font-mono-num">
                              {scheduledCountdown === 'Publishing now'
                                ? 'Publishing now'
                                : `in ${scheduledCountdown}`}
                            </span>
                          </span>
                        ) : (
                          <span>No time set — edit to schedule</span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEditScheduled(c)}
                          className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openScheduleModal(c)}
                          className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-semibold"
                        >
                          <CalendarClock className="w-3.5 h-3.5" />
                          <span>Schedule</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-emerald-500 transition-all"
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-4 text-[11px] font-mono-num">
                          <div>
                            <span className="text-slate-400 block text-[10px] font-sans">Total</span>
                            <span className="font-semibold text-slate-900 dark:text-slate-100">
                              {s.totalDeliveries}
                            </span>
                          </div>
                          <div>
                            <span className="text-emerald-600 block text-[10px] font-sans">Sent</span>
                            <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                              {doneCount}
                            </span>
                          </div>
                          {failedOrSkipped > 0 && (
                            <div>
                              <span className="text-red-600 block text-[10px] font-sans">Failed</span>
                              <span className="font-semibold text-red-600 dark:text-red-400">
                                {failedOrSkipped}
                              </span>
                            </div>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            const firstChannel =
                              (c.channelsJson && c.channelsJson[0]) || 'in_app';
                            setTrackCampaignId(c.id);
                            setTrackChannelTab(firstChannel);
                            setTrackStatusFilter('all');
                          }}
                          className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-semibold whitespace-nowrap"
                        >
                          <Activity className="w-3.5 h-3.5" />
                          <span>Track Activity</span>
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )
      ) : autoLoading ? (
        <div className="space-y-3">
          {[1, 2].map((i) => (
            <div key={i} className="h-28 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
              <div className="h-4 w-40 rounded-md rc-skeleton" />
              <div className="h-3 w-2/3 rounded-md rc-skeleton-soft" />
              <div className="h-7 w-24 rounded-lg rc-skeleton" />
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-5">
          {/* Instant Event Rules */}
          <section className="space-y-2.5">
            <div className="flex items-center gap-2 px-0.5">
              <Zap className="w-4 h-4 text-slate-600 dark:text-slate-300" />
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Instant Account & Plan Events
              </h3>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {eventRules.map(renderAutoRuleCard)}
            </div>
          </section>

          {/* Plan Expiry Lifecycle Rules */}
          <section className="space-y-2.5">
            <div className="flex items-center gap-2 px-0.5">
              <CalendarClock className="w-4 h-4 text-slate-600 dark:text-slate-300" />
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Plan Expiry Lifecycle (Auto-Checked Hourly)
              </h3>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {scheduleRules.map(renderAutoRuleCard)}
            </div>
          </section>
        </div>
      )}

      {/* New / Edit Broadcast Modal */}
      <ModalDialog
        open={composeOpen}
        onClose={() => {
          setComposeOpen(false);
          setEditingCampaignId(null);
          setScheduleMode(false);
          setScheduledAtInput('');
        }}
        title={editingCampaignId ? 'Edit Scheduled Broadcast' : 'New Broadcast'}
        subtitle="Select channels, target audience, insert dynamic details, schedule for later, or publish now"
        maxWidth="max-w-2xl"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setFormError('');
            if (title.trim().length < 2) return setFormError('Enter a broadcast title.');
            if (body.trim().length < 4) return setFormError('Enter a broadcast message.');
            if (channels.length === 0) return setFormError('Select at least one channel.');
            if (audienceType === 'selected' && selectedTenantIds.length === 0) {
              return setFormError('Select at least one shop.');
            }
            submitBroadcastMutation.mutate('published');
          }}
          noValidate
          className="space-y-4"
        >
          {formError && (
            <div className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">
              {formError}
            </div>
          )}

          {/* Title + Type */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Title *</label>
              <input
                ref={titleRef}
                type="text"
                value={title}
                onFocus={() => setActiveField('title')}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Reminder for {{shop_name}}"
                className="w-full h-10 px-3 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-500/20"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Type</label>
              <CustomSelect
                ariaLabel="Broadcast type"
                value={type}
                onChange={(v) => setType(v as BroadcastType)}
                options={BROADCAST_TYPES}
              />
            </div>
          </div>

          {/* Delivery Channels */}
          <div className="space-y-1.5">
            <label className="block text-[11px] font-medium text-slate-500">
              Send Via (Select Channels) *
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {BROADCAST_CHANNELS.map((ch) => {
                const active = channels.includes(ch.value);
                return (
                  <button
                    key={ch.value}
                    type="button"
                    onClick={() => setChannels((prev) => toggleChannel(prev, ch.value))}
                    className={`p-3 rounded-xl border text-left transition-colors ${
                      active
                        ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                      <span className="inline-flex items-center gap-1.5">
                        {channelIcon(ch.value)}
                        {ch.label}
                      </span>
                      {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                    </div>
                    <div
                      className={`text-[10px] mt-1 leading-snug ${
                        active ? 'text-white/75 dark:text-slate-600' : 'text-slate-500'
                      }`}
                    >
                      {ch.description}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Target Audience */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-medium text-slate-500">Target Audience</label>
              <span className="text-[11px] font-mono-num font-semibold text-slate-700 dark:text-slate-300">
                {audienceCount} recipient{audienceCount === 1 ? '' : 's'}
              </span>
            </div>
            <CustomSelect
              ariaLabel="Target audience"
              size="sm"
              value={audienceType}
              onChange={(v) => setAudienceType(v as BroadcastAudience)}
              options={BROADCAST_AUDIENCES}
            />
            {audienceType === 'selected' && (
              <div className="max-h-36 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900">
                {tenants.map((t) => {
                  const checked = selectedTenantIds.includes(t.id);
                  return (
                    <label
                      key={t.id}
                      className="flex items-center gap-2.5 px-3 py-2 text-xs cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/60"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedTenantIds((prev) =>
                            checked ? prev.filter((id) => id !== t.id) : [...prev, t.id]
                          )
                        }
                        className="rounded border-slate-300"
                      />
                      <span className="font-medium text-slate-900 dark:text-slate-100 truncate flex-1">
                        {t.name}
                      </span>
                      <span className="text-[11px] text-slate-400 truncate max-w-[140px]">
                        {t.ownerEmail || t.email || '—'}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          {/* Dynamic Variable Chips + Message */}
          <div className="space-y-1.5">
            <label className="block text-[11px] font-medium text-slate-500">
              Insert Dynamic Data (tap to add into {activeField === 'title' ? 'Title' : 'Message'})
            </label>
            <div className="flex flex-wrap gap-1.5">
              {BROADCAST_VARIABLES.map((v) => (
                <button
                  key={v.token}
                  type="button"
                  title={v.description}
                  onClick={() => insertToken(v.token, 'composer')}
                  className="h-7 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-[11px] font-mono-num text-slate-700 dark:text-slate-200 transition-colors"
                >
                  {v.label}
                </button>
              ))}
            </div>
            <textarea
              ref={bodyRef}
              rows={4}
              value={body}
              onFocus={() => setActiveField('body')}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Hi {{owner_name}}, your shop {{shop_name}} ({{email}}) currently has plan {{plan_name}} with balance {{balance}}..."
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-500/20"
            />
          </div>

          {/* Live Shop Preview */}
          {(title || body) && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  Live Preview
                </span>
                {tenants.length > 0 && (
                  <CustomSelect
                    ariaLabel="Preview shop"
                    size="sm"
                    value={previewTenantId || String(tenants[0]?.id || '')}
                    onChange={setPreviewTenantId}
                    className="w-44"
                    options={tenants.map((t) => ({ value: String(t.id), label: t.name }))}
                  />
                )}
              </div>
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                {renderBroadcastTemplate(title || 'Untitled', previewContext)}
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                {renderBroadcastTemplate(body, previewContext)}
              </div>
            </div>
          )}

          {scheduleMode && (() => {
            const minDate = new Date(nowMs + 60_000);
            const minLocalStr = toLocalDatetimeInputValue(minDate);
            const pickedMs = scheduledAtInput ? new Date(scheduledAtInput).getTime() : NaN;
            const isValidFuture = !Number.isNaN(pickedMs) && pickedMs > nowMs + 10_000;
            const countdown = isValidFuture ? formatTimeRemaining(new Date(pickedMs), nowMs) : '';

            return (
              <div className="rounded-xl border border-amber-200/90 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/20 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                    <CalendarClock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                    Schedule Date & Time
                  </span>
                  {!editingCampaignId && (
                    <button
                      type="button"
                      onClick={() => {
                        setScheduleMode(false);
                        setFormError('');
                      }}
                      className="text-[11px] font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                    >
                      Cancel
                    </button>
                  )}
                </div>
                <input
                  type="datetime-local"
                  value={scheduledAtInput}
                  min={minLocalStr}
                  onChange={(e) => {
                    setScheduledAtInput(e.target.value);
                    setNowMs(Date.now());
                    setFormError('');
                  }}
                  className="w-full h-10 px-3 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500/20 font-mono-num"
                />
                {scheduledAtInput ? (
                  isValidFuture ? (
                    <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                      <Clock className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        Will auto-publish in <strong className="font-mono-num">{countdown}</strong>
                      </span>
                    </div>
                  ) : (
                    <div className="text-xs font-medium text-red-600 dark:text-red-400">
                      Past or current time is not allowed. Pick a future date and time.
                    </div>
                  )
                ) : (
                  <div className="text-[11px] text-slate-500">
                    Choose a future date and time to auto-publish.
                  </div>
                )}
              </div>
            );
          })()}

          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              disabled={submitBroadcastMutation.isPending}
              onClick={() => {
                setFormError('');
                if (!scheduleMode) {
                  setNowMs(Date.now());
                  if (!scheduledAtInput) {
                    setScheduledAtInput(
                      toLocalDatetimeInputValue(new Date(Date.now() + 60 * 60 * 1000))
                    );
                  }
                  setScheduleMode(true);
                  return;
                }
                if (title.trim().length < 2) return setFormError('Enter a broadcast title.');
                if (body.trim().length < 4) return setFormError('Enter a broadcast message.');
                if (channels.length === 0) return setFormError('Select at least one channel.');
                if (audienceType === 'selected' && selectedTenantIds.length === 0) {
                  return setFormError('Select at least one shop.');
                }
                if (!scheduledAtInput) {
                  return setFormError('Choose a future date and time to schedule.');
                }
                const targetMs = new Date(scheduledAtInput).getTime();
                if (Number.isNaN(targetMs) || targetMs <= Date.now() + 10_000) {
                  return setFormError('Past or current time is not allowed. Pick a future time.');
                }
                submitBroadcastMutation.mutate('scheduled');
              }}
              className={`h-10 inline-flex items-center justify-center gap-1.5 rounded-lg border text-sm font-semibold disabled:opacity-60 transition-colors ${
                scheduleMode
                  ? 'border-amber-500 bg-amber-500 hover:bg-amber-600 text-white'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100'
              }`}
            >
              <CalendarClock className="w-4 h-4" />
              <span>
                {submitBroadcastMutation.isPending
                  ? 'Scheduling...'
                  : scheduleMode
                  ? editingCampaignId
                    ? 'Save Schedule'
                    : 'Confirm Schedule'
                  : 'Schedule'}
              </span>
            </button>
            <button
              type="submit"
              disabled={submitBroadcastMutation.isPending}
              className="h-10 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-sm font-semibold disabled:opacity-60 transition-colors"
            >
              {submitBroadcastMutation.isPending ? 'Publishing...' : `Publish (${audienceCount})`}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Edit Auto Broadcast Rule Modal */}
      <ModalDialog
        open={Boolean(editingRule)}
        onClose={() => setEditingRule(null)}
        title={editingRule ? editingRule.name : 'Edit Auto Broadcast'}
        subtitle={
          editingRule
            ? editingRule.description
            : 'Configure template and toggle automatic sending'
        }
        maxWidth="max-w-xl"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setRuleError('');
            if (ruleTitle.trim().length < 2) return setRuleError('Enter a title template.');
            if (ruleBody.trim().length < 4) return setRuleError('Enter a message template.');
            if (ruleChannels.length === 0) return setRuleError('Select at least one channel.');
            saveRuleMutation.mutate();
          }}
          noValidate
          className="space-y-4"
        >
          {ruleError && (
            <div className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">
              {ruleError}
            </div>
          )}

          {/* Enable / Disable Row */}
          <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/50 px-3.5 py-3">
            <div>
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Rule Status
              </div>
              <div className="text-[11px] text-slate-500">
                {ruleEnabled
                  ? 'Active — sends automatically when triggered'
                  : 'Paused — will not send until turned ON'}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={ruleEnabled}
              aria-label="Enable auto broadcast rule"
              onClick={() => setRuleEnabled((prev) => !prev)}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors ${
                ruleEnabled ? 'bg-slate-900 dark:bg-emerald-500' : 'bg-slate-300 dark:bg-slate-700'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                  ruleEnabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Message Type
              </label>
              <CustomSelect
                ariaLabel="Rule message type"
                size="sm"
                value={ruleType}
                onChange={(v) => setRuleType(v as BroadcastType)}
                options={BROADCAST_TYPES}
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Send Channels
              </label>
              <div className="flex flex-wrap gap-1.5">
                {BROADCAST_CHANNELS.map((ch) => {
                  const active = ruleChannels.includes(ch.value);
                  return (
                    <button
                      key={ch.value}
                      type="button"
                      onClick={() => setRuleChannels((prev) => toggleChannel(prev, ch.value))}
                      className={`inline-flex items-center gap-1 h-9 px-2.5 rounded-lg border text-xs font-medium ${
                        active
                          ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {channelIcon(ch.value)}
                      {formatBroadcastChannelLabel(ch.value)}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">
              Title Template *
            </label>
            <input
              ref={ruleTitleRef}
              type="text"
              value={ruleTitle}
              onFocus={() => setRuleActiveField('title')}
              onChange={(e) => setRuleTitle(e.target.value)}
              className="w-full h-10 px-3 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-500/20"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-[11px] font-medium text-slate-500">
              Insert Dynamic Data (into {ruleActiveField === 'title' ? 'Title' : 'Message'})
            </label>
            <div className="flex flex-wrap gap-1.5">
              {BROADCAST_VARIABLES.map((v) => (
                <button
                  key={v.token}
                  type="button"
                  title={v.description}
                  onClick={() => insertToken(v.token, 'rule')}
                  className="h-7 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-[11px] text-slate-700 dark:text-slate-200"
                >
                  {v.label}
                </button>
              ))}
            </div>
            <textarea
              ref={ruleBodyRef}
              rows={4}
              value={ruleBody}
              onFocus={() => setRuleActiveField('body')}
              onChange={(e) => setRuleBody(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-500/20"
            />
          </div>

          {/* Preview */}
          {(ruleTitle || ruleBody) && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3 space-y-1.5">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                Sample Preview ({previewContext.shopName})
              </div>
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                {renderBroadcastTemplate(ruleTitle || 'Untitled', previewContext)}
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                {renderBroadcastTemplate(ruleBody, previewContext)}
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={saveRuleMutation.isPending}
            className="w-full h-10 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-sm font-semibold disabled:opacity-60"
          >
            {saveRuleMutation.isPending ? 'Saving...' : 'Save Rule'}
          </button>
        </form>
      </ModalDialog>

      {/* Step-by-Step Broadcast Tracking Modal */}
      <ModalDialog
        open={Boolean(trackCampaignId)}
        onClose={() => setTrackCampaignId(null)}
        title={trackData?.campaign?.title || 'Broadcast Tracking'}
        subtitle={
          trackData?.campaign
            ? `${formatBroadcastTypeLabel(trackData.campaign.type)} · ${formatCompactDateTime(trackData.campaign.createdAt)}`
            : 'Loading delivery steps...'
        }
        maxWidth="max-w-3xl"
      >
        {trackLoading || !trackData ? (
          <div className="py-12 text-center text-xs text-slate-500">Loading tracking data...</div>
        ) : (
          <div className="space-y-4">
            {/* Polished Equal-Width Channel Tabs (Zero Mobile Clipping) */}
            <div
              className={`grid gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 ${
                trackCampaignChannels.length === 1
                  ? 'grid-cols-1'
                  : trackCampaignChannels.length === 2
                    ? 'grid-cols-2'
                    : 'grid-cols-3'
              }`}
            >
              {trackCampaignChannels.map((ch) => {
                const chCount = trackDeliveries.filter((d) => d.channel === ch).length;
                const active = trackChannelTab === ch;
                const activeTone =
                  ch === 'whatsapp'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : ch === 'email'
                      ? 'bg-sky-600 text-white shadow-sm'
                      : 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 shadow-sm';
                return (
                  <button
                    key={ch}
                    type="button"
                    onClick={() => {
                      setTrackChannelTab(ch);
                      setTrackStatusFilter('all');
                    }}
                    className={`flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 py-2 px-1.5 rounded-lg text-[11px] sm:text-xs font-semibold transition-all min-w-0 ${
                      active
                        ? activeTone
                        : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <span className="shrink-0">{channelIcon(ch)}</span>
                    <span className="truncate">{formatBroadcastChannelLabel(ch)}</span>
                    <span
                      className={`font-mono-num text-[10px] px-1.5 py-0.5 rounded-md leading-none shrink-0 ${
                        active
                          ? 'bg-white/20 text-current'
                          : 'bg-slate-200/80 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {chCount}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Per-Channel Summary (Total, Sent, Failed — No Pending) */}
            <div className="grid grid-cols-3 gap-2">
              {[
                {
                  key: 'all' as const,
                  label: 'Total',
                  value: channelSummary.total,
                  tone: 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50',
                  valClass: 'text-slate-900 dark:text-slate-100',
                },
                {
                  key: 'sent' as const,
                  label: 'Sent',
                  value: channelSummary.sent,
                  tone: 'border-emerald-200/70 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/30',
                  valClass: 'text-emerald-700 dark:text-emerald-400',
                },
                {
                  key: 'failed' as const,
                  label: 'Failed',
                  value: channelSummary.failed,
                  tone: 'border-red-200/70 dark:border-red-900/60 bg-red-50/50 dark:bg-red-950/30',
                  valClass: 'text-red-600 dark:text-red-400',
                },
              ].map((st) => (
                <button
                  key={st.label}
                  type="button"
                  onClick={() => setTrackStatusFilter(st.key)}
                  className={`p-3 rounded-xl border text-left transition-colors ${st.tone} ${
                    trackStatusFilter === st.key ? 'ring-2 ring-slate-900/20 dark:ring-slate-100/20' : ''
                  }`}
                >
                  <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    {st.label}
                  </div>
                  <div className={`text-xl font-bold font-mono-num mt-0.5 ${st.valClass}`}>
                    {st.value}
                  </div>
                </button>
              ))}
            </div>

            {/* Breakdown Header + Sync */}
            <div className="flex items-center justify-between gap-2">
              <div className="text-[11px] text-slate-500 font-medium">
                {formatBroadcastChannelLabel(trackChannelTab)} results
              </div>
              <button
                type="button"
                disabled={trackFetching}
                onClick={() => refetchTrack()}
                className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${trackFetching ? 'animate-spin' : ''}`} />
                <span>Sync</span>
              </button>
            </div>

            {channelSummary.queued > 0 && (
              <div className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-300 flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-400 shrink-0" />
                <span>
                  Sending {channelSummary.queued} remaining via{' '}
                  {formatBroadcastChannelLabel(trackChannelTab)} API. Completed results appear below
                  as Sent or Failed.
                </span>
              </div>
            )}

            {/* Completed Results List Only (No Pending, No Copy/View/Manual Send Buttons) */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 max-h-[420px] overflow-y-auto">
              {filteredTrackDeliveries.length === 0 ? (
                <div className="py-10 px-4 text-center text-xs text-slate-500">
                  {channelSummary.queued > 0 && trackStatusFilter === 'all'
                    ? 'Waiting for API delivery results to finish…'
                    : 'No Sent or Failed results match this filter yet.'}
                </div>
              ) : (
                filteredTrackDeliveries.map((d) => {
                  const badge = deliveryStatusBadge(d.status);
                  const isSuccess = d.status === 'sent' || d.status === 'read';
                  return (
                    <div key={d.id} className="p-3.5 space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {d.tenantName}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate mt-0.5">
                            {d.ownerName}
                            {d.channel === 'whatsapp' && d.recipientPhone
                              ? ` · ${d.recipientPhone}`
                              : ''}
                            {d.channel === 'email' && d.recipientEmail
                              ? ` · ${d.recipientEmail}`
                              : ''}
                          </div>
                        </div>
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-semibold whitespace-nowrap shrink-0 ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      </div>

                      <div className="text-[11px] flex flex-wrap items-center justify-between gap-2">
                        <span
                          className={
                            isSuccess
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-red-600 dark:text-red-400'
                          }
                        >
                          {d.statusNote}
                        </span>
                        {d.sentAt && (
                          <span className="font-mono-num text-slate-400 shrink-0">
                            {formatCompactDateTime(d.sentAt)}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </ModalDialog>

      {/* Dedicated Schedule Time Modal (Change Date/Time + Shortcut Publish Now) */}
      <ModalDialog
        open={Boolean(scheduleModalCampaign)}
        onClose={() => setScheduleModalCampaign(null)}
        title="Schedule Broadcast"
        subtitle={scheduleModalCampaign?.title || ''}
        maxWidth="max-w-md"
      >
        {scheduleModalCampaign && (() => {
          const minLocal = toLocalDatetimeInputValue(new Date(nowMs + 60_000));
          const pickedMs = scheduleModalInput ? new Date(scheduleModalInput).getTime() : NaN;
          const isValidFuture = !Number.isNaN(pickedMs) && pickedMs > nowMs + 10_000;
          const countdown = isValidFuture ? formatTimeRemaining(new Date(pickedMs), nowMs) : '';

          return (
            <div className="space-y-4">
              {scheduleModalError && (
                <div className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">
                  {scheduleModalError}
                </div>
              )}

              <div className="space-y-2">
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Publish Date & Time
                </label>
                <input
                  type="datetime-local"
                  value={scheduleModalInput}
                  min={minLocal}
                  onChange={(e) => {
                    setScheduleModalInput(e.target.value);
                    setNowMs(Date.now());
                    setScheduleModalError('');
                  }}
                  className="w-full h-10 px-3 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500/20 font-mono-num"
                />
                {scheduleModalInput && (
                  <p
                    className={`text-xs font-medium ${
                      isValidFuture
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {isValidFuture
                      ? `Will auto-publish in ${countdown}`
                      : 'Past or current time is not allowed. Choose a future time.'}
                  </p>
                )}
              </div>

              <div className="flex flex-col gap-2 pt-1">
                <button
                  type="button"
                  disabled={updateScheduleOnlyMutation.isPending}
                  onClick={() => {
                    if (!scheduleModalInput || Number.isNaN(pickedMs) || pickedMs <= Date.now() + 10_000) {
                      setScheduleModalError('Choose a future date and time.');
                      return;
                    }
                    updateScheduleOnlyMutation.mutate({
                      campaign: scheduleModalCampaign,
                      iso: new Date(pickedMs).toISOString(),
                    });
                  }}
                  className="w-full h-10 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
                >
                  <CalendarClock className="w-4 h-4" />
                  <span>{updateScheduleOnlyMutation.isPending ? 'Saving...' : 'Save Schedule'}</span>
                </button>

                <button
                  type="button"
                  disabled={publishDraftMutation.isPending}
                  onClick={() => {
                    const targetId = scheduleModalCampaign.id;
                    setScheduleModalCampaign(null);
                    publishDraftMutation.mutate(targetId);
                  }}
                  className="w-full h-10 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-sm font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
                >
                  <Send className="w-4 h-4" />
                  <span>Publish Now</span>
                </button>
              </div>
            </div>
          );
        })()}
      </ModalDialog>

      {/* Broadcast Delivery & Anti-Ban Typing Settings Modal */}
      <ModalDialog
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        title="Broadcast Settings"
        subtitle="Control sending delays and WhatsApp human typing simulation"
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                In-App Delay (seconds)
              </label>
              <input
                type="number"
                min={0}
                max={300}
                value={inAppDelaySeconds}
                onChange={(e) => setInAppDelaySeconds(Number(e.target.value))}
                className="w-full h-10 px-3 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono-num"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Email Delay (seconds)
              </label>
              <input
                type="number"
                min={1}
                max={600}
                value={emailDelaySeconds}
                onChange={(e) => setEmailDelaySeconds(Number(e.target.value))}
                className="w-full h-10 px-3 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono-num"
              />
            </div>
          </div>

          <div className="rounded-xl border border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 p-3.5 space-y-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-800 dark:text-slate-100 mb-1">
                WhatsApp Send Interval (minutes)
              </label>
              <input
                type="number"
                min={1}
                max={120}
                value={whatsappIntervalMinutes}
                onChange={(e) => setWhatsappIntervalMinutes(Number(e.target.value))}
                className="w-full h-10 px-3 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono-num"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Wait {Math.max(1, whatsappIntervalMinutes)} minute{whatsappIntervalMinutes === 1 ? '' : 's'} between each WhatsApp message.
              </p>
            </div>

            <div className="space-y-2 pt-2 border-t border-emerald-200/60 dark:border-emerald-900/40">
              <div className="text-[11px] font-semibold text-slate-800 dark:text-slate-100">
                WhatsApp Typing Simulation (Anti-Ban)
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setWhatsappTypingMode('auto')}
                  className={`h-9 rounded-lg border text-xs font-semibold transition-colors ${
                    whatsappTypingMode === 'auto'
                      ? 'bg-slate-900 border-slate-900 text-white dark:bg-slate-100 dark:border-slate-100 dark:text-slate-900'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Auto (Human-like)
                </button>
                <button
                  type="button"
                  onClick={() => setWhatsappTypingMode('manual')}
                  className={`h-9 rounded-lg border text-xs font-semibold transition-colors ${
                    whatsappTypingMode === 'manual'
                      ? 'bg-slate-900 border-slate-900 text-white dark:bg-slate-100 dark:border-slate-100 dark:text-slate-900'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Manual Fixed
                </button>
              </div>
              {whatsappTypingMode === 'auto' ? (
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  Automatically calculates natural typing duration based on message length with slight random timing so every send behaves like a real person.
                </p>
              ) : (
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">
                    Typing Duration (seconds)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={60}
                    value={whatsappTypingSeconds}
                    onChange={(e) => setWhatsappTypingSeconds(Number(e.target.value))}
                    className="w-full h-9 px-3 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono-num"
                  />
                </div>
              )}
            </div>
          </div>

          <button
            type="button"
            disabled={savePacingMutation.isPending}
            onClick={() => savePacingMutation.mutate()}
            className="w-full h-10 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-sm font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
          >
            {savePacingMutation.isPending && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>Save Settings</span>
          </button>
        </div>
      </ModalDialog>

      {/* Safe Delete Warning Confirmation Modal */}
      <ModalDialog
        open={Boolean(deleteTargetCampaign)}
        onClose={() => setDeleteTargetCampaign(null)}
        title="Delete Broadcast?"
        maxWidth="max-w-sm"
      >
        {deleteTargetCampaign && (
          <div className="space-y-4">
            <div className="flex items-start gap-3 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 p-3.5">
              <AlertTriangle className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
              <div className="space-y-1 text-xs">
                <div className="font-semibold text-red-800 dark:text-red-200">
                  This action cannot be undone.
                </div>
                <p className="text-red-700/90 dark:text-red-300 leading-relaxed">
                  You are about to permanently delete <span className="font-semibold">"{deleteTargetCampaign.title}"</span> ({deleteTargetCampaign.totalRecipients} shops). All tracking logs for this broadcast will also be removed.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTargetCampaign(null)}
                className="h-9 px-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteCampaignMutation.isPending}
                onClick={() => deleteCampaignMutation.mutate(deleteTargetCampaign.id)}
                className="h-9 px-4 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                {deleteCampaignMutation.isPending ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Trash2 className="w-3.5 h-3.5" />
                )}
                <span>Confirm Delete</span>
              </button>
            </div>
          </div>
        )}
      </ModalDialog>
    </div>
  );
}
