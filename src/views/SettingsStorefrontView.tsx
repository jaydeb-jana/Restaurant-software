import { useEffect } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  LifeBuoy,
  Settings,
  Users,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { PageHeader } from '../components/ui/Primitives';
import {
  GeneralSettingsPanel,
  type OwnerProfileSummary,
} from '../components/settings/GeneralSettingsPanel';
import { TeamRolesPanel } from '../components/settings/TeamRolesPanel';
import {
  SupportTicketsPanel,
  type SupportTicket,
} from '../components/settings/SupportTicketsPanel';
import type { Tenant } from '../types/restaurant';

type SettingsTabId = 'general' | 'team' | 'support';

function resolveTabParam(tabParam: string | null): SettingsTabId {
  if (tabParam === 'team' || tabParam === 'support') {
    return tabParam;
  }
  return 'general';
}

export function SettingsStorefrontView({
  tenant,
  owner,
  userRole,
}: {
  tenant?: Tenant;
  owner?: OwnerProfileSummary | null;
  userRole?: string;
}) {
  const navigate = useNavigate();
  const { tab: routeTab, itemId: routeItemId } = useParams<{ tab?: string; itemId?: string }>();
  const [searchParams] = useSearchParams();
  const tabParam = searchParams.get('tab');

  const normalizedRole = (userRole || '').trim().toLowerCase();
  const isOwner = normalizedRole === 'owner' || normalizedRole === 'super_admin';

  const rawTab = resolveTabParam(routeTab ?? tabParam);
  const activeTab: SettingsTabId = !isOwner && rawTab === 'general' ? 'team' : rawTab;
  const parsedTicketId =
    activeTab === 'support' && routeItemId && /^\d+$/.test(routeItemId)
      ? Number(routeItemId)
      : null;

  // Redirect legacy /settings/plan or /settings/website bookmarks, and keep General strictly Owner-only
  useEffect(() => {
    const activeParam = routeTab ?? tabParam;
    if (activeParam === 'plan') {
      navigate('/plan', { replace: true });
    } else if (activeParam === 'website' || activeParam === 'subdomain') {
      navigate('/website', { replace: true });
    } else if (!isOwner && (!activeParam || activeParam === 'general')) {
      navigate('/settings/team', { replace: true });
    }
  }, [tabParam, routeTab, isOwner, navigate]);

  function selectTab(next: SettingsTabId) {
    if (next === activeTab && !tabParam) return;
    navigate(next === 'general' ? '/settings' : `/settings/${next}`);
  }

  const { data: tickets = [], isLoading: ticketsLoading } = useQuery<SupportTicket[]>({
    queryKey: ['support-tickets', tenant?.id],
    queryFn: () => apiFetch('/api/support'),
    enabled: Boolean(tenant?.id),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        description={
          isOwner
            ? 'Manage your restaurant profile, GST billing defaults, operating hours, team roles, and support requests.'
            : 'Manage team members, custom permissions, and support requests.'
        }
      />

      {/* Crisp Segmented Tabs */}
      <div
        role="tablist"
        aria-label="Settings, team, and support sections"
        className={`grid ${
          isOwner ? 'grid-cols-3 sm:inline-grid sm:grid-cols-3' : 'grid-cols-2 sm:inline-grid sm:grid-cols-2'
        } p-1 gap-1 sm:gap-0 rounded-xl bg-stone-200/75 dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800 w-full sm:w-auto`}
      >
        {[
          ...(isOwner ? [{ id: 'general' as const, label: 'General', icon: Settings }] : []),
          { id: 'team' as const, label: 'Team & Roles', icon: Users },
          {
            id: 'support' as const,
            label: tickets.length > 0 ? `Support (${tickets.length})` : 'Support',
            icon: LifeBuoy,
          },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              data-testid={`settings-tab-${tab.id}`}
              onClick={() => selectTab(tab.id)}
              className={`inline-flex items-center justify-center gap-1.5 sm:gap-2 px-2.5 sm:px-4 py-2.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                isActive
                  ? 'bg-amber-700 text-white shadow-xs'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Team & Roles Tab */}
      {activeTab === 'team' && (
        <TeamRolesPanel
          tenantId={tenant?.id}
          tenantName={tenant?.name}
          fallbackUserRole={userRole}
        />
      )}

      {/* General Settings Tab (Owner Only) */}
      {activeTab === 'general' && isOwner && (
        <GeneralSettingsPanel tenant={tenant} owner={owner} />
      )}

      {/* Support Tab */}
      {activeTab === 'support' && (
        <SupportTicketsPanel
          tenantId={tenant?.id}
          tickets={tickets}
          ticketsLoading={ticketsLoading}
          selectedTicketId={parsedTicketId}
          onSelectTicket={(id) =>
            navigate(id ? `/settings/support/${id}` : '/settings/support')
          }
        />
      )}
    </div>
  );
}
