import React, { useState } from 'react';
import {
  ArrowRight,
  Check,
  Clock,
  Copy,
  ExternalLink,
  Globe,
  MapPin,
  MessageCircle,
  Phone,
  Share2,
  Store,
  UtensilsCrossed,
} from 'lucide-react';
import {
  buildShopWhatsAppUrl,
  type SubdomainBootstrapPayload,
} from '../lib/subdomain';
import { formatInr } from '../lib/restaurant-engine';

export function SubdomainStorefrontView({
  payload,
}: {
  payload: SubdomainBootstrapPayload;
}) {
  const [copied, setCopied] = useState(false);

  // Clean 404 Page when [shopname] is not found in the database
  if (!payload.found || !payload.shop) {
    return (
      <div
        data-testid="subdomain-not-found-page"
        className="min-h-screen bg-[#F8F7F4] dark:bg-[#0F1419] text-stone-900 dark:text-stone-100 flex flex-col items-center justify-center p-6"
      >
        <div className="w-full max-w-md bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-2xl p-7 sm:p-8 text-center shadow-sm space-y-5">
          <div className="w-14 h-14 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/60 text-amber-800 dark:text-amber-400 flex items-center justify-center mx-auto">
            <Store className="w-7 h-7" />
          </div>

          <div className="space-y-2">
            <div className="text-xs font-mono-num font-bold uppercase tracking-widest text-amber-700 dark:text-amber-400">
              404 · Shop Not Found
            </div>
            <h1 className="font-display text-2xl font-bold text-stone-900 dark:text-stone-50">
              This shop storefront does not exist
            </h1>
            <p className="text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
              We could not find an active shop registered at:
            </p>
            <div className="inline-block max-w-full px-3 py-1.5 rounded-lg bg-stone-100 dark:bg-stone-900 border border-stone-200 dark:border-stone-800 font-mono-num text-xs font-semibold text-stone-900 dark:text-stone-200 break-words">
              {payload.subdomain}.{payload.rootDomain}
            </div>
          </div>

          <div className="space-y-2.5 pt-2">
            <a
              href={payload.mainSiteUrl}
              data-testid="subdomain-404-home-btn"
              className="w-full min-h-[44px] px-5 py-3 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <span>Go to {payload.rootDomain}</span>
              <ArrowRight className="w-4 h-4" />
            </a>
            <a
              href={`${payload.mainSiteUrl}/create-shop`}
              className="w-full min-h-[42px] px-5 py-2.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800 text-stone-800 dark:text-stone-100 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <span>Claim this shop subdomain</span>
            </a>
          </div>
        </div>
      </div>
    );
  }

  const { shop, linkedMenu = [], linkedQrToken } = payload;
  const accent = shop.brandColor || '#B45309';
  const whatsappUrl = buildShopWhatsAppUrl(shop.contactPhone, shop.displayName);
  const telHref = shop.contactPhone
    ? `tel:${shop.contactPhone.replace(/[^+\d]/g, '')}`
    : '';
  const offeringTags = shop.offerings
    .split(/[,•|]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  async function handleShareOrCopy() {
    const shareUrl = shop.subdomainUrl;
    if (navigator.share) {
      try {
        await navigator.share({
          title: shop.displayName,
          text: shop.description || `Check out ${shop.displayName}`,
          url: shareUrl,
        });
        return;
      } catch {
        // Fallback to copy below
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // ignore
    }
  }

  return (
    <div
      data-testid="subdomain-storefront-page"
      className="min-h-screen bg-[#F8F7F4] dark:bg-[#0F1419] text-stone-900 dark:text-stone-100 flex flex-col"
    >
      {/* Hero Banner */}
      <div className="relative h-44 sm:h-60 w-full bg-stone-900 overflow-hidden">
        {shop.coverImageUrl ? (
          <img
            src={shop.coverImageUrl}
            alt={`${shop.displayName} banner`}
            className="w-full h-full object-cover"
          />
        ) : (
          <div
            className="w-full h-full"
            style={{
              background: `linear-gradient(135deg, ${accent} 0%, #1C1917 85%)`,
            }}
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/20 to-transparent" />

        {/* Subtle Top Domain Bar */}
        <div className="absolute top-3 inset-x-4 max-w-3xl mx-auto flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/45 backdrop-blur-md text-white/95 text-[11px] font-mono-num font-semibold border border-white/15">
            <Globe className="w-3 h-3 shrink-0" />
            <span className="truncate max-w-[220px] sm:max-w-none">
              {shop.subdomain}.{payload.rootDomain}
            </span>
          </span>

          <button
            type="button"
            onClick={handleShareOrCopy}
            aria-label="Share shop link"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/45 hover:bg-black/60 backdrop-blur-md text-white text-[11px] font-semibold border border-white/15 transition-colors"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Share2 className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied' : 'Share'}</span>
          </button>
        </div>
      </div>

      {/* Main Profile Card */}
      <main className="flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 -mt-14 relative z-10 pb-12 space-y-6">
        <section className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-2xl p-5 sm:p-7 shadow-sm space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-end gap-4">
            <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-2xl border-4 border-white dark:border-[#181F26] bg-stone-50 dark:bg-stone-900 shadow-md overflow-hidden flex items-center justify-center shrink-0">
              {shop.photoUrl ? (
                <img
                  src={shop.photoUrl}
                  alt={shop.displayName}
                  data-testid="subdomain-shop-photo"
                  className="w-full h-full object-cover"
                />
              ) : (
                <Store className="w-10 h-10 text-stone-400" />
              )}
            </div>

            <div className="min-w-0 flex-1 space-y-1">
              <h1
                data-testid="subdomain-shop-name"
                className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-stone-900 dark:text-stone-50 break-words"
              >
                {shop.displayName}
              </h1>
              {shop.businessHours && (
                <div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  <Clock className="w-3.5 h-3.5 shrink-0" />
                  <span>{shop.businessHours}</span>
                </div>
              )}
            </div>
          </div>

          {/* Primary Contact & Action Buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
            {whatsappUrl && (
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="subdomain-whatsapp-btn"
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <MessageCircle className="w-4 h-4 shrink-0" />
                <span>WhatsApp</span>
              </a>
            )}
            {telHref && (
              <a
                href={telHref}
                data-testid="subdomain-call-btn"
                className="min-h-[44px] px-4 py-2.5 rounded-xl text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-opacity hover:opacity-90"
                style={{ backgroundColor: accent }}
              >
                <Phone className="w-4 h-4 shrink-0" />
                <span>Call Now</span>
              </a>
            )}
            <button
              type="button"
              onClick={handleShareOrCopy}
              className="min-h-[44px] px-4 py-2.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800 text-stone-800 dark:text-stone-100 text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Link Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4 shrink-0" />
                  <span>Copy Shop Link</span>
                </>
              )}
            </button>
          </div>

          {/* Description */}
          {shop.description && (
            <div className="pt-4 border-t border-stone-100 dark:border-stone-800 space-y-1.5">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                About Our Shop
              </h2>
              <p
                data-testid="subdomain-shop-description"
                className="text-sm sm:text-base text-stone-700 dark:text-stone-300 leading-relaxed whitespace-pre-line"
              >
                {shop.description}
              </p>
            </div>
          )}

          {/* Offerings */}
          {offeringTags.length > 0 && (
            <div className="pt-4 border-t border-stone-100 dark:border-stone-800 space-y-2.5">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                Offerings &amp; Specialties
              </h2>
              <div className="flex flex-wrap gap-2">
                {offeringTags.map((tag, idx) => (
                  <span
                    key={`${tag}-${idx}`}
                    className="px-3 py-1.5 rounded-lg bg-stone-100 dark:bg-stone-800/90 border border-stone-200/80 dark:border-stone-700 text-xs font-semibold text-stone-800 dark:text-stone-200"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Location & Contact Details */}
          {(shop.address || shop.contactPhone) && (
            <div className="pt-4 border-t border-stone-100 dark:border-stone-800 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {shop.address && (
                <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-stone-900/60 border border-stone-200/70 dark:border-stone-800 flex items-start gap-3">
                  <MapPin className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                      Address
                    </div>
                    <div
                      data-testid="subdomain-shop-address"
                      className="text-xs sm:text-sm font-medium text-stone-800 dark:text-stone-200 mt-0.5"
                    >
                      {shop.address}
                    </div>
                  </div>
                </div>
              )}

              {shop.contactPhone && (
                <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-stone-900/60 border border-stone-200/70 dark:border-stone-800 flex items-start gap-3">
                  <Phone className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                      Contact / WhatsApp
                    </div>
                    <div
                      data-testid="subdomain-shop-phone"
                      className="text-xs sm:text-sm font-mono-num font-semibold text-stone-800 dark:text-stone-200 mt-0.5"
                    >
                      {shop.contactPhone}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Optional Linked Restaurant Live Menu */}
        {linkedMenu.length > 0 && (
          <section className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-2xl p-5 sm:p-6 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <UtensilsCrossed className="w-4 h-4 text-amber-700 dark:text-amber-400" />
                <h2 className="font-display font-bold text-base sm:text-lg text-stone-900 dark:text-stone-100">
                  Featured Menu
                </h2>
              </div>
              {linkedQrToken && (
                <a
                  href={`${payload.mainSiteUrl}/qr/${encodeURIComponent(linkedQrToken)}`}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800 dark:text-amber-400 hover:underline"
                >
                  <span>Full Digital Menu</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {linkedMenu.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center gap-3 p-3 rounded-xl border border-stone-200/80 dark:border-stone-800 bg-stone-50/50 dark:bg-stone-900/40"
                >
                  {item.imageUrl && (
                    <img
                      src={item.imageUrl}
                      alt={item.name}
                      className="w-14 h-14 rounded-lg object-cover shrink-0 border border-stone-200 dark:border-stone-700"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                      {item.name}
                    </div>
                    <div className="text-[11px] text-stone-500 dark:text-stone-400 truncate">
                      {item.categoryName}
                    </div>
                    <div className="text-xs font-mono-num font-bold text-amber-800 dark:text-amber-400 mt-1">
                      {formatInr(item.priceInr)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>

      {/* Clean Footer */}
      <footer className="border-t border-stone-200 dark:border-stone-800 py-5 px-4 text-center text-xs text-stone-500 dark:text-stone-400">
        <span>Powered by </span>
        <a
          href={payload.mainSiteUrl}
          className="font-semibold text-amber-800 dark:text-amber-400 hover:underline"
        >
          {payload.rootDomain}
        </a>
      </footer>
    </div>
  );
}
