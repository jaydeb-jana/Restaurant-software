import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  Gift,
  Sparkles,
} from 'lucide-react';
import {
  buildHomeDiningFacts,
  buildHomeFaqItems,
  buildRestaurantWebsitePath,
  formatCouponBenefit,
  getReadableTextOnHex,
  sanitizeBrandHex,
  type PublicRestaurantSitePayload,
} from '../../lib/restaurant-website';
import { formatInr } from '../../lib/restaurant-engine';

const DINING_JOURNEY_STEPS = [
  {
    number: '01.',
    title: 'Explore Live Menu & Dietary Notes',
    body: 'Browse up-to-date dishes, ingredients, vegetarian and non-vegetarian tags, and transparent portion prices directly from our kitchen.',
  },
  {
    number: '02.',
    title: 'Walk In & Enjoy Warm Service',
    body: 'Arrive anytime during daily service hours—our host team welcomes walk-in diners, families, and group gatherings with attentive seating.',
  },
  {
    number: '03.',
    title: 'Cooked Fresh to Order',
    body: 'Every course is seasoned and finished to order in our kitchen, with smooth table service and optional Digital QR ordering at your seat.',
  },
  {
    number: '04.',
    title: 'Transparent Billing & Guest Rewards',
    body: 'Receive clear, itemized receipts with applicable taxes and earn automatic guest privileges whenever loyalty rewards or offers are active.',
  },
] as const;

/**
 * Section: How Dining Works + Live Transparent Restaurant Facts Ledger
 * Identical editorial quality for every restaurant; 100% live database facts.
 */
