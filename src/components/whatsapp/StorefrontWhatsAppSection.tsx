import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  ExternalLink,
  Globe,
  Link2,
  Phone,
  Save,
  Unlink,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useAppStore } from '../../store/useAppStore';
import { ModalDialog, SkeletonBlock } from '../ui/Primitives';
import { CustomSelect } from '../ui/CustomSelect';
import { WhatsAppQrCard } from './WhatsAppQrCard';
import {
  DEFAULT_COUNTRY_CODE,
  WHATSAPP_COUNTRY_CODES,
  buildDefaultWhatsAppGreeting,
  normalizeWhatsAppInput,
  type WhatsAppAccountConfig,
} from '../../lib/whatsapp-account';
import type { Tenant } from '../../types/restaurant';

interface StorefrontWhatsAppApiPayload {
  account: WhatsAppAccountConfig;
  chatUrl: string;
  qrCodeDataUrl: string;
  restaurantName: string;
  restaurantSlug: string;
  restaurantPhone: string;
  publicWebsiteUrl: string;
  digitalMenuUrl: string;
}

const CARD_CLASS =
  'rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26]';

export function StorefrontWhatsAppSection({ tenant }: { tenant?: Tenant }) {
  const qc = useQueryClient();
  const addToast = useAppStore((s) => s.addToast);

  const { data, isLoading, isError, refetch } = useQuery<StorefrontWhatsAppApiPayload>({
    queryKey: ['whatsapp-account', tenant?.id],
    queryFn: () => apiFetch('/api/whatsapp'),
    enabled: Boolean(tenant?.id),
  });

  const [countryCode, setCountryCode] = useState<string>(DEFAULT_COUNTRY_CODE);
  const [phoneNumber, setPhoneNumber] = useState<string>('');
  const [businessName, setBusinessName] = useState<string>('');
  const [greetingMessage, setGreetingMessage] = useState<string>('');
  const [profileError, setProfileError] = useState<string>('');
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
  }, [data, tenant?.name]);

  const applyUpdatedPayload = (updated: StorefrontWhatsAppApiPayload) => {
    qc.setQueryData(['whatsapp-account', tenant?.id], updated);
    qc.invalidateQueries({ queryKey: ['bootstrap'] });
    qc.invalidateQueries({ queryKey: ['public-restaurant-site'] });
  };

  const saveMutation = useMutation({
    mutationFn: () =>
      apiFetch<StorefrontWhatsAppApiPayload>('/api/whatsapp', {
        method: 'PUT',
        body: JSON.stringify({
          countryCode,
          phoneNumber,
          businessName,
          greetingMessage,
        }),
      }),
    onSuccess: (updated) => {
      applyUpdatedPayload(updated);
      setProfileError('');
      addToast({
        type: 'success',
        title: 'Website WhatsApp saved',
        description: `${updated.account.displayNumber} is active on your /shop website.`,
      });
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : 'Could not save WhatsApp number.';
      setProfileError(msg);
      addToast({ type: 'error', title: 'Save failed', description: msg });
    },
  });

  const disconnectMutation = useMutation({
    mutationFn: () => apiFetch<StorefrontWhatsAppApiPayload>('/api/whatsapp', { method: 'DELETE' }),
    onSuccess: (updated) => {
      applyUpdatedPayload(updated);
      setDisconnectOpen(false);
      setPhoneNumber('');
      setProfileError('');
      addToast({ type: 'info', title: 'Website WhatsApp number removed' });
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : 'Could not disconnect WhatsApp number.';
      addToast({ type: 'error', title: 'Disconnect failed', description: msg });
    },
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const check = normalizeWhatsAppInput({ countryCode, phoneNumber });
    if (!check.ok) {
      setProfileError(check.error || 'Enter a valid WhatsApp phone number.');
      return;
    }
    setProfileError('');
    saveMutation.mutate();
  }

  const livePreview = normalizeWhatsAppInput({ countryCode, phoneNumber });
  const isConnected = Boolean(data?.account.connected);
  const publicShopPath = `/shop/${encodeURIComponent(data?.restaurantSlug || tenant?.slug || '')}`;

  return (
    <section
      id="website-whatsapp-section"
      data-testid="website-whatsapp-section"
      className="grid grid-cols-1 lg:grid-cols-[200px_minmax(0,1fr)] gap-3 lg:gap-8 items-start scroll-mt-24"
    >
      <div className="lg:pt-1 space-y-0.5">
        <h2 className="text-sm font-medium text-stone-900 dark:text-stone-100">
          Storefront Click-to-Chat
        </h2>
        <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed">
          Used only for the WhatsApp button on your public website and counter QR.
        </p>
      </div>

      <div className="space-y-4">
        {isLoading ? (
          <div className={`${CARD_CLASS} p-5`}>
            <SkeletonBlock rows={4} />
          </div>
        ) : isError || !data ? (
          <div className={`${CARD_CLASS} p-5 text-center space-y-2.5`}>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Could not load your website WhatsApp number.
            </p>
            <button
              type="button"
              onClick={() => refetch()}
              className="px-3.5 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold"
            >
              Retry
            </button>
          </div>
        ) : (
          <>
            <div className={`${CARD_CLASS} p-5 sm:p-6`}>
              <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="website-whatsapp-phone-input"
                      className="block text-xs font-medium text-stone-700 dark:text-stone-300"
                    >
                      Website WhatsApp Number <span className="text-red-600">*</span>
                    </label>
                    <div className="flex items-center gap-3">
                      {data.restaurantPhone && !phoneNumber && (
                        <button
                          type="button"
                          onClick={() => {
                            setPhoneNumber(data.restaurantPhone);
                            setProfileError('');
                          }}
                          className="text-xs font-semibold text-amber-700 dark:text-amber-400 hover:underline"
                        >
                          Use shop phone ({data.restaurantPhone})
                        </button>
                      )}
                      {isConnected && (
                        <button
                          type="button"
                          onClick={() => setDisconnectOpen(true)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-red-700 dark:text-red-400 hover:underline"
                        >
                          <Unlink className="w-3 h-3" />
                          <span>Remove</span>
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                    <div className="sm:col-span-4">
                      <CustomSelect
                        id="website-whatsapp-country-code"
                        ariaLabel="Country Code"
                        value={countryCode}
                        onChange={(val) => {
                          setCountryCode(val);
                          if (profileError) setProfileError('');
                        }}
                        triggerClassName="min-h-[42px] py-2 border-stone-300 dark:border-stone-700"
                        options={WHATSAPP_COUNTRY_CODES.map((opt) => ({
                          value: opt.code,
                          label: opt.label,
                        }))}
                      />
                    </div>
                    <div className="sm:col-span-8 relative">
                      <Phone className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="website-whatsapp-phone-input"
                        type="tel"
                        inputMode="tel"
                        value={phoneNumber}
                        onChange={(e) => {
                          setPhoneNumber(e.target.value);
                          if (profileError) setProfileError('');
                        }}
                        placeholder="98765 43210"
                        className="w-full min-h-[42px] pl-9 pr-3 py-2 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm font-mono-num text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-amber-600/25 focus:border-amber-700"
                      />
                    </div>
                  </div>
                  {profileError ? (
                    <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                      {profileError}
                    </p>
                  ) : livePreview.ok ? (
                    <p className="text-xs text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span className="font-mono-num">{livePreview.displayNumber}</span>
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="website-whatsapp-business-name"
                    className="block text-xs font-medium text-stone-700 dark:text-stone-300"
                  >
                    Display Name
                  </label>
                  <input
                    id="website-whatsapp-business-name"
                    type="text"
                    maxLength={80}
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    placeholder={data.restaurantName || 'Restaurant Name'}
                    className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-amber-600/25 focus:border-amber-700"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="website-whatsapp-greeting-message"
                      className="block text-xs font-medium text-stone-700 dark:text-stone-300"
                    >
                      Pre-filled Visitor Greeting
                    </label>
                    <span className="text-[11px] font-mono-num text-stone-400">
                      {greetingMessage.length}/400
                    </span>
                  </div>
                  <textarea
                    id="website-whatsapp-greeting-message"
                    rows={2}
                    maxLength={400}
                    value={greetingMessage}
                    onChange={(e) => setGreetingMessage(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-amber-600/25 focus:border-amber-700 resize-y"
                  />
                </div>

                <div className="pt-2 border-t border-stone-100 dark:border-stone-800/80 flex flex-wrap items-center justify-between gap-3">
                  <a
                    href={publicShopPath}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-600 dark:text-stone-400 hover:text-amber-700 dark:hover:text-amber-400 transition-colors"
                  >
                    <Globe className="w-3.5 h-3.5" />
                    <span>Preview {publicShopPath}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                  <button
                    type="submit"
                    disabled={saveMutation.isPending}
                    data-testid="website-whatsapp-save-btn"
                    className="inline-flex items-center justify-center gap-2 min-h-[40px] px-4 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 disabled:opacity-60 text-white text-xs font-semibold transition-colors"
                  >
                    {isConnected ? (
                      <>
                        <Save className="w-3.5 h-3.5" />
                        <span>{saveMutation.isPending ? 'Saving...' : 'Save Number'}</span>
                      </>
                    ) : (
                      <>
                        <Link2 className="w-3.5 h-3.5" />
                        <span>{saveMutation.isPending ? 'Saving...' : 'Connect Website Button'}</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>

            <WhatsAppQrCard
              account={data.account}
              chatUrl={data.chatUrl}
              qrCodeDataUrl={data.qrCodeDataUrl}
              restaurantName={data.restaurantName}
              restaurantSlug={data.restaurantSlug}
              onCopied={(label) => addToast({ type: 'success', title: label })}
            />
          </>
        )}
      </div>

      <ModalDialog
        open={disconnectOpen}
        onClose={() => setDisconnectOpen(false)}
        title="Remove Website WhatsApp Number"
        subtitle="Remove the click-to-chat WhatsApp button from your public /shop website."
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-sm text-stone-600 dark:text-stone-300">
            Disconnect{' '}
            <strong className="font-mono-num text-stone-900 dark:text-stone-100">
              {data?.account.displayNumber}
            </strong>{' '}
            from your public website?
          </p>
          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setDisconnectOpen(false)}
              className="min-h-[38px] px-4 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 text-sm font-medium text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={disconnectMutation.isPending}
              onClick={() => disconnectMutation.mutate()}
              data-testid="confirm-disconnect-whatsapp-btn"
              className="min-h-[38px] px-4 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-sm font-semibold"
            >
              {disconnectMutation.isPending ? 'Removing...' : 'Remove'}
            </button>
          </div>
        </div>
      </ModalDialog>
    </section>
  );
}
