import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  ExternalLink,
  Globe,
  Link2,
  MessageCircle,
  Phone,
  Save,
  ShieldCheck,
  Unlink,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import {
  DataPanel,
  ModalDialog,
  PageHeader,
  SkeletonBlock,
} from '../components/ui/Primitives';
import { WhatsAppQrCard } from '../components/whatsapp/WhatsAppQrCard';
import {
  DEFAULT_COUNTRY_CODE,
  WHATSAPP_COUNTRY_CODES,
  buildDefaultWhatsAppGreeting,
  normalizeWhatsAppInput,
  type WhatsAppAccountConfig,
} from '../lib/whatsapp-account';
import type { Tenant } from '../types/restaurant';

interface WhatsAppApiPayload {
  account: WhatsAppAccountConfig;
  chatUrl: string;
  qrCodeDataUrl: string;
  restaurantName: string;
  restaurantSlug: string;
  restaurantPhone: string;
  publicWebsiteUrl: string;
  digitalMenuUrl: string;
}

export function WhatsAppView({ tenant }: { tenant?: Tenant }) {
  const qc = useQueryClient();
  const addToast = useAppStore((s) => s.addToast);

  const { data, isLoading, isError, refetch } = useQuery<WhatsAppApiPayload>({
    queryKey: ['whatsapp-account', tenant?.id],
    queryFn: () => apiFetch('/api/whatsapp'),
  });

  const [countryCode, setCountryCode] = useState<string>(DEFAULT_COUNTRY_CODE);
  const [phoneNumber, setPhoneNumber] = useState<string>('');
  const [businessName, setBusinessName] = useState<string>('');
  const [greetingMessage, setGreetingMessage] = useState<string>('');
  const [showOnWebsite, setShowOnWebsite] = useState<boolean>(true);
  const [enableOrderUpdates, setEnableOrderUpdates] = useState<boolean>(true);
  const [enableTableBooking, setEnableTableBooking] = useState<boolean>(true);
  const [enableMenuSharing, setEnableMenuSharing] = useState<boolean>(true);
  const [formError, setFormError] = useState<string>('');
  const [disconnectOpen, setDisconnectOpen] = useState<boolean>(false);

  useEffect(() => {
    if (!data?.account) return;
    const acc = data.account;
    setCountryCode(acc.countryCode || DEFAULT_COUNTRY_CODE);
    setPhoneNumber(acc.phoneNumber || '');
    setBusinessName(acc.businessName || data.restaurantName || tenant?.name || '');
    setGreetingMessage(
      acc.greetingMessage || buildDefaultWhatsAppGreeting(data.restaurantName || tenant?.name || '')
    );
    setShowOnWebsite(acc.showOnWebsite !== false);
    setEnableOrderUpdates(acc.enableOrderUpdates !== false);
    setEnableTableBooking(acc.enableTableBooking !== false);
    setEnableMenuSharing(acc.enableMenuSharing !== false);
    setFormError('');
  }, [data, tenant?.name]);

  const saveMutation = useMutation({
    mutationFn: () =>
      apiFetch<WhatsAppApiPayload>('/api/whatsapp', {
        method: 'PUT',
        body: JSON.stringify({
          countryCode,
          phoneNumber,
          businessName,
          greetingMessage,
          showOnWebsite,
          enableOrderUpdates,
          enableTableBooking,
          enableMenuSharing,
        }),
      }),
    onSuccess: (updated) => {
      qc.setQueryData(['whatsapp-account', tenant?.id], updated);
      qc.invalidateQueries({ queryKey: ['bootstrap'] });
      qc.invalidateQueries({ queryKey: ['public-restaurant-site'] });
      setFormError('');
      addToast({
        type: 'success',
        title: 'WhatsApp account linked',
        description: `${updated.account.displayNumber} is now active across your workspace and storefront.`,
      });
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : 'Could not link WhatsApp account.';
      setFormError(msg);
      addToast({ type: 'error', title: 'Could not save WhatsApp', description: msg });
    },
  });

  const disconnectMutation = useMutation({
    mutationFn: () =>
      apiFetch<WhatsAppApiPayload>('/api/whatsapp', {
        method: 'DELETE',
      }),
    onSuccess: (updated) => {
      qc.setQueryData(['whatsapp-account', tenant?.id], updated);
      qc.invalidateQueries({ queryKey: ['bootstrap'] });
      qc.invalidateQueries({ queryKey: ['public-restaurant-site'] });
      setDisconnectOpen(false);
      setPhoneNumber('');
      setFormError('');
      addToast({
        type: 'info',
        title: 'WhatsApp account disconnected',
        description: 'You can link another WhatsApp number anytime.',
      });
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : 'Could not disconnect WhatsApp account.';
      addToast({ type: 'error', title: 'Disconnect failed', description: msg });
    },
  });

  const livePreview = normalizeWhatsAppInput({ countryCode, phoneNumber });
  const isConnected = Boolean(data?.account?.connected);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const check = normalizeWhatsAppInput({ countryCode, phoneNumber });
    if (!check.ok) {
      setFormError(check.error || 'Enter a valid WhatsApp phone number.');
      return;
    }
    setFormError('');
    saveMutation.mutate();
  }

  function handleUseRestaurantPhone() {
    if (!data?.restaurantPhone) return;
    setPhoneNumber(data.restaurantPhone);
    setFormError('');
  }

  if (isLoading) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="WhatsApp"
          description="Link your restaurant WhatsApp account to connect directly with guests, share your digital menu, and handle inquiries."
        />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7">
            <DataPanel title="WhatsApp Account">
              <SkeletonBlock rows={5} />
            </DataPanel>
          </div>
          <div className="lg:col-span-5">
            <DataPanel title="WhatsApp Chat QR">
              <SkeletonBlock rows={4} />
            </DataPanel>
          </div>
        </div>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="WhatsApp"
          description="Link your restaurant WhatsApp account for guest chat, menu sharing, and direct inquiries."
        />
        <DataPanel title="Unable to load WhatsApp settings">
          <div className="py-6 text-center space-y-3">
            <p className="text-sm text-stone-500 dark:text-stone-400">
              Something went wrong while fetching your WhatsApp connection status.
            </p>
            <button
              type="button"
              onClick={() => refetch()}
              className="px-4 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-sm font-semibold transition-colors"
            >
              Retry
            </button>
          </div>
        </DataPanel>
      </div>
    );
  }

  const linkedDateLabel = data.account.linkedAt
    ? new Date(data.account.linkedAt).toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="WhatsApp"
        description="Link your restaurant WhatsApp number to power direct guest chats, printable WhatsApp QR codes, and website inquiries."
        actions={
          isConnected && data.chatUrl ? (
            <div className="flex flex-wrap items-center gap-2.5">
              <a
                href={data.chatUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition-colors"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Open WhatsApp Chat</span>
                <ExternalLink className="w-3.5 h-3.5 opacity-85" />
              </a>
            </div>
          ) : undefined
        }
      />

      {/* Connection Status Banner */}
      <div
        data-testid="whatsapp-status-banner"
        className={`rounded-xl border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
          isConnected
            ? 'bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/70'
            : 'bg-white dark:bg-[#181F26] border-stone-200 dark:border-stone-800'
        }`}
      >
        <div className="flex items-start gap-3.5 min-w-0">
          <div
            className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
              isConnected
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'bg-stone-100 dark:bg-stone-800 text-stone-500 dark:text-stone-400'
            }`}
          >
            <MessageCircle className="w-5 h-5" />
          </div>
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm sm:text-base font-semibold text-stone-900 dark:text-stone-100">
                {isConnected ? 'WhatsApp Account Connected' : 'No WhatsApp Account Linked'}
              </h2>
              {isConnected && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Active</span>
                </span>
              )}
            </div>
            {isConnected ? (
              <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-300">
                <span className="font-mono-num font-semibold text-stone-900 dark:text-stone-100">
                  {data.account.displayNumber}
                </span>
                {' · '}
                <span>{data.account.businessName || data.restaurantName}</span>
                {linkedDateLabel ? ` · Linked ${linkedDateLabel}` : ''}
              </p>
            ) : (
              <p className="text-xs sm:text-sm text-stone-500 dark:text-stone-400">
                Add your restaurant WhatsApp or WhatsApp Business number below to enable one-tap
                guest messaging and QR chat links.
              </p>
            )}
          </div>
        </div>

        {isConnected && (
          <button
            type="button"
            onClick={() => setDisconnectOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-lg border border-red-200 dark:border-red-900/70 bg-white dark:bg-[#181F26] hover:bg-red-50 dark:hover:bg-red-950/40 text-red-700 dark:text-red-400 text-xs font-semibold transition-colors shrink-0 self-start sm:self-center"
          >
            <Unlink className="w-3.5 h-3.5" />
            <span>Disconnect</span>
          </button>
        )}
      </div>

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Link / Configure WhatsApp Account Form */}
        <div className="lg:col-span-7 space-y-6">
          <DataPanel
            title={isConnected ? 'Linked WhatsApp Details' : 'Link Your WhatsApp Account'}
            subtitle="Changes save directly to your restaurant workspace and sync with your public website."
          >
            <form onSubmit={handleSubmit} className="space-y-5" noValidate>
              {/* Country Code + Phone Number */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="whatsapp-phone-input"
                    className="block text-sm font-medium text-stone-800 dark:text-stone-200"
                  >
                    WhatsApp Number <span className="text-red-600">*</span>
                  </label>
                  {data.restaurantPhone && !phoneNumber && (
                    <button
                      type="button"
                      onClick={handleUseRestaurantPhone}
                      className="text-xs font-semibold text-amber-700 dark:text-amber-400 hover:underline"
                    >
                      Use restaurant phone ({data.restaurantPhone})
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <div className="sm:col-span-4">
                    <label htmlFor="whatsapp-country-code" className="sr-only">
                      Country Code
                    </label>
                    <select
                      id="whatsapp-country-code"
                      value={countryCode}
                      onChange={(e) => {
                        setCountryCode(e.target.value);
                        if (formError) setFormError('');
                      }}
                      className="w-full min-h-[44px] px-3 py-2.5 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-700"
                    >
                      {WHATSAPP_COUNTRY_CODES.map((opt) => (
                        <option key={opt.code} value={opt.code}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-8 relative">
                    <Phone className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="whatsapp-phone-input"
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel-national"
                      value={phoneNumber}
                      onChange={(e) => {
                        setPhoneNumber(e.target.value);
                        if (formError) setFormError('');
                      }}
                      placeholder="98765 43210"
                      className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm font-mono-num text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-700"
                    />
                  </div>
                </div>

                {formError ? (
                  <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                    {formError}
                  </p>
                ) : livePreview.ok ? (
                  <p className="text-xs text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Formatted as{' '}
                      <strong className="font-mono-num">{livePreview.displayNumber}</strong> (wa.me/
                      {livePreview.e164Digits})
                    </span>
                  </p>
                ) : (
                  <p className="text-xs text-stone-500 dark:text-stone-400">
                    Works with both regular WhatsApp and WhatsApp Business numbers.
                  </p>
                )}
              </div>

              {/* Business Display Name */}
              <div className="space-y-1.5">
                <label
                  htmlFor="whatsapp-business-name"
                  className="block text-sm font-medium text-stone-800 dark:text-stone-200"
                >
                  WhatsApp Display Name
                </label>
                <input
                  id="whatsapp-business-name"
                  type="text"
                  maxLength={80}
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  placeholder={data.restaurantName || 'Your Restaurant Name'}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-700"
                />
              </div>

              {/* Default Customer Greeting Message */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="whatsapp-greeting-message"
                    className="block text-sm font-medium text-stone-800 dark:text-stone-200"
                  >
                    Pre-filled Guest Greeting Message
                  </label>
                  <span className="text-[11px] font-mono-num text-stone-400">
                    {greetingMessage.length}/400
                  </span>
                </div>
                <textarea
                  id="whatsapp-greeting-message"
                  rows={3}
                  maxLength={400}
                  value={greetingMessage}
                  onChange={(e) => setGreetingMessage(e.target.value)}
                  placeholder="Hello! I would like to view the menu or place an inquiry."
                  className="w-full px-3.5 py-2.5 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-700 resize-y"
                />
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  Pre-fills automatically in WhatsApp when a guest clicks your website button or
                  scans your WhatsApp QR code.
                </p>
              </div>

              {/* Integration Channels */}
              <div className="pt-2 border-t border-stone-200 dark:border-stone-800 space-y-3">
                <div>
                  <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                    Where WhatsApp Is Active
                  </h3>
                  <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                    Choose how guests and staff use your linked WhatsApp account.
                  </p>
                </div>

                <div className="space-y-2.5">
                  <label className="flex items-start gap-3 p-3 rounded-xl border border-stone-200 dark:border-stone-800 hover:bg-stone-50 dark:hover:bg-stone-900/40 cursor-pointer transition-colors">
                    <input
                      type="checkbox"
                      checked={showOnWebsite}
                      onChange={(e) => setShowOnWebsite(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-stone-300 text-amber-700 focus:ring-amber-600"
                    />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium text-stone-900 dark:text-stone-100">
                        Public Website & Contact Page
                      </span>
                      <span className="block text-xs text-stone-500 dark:text-stone-400">
                        Show your linked WhatsApp chat button across your restaurant storefront and
                        footer.
                      </span>
                    </span>
                  </label>

                  <label className="flex items-start gap-3 p-3 rounded-xl border border-stone-200 dark:border-stone-800 hover:bg-stone-50 dark:hover:bg-stone-900/40 cursor-pointer transition-colors">
                    <input
                      type="checkbox"
                      checked={enableOrderUpdates}
                      onChange={(e) => setEnableOrderUpdates(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-stone-300 text-amber-700 focus:ring-amber-600"
                    />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium text-stone-900 dark:text-stone-100">
                        Order Ready & Takeaway Alerts
                      </span>
                      <span className="block text-xs text-stone-500 dark:text-stone-400">
                        Use quick WhatsApp templates to notify guests when takeaway or delivery
                        orders are ready.
                      </span>
                    </span>
                  </label>

                  <label className="flex items-start gap-3 p-3 rounded-xl border border-stone-200 dark:border-stone-800 hover:bg-stone-50 dark:hover:bg-stone-900/40 cursor-pointer transition-colors">
                    <input
                      type="checkbox"
                      checked={enableTableBooking}
                      onChange={(e) => setEnableTableBooking(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-stone-300 text-amber-700 focus:ring-amber-600"
                    />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium text-stone-900 dark:text-stone-100">
                        Table Reservation & Group Inquiries
                      </span>
                      <span className="block text-xs text-stone-500 dark:text-stone-400">
                        Let guests reach your front desk on WhatsApp for family dining and table
                        confirmations.
                      </span>
                    </span>
                  </label>

                  <label className="flex items-start gap-3 p-3 rounded-xl border border-stone-200 dark:border-stone-800 hover:bg-stone-50 dark:hover:bg-stone-900/40 cursor-pointer transition-colors">
                    <input
                      type="checkbox"
                      checked={enableMenuSharing}
                      onChange={(e) => setEnableMenuSharing(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-stone-300 text-amber-700 focus:ring-amber-600"
                    />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium text-stone-900 dark:text-stone-100">
                        Digital Menu Sharing
                      </span>
                      <span className="block text-xs text-stone-500 dark:text-stone-400">
                        Include your live digital menu URL in quick-share WhatsApp messages.
                      </span>
                    </span>
                  </label>
                </div>
              </div>

              {/* Submit Actions */}
              <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
                <a
                  href={`/site/${encodeURIComponent(data.restaurantSlug)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-600 dark:text-stone-400 hover:text-amber-700 dark:hover:text-amber-400 transition-colors"
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>Preview Public Website</span>
                  <ExternalLink className="w-3 h-3" />
                </a>

                <button
                  type="submit"
                  disabled={saveMutation.isPending}
                  data-testid="whatsapp-save-button"
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-lg bg-amber-700 hover:bg-amber-800 disabled:opacity-60 text-white text-sm font-semibold transition-colors shadow-sm"
                >
                  {isConnected ? (
                    <>
                      <Save className="w-4 h-4" />
                      <span>
                        {saveMutation.isPending ? 'Saving...' : 'Save WhatsApp Settings'}
                      </span>
                    </>
                  ) : (
                    <>
                      <Link2 className="w-4 h-4" />
                      <span>
                        {saveMutation.isPending ? 'Linking...' : 'Link WhatsApp Account'}
                      </span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </DataPanel>
        </div>

        {/* Right: QR Code, Direct Link & Templates */}
        <div className="lg:col-span-5">
          <WhatsAppQrCard
            account={data.account}
            chatUrl={data.chatUrl}
            qrCodeDataUrl={data.qrCodeDataUrl}
            restaurantName={data.restaurantName}
            restaurantSlug={data.restaurantSlug}
            publicWebsiteUrl={data.publicWebsiteUrl}
            digitalMenuUrl={data.digitalMenuUrl}
            onCopied={(label) => addToast({ type: 'success', title: label })}
          />
        </div>
      </div>

      {/* Disconnect Confirmation Modal */}
      <ModalDialog
        open={disconnectOpen}
        onClose={() => setDisconnectOpen(false)}
        title="Disconnect WhatsApp Account"
        subtitle="Remove the currently linked WhatsApp number from this restaurant workspace."
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
            Are you sure you want to unlink{' '}
            <strong className="font-mono-num text-stone-900 dark:text-stone-100">
              {data.account.displayNumber}
            </strong>
            ? Your WhatsApp QR code will pause until you link a number again.
          </p>
          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setDisconnectOpen(false)}
              className="min-h-[40px] px-4 py-2 rounded-lg border border-stone-200 dark:border-stone-700 text-sm font-medium text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={disconnectMutation.isPending}
              onClick={() => disconnectMutation.mutate()}
              data-testid="confirm-disconnect-whatsapp-btn"
              className="min-h-[40px] px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-sm font-semibold transition-colors"
            >
              {disconnectMutation.isPending ? 'Disconnecting...' : 'Disconnect WhatsApp'}
            </button>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}