export function WebsiteHomeDiningStandards({ site }: { site: PublicRestaurantSitePayload }) {
  const { restaurant } = site;
  const facts = useMemo(() => buildHomeDiningFacts(site), [site]);

  return (
    <section
      data-testid="website-home-standards"
      className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-20 lg:py-28"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-14 items-start">
        {/* Left: Uniform, zero-config hospitality journey */}
        <div className="lg:col-span-6 space-y-8">
          <div className="space-y-3">
            <div className="font-editorial italic text-sm text-stone-500">
              How dining works here
            </div>
            <h2 className="font-editorial text-3xl sm:text-4xl font-semibold text-stone-950 leading-[1.14]">
              Thoughtful service from your first browse to the final course
            </h2>
            <p className="text-sm sm:text-base text-stone-600 leading-relaxed">
              Every detail at {restaurant.name} is designed to keep dining effortless, unhurried,
              and completely transparent.
            </p>
          </div>

          <div className="divide-y divide-stone-200/90 border-y border-stone-200/90">
            {DINING_JOURNEY_STEPS.map((step) => (
              <div key={step.number} className="py-5 grid grid-cols-12 gap-4 items-start">
                <div className="col-span-2 sm:col-span-1 font-mono-num text-xs text-stone-400 pt-1">
                  {step.number}
                </div>
                <div className="col-span-10 sm:col-span-11 space-y-1">
                  <h3 className="font-editorial text-lg font-semibold text-stone-950">
                    {step.title}
                  </h3>
                  <p className="text-sm text-stone-600 leading-relaxed">{step.body}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right: Real Live Database Facts Ledger */}
        <div className="lg:col-span-6 bg-white rounded-2xl border border-stone-200/80 p-7 sm:p-9 space-y-6">
          <div className="space-y-1.5 pb-5 border-b border-stone-200/80">
            <div className="font-editorial italic text-sm text-stone-500">
              Live from our desk
            </div>
            <h3 className="font-editorial text-2xl sm:text-3xl font-semibold text-stone-950">
              {restaurant.name} at a Glance
            </h3>
            <p className="text-xs sm:text-sm text-stone-500">
              Synced automatically with our live menu, floor plan, and kitchen settings.
            </p>
          </div>

          <dl className="divide-y divide-stone-100">
            {facts.map((fact) => (
              <div
                key={fact.label}
                className="py-4 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-baseline justify-between gap-1.5 sm:gap-6"
              >
                <dt className="text-xs font-medium text-stone-500 shrink-0">{fact.label}</dt>
                <dd className="sm:text-right space-y-0.5">
                  <div className="text-sm font-semibold text-stone-950 tabular-nums">
                    {fact.value}
                  </div>
                  {fact.detail && (
                    <div className="text-xs text-stone-500 leading-snug">{fact.detail}</div>
                  )}
                </dd>
              </div>
            ))}
          </dl>

          <div className="pt-4 border-t border-stone-200/80 flex flex-wrap items-center justify-between gap-3">
            <Link
              to={buildRestaurantWebsitePath(restaurant.slug, 'menu')}
              className="group inline-flex items-center gap-1.5 text-xs font-semibold text-stone-950 hover:text-stone-600 transition-colors"
            >
              <span>Inspect full live menu</span>
              <ArrowRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
            </Link>
            <Link
              to={buildRestaurantWebsitePath(restaurant.slug, 'contact')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-600 hover:text-stone-950 transition-colors"
            >
              <span>Contact &amp; directions</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

/**
 * Section: Real Active Dining Offers (Coupons) & Guest Loyalty Rewards
 * Shows real active promo codes with click-to-copy, plus real loyalty earn/redeem rules.
 */
export function WebsiteHomePrivilegesAndRewards({
  site,
}: {
  site: PublicRestaurantSitePayload;
}) {
  const { restaurant, activeCoupons } = site;
  const accent = sanitizeBrandHex(restaurant.brandColor);
  const accentText = getReadableTextOnHex(accent);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const hasLoyalty = restaurant.loyaltyPointsPer100Inr > 0;
  const hasCoupons = activeCoupons.length > 0;

  if (!hasCoupons && !hasLoyalty && !restaurant.primaryQrToken) {
    return null;
  }

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      // Clipboard fallback ignored cleanly in restricted iframe contexts
    }
    setCopiedCode(code);
    window.setTimeout(() => {
      setCopiedCode((prev) => (prev === code ? null : prev));
    }, 2200);
  };

  return (
    <section
      data-testid="website-home-privileges"
      className="border-y border-stone-200/80 bg-[#FAF8F4]"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-20 lg:py-24 space-y-10">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-stone-200/90 pb-6">
          <div className="space-y-2 max-w-2xl">
            <div className="font-editorial italic text-sm text-stone-500">
              {hasCoupons ? 'Direct dining privileges' : 'Guest loyalty & digital dining'}
            </div>
            <h2 className="font-editorial text-3xl sm:text-4xl font-semibold text-stone-950 leading-tight">
              {hasCoupons
                ? 'Active Offers & Guest Rewards'
                : 'Rewards & Seamless Direct Ordering'}
            </h2>
            <p className="text-sm text-stone-600 leading-relaxed">
              {hasCoupons
                ? `Published directly by ${restaurant.name}. Copy any active code below and apply it when ordering from our Digital QR Menu.`
                : `Dine directly with ${restaurant.name} to enjoy transparent everyday pricing, real-time menu updates, and built-in guest rewards.`}
            </p>
          </div>
          {restaurant.primaryQrToken && (
            <Link
              to={`/qr/${encodeURIComponent(restaurant.primaryQrToken)}`}
              className="min-h-[44px] px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-opacity hover:opacity-90 whitespace-nowrap shrink-0"
              style={{ backgroundColor: accent, color: accentText }}
            >
              <span>Open Digital QR Menu</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </Link>
          )}
        </div>

        {/* Real Active Coupons Grid (when available in DB) */}
        {hasCoupons && (
          <div
            className={`grid grid-cols-1 md:grid-cols-2 ${
              activeCoupons.length === 3 ? 'lg:grid-cols-3' : ''
            } gap-5 lg:gap-6`}
          >
            {activeCoupons.map((coupon) => {
              const isCopied = copiedCode === coupon.code;
              return (
                <article
                  key={coupon.id}
                  data-testid={`website-home-coupon-${coupon.code}`}
                  className="bg-white rounded-2xl border border-stone-200/80 p-6 flex flex-col justify-between gap-5"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-3">
                      <span
                        className="font-mono-num text-sm font-bold"
                        style={{ color: accent }}
                      >
                        {formatCouponBenefit(coupon)}
                      </span>
                      <span className="text-xs text-stone-500 font-mono-num">
                        {coupon.expiresAt ? `Valid till ${coupon.expiresAt}` : 'Active offer'}
                      </span>
                    </div>
                    <h3 className="font-editorial text-xl font-semibold text-stone-950">
                      {coupon.title}
                    </h3>
                    <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
                      {[
                        coupon.minOrderInr > 0
                          ? `Min. order ${formatInr(coupon.minOrderInr)}`
                          : 'No minimum order value',
                        coupon.discountType === 'percentage' && coupon.maxDiscountInr > 0
                          ? `up to ${formatInr(coupon.maxDiscountInr)} off`
                          : '',
                        coupon.isFirstOrderOnly ? 'First-time guest orders' : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>

                  <div className="pt-4 border-t border-stone-100 flex items-center justify-between gap-3">
                    <div className="font-mono-num text-xs sm:text-sm font-bold tracking-wider text-stone-950 bg-[#FAF8F4] border border-dashed border-stone-300 rounded-lg px-3 py-1.5">
                      {coupon.code}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopyCode(coupon.code)}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 text-xs font-semibold text-stone-900 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      {isCopied ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-700" />
                          <span className="text-emerald-700">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5 text-stone-500" />
                          <span>Copy Code</span>
                        </>
                      )}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {/* Real Loyalty & Direct Ordering Strip */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 lg:gap-6">
          {hasLoyalty && (
            <div className="bg-white rounded-2xl border border-stone-200/80 p-6 sm:p-7 flex items-start gap-4">
              <div className="w-10 h-10 rounded-xl bg-[#F2EDE4] flex items-center justify-center shrink-0 text-stone-800">
                <Gift className="w-5 h-5" />
              </div>
              <div className="space-y-1.5">
                <div className="text-xs font-medium text-stone-500">Loyalty Program</div>
                <h3 className="font-editorial text-xl font-semibold text-stone-950">
                  Earn {restaurant.loyaltyPointsPer100Inr} points on every ₹100
                </h3>
                <p className="text-sm text-stone-600 leading-relaxed">
                  Every qualifying order at {restaurant.name} earns automatic guest rewards worth ₹
                  {restaurant.loyaltyRedeemValueInr} per point—redeemable on your next table visit
                  or digital order.
                </p>
              </div>
            </div>
          )}

          <div className="bg-white rounded-2xl border border-stone-200/80 p-6 sm:p-7 flex items-start gap-4">
            <div className="w-10 h-10 rounded-xl bg-[#F2EDE4] flex items-center justify-center shrink-0 text-stone-800">
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="space-y-1.5">
              <div className="text-xs font-medium text-stone-500">Direct Guest Experience</div>
              <h3 className="font-editorial text-xl font-semibold text-stone-950">
                {restaurant.primaryQrToken
                  ? 'Order effortlessly from your table'
                  : 'Direct hospitality with zero middlemen'}
              </h3>
              <p className="text-sm text-stone-600 leading-relaxed">
                {restaurant.primaryQrToken
                  ? `Scan at your table or launch our live Digital QR Menu to customize portions, apply promo codes, track kitchen readiness, and pay seamlessly.`
                  : `Connect directly with ${restaurant.name} through our official website for live menu updates, transparent pricing, and attentive host support.`}
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/**
 * Section: Dining Guide & Frequently Asked Questions (100% Live-Data Hydrated)
 * Consistent 5-question accordion for every restaurant with zero manual copy needed.
 */
export function WebsiteHomeFaqSection({ site }: { site: PublicRestaurantSitePayload }) {
  const { restaurant } = site;
  const faqs = useMemo(() => buildHomeFaqItems(site), [site]);
  const [openId, setOpenId] = useState<string | null>(faqs[0]?.id || null);

  return (
    <section
      data-testid="website-home-faq"
      className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-20 lg:pt-28"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-start">
        <div className="lg:col-span-5 space-y-4">
          <div className="font-editorial italic text-sm text-stone-500">Guest guide</div>
          <h2 className="font-editorial text-3xl sm:text-4xl font-semibold text-stone-950 leading-[1.14]">
            Common Questions Before You Visit
          </h2>
          <p className="text-sm sm:text-base text-stone-600 leading-relaxed">
            Every answer below is updated automatically from {restaurant.name}&apos;s live hours,
            menu catalog, floor seating, and billing policies.
          </p>
          <div className="pt-2">
            <Link
              to={buildRestaurantWebsitePath(restaurant.slug, 'contact')}
              className="group inline-flex items-center gap-2 text-sm font-semibold text-stone-950 hover:text-stone-600 transition-colors"
            >
              <span>Have a specific request? Contact our team</span>
              <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-0.5" />
            </Link>
          </div>
        </div>

        <div className="lg:col-span-7 bg-white rounded-2xl border border-stone-200/80 divide-y divide-stone-200/80 px-6 sm:px-7">
          {faqs.map((item) => {
            const isOpen = openId === item.id;
            return (
              <div key={item.id} className="py-5">
                <button
                  type="button"
                  data-testid={`website-home-faq-btn-${item.id}`}
                  aria-expanded={isOpen}
                  onClick={() => setOpenId(isOpen ? null : item.id)}
                  className="w-full flex items-center justify-between gap-4 text-left cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stone-900 rounded-md"
                >
                  <span className="font-editorial text-lg font-semibold text-stone-950 group-hover:text-stone-700 transition-colors">
                    {item.question}
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-stone-500 shrink-0 transition-transform duration-200 ${
                      isOpen ? 'rotate-180 text-stone-950' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <p className="mt-3 text-sm text-stone-600 leading-relaxed pr-6">{item.answer}</p>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
