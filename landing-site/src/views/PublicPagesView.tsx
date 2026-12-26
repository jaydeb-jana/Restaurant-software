import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  Building2,
  Calculator,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Layers,
  Mail,
  MapPin,
  Phone,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { PublicSiteLayout } from '../components/public/PublicSiteLayout';
import { PublicPageHero } from '../components/public/PublicPageHero';
import { BrandedImage, RESTOCRAFT_IMAGES } from '../components/public/BrandedImage';
import {
  PageClosingShowcase,
  SHOWCASE_GALLERIES,
} from '../components/public/PageClosingShowcase';
import { PLATFORM_FAQ_ITEMS } from '../lib/platform-seo';
import { SkeletonPricingGrid } from '../components/ui/Skeletons';
import type { SubscriptionPlan } from '../types/restaurant';

interface PublicLandingPayload {
  plans: SubscriptionPlan[];
  stats: {
    activeWorkspaces: number;
    connectedBranches: number;
    sampleQrToken: string;
  };
}

const FEATURE_MODULES = [
  {
    index: '01',
    title: 'Contactless QR Table & Area Ordering',
    summary:
      'Generate printable Table QR and Zone/Area QR standees. Diners scan to browse dietary-tagged dishes, customize portions and add-ons, track kitchen prep live, or tap Clean Table to notify floor waiters.',
    outcomes: [
      'Table & Area QR standee modes',
      'Google Sign-In guest history & wallets',
      '1-tap Clean Table waiter alert',
    ],
  },
  {
    index: '02',
    title: 'GST POS Billing & Split Settlement',
    summary:
      'Fast counter intake for dine-in, takeaway, and delivery with automatic GST, service charges, coupon discounts, customer wallet splits, UPI QR codes, and 80mm thermal receipt printing.',
    outcomes: [
      'UPI, Cash, Card & Wallet splits',
      'Hold/resume bills & table transfers',
      'GST-compliant 80mm thermal prints',
    ],
  },
  {
    index: '03',
    title: 'Live Kitchen Display System (KDS)',
    summary:
      'Color-coded prep queue synchronized over Socket.IO. Chefs see incoming orders with item-level checkoffs, voice announcements, prep timers, and instant 86 dish availability control.',
    outcomes: [
      'Real-time Socket.IO ticket sync',
      'Item-level plating checklist',
      'Instant dish availability toggle',
    ],
  },
  {
    index: '04',
    title: 'Two-Step Waiter Service & Housekeeping',
    summary:
      'Dedicated floor waiter screen that announces ready orders at the pass, tracks two-step Pick Up -> Mark Delivered handoffs, and routes guest or post-bill table cleaning checklists.',
    outcomes: [
      'Pickup requests vs Taking to Table',
      'Urgent table cleaning notifications',
      'Voice & chime alerts on mobile',
    ],
  },
  {
    index: '05',
    title: 'Recipe BOM & Automated Inventory',
    summary:
      'Map raw ingredients and unit costs to every dish and variant. Preparing tickets automatically deducts branch stock while surfacing live food-cost percentages and low-stock purchase orders.',
    outcomes: [
      'Recipe-level stock deduction',
      'Real-time dish food cost %',
      'Supplier PO receiving workflow',
    ],
  },
  {
    index: '06',
    title: 'Multi-Branch Analytics, Websites & AI Advisor',
    summary:
      'Compare outlet P&L across custom date ranges, publish SEO-ready 5-page restaurant websites with custom subdomains, and query an AI business advisor grounded in live store records.',
    outcomes: [
      'Branch comparison & shift reports',
      'Custom subdomain & XML sitemaps',
      'Read-only AI revenue & menu insights',
    ],
  },
];

const COMPARISON_ROWS: Array<{
  feature: string;
  starter: string;
  growth: string;
  enterprise: string;
}> = [
  {
    feature: 'Outlets / Branches',
    starter: '1 branch',
    growth: 'Up to 5 branches',
    enterprise: 'Unlimited branches',
  },
  {
    feature: 'Team & Role Accounts',
    starter: 'Up to 12 staff',
    growth: 'Up to 60 staff',
    enterprise: 'Unlimited staff',
  },
  {
    feature: 'Monthly Order Capacity',
    starter: 'Up to 2,500',
    growth: 'Up to 15,000',
    enterprise: 'Unlimited',
  },
  {
    feature: 'GST POS, KDS & Waiter Service',
    starter: 'Included',
    growth: 'Included',
    enterprise: 'Included',
  },
  {
    feature: 'QR Table & Area Ordering',
    starter: 'Included',
    growth: 'Included',
    enterprise: 'Included',
  },
  {
    feature: 'Recipe BOM & Auto Stock Deduction',
    starter: 'Basic alerts',
    growth: 'Full BOM automation',
    enterprise: 'Full BOM + multi-warehouse',
  },
  {
    feature: 'CRM Wallets & Coupons',
    starter: '—',
    growth: 'Included',
    enterprise: 'Included',
  },
  {
    feature: 'SEO Restaurant Website & Subdomain',
    starter: 'Included',
    growth: 'Included',
    enterprise: 'Included + custom domain',
  },
  {
    feature: 'AI Executive Business Advisor',
    starter: '—',
    growth: 'Included',
    enterprise: 'Included',
  },
];

const SAVINGS_PRESETS = [100_000, 300_000, 600_000, 1_200_000];

const FALLBACK_PLANS: SubscriptionPlan[] = [
  {
    id: 1,
    code: 'starter',
    name: 'Starter Cafe',
    tagline: 'For single-outlet cafes and quick-service kitchens',
    monthlyPriceInr: 2499,
    yearlyPriceInr: 23990,
    maxBranches: 1,
    maxStaff: 12,
    maxOrdersPerMonth: 2500,
    featuresJson: [
      'POS Billing & GST Invoices',
      'QR Table Ordering Menu',
      'Kitchen Display System (KDS)',
      'Basic Inventory Alerts',
    ],
  },
  {
    id: 2,
    code: 'growth',
    name: 'Growth Dining',
    tagline: 'For multi-branch restaurants and full-service dining rooms',
    monthlyPriceInr: 5999,
    yearlyPriceInr: 57590,
    maxBranches: 5,
    maxStaff: 60,
    maxOrdersPerMonth: 15000,
    featuresJson: [
      'Everything in Starter',
      'Multi-Branch Operations & Analytics',
      'Recipe-Based Auto Inventory Deduction',
      'Table Cleaning Automation & Waiter App',
      'CRM, Loyalty Points & Coupon Engine',
      'AI Business Intelligence Assistant',
    ],
  },
  {
    id: 3,
    code: 'enterprise',
    name: 'Enterprise Chain',
    tagline: 'For restaurant groups, cloud kitchens, and hospitality brands',
    monthlyPriceInr: 14999,
    yearlyPriceInr: 143990,
    maxBranches: 50,
    maxStaff: 500,
    maxOrdersPerMonth: 100000,
    featuresJson: [
      'Everything in Growth',
      'Custom Subdomain & Storefront Website',
      'Priority WhatsApp & Dedicated Support',
      'Consolidated Group P&L Reporting',
      'Role-Isolated Staff Permissions (RBAC)',
    ],
  },
];

