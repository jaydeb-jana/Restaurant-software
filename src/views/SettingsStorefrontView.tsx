import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ExternalLink,
  LifeBuoy,
  Save,
  Store,
  Upload,
  Trash2,
  Users,
  Globe,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { compressShopLogoFile } from '../lib/image-upload';
import {
  buildRestaurantWebsitePath,
  buildRestaurantWebsiteUrl,
} from '../lib/restaurant-website';
import { useAppStore } from '../store/useAppStore';
import {
  PageHeader,
  DataPanel,
  ModalDialog,
  EmptyState,
  SkeletonBlock,
} from '../components/ui/Primitives';
import { TeamRolesPanel } from '../components/settings/TeamRolesPanel';
import { WebsiteStudioPanel } from '../components/settings/WebsiteStudioPanel';
import type { Tenant } from '../types/restaurant';

interface SupportTicket {
  id: number;
  subject: string;
  category: string;
  priority: string;
  status: string;
  createdByName: string;
  messagesJson: Array<{ sender: string; role: string; text: string; at: string }>;
  createdAt: string;
}

type StorefrontTabId = 'storefront' | 'website' | 'team' | 'support';

function resolveTabParam(tabParam: string | null): StorefrontTabId {
  if (tabParam === 'team' || tabParam === 'support' || tabParam === 'storefront') {
    return tabParam;
  }
  if (tabParam === 'website' || tabParam === 'subdomain') {
    return 'website';
  }
  return 'storefront';
}

