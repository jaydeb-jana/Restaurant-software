import { useEffect } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  LifeBuoy,
  Settings,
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

  if (activeTab === 'team') {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Team & Roles"
          description="Invite staff, manage roles, and customize workspace permissions."
        />
        <TeamRolesPanel
          tenantId={tenant?.id}
          tenantName={tenant?.name}
          fallbackUserRole={userRole}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        description={
          isOwner
            ? 'Manage your restaurant profile, GST billing defaults, operating hours, and support requests.'
            : 'Manage support requests.'
        }
      />

      {/* Clean Minimal Underline Tab Bar */}
      <div
        role="tablist"
        aria-label="Settings and support sections"
        className="border-b border-stone-200/90 dark:border-stone-800 flex items-center gap-1 overflow-x-auto no-scrollbar -mx-1 px-1"
      >
        {[
          ...(isOwner ? [{ id: 'general' as const, label: 'General', count: null, icon: Settings }] : []),
          {
            id: 'support' as const,
            label: 'Support',
            count: tickets.length > 0 ? tickets.length : null,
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
              className={`relative h-10 px-3.5 inline-flex items-center gap-2 text-xs whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                isActive
                  ? 'font-semibold text-stone-900 dark:text-stone-100'
                  : 'font-medium text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200'
              }`}
            >
              <Icon
                className={`w-3.5 h-3.5 shrink-0 ${
                  isActive
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-stone-400 dark:text-stone-500'
                }`}
              />
              <span>{tab.label}</span>
              {tab.count !== null && (
                <span
                  className={`font-mono-num text-[11px] ${
                    isActive
                      ? 'text-amber-700 dark:text-amber-400 font-semibold'
                      : 'text-stone-400 dark:text-stone-500'
                  }`}
                >
                  {tab.count}
                </span>
              )}
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute left-2 right-2 bottom-0 h-[2px] rounded-full bg-amber-700 dark:bg-amber-500"
                />
              )}
            </button>
          );
        })}
      </div>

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
