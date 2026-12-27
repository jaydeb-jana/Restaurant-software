import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ExternalLink, Settings } from 'lucide-react';
import { buildRestaurantWebsiteUrl, getPublicSiteOrigin } from '../lib/restaurant-website';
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

  return (
    <div className="w-full space-y-6" data-testid="website-workspace-view">
      {/* Standalone Website Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <h1 className="font-display text-2xl sm:text-[26px] font-bold tracking-tight text-stone-900 dark:text-stone-100">
            Website
          </h1>
          <p className="text-xs sm:text-sm text-stone-500 dark:text-stone-400">
            Public link, front photo, gallery, and search visibility.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Link
            to="/settings"
            className="min-h-[38px] px-3.5 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#181F26] hover:bg-stone-50 dark:hover:bg-stone-800 text-xs font-medium text-stone-700 dark:text-stone-200 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Settings className="w-3.5 h-3.5 text-stone-400 shrink-0" />
            <span>Settings</span>
          </Link>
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