export function SettingsStorefrontView({
  tenant,
  userRole,
}: {
  tenant?: Tenant;
  userRole?: string;
}) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const addToast = useAppStore((s) => s.addToast);
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab');

  const [activeTab, setActiveTab] = useState<StorefrontTabId>(() => resolveTabParam(tabParam));

  // Redirect legacy /settings?tab=plan bookmarks directly to the dedicated /plan page
  useEffect(() => {
    if (tabParam === 'plan') {
      navigate('/plan', { replace: true });
      return;
    }
    if (tabParam) {
      setActiveTab(resolveTabParam(tabParam));
    }
  }, [tabParam, navigate]);

  function selectTab(next: StorefrontTabId) {
    setActiveTab(next);
    if (next === 'storefront') {
      setSearchParams({}, { replace: true });
    } else {
      setSearchParams({ tab: next }, { replace: true });
    }
  }

  // Storefront identity form state
  const [name, setName] = useState(tenant?.name || '');
  const [tagline, setTagline] = useState(tenant?.tagline || '');
  const [description, setDescription] = useState(tenant?.description || '');
  const [logoUrl, setLogoUrl] = useState(tenant?.logoUrl || '');
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [logoError, setLogoError] = useState('');
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const [brandColor, setBrandColor] = useState(tenant?.brandColor || '#B45309');
  const [phone, setPhone] = useState(tenant?.phone || '');
  const [address, setAddress] = useState(tenant?.address || '');
  const [gstin, setGstin] = useState(tenant?.gstin || '');
  const [businessHours, setBusinessHours] = useState(tenant?.businessHours || '');
  const [onlineOrderingEnabled, setOnlineOrderingEnabled] = useState(
    tenant?.onlineOrderingEnabled ?? true
  );

  // Support ticket modal state
  const [ticketModalOpen, setTicketModalOpen] = useState(false);
  const [ticketSubject, setTicketSubject] = useState('');
  const [ticketCategory, setTicketCategory] = useState<
    'Billing' | 'Technical' | 'POS Hardware' | 'Menu Setup' | 'Feature Request'
  >('Technical');
  const [ticketPriority, setTicketPriority] = useState<'low' | 'medium' | 'high' | 'urgent'>(
    'medium'
  );
  const [ticketMessage, setTicketMessage] = useState('');

  useEffect(() => {
    if (!tenant) return;
    setName(tenant.name);
    setTagline(tenant.tagline);
    setDescription(tenant.description);
    setLogoUrl(tenant.logoUrl || '');
    setBrandColor(tenant.brandColor || '#B45309');
    setPhone(tenant.phone);
    setAddress(tenant.address);
    setGstin(tenant.gstin);
    setBusinessHours(tenant.businessHours);
    setOnlineOrderingEnabled(tenant.onlineOrderingEnabled);
  }, [tenant]);

  const { data: tickets = [], isLoading: ticketsLoading } = useQuery<SupportTicket[]>({
    queryKey: ['support-tickets', tenant?.id],
    queryFn: () => apiFetch('/api/support'),
    enabled: Boolean(tenant?.id),
  });

  const saveSettingsMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['bootstrap'] });
      queryClient.invalidateQueries({ queryKey: ['qr-menu'] });
      queryClient.invalidateQueries({ queryKey: ['public-restaurant-site'] });
      addToast({
        type: 'success',
        title: 'Storefront & 6-page website updated',
      });
    },
    onError: (err: Error) => {
      addToast({ type: 'error', title: 'Save failed', description: err.message });
    },
  });

  const createTicketMutation = useMutation({
    mutationFn: () =>
      apiFetch('/api/support', {
        method: 'POST',
        body: JSON.stringify({
          subject: ticketSubject,
          category: ticketCategory,
          priority: ticketPriority,
          message: ticketMessage,
        }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['support-tickets'] });
      setTicketModalOpen(false);
      setTicketSubject('');
      setTicketMessage('');
      addToast({ type: 'success', title: 'Support ticket submitted' });
    },
    onError: (err: Error) => {
      addToast({ type: 'error', title: 'Ticket submission failed', description: err.message });
    },
  });

  async function handleLogoFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLogoError('');
    setUploadingLogo(true);
    try {
      const compressed = await compressShopLogoFile(file);
      setLogoUrl(compressed);
      addToast({
        type: 'info',
        title: 'Logo ready',
        description: 'Click Save Changes to apply your new shop logo.',
      });
    } catch (err: unknown) {
      setLogoError(err instanceof Error ? err.message : 'Could not process selected logo.');
    } finally {
      setUploadingLogo(false);
    }
  }

  function handleSaveStorefront(e: React.FormEvent) {
    e.preventDefault();
    saveSettingsMutation.mutate({
      name,
      tagline,
      description,
      logoUrl,
      brandColor,
      phone,
      address,
      gstin,
      businessHours,
      onlineOrderingEnabled,
    });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Storefront"
        description="Manage your restaurant profile, 6-page website, photo gallery, SEO & sitemap, team roles, and support requests."
      />

      {/* Crisp Segmented Tabs (2x2 on mobile, single row on desktop) */}
      <div
        role="tablist"
        aria-label="Storefront, website, team, and support sections"
        className="grid grid-cols-2 sm:inline-grid sm:grid-cols-4 p-1 gap-1 sm:gap-0 rounded-xl bg-stone-200/75 dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800 w-full sm:w-auto"
      >
        {[
          { id: 'storefront' as const, label: 'Storefront', icon: Store },
          { id: 'website' as const, label: 'Website & SEO', icon: Globe },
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
              data-testid={`storefront-tab-${tab.id}`}
              onClick={() => selectTab(tab.id)}
              className={`inline-flex items-center justify-center gap-2 px-3 sm:px-4 py-2.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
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

      {/* Website, Gallery & SEO Studio Tab */}
      {activeTab === 'website' && <WebsiteStudioPanel tenant={tenant} />}

      {/* Team & Roles Tab */}
      {activeTab === 'team' && (
        <TeamRolesPanel
          tenantId={tenant?.id}
          tenantName={tenant?.name}
          fallbackUserRole={userRole}
        />
      )}

      {/* Storefront Profile Tab */}
      {activeTab === 'storefront' && (
        <div className="max-w-3xl space-y-5">
          {/* Compact Live Website Shortcut Bar */}
          {tenant?.slug && (
            <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <Globe className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                    Your details below automatically sync to your live 6-page website &amp; SEO
                  </div>
                  <div className="text-[11px] font-mono-num text-stone-500 dark:text-stone-400 truncate">
                    {buildRestaurantWebsiteUrl(
                      tenant.slug,
                      'home',
                      typeof window !== 'undefined' ? window.location.origin : ''
                    )}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => selectTab('website')}
                  className="px-3 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800 text-xs font-semibold text-stone-800 dark:text-stone-100 transition-colors whitespace-nowrap"
                >
                  Website &amp; SEO
                </button>
                <Link
                  to={buildRestaurantWebsitePath(tenant.slug, 'home')}
                  className="px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                >
                  <span>Open</span>
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                </Link>
              </div>
            </div>
          )}

          <form onSubmit={handleSaveStorefront}>
            <DataPanel
              title="Restaurant Identity & Storefront"
              subtitle="Powers your live 6-page website, digital QR menu, and customer receipts"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Shop / Restaurant Logo Upload */}
                <div className="sm:col-span-2 pb-4 border-b border-stone-200/80 dark:border-stone-800">
                  <span className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-2.5">
                    Restaurant Logo
                  </span>
                  <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                    <div className="w-20 h-20 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 flex items-center justify-center overflow-hidden shrink-0">
                      {logoUrl ? (
                        <img
                          src={logoUrl}
                          alt={`${name || 'Restaurant'} logo`}
                          data-testid="storefront-logo-preview"
                          className="w-full h-full object-contain p-1.5"
                        />
                      ) : (
                        <div className="flex flex-col items-center justify-center text-stone-400 dark:text-stone-500">
                          <Store className="w-6 h-6" />
                          <span className="text-[10px] font-medium mt-1">No logo</span>
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1 space-y-2">
                      <p className="text-xs text-stone-500 dark:text-stone-400">
                        Upload your restaurant logo once — it syncs automatically across your
                        workspace, 6-page website, QR menu, and receipts.
                      </p>
                      <input
                        ref={logoInputRef}
                        id="storefront-logo-input"
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={handleLogoFileChange}
                        className="sr-only"
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={uploadingLogo}
                          onClick={() => logoInputRef.current?.click()}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800 text-xs font-semibold text-stone-800 dark:text-stone-100 transition-colors disabled:opacity-50"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span>
                            {uploadingLogo
                              ? 'Processing...'
                              : logoUrl
                              ? 'Change Logo'
                              : 'Upload Logo'}
                          </span>
                        </button>
                        {logoUrl && (
                          <button
                            type="button"
                            aria-label="Remove restaurant logo"
                            onClick={() => {
                              setLogoUrl('');
                              setLogoError('');
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-red-200 dark:border-red-900/60 bg-white dark:bg-stone-900 hover:bg-red-50 dark:hover:bg-red-950/30 text-xs font-semibold text-red-600 dark:text-red-400 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Remove</span>
                          </button>
                        )}
                      </div>
                      {logoError && (
                        <p className="text-xs font-medium text-red-600 dark:text-red-400">
                          {logoError}
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="storefront-name"
                    className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1.5"
                  >
                    Restaurant Name
                  </label>
                  <input
                    id="storefront-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3.5 py-2.5 text-sm"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="storefront-tagline"
                    className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1.5"
                  >
                    Tagline
                  </label>
                  <input
                    id="storefront-tagline"
                    type="text"
                    value={tagline}
                    onChange={(e) => setTagline(e.target.value)}
                    placeholder="e.g. Authentic Bengali & North Indian Kitchen"
                    className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3.5 py-2.5 text-sm"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="storefront-description"
                    className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1.5"
                  >
                    About Your Restaurant
                  </label>
                  <textarea
                    id="storefront-description"
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Tell guests about your kitchen and specialties..."
                    className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3.5 py-2.5 text-sm resize-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="storefront-phone"
                    className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1.5"
                  >
                    Contact Phone
                  </label>
                  <input
                    id="storefront-phone"
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98765 43210"
                    className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3.5 py-2.5 text-sm"
                  />
                </div>

                <div>
                  <label
                    htmlFor="storefront-gstin"
                    className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1.5"
                  >
                    GSTIN
                  </label>
                  <input
                    id="storefront-gstin"
                    type="text"
                    value={gstin}
                    onChange={(e) => setGstin(e.target.value)}
                    placeholder="Optional"
                    className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3.5 py-2.5 text-sm font-mono-num"
                  />
                </div>

                <div>
                  <label
                    htmlFor="storefront-hours"
                    className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1.5"
                  >
                    Operating Hours
                  </label>
                  <input
                    id="storefront-hours"
                    type="text"
                    value={businessHours}
                    onChange={(e) => setBusinessHours(e.target.value)}
                    placeholder="11:00 AM – 11:00 PM"
                    className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3.5 py-2.5 text-sm"
                  />
                </div>

                <div>
                  <label
                    htmlFor="storefront-color"
                    className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1.5"
                  >
                    Primary Brand Accent
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="storefront-color-picker"
                      type="color"
                      aria-label="Pick brand accent color"
                      value={brandColor}
                      onChange={(e) => setBrandColor(e.target.value)}
                      className="h-10 w-12 rounded-lg border border-stone-200 dark:border-stone-700 cursor-pointer shrink-0"
                    />
                    <input
                      id="storefront-color"
                      type="text"
                      value={brandColor}
                      onChange={(e) => setBrandColor(e.target.value)}
                      className="flex-1 min-w-0 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3.5 py-2.5 text-sm font-mono-num"
                    />
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="storefront-address"
                    className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1.5"
                  >
                    Restaurant Address
                  </label>
                  <input
                    id="storefront-address"
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Full street address & city"
                    className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3.5 py-2.5 text-sm"
                  />
                </div>

                <div className="sm:col-span-2 pt-3 border-t border-stone-200/80 dark:border-stone-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <label className="flex items-center gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={onlineOrderingEnabled}
                      onChange={(e) => setOnlineOrderingEnabled(e.target.checked)}
                      className="w-4 h-4 accent-amber-700 shrink-0"
                    />
                    <div>
                      <span className="text-sm font-medium text-stone-900 dark:text-stone-100 block">
                        QR Table Self-Ordering
                      </span>
                      <span className="text-xs text-stone-500">
                        Allow seated guests to place orders directly from their table QR code
                      </span>
                    </div>
                  </label>

                  <button
                    type="submit"
                    disabled={saveSettingsMutation.isPending}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-sm font-semibold transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <Save className="w-4 h-4" />
                    <span>{saveSettingsMutation.isPending ? 'Saving...' : 'Save Changes'}</span>
                  </button>
                </div>
              </div>
            </DataPanel>
          </form>
        </div>
      )}

      {/* Support Tab */}
      {activeTab === 'support' && (
        <DataPanel
          title="Support Tickets"
          subtitle="Direct assistance for POS setup, QR ordering, and account billing"
          action={
            <button
              type="button"
              onClick={() => setTicketModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold"
            >
              <LifeBuoy className="w-3.5 h-3.5" />
              <span>Raise Ticket</span>
            </button>
          }
        >
          {ticketsLoading ? (
            <SkeletonBlock rows={3} />
          ) : tickets.length === 0 ? (
            <EmptyState
              title="No support tickets raised"
              description="Need help configuring your menu, QR tables, or billing setup? Raise a support ticket."
            />
          ) : (
            <div className="divide-y divide-stone-200 dark:divide-stone-800">
              {tickets.map((t) => (
                <div key={t.id} className="py-4 first:pt-0 last:pb-0 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                        {t.subject}
                      </h3>
                      <p className="text-xs text-stone-500 mt-0.5">
                        {t.category} · Priority: {t.priority} · Status: {t.status.replace('_', ' ')}
                      </p>
                    </div>
                    <span className="text-xs font-mono-num text-stone-400">
                      #{t.id} · {new Date(t.createdAt).toLocaleDateString('en-IN')}
                    </span>
                  </div>
                  <div className="space-y-2 pl-3 border-l border-stone-200 dark:border-stone-800">
                    {(t.messagesJson || []).map((msg, idx) => (
                      <div key={idx} className="text-xs text-stone-600 dark:text-stone-400">
                        <span className="font-semibold text-stone-800 dark:text-stone-200">
                          {msg.sender}
                        </span>{' '}
                        <span className="text-stone-400">({msg.role}):</span> {msg.text}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </DataPanel>
      )}

      {/* Support Ticket Modal */}
      <ModalDialog
        open={ticketModalOpen}
        onClose={() => setTicketModalOpen(false)}
        title="Raise Support Ticket"
        subtitle="Our team responds directly inside this ticket thread."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createTicketMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <label className="block text-xs font-medium mb-1">Subject</label>
            <input
              type="text"
              required
              minLength={4}
              placeholder="e.g., Need help with thermal receipt setup"
              value={ticketSubject}
              onChange={(e) => setTicketSubject(e.target.value)}
              className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Category</label>
              <select
                value={ticketCategory}
                onChange={(e) => setTicketCategory(e.target.value as typeof ticketCategory)}
                className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-sm"
              >
                <option value="Technical">Technical</option>
                <option value="Billing">Billing</option>
                <option value="POS Hardware">POS Hardware</option>
                <option value="Menu Setup">Menu Setup</option>
                <option value="Feature Request">Feature Request</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Priority</label>
              <select
                value={ticketPriority}
                onChange={(e) => setTicketPriority(e.target.value as typeof ticketPriority)}
                className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-sm"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Details</label>
            <textarea
              required
              minLength={4}
              rows={4}
              placeholder="Describe the issue or request..."
              value={ticketMessage}
              onChange={(e) => setTicketMessage(e.target.value)}
              className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setTicketModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={createTicketMutation.isPending}
              className="px-4 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold disabled:opacity-50"
            >
              {createTicketMutation.isPending ? 'Submitting...' : 'Submit Ticket'}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