export function FeaturesPageView() {
  return (
    <PublicSiteLayout activePage="features">
      <PublicPageHero
        breadcrumbLabel="Features & Modules"
        eyebrow="Platform Architecture"
        title="Every dining room, kitchen pass, and branch ledger connected in real time."
        description="RestoCraft replaces disconnected billing apps, paper kitchen tickets, and manual spreadsheets with one synchronized operating system built for high-volume hospitality."
        aside={
          <BrandedImage
            src={RESTOCRAFT_IMAGES.qrStandee}
            alt="RestoCraft Table 04 QR standee beside guest smartphone food ordering app"
            caption="Guest Table QR Ordering & Instant Sync"
            aspectClassName="aspect-[4/3]"
          />
        }
        actions={
          <>
            <Link
              to="/register"
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-3 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-sm font-semibold transition-colors whitespace-nowrap"
            >
              <span>Register Your Restaurant</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              to="/pricing"
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-3 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#181F26] text-sm font-semibold hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors whitespace-nowrap"
            >
              <span>Compare INR Plans</span>
            </Link>
          </>
        }
        metricsStrip={[
          { value: '6 Modules', label: 'Unified across POS, KDS, Floor & P&L' },
          { value: 'Real-Time', label: 'Live Socket.IO + 5s background backup' },
          { value: '80mm', label: 'Thermal KOT & GST customer receipts' },
          { value: 'Zero Fees', label: 'No commission on QR or web orders' },
        ]}
      />

      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 space-y-16">
        {/* 6 Core Modules */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {FEATURE_MODULES.map((mod) => (
            <article
              key={mod.index}
              className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-2xl p-6 sm:p-7 flex flex-col justify-between space-y-5 shadow-xs"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-num text-xs font-bold text-amber-800 dark:text-amber-400">
                    {mod.index} · Operational Module
                  </span>
                  <Layers className="w-4 h-4 text-stone-400" />
                </div>
                <h2 className="font-display text-xl font-bold text-[#0D1B2A] dark:text-stone-100">
                  {mod.title}
                </h2>
                <p className="text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
                  {mod.summary}
                </p>
              </div>
              <ul className="pt-4 border-t border-stone-100 dark:border-stone-800 space-y-2 text-xs text-stone-700 dark:text-stone-300">
                {mod.outcomes.map((item) => (
                  <li key={item} className="flex items-center gap-2">
                    <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>

        {/* Deep-Dive Visual Architecture Rows */}
        <div className="space-y-12">
          {/* Row 1: Cloud Kitchen & Dual KDS */}
          <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] p-6 sm:p-8 lg:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-7">
              <BrandedImage
                src={RESTOCRAFT_IMAGES.cloudKitchen}
                alt="Dual overhead RestoCraft KDS displays over active kitchen plating pass"
                caption="Dual-Screen Kitchen Display & Pass Control"
                aspectClassName="aspect-[16/10]"
              />
            </div>
            <div className="lg:col-span-5 space-y-4">
              <div className="text-xs font-semibold uppercase tracking-[0.12em] text-amber-800 dark:text-amber-400">
                Zero Dropped Tickets
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0D1B2A] dark:text-stone-100">
                High-contrast Kitchen Display engineered for peak dinner pressure.
              </h2>
              <p className="text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
                Separate In Progress and Ready tickets across wide kitchen monitors or mounted tablets. Spoken announcements call out rush orders while manual Refresh and 5-second background sync protect against Wi-Fi hiccups.
              </p>
              <ul className="space-y-2 text-xs text-stone-700 dark:text-stone-300 pt-1">
                <li className="flex items-start gap-2">
                  <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <span>Individual dish item checkoffs before firing full pass alert</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <span>Instant sold-out (86) dish toggle removes item from QR menus</span>
                </li>
              </ul>
            </div>
          </div>

          {/* Row 2: Recipe BOM & Inventory Deduction */}
          <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] p-6 sm:p-8 lg:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-5 space-y-4 order-2 lg:order-1">
              <div className="text-xs font-semibold uppercase tracking-[0.12em] text-amber-800 dark:text-amber-400">
                Recipe BOM Automation
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0D1B2A] dark:text-stone-100">
                Know your exact dish margin on every single plate served.
              </h2>
              <p className="text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
                Define raw ingredient quantities per menu dish or portion variant once. Every time a ticket enters kitchen preparation, branch inventory deducts automatically and highlights low-stock items before you run dry.
              </p>
              <div className="grid grid-cols-2 gap-4 pt-2 border-t border-stone-100 dark:border-stone-800">
                <div>
                  <div className="font-mono-num text-lg font-bold text-[#0D1B2A] dark:text-stone-100">
                    Auto COGS
                  </div>
                  <div className="text-xs text-stone-500 dark:text-stone-400">
                    Live dish food-cost % calculated per variant
                  </div>
                </div>
                <div>
                  <div className="font-mono-num text-lg font-bold text-[#0D1B2A] dark:text-stone-100">
                    Supplier POs
                  </div>
                  <div className="text-xs text-stone-500 dark:text-stone-400">
                    One-click purchase restocking &amp; stock logs
                  </div>
                </div>
              </div>
            </div>
            <div className="lg:col-span-7 order-1 lg:order-2">
              <BrandedImage
                src={RESTOCRAFT_IMAGES.inventoryBom}
                alt="RestoCraft Inventory BOM tablet showing green stock bars and food cost ratios next to kitchen jars"
                caption="Recipe Bill-of-Materials & Live Food Costing"
                aspectClassName="aspect-[4/3]"
              />
            </div>
          </div>

          {/* 3-Card Floor, Cleaning & Analytics Row */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-2xl p-5 sm:p-6 space-y-4">
              <BrandedImage
                src={RESTOCRAFT_IMAGES.waiterService}
                alt="Floor waiter holding RestoCraft tablet beside Indian dining dishes"
                caption="Two-Step Waiter Pickup"
                aspectClassName="aspect-[4/3]"
              />
              <div className="space-y-1.5">
                <h3 className="font-display text-lg font-bold text-[#0D1B2A] dark:text-stone-100">
                  Accountable pass-to-table handoffs
                </h3>
                <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
                  Waiters claim ready trays with Pick Up before confirming Mark Delivered at the guest table—preventing accidental premature closures.
                </p>
              </div>
            </div>

            <div className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-2xl p-5 sm:p-6 space-y-4">
              <BrandedImage
                src={RESTOCRAFT_IMAGES.cleaningFloor}
                alt="Sanitized table with RestoCraft QR disc and floor tablet showing Table T4 Ready"
                caption="1-Tap Clean Table Sync"
                aspectClassName="aspect-[4/3]"
              />
              <div className="space-y-1.5">
                <h3 className="font-display text-lg font-bold text-[#0D1B2A] dark:text-stone-100">
                  Instant table sanitization dispatch
                </h3>
                <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
                  Diners tap Clean Table on any QR screen or bills close at POS, queuing urgent cleaning alerts directly on floor runner phones.
                </p>
              </div>
            </div>

            <div className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-2xl p-5 sm:p-6 space-y-4">
              <BrandedImage
                src={RESTOCRAFT_IMAGES.analyticsLaptop}
                alt="Executive laptop running RestoCraft Analytics multi-branch revenue trends"
                caption="Branch P&L & AI Advisor"
                aspectClassName="aspect-[4/3]"
              />
              <div className="space-y-1.5">
                <h3 className="font-display text-lg font-bold text-[#0D1B2A] dark:text-stone-100">
                  Consolidated multi-branch clarity
                </h3>
                <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
                  Compare outlet P&amp;L across custom dates, reconcile cash drawer variances, and ask a read-only AI advisor grounded in store data.
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-2xl p-6 sm:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-1.5 max-w-xl">
            <h2 className="font-display text-2xl font-bold text-[#0D1B2A] dark:text-stone-100">
              Want a guided walkthrough for your outlets?
            </h2>
            <p className="text-sm text-stone-600 dark:text-stone-400">
              Talk with our onboarding team about POS hardware compatibility, multi-branch migration, or custom QR standees.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <Link
              to="/contact"
              className="min-h-[42px] inline-flex items-center px-5 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-sm font-semibold transition-colors whitespace-nowrap"
            >
              Schedule a Walkthrough
            </Link>
            <Link
              to="/solutions"
              className="min-h-[42px] inline-flex items-center px-5 py-2.5 rounded-xl border border-stone-300 dark:border-stone-700 text-sm font-semibold hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors whitespace-nowrap"
            >
              Explore Solutions
            </Link>
          </div>
        </div>
      </section>

      {/* Deep-Dive Capabilities Architecture */}
      <section className="bg-white dark:bg-[#141A20] border-t border-stone-200 dark:border-stone-800 py-16 sm:py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="max-w-2xl space-y-3">
            <div className="text-xs font-semibold uppercase tracking-[0.14em] text-amber-800 dark:text-amber-400">
              End-to-End Architecture
            </div>
            <h2 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-[#0D1B2A] dark:text-stone-100">
              Three operational layers working together automatically.
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[
              {
                tag: '01 · Front of House',
                title: 'Guest Ordering & Fast Billing',
                points: [
                  'Mobile-first QR table ordering with modifiers & dietary filters',
                  'Split-second POS billing with automatic 5% / 12% / 18% GST slabs',
                  'Dynamic UPI QR generation with UTR tracking on every bill',
                  '80mm thermal KOT & customer receipt formatting out of the box',
                ],
              },
              {
                tag: '02 · Kitchen & Floor',
                title: 'Zero-Chaos Service Execution',
                points: [
                  'Color-coded KDS timers highlighting overdue & rush tickets',
                  'Spoken voice soundbox alerts for new & ready orders',
                  'Two-step Waiter Service: Pickup at Pass → Mark Delivered',
                  'Automatic table cleaning queue triggered upon checkout',
                ],
              },
              {
                tag: '03 · Back Office & Growth',
                title: 'Control, Security & Retention',
                points: [
                  'Customer wallets, loyalty points, coupons & feedback tracking',
                  'Anti-fraud order risk guard to stop fake QR orders',
                  '6 isolated RBAC staff roles with timestamped audit logs',
                  'Multi-branch P&L analytics & branded storefront websites',
                ],
              },
            ].map((pillar) => (
              <div
                key={pillar.tag}
                className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-[#FBF9F5] dark:bg-[#181F26] p-6 sm:p-7 space-y-4"
              >
                <div className="font-mono-num text-[11px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-400">
                  {pillar.tag}
                </div>
                <h3 className="font-display text-xl font-bold text-[#0D1B2A] dark:text-stone-100">
                  {pillar.title}
                </h3>
                <ul className="space-y-2.5 text-xs sm:text-sm text-stone-600 dark:text-stone-300">
                  {pillar.points.map((pt) => (
                    <li key={pt} className="flex items-start gap-2">
                      <Check className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      <PageClosingShowcase
        eyebrow="Platform in Action"
        title="Designed to keep kitchen, counter, and floor in complete sync."
        description="Every module shares one real-time database and live Socket.IO event stream so your staff never chases paper tickets or duplicate bills."
        gallery={[...SHOWCASE_GALLERIES.features]}
      />
    </PublicSiteLayout>
  );
}

export function PricingPageView() {
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'yearly'>('monthly');
  const [monthlyDirectSales, setMonthlyDirectSales] = useState<number>(300_000);
  const [openFaqIdx, setOpenFaqIdx] = useState<number>(0);

  const { data, isLoading } = useQuery<PublicLandingPayload>({
    queryKey: ['public-landing'],
    queryFn: async () => {
      const res = await fetch('/api/public/landing');
      if (!res.ok) throw new Error('Unable to load plans');
      return res.json();
    },
    retry: 0,
  });

  const plans = data?.plans?.length ? data.plans : FALLBACK_PLANS;
  const aggregatorFeeEstimate = Math.round(monthlyDirectSales * 0.22);
  const growthMonthlyFee = 5999;
  const netMonthlySavings = Math.max(0, aggregatorFeeEstimate - growthMonthlyFee);
  const billingFaqs = PLATFORM_FAQ_ITEMS.filter((item) => item.category === 'Billing & Plans');

  return (
    <PublicSiteLayout activePage="pricing" sampleQrToken={data?.stats.sampleQrToken}>
      <PublicPageHero
        breadcrumbLabel="Pricing Plans"
        eyebrow="Transparent Subscription Pricing"
        title="Predictable INR pricing with zero per-order commissions."
        description="Every plan includes GST POS billing, live Kitchen Display, Waiter Service alerts, QR table menus, and your branded restaurant website."
        aside={
          <BrandedImage
            src={RESTOCRAFT_IMAGES.billingTerminal}
            alt="RestoCraft POS counter tablet, 80mm thermal receipt, and RestoCraft Pay UPI QR stand"
            caption="Zero Per-Order Commissions"
            aspectClassName="aspect-[4/3]"
          />
        }
        actions={
          <div className="inline-flex items-center p-1 rounded-xl bg-stone-200/80 dark:bg-stone-800">
            <button
              type="button"
              onClick={() => setBillingCycle('monthly')}
              className={`min-h-[40px] px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                billingCycle === 'monthly'
                  ? 'bg-white dark:bg-[#181F26] text-stone-900 dark:text-stone-100 shadow-xs'
                  : 'text-stone-600 dark:text-stone-400'
              }`}
            >
              Monthly Billing
            </button>
            <button
              type="button"
              onClick={() => setBillingCycle('yearly')}
              className={`min-h-[40px] px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                billingCycle === 'yearly'
                  ? 'bg-white dark:bg-[#181F26] text-stone-900 dark:text-stone-100 shadow-xs'
                  : 'text-stone-600 dark:text-stone-400'
              }`}
            >
              Yearly (Save 17%)
            </button>
          </div>
        }
      />

      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 space-y-14">
        {isLoading ? (
          <SkeletonPricingGrid count={3} />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {plans.map((p, idx) => {
              const isHighlighted = idx === 1;
              const price =
                billingCycle === 'yearly'
                  ? Math.round(p.yearlyPriceInr / 12)
                  : p.monthlyPriceInr;
              return (
                <div
                  key={p.id}
                  className={`rounded-2xl border p-6 sm:p-7 flex flex-col justify-between bg-white dark:bg-[#181F26] shadow-xs ${
                    isHighlighted
                      ? 'border-amber-700 dark:border-amber-500 ring-1 ring-amber-700/20'
                      : 'border-stone-200 dark:border-stone-800'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-lg font-bold text-[#0D1B2A] dark:text-stone-100">
                        {p.name}
                      </h2>
                      {isHighlighted && (
                        <span className="text-xs font-semibold text-amber-800 dark:text-amber-400">
                          Most Popular
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">{p.tagline}</p>

                    <div className="mt-5 pb-5 border-b border-stone-200 dark:border-stone-800">
                      <span className="font-mono-num text-3xl font-bold text-[#0D1B2A] dark:text-stone-100">
                        ₹{price.toLocaleString('en-IN')}
                      </span>
                      <span className="text-xs text-stone-500"> / month</span>
                      {billingCycle === 'yearly' && (
                        <div className="text-xs text-emerald-700 dark:text-emerald-400 mt-1 font-mono-num">
                          Billed ₹{p.yearlyPriceInr.toLocaleString('en-IN')} yearly
                        </div>
                      )}
                      <div className="text-xs text-stone-500 mt-1 font-mono-num">
                        Up to {p.maxBranches} {p.maxBranches === 1 ? 'branch' : 'branches'} · {p.maxStaff} staff
                      </div>
                    </div>

                    <ul className="mt-5 space-y-2.5 text-xs text-stone-600 dark:text-stone-300">
                      {(p.featuresJson || []).map((feat) => (
                        <li key={feat} className="flex items-start gap-2">
                          <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <Link
                    to={`/register?plan=${encodeURIComponent(p.code)}`}
                    className={`mt-6 w-full inline-flex items-center justify-center gap-2 min-h-[44px] py-3 px-4 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
                      isHighlighted
                        ? 'bg-amber-700 hover:bg-amber-800 text-white'
                        : 'bg-[#F8F7F4] dark:bg-stone-900 border border-stone-300 dark:border-stone-700 text-stone-900 dark:text-stone-100 hover:bg-stone-100 dark:hover:bg-stone-800'
                    }`}
                  >
                    <span>Start with {p.name}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              );
            })}
          </div>
        )}

        {/* Interactive Zero-Commission Savings Calculator */}
        <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center shadow-xs">
          <div className="lg:col-span-6 space-y-4">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-amber-800 dark:text-amber-400">
              <Calculator className="w-4 h-4" />
              <span>Commission Savings Estimator</span>
            </div>
            <h2 className="font-display text-2xl font-bold text-[#0D1B2A] dark:text-stone-100">
              See how much 0% commission keeps inside your restaurant.
            </h2>
            <p className="text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
              Select your monthly direct QR table ordering and website storefront sales volume to compare flat SaaS pricing against typical 22% marketplace commissions.
            </p>

            <div className="space-y-3 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                {SAVINGS_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setMonthlyDirectSales(preset)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-xl font-mono-num text-xs font-semibold transition-colors ${
                      monthlyDirectSales === preset
                        ? 'bg-[#0D1B2A] dark:bg-stone-100 text-white dark:text-stone-900'
                        : 'bg-[#F8F7F4] dark:bg-stone-900 border border-stone-200 dark:border-stone-800 text-stone-700 dark:text-stone-300'
                    }`}
                  >
                    ₹{(preset / 100_000).toFixed(preset % 100_000 === 0 ? 0 : 1)}L / mo
                  </button>
                ))}
              </div>
              <input
                type="range"
                min={50_000}
                max={1_500_000}
                step={25_000}
                value={monthlyDirectSales}
                onChange={(e) => setMonthlyDirectSales(Number(e.target.value))}
                aria-label="Monthly direct QR and website sales volume"
                className="w-full accent-amber-700"
              />
              <div className="flex justify-between text-[11px] font-mono-num text-stone-500">
                <span>₹50,000</span>
                <span>Selected: ₹{monthlyDirectSales.toLocaleString('en-IN')} / month</span>
                <span>₹15,00,000</span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-[#F8F7F4] dark:bg-stone-900/50 p-5 space-y-1.5">
              <div className="text-xs text-stone-500 dark:text-stone-400">
                Typical 22% Marketplace Fees
              </div>
              <div className="font-mono-num text-2xl font-bold text-stone-800 dark:text-stone-200">
                ₹{aggregatorFeeEstimate.toLocaleString('en-IN')}
                <span className="text-xs font-normal text-stone-500"> / mo</span>
              </div>
              <div className="text-[11px] text-stone-500">
                Paid out per-order every month
              </div>
            </div>

            <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/60 dark:bg-emerald-950/30 p-5 space-y-1.5">
              <div className="text-xs font-semibold text-emerald-800 dark:text-emerald-400">
                Est. Net Retained on RestoCraft
              </div>
              <div className="font-mono-num text-2xl font-bold text-emerald-800 dark:text-emerald-300">
                ₹{netMonthlySavings.toLocaleString('en-IN')}
                <span className="text-xs font-normal"> / mo</span>
              </div>
              <div className="font-mono-num text-[11px] text-emerald-700 dark:text-emerald-400">
                ₹{(netMonthlySavings * 12).toLocaleString('en-IN')} retained per year (after Growth fee)
              </div>
            </div>
          </div>
        </div>

        {/* Included Across Every Plan + Hardware Visual */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-5">
            <BrandedImage
              src={RESTOCRAFT_IMAGES.printerSoundbox}
              alt="RestoCraft Soundbox, 80mm thermal receipt printer, tablet, and UPI QR stand"
              caption="Includes Unlimited QR Menus & 80mm Prints"
              aspectClassName="aspect-[4/3]"
            />
          </div>
          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
            {[
              {
                title: 'Zero Order Commissions',
                body: 'Keep 100% of every QR table bill, takeaway order, and direct storefront reservation.',
              },
              {
                title: 'GST Tax Invoicing',
                body: 'Claim B2B GST input credits with compliant monthly and annual SaaS tax invoices.',
              },
              {
                title: 'Unlimited Menu Updates',
                body: 'Update dish prices, portions, combos, and availability across all outlets instantly.',
              },
              {
                title: '14-Day Onboarding Guarantee',
                body: 'Full refund within 14 days if an unresolved setup blocker prevents live operation.',
              },
            ].map((pill) => (
              <div
                key={pill.title}
                className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-2xl p-5 space-y-1.5"
              >
                <div className="text-sm font-bold text-[#0D1B2A] dark:text-stone-100">
                  {pill.title}
                </div>
                <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                  {pill.body}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Feature Comparison Matrix */}
        <div className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-2xl overflow-hidden shadow-xs">
          <div className="px-6 py-4 border-b border-stone-200 dark:border-stone-800">
            <h2 className="font-display text-lg font-bold text-[#0D1B2A] dark:text-stone-100">
              Plan Capabilities Matrix
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[540px] text-left text-xs sm:text-sm border-collapse">
              <thead>
                <tr className="border-b border-stone-200 dark:border-stone-800 text-stone-500 dark:text-stone-400 bg-stone-50/70 dark:bg-stone-900/40">
                  <th className="py-3 px-4 sm:px-6 font-semibold">Capability</th>
                  <th className="py-3 px-4 font-semibold">Starter Cafe</th>
                  <th className="py-3 px-4 font-semibold text-amber-800 dark:text-amber-400">
                    Growth Dining
                  </th>
                  <th className="py-3 px-4 sm:px-6 font-semibold">Enterprise Chain</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                {COMPARISON_ROWS.map((row) => (
                  <tr key={row.feature}>
                    <td className="py-3.5 px-4 sm:px-6 font-medium text-stone-900 dark:text-stone-100">
                      {row.feature}
                    </td>
                    <td className="py-3.5 px-4 text-stone-600 dark:text-stone-300 font-mono-num">
                      {row.starter}
                    </td>
                    <td className="py-3.5 px-4 text-stone-900 dark:text-stone-100 font-medium font-mono-num">
                      {row.growth}
                    </td>
                    <td className="py-3.5 px-4 sm:px-6 text-stone-600 dark:text-stone-300 font-mono-num">
                      {row.enterprise}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Billing & GST Questions */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-5 space-y-2">
            <div className="text-xs font-semibold uppercase tracking-[0.12em] text-amber-800 dark:text-amber-400">
              Billing Questions
            </div>
            <h2 className="font-display text-2xl font-bold text-[#0D1B2A] dark:text-stone-100">
              Answers on GST, renewals, and cash shift audits.
            </h2>
            <p className="text-sm text-stone-600 dark:text-stone-400">
              Need custom invoicing for 10+ branches? Contact our Bengaluru desk.
            </p>
          </div>
          <div className="lg:col-span-7 bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-2xl divide-y divide-stone-100 dark:divide-stone-800 overflow-hidden">
            {billingFaqs.map((item, idx) => {
              const isOpen = openFaqIdx === idx;
              return (
                <div key={item.question}>
                  <button
                    type="button"
                    onClick={() => setOpenFaqIdx(isOpen ? -1 : idx)}
                    aria-expanded={isOpen}
                    className="w-full min-h-[52px] px-5 py-4 flex items-center justify-between gap-4 text-left hover:bg-stone-50/70 dark:hover:bg-stone-800/40 transition-colors"
                  >
                    <span className="text-sm font-semibold text-[#0D1B2A] dark:text-stone-100">
                      {item.question}
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 text-stone-400 shrink-0 transition-transform ${
                        isOpen ? 'rotate-180 text-amber-700 dark:text-amber-400' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-5 pb-4 text-xs sm:text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
                      {item.answer}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-2xl p-6 sm:p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-xl font-bold text-[#0D1B2A] dark:text-stone-100">
              Operating 10+ outlets or cloud kitchens?
            </h2>
            <p className="text-sm text-stone-600 dark:text-stone-400">
              Request custom volume pricing, dedicated onboarding engineers, and invoice billing.
            </p>
          </div>
          <Link
            to="/contact"
            className="min-h-[42px] inline-flex items-center px-5 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            Contact Sales
          </Link>
        </div>
      </section>

      {/* Trust Guarantees & Plan Selection Guide */}
      <section className="bg-white dark:bg-[#141A20] border-t border-stone-200 dark:border-stone-800 py-14 sm:py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: 'Setup Fee', value: '₹0', note: 'Self-serve launch included' },
              { label: 'Order Commission', value: '0%', note: 'Keep 100% of direct sales' },
              { label: 'Contract Lock-In', value: 'None', note: 'Upgrade or cancel anytime' },
              { label: 'Live Activation', value: '< 30 min', note: 'Works on existing tablets' },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-xl border border-stone-200/90 dark:border-stone-800 bg-[#FBF9F5] dark:bg-[#181F26] p-5"
              >
                <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-stone-500 dark:text-stone-400">
                  {item.label}
                </div>
                <div className="font-mono-num text-2xl font-bold text-[#0D1B2A] dark:text-stone-100 mt-1">
                  {item.value}
                </div>
                <div className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">{item.note}</div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {[
              {
                plan: 'Choose Starter Cafe if...',
                desc: 'You run a single cafe, bakery, or quick-service counter and need fast GST billing, QR table ordering, and KDS without extra complexity.',
              },
              {
                plan: 'Choose Growth Dining if...',
                desc: 'You operate 2–5 busy dining rooms and want recipe inventory deduction, Waiter Service alerts, customer wallets, coupons, and AI insights.',
              },
              {
                plan: 'Choose Enterprise Chain if...',
                desc: 'You manage 6–50+ cloud kitchens or restaurant brands needing custom subdomains, priority WhatsApp support, and group P&L reporting.',
              },
            ].map((guide) => (
              <div
                key={guide.plan}
                className="rounded-xl border border-stone-200 dark:border-stone-800 p-5 space-y-2 bg-white dark:bg-[#181F26]"
              >
                <div className="text-sm font-bold text-amber-800 dark:text-amber-400">{guide.plan}</div>
                <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
                  {guide.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <PageClosingShowcase
        eyebrow="Included With Every Plan"
        title="Everything a modern restaurant needs — without surprise add-on fees."
        description="Stop paying extra for QR menus, GST invoices, thermal receipt formatting, or your restaurant website."
        gallery={[...SHOWCASE_GALLERIES.pricing]}
      />
    </PublicSiteLayout>
  );
}

export function AboutPageView() {
  return (
    <PublicSiteLayout activePage="about">
      <PublicPageHero
        breadcrumbLabel="About RestoCraft"
        eyebrow="About RestoCraft"
        title="Built so restaurant teams spend time with guests, not reconciling spreadsheets."
        description="Hospitality operators often juggle five fragile tools for QR menus, counter billing, kitchen tickets, table cleaning, and accounting. RestoCraft unifies every station inside one isolated multi-tenant cloud workspace engineered for Indian and global restaurants."
        aside={
          <BrandedImage
            src={RESTOCRAFT_IMAGES.onboardingDesk}
            alt="RestoCraft onboarding team demonstrating POS tablet and QR standees at Indiranagar Bengaluru studio"
            caption="Indiranagar, Bengaluru Product & Onboarding Studio"
            aspectClassName="aspect-[16/10]"
          />
        }
        actions={
          <>
            <Link
              to="/register"
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-3 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-sm font-semibold transition-colors whitespace-nowrap"
            >
              <span>Create Your Workspace</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              to="/contact"
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-3 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#181F26] text-sm font-semibold hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors whitespace-nowrap"
            >
              <span>Meet Our Onboarding Team</span>
            </Link>
          </>
        }
        metricsStrip={[
          { value: '0%', label: 'Per-order commission on QR or web orders' },
          { value: '< 200ms', label: 'Live station sync via Socket.IO' },
          { value: '6 Roles', label: 'Strict server-enforced RBAC' },
          { value: 'Bengaluru', label: 'Indiranagar Engineering & Onboarding Desk' },
        ]}
      />

      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 space-y-14">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-2xl p-6 space-y-2.5 shadow-xs">
            <h2 className="font-display text-lg font-bold text-[#0D1B2A] dark:text-stone-100">
              True Multi-Tenant Isolation
            </h2>
            <p className="text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
              Every restaurant brand owns its menus, guest CRM, GST invoices, and website content with strict PostgreSQL tenant isolation and single-owner governance.
            </p>
          </div>
          <div className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-2xl p-6 space-y-2.5 shadow-xs">
            <h2 className="font-display text-lg font-bold text-[#0D1B2A] dark:text-stone-100">
              Station-First Speed
            </h2>
            <p className="text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
              Dedicated mobile and tablet layouts for Kitchen Display chefs, Waiter Service runners, and POS cashiers prevent accidental taps and speed up table turns.
            </p>
          </div>
          <div className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-2xl p-6 space-y-2.5 shadow-xs">
            <h2 className="font-display text-lg font-bold text-[#0D1B2A] dark:text-stone-100">
              Search-First Brand Ownership
            </h2>
            <p className="text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
              Every restaurant gets its own SEO-ready multi-page website, XML sitemap, Schema.org structured metadata, and custom storefront subdomain.
            </p>
          </div>
        </div>

        {/* Architectural Brand Story Split */}
        <div className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-2xl p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-6">
            <BrandedImage
              src={RESTOCRAFT_IMAGES.diningLounge}
              alt="Dining room equipped with RestoCraft brass-and-slate QR table discs"
              caption="Hospitality-First Engineering Standard"
              aspectClassName="aspect-[4/3]"
            />
          </div>
          <div className="lg:col-span-6 space-y-4">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-amber-800 dark:text-amber-400">
              <Sparkles className="w-4 h-4" />
              <span>Why We Built RestoCraft</span>
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0D1B2A] dark:text-stone-100">
              Software should feel as calm as a well-rehearsed dining service.
            </h2>
            <p className="text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
              Too many restaurant tools charge per-ticket fees or force chefs and floor waiters into cluttered accounting screens. We design each station screen strictly for the human standing there—big touch targets for kitchen cooks, two-step confirmation for runners, and clean financial accuracy for owners.
            </p>
            <div className="pt-2 flex flex-wrap items-center gap-3">
              <Link
                to="/register"
                className="min-h-[42px] inline-flex items-center px-5 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold transition-colors whitespace-nowrap"
              >
                Create Your Workspace
              </Link>
              <Link
                to="/customers"
                className="min-h-[42px] inline-flex items-center px-5 py-2.5 rounded-xl border border-stone-300 dark:border-stone-700 text-xs font-semibold hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors whitespace-nowrap"
              >
                See Customer Stories
              </Link>
            </div>
          </div>
        </div>

        {/* Operating Commitments + Live Hospitality Scene */}
        <div className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-2xl p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-6 space-y-5 order-2 lg:order-1">
            <div className="text-xs font-semibold uppercase tracking-[0.12em] text-amber-800 dark:text-amber-400">
              Engineering Standards
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0D1B2A] dark:text-stone-100">
              Reliability tested under Friday-night service loads.
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {[
                {
                  title: 'Wi-Fi Resiliency',
                  detail: 'Socket.IO auto-reconnect + 5s polling + manual Refresh prevent lost tickets.',
                },
                {
                  title: 'Guardrailed Handoffs',
                  detail: 'Two-step waiter pickup & guarded cancellations stop accidental taps.',
                },
                {
                  title: 'GST & Indian Compliance',
                  detail: 'Native 5% GST slabs, UPI VPA QR codes, and 80mm thermal receipt spacing.',
                },
                {
                  title: 'Zero Data Lock-In',
                  detail: 'Export your menus, ledger reports, and guest history anytime.',
                },
              ].map((item) => (
                <div
                  key={item.title}
                  className="rounded-xl border border-stone-200/90 dark:border-stone-800 bg-[#F8F7F4] dark:bg-stone-900/50 p-4 space-y-1"
                >
                  <div className="text-sm font-bold text-[#0D1B2A] dark:text-stone-100">
                    {item.title}
                  </div>
                  <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                    {item.detail}
                  </p>
                </div>
              ))}
            </div>
          </div>
          <div className="lg:col-span-6 order-1 lg:order-2">
            <BrandedImage
              src={RESTOCRAFT_IMAGES.customersDining}
              alt="Bustling contemporary dining room operating on RestoCraft QR and KDS systems"
              caption="Built for High-Volume Evening Service"
              aspectClassName="aspect-[16/10]"
            />
          </div>
        </div>
      </section>

      {/* Engineering Principles Strip */}
      <section className="bg-white dark:bg-[#141A20] border-t border-stone-200 dark:border-stone-800 py-14 sm:py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="max-w-2xl space-y-2">
            <div className="text-xs font-semibold uppercase tracking-[0.14em] text-amber-800 dark:text-amber-400">
              Our Engineering Standards
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0D1B2A] dark:text-stone-100">
              Principles that guide every screen we ship.
            </h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {[
              { metric: '< 200ms', title: 'Speed During Rush', detail: 'Every tap on POS, KDS, and Waiter screens responds immediately without page reloads.' },
              { metric: 'Zero Clutter', title: 'Calm Visual Hierarchy', detail: 'Designed with generous spacing and crisp typography so staff read tickets at a glance.' },
              { metric: 'India-First', title: 'GST & UPI Native', detail: 'Built around Indian tax slabs, INR pricing, 80mm thermal receipts, and UPI QR billing.' },
              { metric: 'Always Safe', title: 'Audit Everything', detail: 'Role-isolated access and complete timestamps protect owners against billing mistakes.' },
            ].map((item) => (
              <div
                key={item.title}
                className="rounded-xl border border-stone-200/90 dark:border-stone-800 bg-[#FBF9F5] dark:bg-[#181F26] p-5 space-y-2"
              >
                <div className="font-mono-num text-lg font-bold text-amber-800 dark:text-amber-400">
                  {item.metric}
                </div>
                <h3 className="text-sm font-bold text-[#0D1B2A] dark:text-stone-100">{item.title}</h3>
                <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">{item.detail}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <PageClosingShowcase
        eyebrow="Built for Real Hospitality"
        title="Software shaped by busy kitchens, floor captains, and multi-outlet founders."
        description="We focus on calm typography, instant feedback, and zero clutter so teams adopt RestoCraft in a single shift."
        gallery={[...SHOWCASE_GALLERIES.about]}
      />
    </PublicSiteLayout>
  );
}

const ONBOARDING_STEPS = [
  {
    step: '01',
    title: '30-Min Discovery Walkthrough',
    detail: 'Walk through live POS, KDS, Waiter Service, and QR standees tailored to your floor map.',
  },
  {
    step: '02',
    title: 'Same-Day Menu & GST Setup',
    detail: 'Import dishes, portion prices, add-ons, recipe BOMs, and tax rates with zero downtime.',
  },
  {
    step: '03',
    title: 'Print QR Standees & Test Printers',
    detail: 'Verify 80mm USB/LAN receipt prints, Soundbox voice chimes, and tabletop QR scans.',
  },
  {
    step: '04',
    title: 'Supervised Live Dinner Launch',
    detail: 'Our Indiranagar onboarding engineers stay available on WhatsApp during your first rush.',
  },
];

export function ContactPageView() {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [restaurantName, setRestaurantName] = useState('');
  const [outletsCount, setOutletsCount] = useState<'1' | '2-5' | '6-20' | '20+'>('1');
  const [topic, setTopic] = useState<
    'Sales & Demo' | 'Enterprise Multi-Branch' | 'Onboarding Support' | 'Billing & Plans' | 'Partnership'
  >('Sales & Demo');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [submittedRef, setSubmittedRef] = useState('');

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg('');

    if (fullName.trim().length < 2) {
      setErrorMsg('Please enter your full name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }
    if (message.trim().length < 10) {
      setErrorMsg('Please enter a brief message (at least 10 characters).');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/public/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: fullName.trim(),
          email: email.trim(),
          phone: phone.trim(),
          restaurantName: restaurantName.trim(),
          outletsCount,
          topic,
          message: message.trim(),
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.error || 'Could not submit inquiry.');
      }
      setSubmittedRef(body.referenceId || 'RC-INQ-RECEIVED');
      setFullName('');
      setEmail('');
      setPhone('');
      setRestaurantName('');
      setMessage('');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Submission failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PublicSiteLayout activePage="contact">
      <PublicPageHero
        breadcrumbLabel="Contact Sales & Support"
        eyebrow="Contact RestoCraft"
        title="Speak with our hospitality & onboarding team."
        description="Whether you are launching your first cafe or migrating a multi-city restaurant group, our Bengaluru onboarding desk responds within 4 business hours."
        aside={
          <BrandedImage
            src={RESTOCRAFT_IMAGES.onboardingDesk}
            alt="RestoCraft onboarding specialist demonstrating POS tablet and printed QR standees in Bengaluru"
            caption="Indiranagar, Bengaluru Onboarding Desk"
            aspectClassName="aspect-[16/10]"
          />
        }
        metricsStrip={[
          { value: '< 4 hrs', label: 'Guaranteed business-hour response' },
          { value: '30 min', label: 'Tailored live POS & KDS walkthrough' },
          { value: 'Same Day', label: 'Menu, variant & GST rate migration' },
          { value: 'Bengaluru', label: '100 Feet Road, Indiranagar HQ' },
        ]}
      />

      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 space-y-14">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
          {/* Left Column: Hardware Studio Visual + Direct Contact Channels */}
          <div className="lg:col-span-5 space-y-5">
            <BrandedImage
              src={RESTOCRAFT_IMAGES.printerSoundbox}
              alt="RestoCraft Soundbox, 80mm thermal printer, tablet, and UPI QR plaque"
              caption="Hardware Verification & Print Testing"
              aspectClassName="aspect-[4/3]"
            />

            <div className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-2xl divide-y divide-stone-100 dark:divide-stone-800 shadow-xs overflow-hidden">
              <div className="p-4 sm:p-5 flex items-start gap-3.5">
                <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <Mail className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                    Sales &amp; Support Email
                  </div>
                  <div className="text-xs text-stone-600 dark:text-stone-400 mt-0.5">
                    sales@restocraft.in · support@restocraft.in
                  </div>
                </div>
              </div>
              <div className="p-4 sm:p-5 flex items-start gap-3.5">
                <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <Phone className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                    Onboarding Desk
                  </div>
                  <div className="text-xs text-stone-600 dark:text-stone-400 mt-0.5 font-mono-num">
                    +91 80 4128 9900
                  </div>
                </div>
              </div>
              <div className="p-4 sm:p-5 flex items-start gap-3.5">
                <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <Clock className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                    Business Hours
                  </div>
                  <div className="text-xs text-stone-600 dark:text-stone-400 mt-0.5">
                    Monday – Saturday · 9:00 AM to 9:00 PM IST
                  </div>
                </div>
              </div>
              <div className="p-4 sm:p-5 flex items-start gap-3.5">
                <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <MapPin className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                    Headquarters
                  </div>
                  <div className="text-xs text-stone-600 dark:text-stone-400 mt-0.5">
                    100 Feet Road, Indiranagar, Bengaluru, Karnataka 560038
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Validated Persistent Contact Form */}
          <div className="lg:col-span-7 space-y-5">
            <div className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-2xl p-6 sm:p-8 shadow-xs">
              {submittedRef ? (
                <div
                  data-testid="contact-success-card"
                  className="py-8 text-center space-y-4"
                >
                  <div className="w-12 h-12 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 flex items-center justify-center mx-auto">
                    <CheckCircle2 className="w-6 h-6" />
                  </div>
                  <h2 className="font-display text-2xl font-bold text-[#0D1B2A] dark:text-stone-100">
                    Inquiry Received
                  </h2>
                  <p className="text-sm text-stone-600 dark:text-stone-400 max-w-md mx-auto leading-relaxed">
                    Thank you for contacting RestoCraft. A hospitality specialist will reply to your email within 4 business hours.
                  </p>
                  <div className="inline-block px-4 py-2 rounded-lg bg-stone-100 dark:bg-stone-900 text-xs font-mono-num font-semibold text-stone-800 dark:text-stone-200">
                    Reference: {submittedRef}
                  </div>
                  <div className="pt-4">
                    <button
                      type="button"
                      onClick={() => setSubmittedRef('')}
                      className="px-4 py-2 rounded-lg border border-stone-300 dark:border-stone-700 text-xs font-semibold hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors"
                    >
                      Send Another Message
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                  <div className="flex items-center justify-between gap-3 pb-3 border-b border-stone-100 dark:border-stone-800">
                    <h2 className="font-display text-xl font-bold text-[#0D1B2A] dark:text-stone-100">
                      Send Us a Message
                    </h2>
                    <span className="text-xs text-stone-500 dark:text-stone-400">
                      Response &lt; 4 hrs
                    </span>
                  </div>

                  {errorMsg && (
                    <div
                      role="alert"
                      data-testid="contact-error-banner"
                      className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs font-medium text-red-700 dark:text-red-300"
                    >
                      {errorMsg}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label htmlFor="contact-name" className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                        Full Name *
                      </label>
                      <input
                        id="contact-name"
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => {
                          setFullName(e.target.value);
                          if (errorMsg) setErrorMsg('');
                        }}
                        placeholder="e.g. Aarav Kulkarni"
                        className="w-full h-11 px-3.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-700"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="contact-email" className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                        Work Email *
                      </label>
                      <input
                        id="contact-email"
                        type="email"
                        required
                        value={email}
                        onChange={(e) => {
                          setEmail(e.target.value);
                          if (errorMsg) setErrorMsg('');
                        }}
                        placeholder="owner@yourrestaurant.in"
                        className="w-full h-11 px-3.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-700"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label htmlFor="contact-phone" className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                        Phone / WhatsApp
                      </label>
                      <input
                        id="contact-phone"
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+91 98765 43210"
                        className="w-full h-11 px-3.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-700"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="contact-restaurant" className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                        Restaurant / Brand Name
                      </label>
                      <input
                        id="contact-restaurant"
                        type="text"
                        value={restaurantName}
                        onChange={(e) => setRestaurantName(e.target.value)}
                        placeholder="e.g. Spice & Ember Kitchen"
                        className="w-full h-11 px-3.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-700"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label htmlFor="contact-topic" className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                        Topic
                      </label>
                      <select
                        id="contact-topic"
                        value={topic}
                        onChange={(e) => setTopic(e.target.value as typeof topic)}
                        className="w-full h-11 px-3.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-700"
                      >
                        <option value="Sales & Demo">Sales &amp; Demo</option>
                        <option value="Enterprise Multi-Branch">Enterprise Multi-Branch</option>
                        <option value="Onboarding Support">Onboarding Support</option>
                        <option value="Billing & Plans">Billing &amp; Plans</option>
                        <option value="Partnership">Partnership</option>
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="contact-outlets" className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                        Number of Outlets
                      </label>
                      <select
                        id="contact-outlets"
                        value={outletsCount}
                        onChange={(e) => setOutletsCount(e.target.value as typeof outletsCount)}
                        className="w-full h-11 px-3.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-700"
                      >
                        <option value="1">1 outlet</option>
                        <option value="2-5">2–5 outlets</option>
                        <option value="6-20">6–20 outlets</option>
                        <option value="20+">20+ outlets</option>
                      </select>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="contact-message" className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                      How can we help? *
                    </label>
                    <textarea
                      id="contact-message"
                      rows={4}
                      required
                      value={message}
                      onChange={(e) => {
                        setMessage(e.target.value);
                        if (errorMsg) setErrorMsg('');
                      }}
                      placeholder="Tell us about your outlets, current POS or QR setup, and what you want to automate..."
                      className="w-full p-3.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-700"
                    />
                  </div>

                  <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <p className="text-[11px] text-stone-500 dark:text-stone-400">
                      By submitting, you agree to our{' '}
                      <Link to="/privacy" className="underline hover:text-stone-800 dark:hover:text-stone-200">
                        Privacy Policy
                      </Link>
                      .
                    </p>
                    <button
                      type="submit"
                      disabled={submitting}
                      data-testid="contact-submit-btn"
                      className="inline-flex items-center justify-center gap-2 min-h-[44px] px-6 py-3 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-sm font-semibold disabled:opacity-60 transition-colors whitespace-nowrap"
                    >
                      <Send className="w-4 h-4" />
                      <span>{submitting ? 'Sending...' : 'Send Inquiry'}</span>
                    </button>
                  </div>
                </form>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-xl p-4">
                <div className="font-semibold text-[#0D1B2A] dark:text-stone-100">Live Demo</div>
                <div className="text-stone-500 dark:text-stone-400 mt-0.5">
                  30-minute walkthrough of POS, KDS &amp; QR menus
                </div>
              </div>
              <div className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-xl p-4">
                <div className="font-semibold text-[#0D1B2A] dark:text-stone-100">Menu Migration</div>
                <div className="text-stone-500 dark:text-stone-400 mt-0.5">
                  Same-day import of dishes, variants &amp; GST rates
                </div>
              </div>
              <div className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-xl p-4">
                <div className="font-semibold text-[#0D1B2A] dark:text-stone-100">Floor Training</div>
                <div className="text-stone-500 dark:text-stone-400 mt-0.5">
                  Station onboarding for Chefs, Waiters &amp; Cashiers
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 4-Step Onboarding Roadmap */}
        <div className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <div className="text-xs font-semibold uppercase tracking-[0.12em] text-amber-800 dark:text-amber-400">
                What Happens Next
              </div>
              <h2 className="mt-1 font-display text-xl sm:text-2xl font-bold text-[#0D1B2A] dark:text-stone-100">
                From demo call to live evening service in four guided steps.
              </h2>
            </div>
            <Link
              to="/faq"
              className="text-xs font-semibold text-amber-800 dark:text-amber-400 hover:underline underline-offset-4 whitespace-nowrap"
            >
              Read Onboarding FAQ →
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {ONBOARDING_STEPS.map((step) => (
              <div
                key={step.step}
                className="rounded-xl border border-stone-200 dark:border-stone-800 bg-[#F8F7F4] dark:bg-stone-900/50 p-4 space-y-2"
              >
                <div className="font-mono-num text-xs font-bold text-amber-800 dark:text-amber-400">
                  Step {step.step}
                </div>
                <div className="text-sm font-bold text-[#0D1B2A] dark:text-stone-100">
                  {step.title}
                </div>
                <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                  {step.detail}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Support SLA & Languages Strip */}
      <section className="bg-white dark:bg-[#141A20] border-t border-stone-200 dark:border-stone-800 py-12 sm:py-14">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { value: '< 2 hrs', label: 'Average response time' },
              { value: 'EN / HI / BN', label: 'Multilingual onboarding help' },
              { value: '7 Days', label: 'Dedicated launch week support' },
              { value: 'Free', label: 'Live screen-share walkthrough' },
            ].map((s) => (
              <div
                key={s.label}
                className="rounded-xl border border-stone-200/90 dark:border-stone-800 bg-[#FBF9F5] dark:bg-[#181F26] p-5"
              >
                <div className="font-mono-num text-xl sm:text-2xl font-bold text-[#0D1B2A] dark:text-stone-100">
                  {s.value}
                </div>
                <div className="text-xs text-stone-500 dark:text-stone-400 mt-1">{s.label}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <PageClosingShowcase
        eyebrow="What Happens Next"
        title="From first call to live service with hands-on onboarding."
        description="Our specialists guide menu setup, thermal printer checks, QR standee exports, and staff role configuration."
        gallery={[...SHOWCASE_GALLERIES.contact]}
      />
    </PublicSiteLayout>
  );
}

const LEGAL_POLICY_LINKS: Array<{ key: 'privacy' | 'terms' | 'refund' | 'cookie'; label: string; to: string }> = [
  { key: 'privacy', label: 'Privacy Policy', to: '/privacy' },
  { key: 'terms', label: 'Terms & Conditions', to: '/terms' },
  { key: 'refund', label: 'Refund Policy', to: '/refund-policy' },
  { key: 'cookie', label: 'Cookie Policy', to: '/cookie-policy' },
];

export function LegalDocumentShell({
  activePage,
  eyebrow,
  title,
  description,
  lastUpdated,
  highlights,
  sections,
}: {
  activePage: 'privacy' | 'terms' | 'refund' | 'cookie';
  eyebrow: string;
  title: string;
  description?: string;
  lastUpdated: string;
  highlights?: Array<{ label: string; detail: string }>;
  sections: Array<{ id: string; heading: string; paragraphs: string[] }>;
}) {
  return (
    <PublicSiteLayout activePage={activePage}>
      <PublicPageHero
        breadcrumbLabel={title}
        eyebrow={eyebrow}
        title={title}
        description={
          description ||
          `Last updated ${lastUpdated} · RestoCraft Hospitality Technologies compliance and governance documentation.`
        }
        aside={
          <BrandedImage
            src={RESTOCRAFT_IMAGES.securityDesk}
            alt="RestoCraft multi-tenant access control and data governance portal"
            caption="Multi-Tenant Governance & Privacy"
            aspectClassName="aspect-[4/3]"
          />
        }
      />

      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-8">
        {/* Legal Document Switcher */}
        <div className="flex flex-wrap items-center gap-2 border-b border-stone-200 dark:border-stone-800 pb-4">
          {LEGAL_POLICY_LINKS.map((doc) => {
            const isCurrent = doc.key === activePage;
            return (
              <Link
                key={doc.key}
                to={doc.to}
                className={`min-h-[40px] inline-flex items-center px-4 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
                  isCurrent
                    ? 'bg-[#0D1B2A] dark:bg-stone-100 text-white dark:text-stone-900'
                    : 'bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 text-stone-600 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800'
                }`}
              >
                {doc.label}
              </Link>
            );
          })}
        </div>

        {highlights && highlights.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {highlights.map((h) => (
              <div
                key={h.label}
                className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-2xl p-5 space-y-1 shadow-xs"
              >
                <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-amber-800 dark:text-amber-400">
                  {h.label}
                </div>
                <div className="text-xs sm:text-sm font-medium text-stone-800 dark:text-stone-200">
                  {h.detail}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Sticky Sidebar TOC on Desktop + Clean Readable Document Column */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <aside className="lg:col-span-4 lg:sticky lg:top-24 bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-stone-100 dark:border-stone-800">
              <div className="text-xs font-semibold uppercase tracking-[0.08em] text-stone-500 dark:text-stone-400">
                Table of Contents
              </div>
              <div className="text-[11px] text-stone-500 dark:text-stone-400">
                {lastUpdated}
              </div>
            </div>
            <ol className="space-y-2.5 text-xs">
              {sections.map((sec, idx) => (
                <li key={sec.id}>
                  <a
                    href={`#${sec.id}`}
                    className="text-stone-700 dark:text-stone-300 hover:text-amber-800 dark:hover:text-amber-400 hover:underline leading-snug block"
                  >
                    {idx + 1}. {sec.heading}
                  </a>
                </li>
              ))}
            </ol>
            <div className="pt-3 border-t border-stone-100 dark:border-stone-800 text-[11px] text-stone-500 dark:text-stone-400">
              Security architecture:{' '}
              <Link to="/security" className="font-semibold text-amber-800 dark:text-amber-400 hover:underline">
                View Trust Center →
              </Link>
            </div>
          </aside>

          <div className="lg:col-span-8 space-y-6">
            {sections.map((sec, idx) => (
              <section
                key={sec.id}
                id={sec.id}
                className="scroll-mt-24 space-y-3 bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-2xl p-6 sm:p-7"
              >
                <h2 className="font-display text-lg sm:text-xl font-bold text-[#0D1B2A] dark:text-stone-100">
                  {idx + 1}. {sec.heading}
                </h2>
                <div className="space-y-3 text-sm text-stone-600 dark:text-stone-300 leading-relaxed max-w-[68ch]">
                  {sec.paragraphs.map((p, pIdx) => (
                    <p key={pIdx}>{p}</p>
                  ))}
                </div>
              </section>
            ))}

            <div className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-2xl p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <ShieldCheck className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0" />
                <div className="text-xs sm:text-sm text-stone-700 dark:text-stone-300">
                  Need a signed Data Processing Addendum or GST billing clarification?
                </div>
              </div>
              <Link
                to="/contact"
                className="min-h-[42px] inline-flex items-center px-4 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold whitespace-nowrap shrink-0"
              >
                Contact Compliance Team
              </Link>
            </div>
          </div>
        </div>
      </section>
    </PublicSiteLayout>
  );
}

export function PrivacyPolicyView() {
  return (
    <LegalDocumentShell
      activePage="privacy"
      eyebrow="Legal & Data Protection"
      title="Privacy Policy"
      description="How RestoCraft collects, isolates, encrypts, and protects restaurant workspace records, dining guest orders, and authentication sessions."
      lastUpdated="December 17, 2026"
      highlights={[
        { label: 'Data Ownership', detail: '100% owned by your restaurant brand' },
        { label: 'Payment Safety', detail: 'Zero card numbers or UPI PINs stored' },
        { label: 'Guest Deletion', detail: 'Self-serve account deletion inside QR profile' },
      ]}
      sections={[
        {
          id: 'scope',
          heading: 'Scope & Data Controller Roles',
          paragraphs: [
            'RestoCraft Hospitality Technologies ("RestoCraft", "we", "our") provides multi-tenant restaurant management software, QR table ordering, Kitchen Display Systems, POS billing, and hosted restaurant websites.',
            'For workspace account, billing, and platform telemetry records, RestoCraft acts as Data Fiduciary / Controller. For dining guest orders, wallet balances, reservations, and complaints collected on a restaurant partner storefront or QR menu, the respective restaurant tenant acts as Data Controller and RestoCraft acts as Data Processor.',
          ],
        },
        {
          id: 'collected',
          heading: 'Information We Collect',
          paragraphs: [
            'Workspace Accounts: Full name, business email, hashed credentials or Google OAuth identity tokens, restaurant business details, GSTIN, branch addresses, and staff role assignments.',
            'Dining Guests: Name, optional phone number, Google Sign-In profile attributes (name, email, avatar) when choosing to sign in on QR menus, table numbers, ordered dishes, feedback ratings, and support complaints.',
            'Contact Inquiries: Name, work email, phone number, outlet count, and message content submitted through our public Contact form.',
          ],
        },
        {
          id: 'usage',
          heading: 'How Information Is Used',
          paragraphs: [
            'We use collected records strictly to operate real-time restaurant workflows (order routing, Kitchen Display queues, Waiter pickup & table cleaning alerts, GST invoices, and inventory deductions), authenticate sessions securely, and respond to demo or support requests.',
            'RestoCraft never sells restaurant menus, guest contact lists, sales analytics, or behavioral profiles to third-party ad brokers or competing food marketplaces.',
          ],
        },
        {
          id: 'security',
          heading: 'Tenant Isolation, Cookies & Payment Safety',
          paragraphs: [
            'Workspace sessions use signed HttpOnly cookies and verified Firebase ID tokens. Every database query enforces tenant isolation so one restaurant cannot read or mutate another restaurant’s orders, staff, or guest records.',
            'RestoCraft records payment method metadata (such as UPI, Cash, Card, or Guest Wallet settlement status) and never stores raw credit/debit card numbers, CVVs, or UPI PINs.',
          ],
        },
        {
          id: 'rights',
          heading: 'Retention, Access & Deletion Rights',
          paragraphs: [
            'Dining guests signed in via Google on any RestoCraft QR menu can inspect their order history and permanently delete their guest profile directly inside the Account dialog.',
            'Restaurant owners may request workspace export or account deletion at any time by emailing privacy@restocraft.in or submitting a request via our Contact page.',
          ],
        },
      ]}
    />
  );
}

export function TermsPageView() {
  return (
    <LegalDocumentShell
      activePage="terms"
      eyebrow="SaaS Master Agreement"
      title="Terms & Conditions"
      description="Terms governing RestoCraft SaaS workspace ownership, INR subscription billing, acceptable use, and multi-tenant uptime."
      lastUpdated="December 17, 2026"
      highlights={[
        { label: 'Commission Rate', detail: '0% per-order commission on QR & web orders' },
        { label: 'Brand IP', detail: 'You retain 100% of menus, logos & guest CRM' },
        { label: 'Jurisdiction', detail: 'Governed by Indian law · Bengaluru courts' },
      ]}
      sections={[
        {
          id: 'acceptance',
          heading: 'Acceptance & Account Eligibility',
          paragraphs: [
            'By registering a RestoCraft workspace or accessing our public websites, you agree to these Terms & Conditions on behalf of yourself and the hospitality business you represent.',
            'Each workspace maintains one primary immutable Owner account alongside invited Manager, Cashier, Chef, Waiter, and Staff accounts scoped by role-based permissions.',
          ],
        },
        {
          id: 'subscriptions',
          heading: 'Subscriptions, Branch Limits & Zero Commission',
          paragraphs: [
            'Subscriptions are billed monthly or annually in Indian Rupees (INR) according to your selected tier (Starter Cafe, Growth Dining, or Enterprise Chain). Applicable GST is detailed on every invoice.',
            'RestoCraft charges zero per-order commissions on dine-in QR orders, takeaway orders, or reservations placed through your restaurant website.',
          ],
        },
        {
          id: 'content',
          heading: 'Restaurant Content & Intellectual Property',
          paragraphs: [
            'You retain 100% ownership of your restaurant brand name, logos, dish photography, menu descriptions, custom subdomain storefront copy, and customer CRM records.',
            'RestoCraft retains all rights to the platform software, interface architecture, real-time synchronization engine, and brand trademarks.',
          ],
        },
        {
          id: 'acceptable-use',
          heading: 'Acceptable Use & Service Integrity',
          paragraphs: [
            'Users must not attempt cross-tenant access, automated scraping of private endpoints, distribution of malicious payloads, or fraudulent order/payment manipulation.',
            'Restaurant tenants are solely responsible for menu allergen accuracy, local FSSAI compliance, GST tax rate configuration, and fulfilling orders placed by their dining guests.',
          ],
        },
        {
          id: 'liability',
          heading: 'Availability, Liability & Governing Law',
          paragraphs: [
            'We engineer RestoCraft for continuous dining-hour availability with automatic Socket.IO reconnect synchronization and manual refresh controls.',
            'To the maximum extent permitted by law, RestoCraft’s aggregate liability is limited to the subscription fees paid in the preceding three months. These terms are governed by the laws of India, with courts in Bengaluru, Karnataka holding exclusive jurisdiction.',
          ],
        },
      ]}
    />
  );
}

export function RefundPolicyView() {
  return (
    <LegalDocumentShell
      activePage="refund"
      eyebrow="Billing & Cancellations"
      title="Refund & Cancellation Policy"
      description="Clear guidelines on SaaS subscription renewals, 14-day onboarding review eligibility, upgrades, and dining guest refunds."
      lastUpdated="December 17, 2026"
      highlights={[
        { label: 'Review Window', detail: '14-day initial onboarding refund protection' },
        { label: 'Processing Speed', detail: '5–7 business days to original payment method' },
        { label: 'Guest Credits', detail: 'Built-in manager wallet & order refund ledger' },
      ]}
      sections={[
        {
          id: 'saas-cancellations',
          heading: 'SaaS Subscription Cancellations',
          paragraphs: [
            'Restaurant owners can cancel or downgrade their monthly or annual subscription before the next billing renewal date from the Plan & Billing section or by contacting support@restocraft.in.',
            'Upon cancellation, your workspace remains active through the end of the current paid billing cycle with full access to export invoices and records.',
          ],
        },
        {
          id: 'onboarding-refund',
          heading: '14-Day Onboarding Review',
          paragraphs: [
            'New paid workspaces that encounter an unresolved technical blocker preventing core POS or QR ordering operation within 14 calendar days of initial activation may request a full refund of their first subscription payment.',
            'Approved SaaS subscription refunds are processed back to the original payment method within 5–7 business days.',
          ],
        },
        {
          id: 'plan-changes',
          heading: 'Upgrades & Multi-Branch Add-Ons',
          paragraphs: [
            'Upgrading from Starter Cafe to Growth Dining or Enterprise Chain unlocks additional branch and staff quotas immediately with pro-rated billing adjustments.',
          ],
        },
        {
          id: 'guest-orders',
          heading: 'Dining Guest Food & Order Refunds',
          paragraphs: [
            'Food, beverage, and table reservation payments collected through a restaurant’s QR menu or POS counter are settled directly with that restaurant. RestoCraft provides restaurants with built-in wallet credit and refund ledger tools so floor managers can issue instant order refunds or store credits to guests.',
          ],
        },
      ]}
    />
  );
}

const FAQ_TOPIC_CARDS: Array<{
  category: 'POS & KDS' | 'QR & Ordering' | 'Billing & Plans' | 'Security';
  summary: string;
}> = [
  {
    category: 'POS & KDS',
    summary: 'Socket.IO sync, Wi-Fi recovery, 80mm thermal prints, and recipe stock.',
  },
  {
    category: 'QR & Ordering',
    summary: 'Table QR vs Area QR standees and guest 1-tap Clean Table waiter alerts.',
  },
  {
    category: 'Billing & Plans',
    summary: '0% commissions, GST rates, UPI settlements, and shift drawer audits.',
  },
  {
    category: 'Security',
    summary: '6-role access isolation, owner immutability, and guest data privacy.',
  },
];

export function FaqPageView() {
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [search, setSearch] = useState('');
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  const categories = ['All', 'Platform', 'POS & KDS', 'QR & Ordering', 'Billing & Plans', 'Security'];

  const filteredFaqs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return PLATFORM_FAQ_ITEMS.filter((item) => {
      if (selectedCategory !== 'All' && item.category !== selectedCategory) return false;
      if (q && !item.question.toLowerCase().includes(q) && !item.answer.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [selectedCategory, search]);

  return (
    <PublicSiteLayout activePage="faq">
      <PublicPageHero
        breadcrumbLabel="Help Center & FAQ"
        eyebrow="Help Center"
        title="Frequently Asked Questions"
        description="Practical answers for restaurant owners, managers, chefs, cashiers, and floor waiters launching on RestoCraft."
        aside={
          <BrandedImage
            src={RESTOCRAFT_IMAGES.cafeBar}
            alt="RestoCraft Cafe QR standee and POS counter setup ready for live service"
            caption="Launch Guide · QR, POS & Printers"
            aspectClassName="aspect-[4/3]"
          />
        }
        metricsStrip={[
          { value: `${PLATFORM_FAQ_ITEMS.length} Guides`, label: 'Covering POS, KDS, QR & GST' },
          { value: '< 30 min', label: 'Average restaurant launch time' },
          { value: '< 4 hrs', label: 'Bengaluru onboarding reply SLA' },
          { value: 'Zero Fees', label: 'No commissions on QR or web orders' },
        ]}
      />

      <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 space-y-12">
        {/* Quick Topic Shortcuts */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {FAQ_TOPIC_CARDS.map((card) => {
            const active = selectedCategory === card.category;
            return (
              <button
                key={card.category}
                type="button"
                onClick={() => {
                  setSelectedCategory(card.category);
                  setOpenIndex(0);
                }}
                className={`text-left rounded-2xl border p-5 transition-colors space-y-1.5 ${
                  active
                    ? 'bg-white dark:bg-[#1F2730] border-amber-700 dark:border-amber-500 ring-1 ring-amber-700/20'
                    : 'bg-white dark:bg-[#181F26] border-stone-200 dark:border-stone-800 hover:border-amber-700/50'
                }`}
              >
                <div className="text-sm font-bold text-[#0D1B2A] dark:text-stone-100">
                  {card.category}
                </div>
                <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                  {card.summary}
                </p>
              </button>
            );
          })}
        </div>

        {/* Search + Category Filter + Accordion */}
        <div className="max-w-4xl mx-auto w-full space-y-6">
          <div className="space-y-4">
            <div className="relative">
              <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search questions about KDS, Wi-Fi recovery, 80mm printers, GST, or plans..."
                aria-label="Search FAQs"
                className="w-full h-11 pl-10 pr-4 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] text-sm focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-700"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    setSelectedCategory(cat);
                    setOpenIndex(0);
                  }}
                  className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
                    selectedCategory === cat
                      ? 'bg-[#0D1B2A] dark:bg-stone-100 text-white dark:text-stone-900'
                      : 'bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 text-stone-600 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            {filteredFaqs.length === 0 ? (
              <div className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-2xl p-8 text-center space-y-2">
                <Building2 className="w-6 h-6 text-stone-400 mx-auto" />
                <div className="text-sm font-semibold">No matching answers found</div>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  Try clearing your filter or send your question directly to our team.
                </p>
              </div>
            ) : (
              filteredFaqs.map((item, idx) => {
                const isOpen = openIndex === idx;
                return (
                  <div
                    key={item.question}
                    className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-2xl overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => setOpenIndex(isOpen ? null : idx)}
                      aria-expanded={isOpen}
                      className="w-full min-h-[56px] px-5 py-4 flex items-center justify-between gap-4 text-left hover:bg-stone-50/70 dark:hover:bg-stone-800/40 transition-colors"
                    >
                      <div className="space-y-1">
                        <div className="text-[11px] font-medium text-amber-800 dark:text-amber-400">
                          {item.category}
                        </div>
                        <div className="text-sm sm:text-base font-semibold text-[#0D1B2A] dark:text-stone-100">
                          {item.question}
                        </div>
                      </div>
                      <ChevronDown
                        className={`w-4 h-4 text-stone-500 shrink-0 transition-transform ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <div className="px-5 pb-5 pt-2 text-sm text-stone-600 dark:text-stone-300 leading-relaxed border-t border-stone-100 dark:border-stone-800/80">
                        {item.answer}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Visual Quick-Reference Hardware & Floor Guides */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-2xl p-6 space-y-4">
            <BrandedImage
              src={RESTOCRAFT_IMAGES.printerSoundbox}
              alt="RestoCraft 80mm thermal receipt printer, audio soundbox, and UPI stand"
              caption="80mm Receipt & Soundbox Setup"
              aspectClassName="aspect-[4/3]"
            />
            <div className="space-y-1.5">
              <h3 className="font-display text-lg font-bold text-[#0D1B2A] dark:text-stone-100">
                Printer &amp; Soundbox Readiness
              </h3>
              <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
                Print GST invoices and kitchen KOT tickets through standard USB or LAN thermal printers without proprietary drivers.
              </p>
            </div>
          </div>

          <div className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-2xl p-6 space-y-4">
            <BrandedImage
              src={RESTOCRAFT_IMAGES.cleaningFloor}
              alt="RestoCraft sanitized dining table showing green Table T4 Ready status on staff tablet"
              caption="Clean Table & Floor Turnaround"
              aspectClassName="aspect-[4/3]"
            />
            <div className="space-y-1.5">
              <h3 className="font-display text-lg font-bold text-[#0D1B2A] dark:text-stone-100">
                Floor Hygiene &amp; Waiter Alerts
              </h3>
              <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
                Guests tap Clean Table right on the QR menu while closed counter bills create automatic table sanitization checklists.
              </p>
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-2xl p-6 sm:p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-bold text-[#0D1B2A] dark:text-stone-100">
              Still have a specific question?
            </h2>
            <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-400 mt-0.5">
              Reach out to our onboarding specialists for hardware, GST, or multi-branch advice.
            </p>
          </div>
          <Link
            to="/contact"
            className="min-h-[42px] inline-flex items-center px-4 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold whitespace-nowrap shrink-0"
          >
            Contact Support
          </Link>
        </div>
      </section>

      {/* Opening Night Launch Checklist */}
      <section className="bg-white dark:bg-[#141A20] border-t border-stone-200 dark:border-stone-800 py-14 sm:py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="max-w-2xl space-y-2">
            <div className="text-xs font-semibold uppercase tracking-[0.14em] text-amber-800 dark:text-amber-400">
              Launch Readiness
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0D1B2A] dark:text-stone-100">
              Quick pre-service checklist before opening your doors.
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {[
              { title: 'Menu & Taxes Verified', detail: 'Confirm dish prices, veg/non-veg marks, variants, add-ons, and GST slab (5% / 12% / 18%).' },
              { title: 'Table QR Standees Printed', detail: 'Test scanning one QR code from an Android phone and verify the ticket lands on Live Orders.' },
              { title: 'Staff Roles & Audio Tested', detail: 'Verify Chef, Waiter, and Cashier logins plus press Test Voice on KDS and Waiter screens.' },
            ].map((item) => (
              <div
                key={item.title}
                className="rounded-xl border border-stone-200/90 dark:border-stone-800 bg-[#FBF9F5] dark:bg-[#181F26] p-5 flex items-start gap-3"
              >
                <Check className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-[#0D1B2A] dark:text-stone-100">{item.title}</h3>
                  <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">{item.detail}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <PageClosingShowcase
        eyebrow="Go Live Faster"
        title="See how outlets launch QR menus, security roles, and table resets."
        description="Everything works directly in your browser on Android phones, iPads, and desktop billing counters."
        gallery={[...SHOWCASE_GALLERIES.faq]}
      />
    </PublicSiteLayout>
  );
}
