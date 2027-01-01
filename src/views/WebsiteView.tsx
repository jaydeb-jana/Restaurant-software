import { Link, useParams } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ExternalLink, Loader2 } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { buildRestaurantWebsiteUrl, getPublicSiteOrigin } from '../lib/restaurant-website';
import { useAppStore } from '../store/useAppStore';
import { SkeletonStudioForm } from '../components/ui/Skeletons';
import { WebsiteStudioPanel } from '../components/website/WebsiteStudioPanel';
import type { Tenant } from '../types/restaurant';

export type WebsiteStudioTab = 'all' | 'overview' | 'media' | 'seo';

function resolveWebsiteTab(param: string | undefined): WebsiteStudioTab {
  if (param === 'overview' || param === 'domain') return 'overview';
  if (param === 'gallery' || param === 'media' || param === 'photos') return 'media';
  if (param === 'seo' || param === 'sitemap') return 'seo';
  return 'all';
}

export function WebsiteView({ tenant }: { tenant?: Tenant }) {
  const { tab: routeTab } = useParams<{ tab?: string }>();
  const activeTab = resolveWebsiteTab(routeTab);
  const queryClient = useQueryClient();
  const addToast = useAppStore((s) => s.addToast);

  const websiteEnabled = tenant?.socialLinksJson?.websiteEnabled !== false;

  const toggleWebsiteMutation = useMutation({
    mutationFn: (nextEnabled: boolean) =>
      apiFetch('/api/settings?light=1', {
        method: 'PATCH',
        body: JSON.stringify({ websiteEnabled: nextEnabled }),
      }),
    onSuccess: (_res, nextEnabled) => {
      queryClient.setQueriesData<{ tenant?: Tenant }>(
        { queryKey: ['bootstrap'] },
        (prev) => {
          if (!prev?.tenant) return prev;
          return {
            ...prev,
            tenant: {
              ...prev.tenant,
              socialLinksJson: {
                ...(prev.tenant.socialLinksJson || {}),
                websiteEnabled: nextEnabled,
              },
            },
          };
        }
      );
      queryClient.invalidateQueries({ queryKey: ['public-restaurant-site'] });
      addToast({
        type: nextEnabled ? 'success' : 'info',
        title: nextEnabled ? 'Website is now live' : 'Website temporarily closed',
        description: nextEnabled
          ? 'Visitors can access your public website again.'
          : 'Visitors will see a temporarily closed notice until you turn it back on.',
      });
    },
    onError: (err: Error) => {
      addToast({
        type: 'error',
        title: 'Could not update website status',
        description: err.message,
      });
    },
  });

  return (
    <div className="w-full space-y-6" data-testid="website-workspace-view">
      {/* Standalone Website Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <h1 className="font-display text-2xl sm:text-[26px] font-bold tracking-tight text-stone-900 dark:text-stone-100">
            Website
          </h1>
          <p className="text-xs sm:text-sm text-stone-500 dark:text-stone-400">
            {tenant ? (
              <>
                Editing{' '}
                <span className="font-semibold text-stone-800 dark:text-stone-200">
                  {tenant.name}
                </span>{' '}
                <span className="font-mono-num text-[11px] text-stone-400 dark:text-stone-500">
                  (/shop/{tenant.slug})
                </span>
              </>
            ) : (
              'Public link, front photo, gallery, and search visibility.'
            )}
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {tenant && (
            <button
              type="button"
              role="switch"
              aria-checked={websiteEnabled}
              aria-label={websiteEnabled ? 'Turn website off temporarily' : 'Turn website on'}
              data-testid="website-status-toggle"
              disabled={toggleWebsiteMutation.isPending}
              onClick={() => toggleWebsiteMutation.mutate(!websiteEnabled)}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-2.5 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap ${
                websiteEnabled
                  ? 'border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
                  : 'border-stone-200 dark:border-stone-700 bg-white dark:bg-[#181F26] text-stone-600 dark:text-stone-300'
              }`}
            >
              <span className="inline-flex items-center gap-1.5">
                {toggleWebsiteMutation.isPending && (
                  <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                )}
                <span>{websiteEnabled ? 'On' : 'Off'}</span>
              </span>
              <span
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                  websiteEnabled ? 'bg-emerald-600' : 'bg-stone-300 dark:bg-stone-600'
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-sm transition-transform ${
                    websiteEnabled ? 'translate-x-[18px]' : 'translate-x-[3px]'
                  }`}
                />
              </span>
            </button>
          )}
          {tenant?.slug && (
            <a
              href={buildRestaurantWebsiteUrl(tenant.slug, 'home', getPublicSiteOrigin())}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="website-header-open-btn"
              className="min-h-[38px] px-4 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <span>Open Website</span>
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
            </a>
          )}
        </div>
      </div>

      {!tenant ? (
        <SkeletonStudioForm />
      ) : (
        <>
          {activeTab !== 'all' && (
            <div>
              <Link
                to="/website"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400 hover:underline"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Show all sections</span>
              </Link>
            </div>
          )}

          <WebsiteStudioPanel tenant={tenant} sectionFilter={activeTab} />
        </>
      )}
    </div>
  );
}
