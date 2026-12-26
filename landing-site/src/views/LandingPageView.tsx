import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  BarChart3,
  Check,
  CheckCircle2,
  ChefHat,
  ChevronDown,
  ClipboardCheck,
  Coffee,
  FileCheck2,
  Flame,
  Globe,
  Grid2x2,
  IndianRupee,
  Lock,
  Package,
  QrCode,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Store,
  UtensilsCrossed,
  WifiOff,
} from 'lucide-react';
import { PublicSiteLayout } from '../components/public/PublicSiteLayout';
import { BrandedImage, RESTOCRAFT_IMAGES } from '../components/public/BrandedImage';
import { RevealOnScroll } from '../components/public/RevealOnScroll';
import { PLATFORM_FAQ_ITEMS } from '../lib/platform-seo';
import type { SubscriptionPlan } from '../types/restaurant';

interface PublicLandingPayload {
  plans: SubscriptionPlan[];
  stats: {
    activeWorkspaces: number;
    connectedBranches: number;
    sampleQrToken: string;
  };
}

interface StationShowcaseItem {
  id: string;
  tabLabel: string;
  icon: typeof ShoppingBag;
  roleLabel: string;
  title: string;
  summary: string;
  highlights: string[];
  image: string;
  imageAlt: string;
  imageCaption: string;
  ctaLabel: string;
  ctaTo: string;
}

const STATION_SHOWCASE: StationShowcaseItem[] = [
  {
    id: 'pos',
    tabLabel: 'POS & Billing',
    icon: ShoppingBag,
    roleLabel: 'Cashier & Counter Terminal · GST Ready',
    title: 'High-speed counter billing with split payments & 80mm GST prints.',
    summary:
      'Ring dine-in, takeaway, and delivery bills in seconds. Handle cash, dynamic UPI QR codes, cards, or guest wallet splits while closing shift drawers cleanly.',
    highlights: [
      'Configurable Indian GST slabs, packaging & service charges',
      'Split settlements across Cash, UPI QR, Card, and Guest Wallet',
      'Hold & resume active table tabs or transfer tables mid-meal',
      'Formatted 80mm thermal receipts & kitchen KOT printing',
    ],
    image: RESTOCRAFT_IMAGES.billingTerminal,
    imageAlt:
      'RestoCraft POS tablet, 80mm thermal GST receipt, and copper UPI QR stand on counter',
    imageCaption: 'POS Billing · 80mm Print & UPI',
    ctaLabel: 'Explore Billing Integrations',
    ctaTo: '/integrations',
  },
  {
    id: 'kds',
    tabLabel: 'Kitchen KDS',
    icon: ChefHat,
    roleLabel: 'Chef & Prep Station · Live Socket.IO',
    title: 'Synchronized Kitchen Display queues with timers & instant 86 toggles.',
    summary:
      'Every QR, counter, and website order arrives on kitchen screens in under 200ms with voice announcements, prep SLA timers, and per-item plating checkboxes.',
    highlights: [
      'Real-time Socket.IO updates paired with 5s fallback sync & manual Refresh',
      'Tap individual line items ready before firing the full pass notification',
      'One-tap unavailable (86) dish toggle syncs directly to QR menus',
      'Color-timed ticket age indicators so rush tables never slip',
    ],
    image: RESTOCRAFT_IMAGES.kdsKitchen,
    imageAlt:
      'Chef plating saffron biryani under live RestoCraft KDS Kitchen Display screen',
    imageCaption: 'Live KDS · Socket.IO & Timers',
    ctaLabel: 'View KDS Architecture',
    ctaTo: '/features',
  },
  {
    id: 'qr',
    tabLabel: 'Table & Area QR',
    icon: QrCode,
    roleLabel: 'Guest Self-Ordering · Zero Commission',
    title: 'Table QR & Dining Zone QR standees designed for faster re-orders.',
    summary:
      'Print table-specific or zone-wide QR standees directly from your workspace. Guests browse dietary tags, customize spice levels or add-ons, and track live kitchen status.',
    highlights: [
      'Table QR auto-locks table numbers; Area QR serves patios & lounges',
      'Portion sizes, add-ons, allergy tags & chef notes on every dish',
      'Optional Google Sign-In unlocks order history & wallet cashback',
      'Zero per-ticket aggregator commissions on direct guest orders',
    ],
    image: RESTOCRAFT_IMAGES.qrStandee,
    imageAlt:
      'RestoCraft matte white and copper QR Table 04 standee beside guest smartphone menu',
    imageCaption: 'Table 04 & Area QR Standee',
    ctaLabel: 'Inspect Guest QR Experience',
    ctaTo: '/features',
  },
  {
    id: 'cleaning',
    tabLabel: 'Clean Table Flow',
    icon: ClipboardCheck,
    roleLabel: 'Waiter Service & Floor Turnaround',
    title: 'Two-step waiter pickup accountability and direct Clean Table alerts.',
    summary:
      'Eliminate missed dishes at the pass. Waiters claim ready trays with Pick Up before confirming Mark Delivered at the table, while guests can summon cleanup in one tap.',
    highlights: [
      'Two-step Pick Up -> Mark Delivered prevents accidental early closures',
      'Guests tap Clean Table on their QR menu to alert floor runners immediately',
      'Automatic post-bill sanitization tasks track room readiness in real time',
      'Accidental rejection/cancel stays tucked behind safe confirmation guards',
    ],
    image: RESTOCRAFT_IMAGES.cleaningFloor,
    imageAlt:
      'Sanitized dining table with RestoCraft QR disc and floor staff tablet showing Table T4 Ready',
    imageCaption: 'Table Sanitization & Floor Sync',
    ctaLabel: 'See Waiter Workflows',
    ctaTo: '/solutions',
  },
  {
    id: 'inventory',
    tabLabel: 'Recipe BOM',
    icon: Package,
    roleLabel: 'Kitchen Inventory & Food Cost Control',
    title: 'Recipe-level ingredient deduction triggered automatically by KDS prep.',
    summary:
      'Map grams, millilitres, and units of raw ingredients to every dish and variant. As kitchen tickets enter preparation, branch stock updates live without manual tallying.',
    highlights: [
      'Automated ingredient stock deduction linked to portion variants',
      'Real-time dish food-cost % calculated from latest supplier rates',
      'Low-stock threshold warnings and supplier purchase order receiving',
      'Per-branch pantry isolation for central kitchens and satellite cafes',
    ],
    image: RESTOCRAFT_IMAGES.inventoryBom,
    imageAlt:
      'RestoCraft Inventory BOM tablet showing green stock bars and food cost ratios next to kitchen jars',
    imageCaption: 'Recipe BOM · Live Food Costing',
    ctaLabel: 'Explore Inventory Modules',
    ctaTo: '/features',
  },
  {
    id: 'analytics',
    tabLabel: 'Branch P&L',
    icon: BarChart3,
    roleLabel: 'Owner & Multi-Branch Governance',
    title: 'Compare branch margins, cash shifts, and AI insights from one desk.',
    summary:
      'Monitor gross revenue, GST tax collected, discounts, expense ledgers, and shift cash variances across every outlet—or query your read-only AI advisor.',
    highlights: [
      'Custom date-range comparisons across 1 to unlimited hospitality branches',
      'Opening float vs closing cash/UPI/card drawer variance reports',
      'Item velocity rankings separating high-margin stars from slow movers',
      'Read-only Gemini AI executive advisor grounded in verified store ledgers',
    ],
    image: RESTOCRAFT_IMAGES.analyticsLaptop,
    imageAlt:
      'Oak desk laptop displaying RestoCraft Analytics multi-branch revenue curves and food cost KPIs',
    imageCaption: 'Multi-Branch P&L & AI Advisor',
    ctaLabel: 'Compare Multi-Branch Plans',
    ctaTo: '/pricing',
  },
];

const CAPABILITIES = [
  {
    icon: ShoppingBag,
    title: 'POS & GST Billing',
    span: 'lg:col-span-2',
    description:
      'High-speed dine-in, takeaway, and delivery billing with split payments across UPI QR, Cash, Card, and Guest Wallets, promo coupon rules, and 80mm thermal GST invoices.',
  },
  {
    icon: ChefHat,
    title: 'Live Kitchen Display',
    span: '',
    description:
      'Color-timed station queues synchronized via Socket.IO with item-level checkoffs, voice alerts, and instant 86 dish toggles.',
  },
  {
    icon: Grid2x2,
    title: 'Floor Plan, QR & Bookings',
    span: '',
    description:
      'Table-linked and Zone/Area QR codes, visual dining floor status, waitlist tracking, and double-booking conflict prevention.',
  },
  {
    icon: Package,
    title: 'Recipe BOM & Inventory',
    span: '',
    description:
      'Automatic ingredient deduction when kitchen tickets prepare, real-time dish food-cost percentages, and supplier purchase orders.',
  },
  {
    icon: ClipboardCheck,
    title: 'Waiter Service & Cleaning',
    span: '',
    description:
      'Two-step Pick Up -> Mark Delivered waiter flows alongside instant guest Clean Table buttons and post-bill sanitization checklists.',
  },
  {
    icon: IndianRupee,
    title: 'Multi-Branch P&L & AI Advisor',
    span: 'lg:col-span-2',
    description:
      'Compare outlet profit margins across custom date ranges, reconcile opening/closing cash shifts, and ask a read-only AI executive advisor grounded in verified store records.',
  },
];

const WORKFLOW_STAGES = [
  {
    step: '01',
    title: 'Contactless QR & Counter Intake',
    summary:
      'Diners scan printed RestoCraft Table or Area QR standees to customize portions and add-ons, or cashiers ring counter bills in seconds.',
    image: RESTOCRAFT_IMAGES.qrStandee,
    caption: 'Table 04 QR Standee & Guest Menu Experience',
    alt: 'RestoCraft matte white and copper QR table standee beside dining smartphone menu',
  },
  {
    step: '02',
    title: 'Instant KDS & Recipe Stock Control',
    summary:
      'Every order fires straight to RestoCraft KDS with live prep timers and voice chimes while linked recipe ingredients deduct from branch stock.',
    image: RESTOCRAFT_IMAGES.kdsKitchen,
    caption: 'Live Kitchen Display Pass & Plating Queue',
    alt: 'Chef plating saffron biryani underneath mounted RestoCraft KDS screen',
  },
  {
    step: '03',
    title: 'UPI Settlement & 80mm Receipts',
    summary:
      'Close bills with dynamic RestoCraft Pay UPI QRs and crisp 80mm GST thermal prints alongside cash, card, and guest wallet settlements.',
    image: RESTOCRAFT_IMAGES.billingTerminal,
    caption: 'Counter Billing, Thermal Receipt & UPI Plaque',
    alt: 'RestoCraft POS terminal, 80mm thermal receipt printer, and UPI QR stand on walnut counter',
  },
];

const HOSPITALITY_FORMATS = [
  {
    name: 'Fine Dining & Brasseries',
    detail: 'Course pacing, sommelier/waiter pickup accountability, table reservations, and warm branded storefronts.',
  },
  {
    name: 'Neighborhood Cafes & Bakeries',
    detail: 'Fast modifier combos, takeaway counter intake, wallet stamps, and morning pastry prep counts.',
  },
  {
    name: 'QSR Counters & Food Courts',
    detail: 'Split-second UPI settlement, 80mm token printing, live order status boards, and shift drawer audits.',
  },
  {
    name: 'Cloud Kitchens & Multi-City Groups',
    detail: 'Isolated multi-branch menus, recipe BOM food-cost tracking, and consolidated P&L analytics.',
  },
];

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

const LAUNCH_STEPS = [
  {
    step: '01',
    title: 'Register your workspace',
    description:
      'Create your restaurant profile, configure GST billing rates, and claim your branded storefront URL in under 5 minutes.',
    duration: '5 min',
  },
  {
    step: '02',
    title: 'Build menu & print table QRs',
    description:
      'Add categories, dishes, portions, and food photography. Download ready-to-print QR standees for every dining table.',
    duration: '15 min',
  },
  {
    step: '03',
    title: 'Launch POS, KDS & waiter alerts',
    description:
      'Invite your team with role-locked logins. Orders sync in under 200ms across billing counters, kitchen screens, and floor staff.',
    duration: '10 min',
  },
];

const TESTIMONIALS = [
  {
    quote:
      'We replaced four disconnected apps with RestoCraft. Friday night kitchen delays dropped drastically because QR orders land directly on KDS with clear prep timers.',
    author: 'Rohan Mukherjee',
    role: 'Founder, Saffron & Ember Kitchen',
    city: 'Kolkata · 2 Outlets',
    metric: '38% faster table turns',
  },
  {
    quote:
      'The two-step Waiter Service and auto table cleaning alerts transformed our floor coordination. Even new staff learn the whole system during a single shift.',
    author: 'Priya Nair',
    role: 'Operations Lead, Malabar Bistro',
    city: 'Bengaluru · 3 Outlets',
    metric: '0% commission fees',
  },
  {
    quote:
      'Having live GST billing, customer wallets, WhatsApp updates, and consolidated branch reports in one calm interface saves me at least two hours every single day.',
    author: 'Vikram Deshmukh',
    role: 'Director, Deccan Spice Group',
    city: 'Pune · 4 Outlets',
    metric: '2 hrs saved daily',
  },
];

const COMPARISON_ROWS = [
  { feature: 'Commission on QR & website orders', legacy: '18% – 30% per order', restocraft: '0% forever' },
  { feature: 'POS, KDS & Waiter Service sync', legacy: 'Separate apps & manual slips', restocraft: 'Real-time Socket.IO (< 200ms)' },
  { feature: 'GST billing & 80mm thermal receipts', legacy: 'Extra paid add-on', restocraft: 'Built-in with UPI QR' },
  { feature: 'Branded restaurant website & QR menu', legacy: 'Separate agency cost', restocraft: 'Included out of the box' },
  { feature: 'Staff role isolation (Chef / Waiter / Cashier)', legacy: 'Shared admin logins', restocraft: '6 server-verified RBAC roles' },
  { feature: 'Customer wallets, coupons & feedback', legacy: 'Not integrated', restocraft: 'Built-in CRM suite' },
];

const FORMAT_STRIP_ITEMS = [
  { label: 'Fine Dining', icon: UtensilsCrossed },
  { label: 'Cafes & Bakeries', icon: Coffee },
  { label: 'QSR Counters', icon: ShoppingBag },
  { label: 'Cloud Kitchens', icon: Flame },
  { label: 'Multi-City Chains', icon: Store },
  { label: 'QR & Web Orders', icon: Globe },
];

const RELIABILITY_PILLARS = [
  {
    icon: Lock,
    title: 'Server-Verified RBAC',
    description:
      'Every role — Owner, Manager, Chef, Waiter, Cashier, Delivery — sees only the screens and actions they are authorized to use.',
  },
  {
    icon: ShieldCheck,
    title: 'Order Risk & Anti-Fraud Guard',
    description:
      'Automatic device, IP, and repeat-pattern screening holds suspicious QR orders in a verification queue before they ever hit your kitchen.',
  },
  {
    icon: RefreshCw,
    title: 'Real-Time Socket.IO Sync',
    description:
      'POS bills, kitchen tickets, waiter pickups, and table cleaning states stay synchronized across every screen in under 200ms.',
  },
  {
    icon: WifiOff,
    title: 'Graceful Offline Fallback',
    description:
      'If floor Wi-Fi flickers, silent background polling resumes automatically the instant connectivity returns — zero lost orders.',
  },
  {
    icon: FileCheck2,
    title: 'Full Platform Audit Trail',
    description:
      'Every refund, void, permission change, and wallet adjustment is timestamped and linked to the exact staff member who performed it.',
  },
  {
    icon: IndianRupee,
    title: 'India-First GST & UPI',
    description:
      'Built for 5% / 12% / 18% GST slabs, dynamic UPI payment QR codes, 80mm thermal KOT/receipt printing, and INR SaaS billing.',
  },
];

const PLATFORM_IMPACT_METRICS = [
  { value: '0%', label: 'Order commission fees on QR & storefront orders' },
  { value: '< 200ms', label: 'Average Socket.IO sync speed across stations' },
  { value: '30 min', label: 'Typical setup time from signup to dinner rush' },
  { value: '6 Roles', label: 'Isolated staff logins from Kitchen to Owner' },
];

export function LandingPageView() {
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'yearly'>('monthly');
  const [activeStationId, setActiveStationId] = useState<string>(STATION_SHOWCASE[0].id);
  const [openFaqIndex, setOpenFaqIndex] = useState<number>(0);

  const { data } = useQuery<PublicLandingPayload>({
    queryKey: ['public-landing'],
    queryFn: async () => {
      const res = await fetch('/api/public/landing');
      if (!res.ok) throw new Error('Unable to load plans');
      return res.json();
    },
    retry: 0,
  });

  const plans = data?.plans?.length ? data.plans : FALLBACK_PLANS;
  const sampleQrToken = data?.stats.sampleQrToken || 'SE-BLR-T1-A9X2';
  const activeStation =
    STATION_SHOWCASE.find((item) => item.id === activeStationId) || STATION_SHOWCASE[0];
  const homeFaqs = PLATFORM_FAQ_ITEMS.slice(0, 5);

  return (
    <PublicSiteLayout activePage="home" sampleQrToken={sampleQrToken}>
      {/* 1. Editorial Split Hero */}
      <section className="relative overflow-hidden bg-gradient-to-b from-white via-[#FBF9F5] to-[#F8F7F4] dark:from-[#141A20] dark:via-[#11161C] dark:to-[#0F1419] border-b border-stone-200/80 dark:border-stone-800/80">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 right-0 w-[520px] h-[360px] rounded-full opacity-40 dark:opacity-20 blur-3xl"
          style={{
            background:
              'radial-gradient(circle, rgba(234,88,12,0.16) 0%, rgba(180,83,9,0.04) 55%, transparent 75%)',
          }}
        />

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-14 sm:pt-14 sm:pb-18 lg:pt-20 lg:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
            <div className="lg:col-span-6 space-y-6 animate-hero-fade-up">
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-amber-50/90 dark:bg-amber-950/50 border border-amber-200/80 dark:border-amber-800/60 text-[11px] font-semibold uppercase tracking-[0.1em] text-amber-800 dark:text-amber-300 shadow-[0_1px_2px_rgba(180,83,9,0.06)]">
                <span className="relative flex h-2 w-2 shrink-0">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-500 opacity-60" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-600" />
                </span>
                <span className="whitespace-nowrap">Restaurant OS · Built for India</span>
              </div>

              <h1
                className="font-display text-[32px] sm:text-5xl lg:text-[56px] font-extrabold tracking-[-0.03em] leading-[1.08] sm:leading-[1.06] text-[#0D1B2A] dark:text-stone-50"
                style={{ textWrap: 'balance' }}
              >
                Run every table, kitchen ticket, and branch from{' '}
                <span className="bg-gradient-to-r from-amber-700 to-orange-600 bg-clip-text text-transparent">
                  one calm platform.
                </span>
              </h1>

              <p className="text-[15px] sm:text-base lg:text-[17px] text-stone-600 dark:text-stone-300 leading-[1.7] max-w-lg">
                Connect guest QR ordering, GST POS billing, live Kitchen Display queues, Waiter Service alerts, and multi-branch financials in real time — with zero order commissions.
              </p>

              <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-1">
                <Link
                  to="/register"
                  className="inline-flex items-center justify-center gap-2 h-12 px-6 rounded-xl bg-amber-700 hover:bg-amber-800 active:scale-[0.98] text-white text-sm font-semibold shadow-[0_6px_18px_-4px_rgba(180,83,9,0.45)] transition-all whitespace-nowrap"
                >
                  <span>Register Your Restaurant</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  to="/login"
                  className="inline-flex items-center justify-center gap-2 h-12 px-6 rounded-xl border border-stone-300/90 dark:border-stone-700 bg-white dark:bg-[#181F26] text-[#0D1B2A] dark:text-stone-100 hover:bg-stone-50 dark:hover:bg-stone-800 text-sm font-semibold shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition-all whitespace-nowrap"
                >
                  <span>Owner &amp; Staff Sign In</span>
                </Link>
              </div>

              <div className="pt-5 border-t border-stone-200/80 dark:border-stone-800 flex flex-wrap items-center gap-x-3.5 gap-y-2 text-xs text-stone-500 dark:text-stone-400">
                <span className="font-medium text-stone-400 dark:text-stone-500 w-full sm:w-auto">Quick access:</span>
                <Link
                  to="/customer"
                  className="font-semibold text-amber-800 dark:text-amber-400 hover:underline underline-offset-4 whitespace-nowrap"
                >
                  Customer Portal →
                </Link>
                <span aria-hidden="true" className="hidden sm:inline text-stone-300 dark:text-stone-700">·</span>
                <Link
                  to={`/qr/${sampleQrToken}`}
                  className="font-medium text-stone-700 dark:text-stone-300 hover:text-amber-800 dark:hover:text-amber-400 hover:underline underline-offset-4 whitespace-nowrap"
                >
                  Sample QR Menu
                </Link>
                <span aria-hidden="true" className="hidden sm:inline text-stone-300 dark:text-stone-700">·</span>
                <Link
                  to="/create-shop"
                  className="font-medium text-stone-700 dark:text-stone-300 hover:text-amber-800 dark:hover:text-amber-400 hover:underline underline-offset-4 whitespace-nowrap"
                >
                  Website Studio
                </Link>
              </div>
            </div>

            <div className="lg:col-span-6 animate-hero-fade-up-delay relative mt-2 lg:mt-0">
              {/* Layered warm ambient glow */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -inset-4 sm:-inset-6 rounded-[36px] bg-gradient-to-tr from-amber-500/18 via-orange-300/10 to-transparent blur-2xl"
              />

              {/* Elevated SaaS Showcase Frame */}
              <div className="relative rounded-[22px] sm:rounded-[26px] border border-stone-200/90 dark:border-stone-700/80 bg-white dark:bg-[#161C23] p-2 sm:p-2.5 shadow-[0_30px_70px_-24px_rgba(13,27,42,0.28)] dark:shadow-[0_30px_70px_-24px_rgba(0,0,0,0.65)] ring-1 ring-white/60 dark:ring-white/5">
                {/* Sleek Browser / Console Header Bar */}
                <div className="flex items-center justify-between gap-3 px-2.5 sm:px-3 pb-2 sm:pb-2.5 pt-0.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="flex items-center gap-1 shrink-0" aria-hidden="true">
                      <span className="w-2 h-2 rounded-full bg-stone-300 dark:bg-stone-600" />
                      <span className="w-2 h-2 rounded-full bg-stone-300 dark:bg-stone-600" />
                      <span className="w-2 h-2 rounded-full bg-stone-300 dark:bg-stone-600" />
                    </span>
                    <span className="h-3 w-px bg-stone-200 dark:bg-stone-700 shrink-0" aria-hidden="true" />
                    <span className="text-[11px] font-medium text-stone-600 dark:text-stone-300 truncate">
                      RestoCraft OS · Live Billing Counter
                    </span>
                  </div>
                  <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/80 dark:border-emerald-800/70 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" aria-hidden="true" />
                    <span>Live Sync</span>
                  </div>
                </div>

                {/* Main Branded Hero Photography */}
                <div className="relative overflow-hidden rounded-[14px] sm:rounded-[18px] bg-stone-900 aspect-[16/10] group">
                  <img
                    src={RESTOCRAFT_IMAGES.billingTerminal}
                    srcSet="/src/assets/images/restocraft-billing-terminal-640.webp 640w, /src/assets/images/restocraft-billing-terminal.webp 1200w"
                    sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 620px"
                    width={1200}
                    height={750}
                    alt="RestoCraft dual-screen GST POS terminal with dynamic UPI QR code and 80mm thermal receipt printer"
                    loading="eager"
                    decoding="sync"
                    fetchPriority="high"
                    className="w-full h-full object-cover object-center transition-transform duration-700 ease-out group-hover:scale-[1.03]"
                  />

                  {/* Subtle cinematic bottom scrim for contrast */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#0D1B2A]/65 via-[#0D1B2A]/20 to-transparent"
                  />

                  {/* Floating KDS Ready Pill (Top Right) */}
                  <div className="hidden sm:flex items-center gap-2.5 absolute top-3 right-3 rounded-xl bg-white/95 dark:bg-[#141A20]/95 backdrop-blur-md border border-white/70 dark:border-stone-700/80 px-3 py-2 shadow-[0_12px_28px_-10px_rgba(13,27,42,0.35)]">
                    <span className="w-7 h-7 rounded-lg bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                      <CheckCircle2 className="w-4 h-4" />
                    </span>
                    <div className="leading-tight">
                      <div className="text-[11px] font-bold text-[#0D1B2A] dark:text-stone-100 whitespace-nowrap">
                        Table T4 · Ready at Pass
                      </div>
                      <div className="text-[10px] text-stone-500 dark:text-stone-400 font-mono-num">
                        #ORD-2085 · 03:42 prep
                      </div>
                    </div>
                  </div>

                  {/* Floating Shift Revenue Card (Bottom Left) */}
                  <div className="absolute left-2.5 bottom-2.5 sm:left-3.5 sm:bottom-3.5 rounded-xl bg-white/95 dark:bg-[#141A20]/95 backdrop-blur-md border border-white/75 dark:border-stone-700/80 px-3 py-2 sm:px-3.5 sm:py-2.5 shadow-[0_14px_30px_-10px_rgba(13,27,42,0.4)] flex items-center gap-3">
                    <div>
                      <div className="text-[10px] font-medium text-stone-500 dark:text-stone-400 uppercase tracking-[0.06em]">
                        Today&apos;s Sales
                      </div>
                      <div className="flex items-baseline gap-1.5 mt-0.5">
                        <span className="font-mono-num text-sm sm:text-base font-extrabold text-[#0D1B2A] dark:text-stone-50">
                          ₹48,650
                        </span>
                        <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/70 px-1.5 py-0.5 rounded-md">
                          +18.4%
                        </span>
                      </div>
                    </div>
                    <div className="hidden sm:flex items-end gap-0.5 h-7" aria-hidden="true">
                      <span className="w-1.5 h-2.5 rounded-full bg-amber-200 dark:bg-amber-900" />
                      <span className="w-1.5 h-4 rounded-full bg-amber-300 dark:bg-amber-800" />
                      <span className="w-1.5 h-3 rounded-full bg-amber-400 dark:bg-amber-700" />
                      <span className="w-1.5 h-5 rounded-full bg-amber-500 dark:bg-amber-600" />
                      <span className="w-1.5 h-7 rounded-full bg-amber-700 dark:bg-amber-500" />
                    </div>
                  </div>
                </div>

                {/* Clean Branded Caption Footer */}
                <div className="flex items-center justify-between gap-3 px-2.5 sm:px-3 pt-2.5 pb-1 text-[11px]">
                  <span className="font-medium text-stone-600 dark:text-stone-300 truncate">
                    Dual-Screen GST POS · Dynamic UPI QR · 80mm KOT
                  </span>
                  <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-amber-800 dark:text-amber-400 shrink-0">
                    RestoCraft
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Unified Hairline 4-Column KPI Bar (Crisp 2x2 crosshair on mobile, 4-col on desktop) */}
          <div className="mt-12 lg:mt-16 rounded-2xl border border-stone-200/85 dark:border-stone-800 bg-white/90 dark:bg-[#181F26]/90 backdrop-blur-xs grid grid-cols-2 lg:grid-cols-4 lg:divide-x divide-stone-100 dark:divide-stone-800 overflow-hidden shadow-[0_2px_10px_rgba(28,25,23,0.03)]">
            <div className="px-4 py-4 sm:px-6 sm:py-5 border-r border-b lg:border-r-0 lg:border-b-0 border-stone-100 dark:border-stone-800">
              <div className="font-mono-num text-lg sm:text-2xl font-bold tracking-tight text-[#0D1B2A] dark:text-stone-100">
                0% Fees
              </div>
              <div className="text-[11px] sm:text-xs text-stone-500 dark:text-stone-400 mt-1 leading-snug">
                No commission on QR or web orders
              </div>
            </div>
            <div className="px-4 py-4 sm:px-6 sm:py-5 border-b lg:border-b-0 border-stone-100 dark:border-stone-800">
              <div className="font-mono-num text-lg sm:text-2xl font-bold tracking-tight text-[#0D1B2A] dark:text-stone-100">
                &lt; 200ms
              </div>
              <div className="text-[11px] sm:text-xs text-stone-500 dark:text-stone-400 mt-1 leading-snug">
                Live sync across POS, KDS &amp; Waiter
              </div>
            </div>
            <div className="px-4 py-4 sm:px-6 sm:py-5 border-r lg:border-r-0 border-stone-100 dark:border-stone-800">
              <div className="font-mono-num text-lg sm:text-2xl font-bold tracking-tight text-[#0D1B2A] dark:text-stone-100">
                5% GST · UPI
              </div>
              <div className="text-[11px] sm:text-xs text-stone-500 dark:text-stone-400 mt-1 leading-snug">
                80mm prints &amp; dynamic QR bills
              </div>
            </div>
            <div className="px-4 py-4 sm:px-6 sm:py-5">
              <div className="font-mono-num text-lg sm:text-2xl font-bold tracking-tight text-[#0D1B2A] dark:text-stone-100">
                6 Roles
              </div>
              <div className="text-[11px] sm:text-xs text-stone-500 dark:text-stone-400 mt-1 leading-snug">
                Isolated RBAC from Chef to Owner
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Trusted Hospitality Formats Bar */}
      <section className="bg-white/80 dark:bg-[#11161C] border-b border-stone-200/80 dark:border-stone-800/80 py-6">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-stone-400 dark:text-stone-500 shrink-0">
              Engineered for every format
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:flex lg:flex-wrap items-center gap-x-7 gap-y-3">
              {FORMAT_STRIP_ITEMS.map((f) => {
                const Icon = f.icon;
                return (
                  <div
                    key={f.label}
                    className="inline-flex items-center gap-2 text-xs sm:text-[13px] font-medium text-stone-600 dark:text-stone-300"
                  >
                    <Icon className="w-3.5 h-3.5 text-amber-700/80 dark:text-amber-400/80 shrink-0" />
                    <span className="whitespace-nowrap">{f.label}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* 2. Dedicated Portal Separation: Restaurant Owners vs Dining Customers */}
      <section className="bg-white dark:bg-[#141A20] border-b border-stone-200 dark:border-stone-800 py-12 lg:py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-[#F8F7F4] dark:bg-[#181F26] p-6 sm:p-8 flex flex-col justify-between space-y-5">
              <div className="space-y-2.5">
                <div className="text-xs font-semibold uppercase tracking-[0.12em] text-amber-800 dark:text-amber-400">
                  Business Portal
                </div>
                <h2 className="font-display text-xl sm:text-2xl font-bold text-[#0D1B2A] dark:text-stone-100">
                  For Restaurant Owners, Managers &amp; Staff
                </h2>
                <p className="text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
                  Register your restaurant brand or sign into your team workspace to operate POS billing, Kitchen Display, Waiter Service, inventory recipes, and multi-branch financials.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Link
                  to="/register"
                  className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  <span>Register Restaurant</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
                <Link
                  to="/login"
                  className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 py-2.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-semibold hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors whitespace-nowrap"
                >
                  <span>Owner &amp; Staff Sign In</span>
                </Link>
              </div>
            </div>

            <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-[#F8F7F4] dark:bg-[#181F26] p-6 sm:p-8 flex flex-col justify-between space-y-5">
              <div className="space-y-2.5">
                <div className="text-xs font-semibold uppercase tracking-[0.12em] text-emerald-700 dark:text-emerald-400">
                  Separate Guest Area
                </div>
                <h2 className="font-display text-xl sm:text-2xl font-bold text-[#0D1B2A] dark:text-stone-100">
                  For Dining Customers &amp; Guests
                </h2>
                <p className="text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
                  Completely separate from owner login. Sign in as a dining guest, browse partner restaurants, scan table QR codes to order, request table cleaning, and track your orders.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Link
                  to="/customer"
                  className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 py-2.5 rounded-xl bg-[#0D1B2A] dark:bg-stone-100 text-white dark:text-stone-900 hover:opacity-90 text-xs font-semibold transition-opacity whitespace-nowrap"
                >
                  <span>Open Customer Portal</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
                <Link
                  to={`/qr/${sampleQrToken}`}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 py-2.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-semibold hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors whitespace-nowrap"
                >
                  <QrCode className="w-3.5 h-3.5" />
                  <span>Try Table QR Menu</span>
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Interactive Station Explorer (6 Interactive Tabs + Branded Hardware Photography) */}
      <section
        id="stations"
        className="scroll-mt-20 bg-[#F8F7F4] dark:bg-[#0F1419] border-b border-stone-200 dark:border-stone-800 py-14 sm:py-16 lg:py-24"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8 sm:space-y-10">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="max-w-2xl">
              <div className="text-xs font-semibold uppercase tracking-[0.14em] text-amber-800 dark:text-amber-400">
                Interactive Station Explorer
              </div>
              <h2 className="mt-2 font-display text-2xl sm:text-4xl font-bold tracking-tight text-[#0D1B2A] dark:text-stone-100">
                Inspect every RestoCraft station built for real floor pressure.
              </h2>
            </div>
            <Link
              to="/features"
              className="text-xs sm:text-sm font-semibold text-amber-800 dark:text-amber-400 hover:underline underline-offset-4 whitespace-nowrap shrink-0"
            >
              Explore all 6 platform modules →
            </Link>
          </div>

          {/* Responsive Tab Bar: 2x3 on Mobile, 3x2 on Tablet, 6-col on Laptop */}
          <div
            role="tablist"
            aria-label="RestoCraft Station Modules"
            className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 p-1.5 rounded-2xl bg-stone-200/75 dark:bg-[#141A20] border border-stone-200 dark:border-stone-800"
          >
            {STATION_SHOWCASE.map((station) => {
              const Icon = station.icon;
              const isSelected = station.id === activeStation.id;
              return (
                <button
                  key={station.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  data-testid={`station-tab-${station.id}`}
                  onClick={() => setActiveStationId(station.id)}
                  className={`min-h-[44px] px-3 py-2.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-2 transition-all whitespace-nowrap ${
                    isSelected
                      ? 'bg-white dark:bg-[#1F2730] text-[#0D1B2A] dark:text-stone-50 shadow-xs border border-stone-200/90 dark:border-stone-700'
                      : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-white/50 dark:hover:bg-stone-800/40 border border-transparent'
                  }`}
                >
                  <Icon
                    className={`w-3.5 h-3.5 shrink-0 ${
                      isSelected ? 'text-amber-700 dark:text-amber-400' : 'text-stone-500'
                    }`}
                  />
                  <span className="truncate">{station.tabLabel}</span>
                </button>
              );
            })}
          </div>

          {/* Selected Station Details Card */}
          <div
            role="tabpanel"
            data-testid={`station-panel-${activeStation.id}`}
            className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] p-5 sm:p-8 lg:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center shadow-xs"
          >
            <div className="lg:col-span-6 space-y-5 order-2 lg:order-1">
              <div className="space-y-2.5">
                <div className="text-xs font-semibold uppercase tracking-[0.12em] text-amber-800 dark:text-amber-400">
                  {activeStation.roleLabel}
                </div>
                <h3 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0D1B2A] dark:text-stone-100 leading-snug">
                  {activeStation.title}
                </h3>
                <p className="text-sm sm:text-base text-stone-600 dark:text-stone-400 leading-relaxed">
                  {activeStation.summary}
                </p>
              </div>

              <ul className="space-y-2.5 pt-2 border-t border-stone-100 dark:border-stone-800 text-xs sm:text-sm text-stone-700 dark:text-stone-300">
                {activeStation.highlights.map((bullet) => (
                  <li key={bullet} className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <span>{bullet}</span>
                  </li>
                ))}
              </ul>

              <div className="pt-2 flex flex-wrap items-center gap-4">
                <Link
                  to={activeStation.ctaTo}
                  className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
                >
                  <span>{activeStation.ctaLabel}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
                <Link
                  to="/register"
                  className="text-xs sm:text-sm font-semibold text-stone-700 dark:text-stone-300 hover:text-amber-800 dark:hover:text-amber-400 hover:underline underline-offset-4 whitespace-nowrap"
                >
                  Start free setup →
                </Link>
              </div>
            </div>

            <div className="lg:col-span-6 order-1 lg:order-2">
              <BrandedImage
                key={activeStation.id}
                src={activeStation.image}
                alt={activeStation.imageAlt}
                caption={activeStation.imageCaption}
                aspectClassName="aspect-[4/3]"
              />
            </div>
          </div>
        </div>
      </section>

      {/* 4. End-to-End Service Automation Flow */}
      <section
        id="workflow"
        className="scroll-mt-20 bg-white dark:bg-[#141A20] border-b border-stone-200 dark:border-stone-800 py-14 sm:py-16 lg:py-24"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="max-w-2xl">
              <div className="text-xs font-semibold uppercase tracking-[0.14em] text-amber-800 dark:text-amber-400">
                Closed-Loop Dining Automation
              </div>
              <h2 className="mt-2 font-display text-2xl sm:text-4xl font-bold tracking-tight text-[#0D1B2A] dark:text-stone-100">
                Every station stays synchronized from first scan to clean table.
              </h2>
            </div>
            <Link
              to="/solutions"
              className="text-xs sm:text-sm font-semibold text-amber-800 dark:text-amber-400 hover:underline underline-offset-4 whitespace-nowrap shrink-0"
            >
              See workflows by restaurant format →
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {WORKFLOW_STAGES.map((stage) => (
              <article
                key={stage.step}
                className="bg-[#F8F7F4] dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-2xl overflow-hidden flex flex-col shadow-xs"
              >
                <div className="aspect-[4/3] overflow-hidden bg-stone-900">
                  <img
                    src={stage.image}
                    alt={stage.alt}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-6 flex-1 flex flex-col">
                  <div className="font-mono-num text-xs font-bold text-amber-800 dark:text-amber-400">
                    {stage.step} · {stage.caption}
                  </div>
                  <h3 className="mt-1.5 font-display text-lg font-bold text-[#0D1B2A] dark:text-stone-100">
                    {stage.title}
                  </h3>
                  <p className="mt-2 text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
                    {stage.summary}
                  </p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* 5. Dual Product Spotlight: Multi-Branch P&L Analytics + Branded Restaurant Website & Subdomain */}
      <section className="bg-[#F8F7F4] dark:bg-[#0F1419] border-b border-stone-200 dark:border-stone-800 py-14 sm:py-16 lg:py-24">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-16 lg:space-y-20">
          {/* Spotlight Row 1: Analytics & Multi-Branch Governance */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
            <div className="lg:col-span-7">
              <BrandedImage
                src={RESTOCRAFT_IMAGES.analyticsLaptop}
                alt="RestoCraft Analytics executive dashboard running on brushed aluminum laptop on oak table"
                caption="Branch P&L & Cash Shift Ledgers"
                aspectClassName="aspect-[16/10]"
              />
            </div>

            <div className="lg:col-span-5 space-y-5">
              <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-amber-800 dark:text-amber-400">
                <BarChart3 className="w-4 h-4" />
                <span>Executive Financial Control</span>
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0D1B2A] dark:text-stone-100">
                Real-time branch P&amp;L and ingredient food-cost intelligence.
              </h2>
              <p className="text-sm sm:text-base text-stone-600 dark:text-stone-400 leading-relaxed">
                Stop waiting until month-end to find out why kitchen margins dipped. Track net sales, GST liabilities, opening-vs-closing cash drawer variances, and automated recipe COGS side by side across all outlets.
              </p>
              <div className="grid grid-cols-2 gap-4 pt-2 border-t border-stone-200 dark:border-stone-800">
                <div>
                  <div className="font-mono-num text-lg sm:text-xl font-bold text-[#0D1B2A] dark:text-stone-100">
                    Shift Audits
                  </div>
                  <div className="text-xs text-stone-500 dark:text-stone-400">
                    Expected vs actual cash drawer reconciliation
                  </div>
                </div>
                <div>
                  <div className="font-mono-num text-lg sm:text-xl font-bold text-[#0D1B2A] dark:text-stone-100">
                    AI Advisor
                  </div>
                  <div className="text-xs text-stone-500 dark:text-stone-400">
                    Grounded Q&amp;A on branch sales &amp; top dishes
                  </div>
                </div>
              </div>
              <div className="pt-1 flex flex-wrap items-center gap-4">
                <Link
                  to="/features"
                  className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-amber-800 dark:text-amber-400 hover:underline underline-offset-4"
                >
                  <span>See analytics &amp; BOM inventory tools</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          </div>

          {/* Spotlight Row 2: Branded 5-Page Website & Custom Subdomain */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
            <div className="lg:col-span-5 space-y-5 order-2 lg:order-1">
              <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-amber-800 dark:text-amber-400">
                <Globe className="w-4 h-4" />
                <span>Direct Digital Storefront</span>
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0D1B2A] dark:text-stone-100">
                Launch an SEO-ready restaurant website &amp; custom subdomain automatically.
              </h2>
              <p className="text-sm sm:text-base text-stone-600 dark:text-stone-400 leading-relaxed">
                Every RestoCraft workspace includes a bespoke 5-page public brand site—Home, Live Menu, Dining Experience, Our Story, and Table Reservations—complete with Schema.org restaurant markup and automatic XML sitemaps.
              </p>
              <ul className="space-y-2 text-xs sm:text-sm text-stone-700 dark:text-stone-300 pt-1">
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <span>Direct table booking &amp; online ordering with zero commissions</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <span>Instant sync whenever dishes or prices change in your catalog</span>
                </li>
              </ul>
              <div className="pt-2 flex flex-wrap items-center gap-3">
                <Link
                  to="/create-shop"
                  className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
                >
                  <Store className="w-3.5 h-3.5" />
                  <span>Open Subdomain Studio</span>
                </Link>
                <Link
                  to="/site/spice-and-ember"
                  className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 py-2.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#181F26] text-xs sm:text-sm font-semibold hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors whitespace-nowrap"
                >
                  <span>Preview Live Brand Site →</span>
                </Link>
              </div>
            </div>

            <div className="lg:col-span-7 order-1 lg:order-2">
              <BrandedImage
                src={RESTOCRAFT_IMAGES.websiteSubdomain}
                alt="Laptop and mobile phone showing branded RestoCraft restaurant storefront website and live booking page"
                caption="SEO Storefront & Custom Subdomain"
                aspectClassName="aspect-[16/10]"
              />
            </div>
          </div>
        </div>
      </section>

      {/* 6. Complete Operational Suite + Hospitality Formats */}
      <section
        id="platform"
        className="scroll-mt-20 bg-white dark:bg-[#141A20] border-b border-stone-200 dark:border-stone-800 py-14 sm:py-16 lg:py-24"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="max-w-2xl">
              <div className="text-xs font-semibold uppercase tracking-[0.14em] text-amber-800 dark:text-amber-400">
                Complete Operational Suite
              </div>
              <h2 className="mt-2 font-display text-2xl sm:text-4xl font-bold tracking-tight text-[#0D1B2A] dark:text-stone-100">
                Built for single cafes and multi-city hospitality groups.
              </h2>
            </div>
            <div className="inline-flex items-center gap-2 text-xs font-medium text-stone-500 dark:text-stone-400">
              <Sparkles className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
              <span>Includes read-only AI Business Intelligence Advisor</span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
            {CAPABILITIES.map((cap) => {
              const Icon = cap.icon;
              return (
                <div
                  key={cap.title}
                  className={`bg-[#F8F7F4] dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-2xl p-6 space-y-3 ${cap.span}`}
                >
                  <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-400 flex items-center justify-center">
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="font-display text-base sm:text-lg font-bold text-[#0D1B2A] dark:text-stone-100">
                    {cap.title}
                  </h3>
                  <p className="text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
                    {cap.description}
                  </p>
                </div>
              );
            })}
          </div>

          {/* Hospitality Formats Strip */}
          <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-[#F8F7F4] dark:bg-[#181F26] p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-5">
              <BrandedImage
                src={RESTOCRAFT_IMAGES.diningLounge}
                alt="Architectural dining room with oak tables fitted with RestoCraft tabletop QR discs"
                caption="Crafted for Fine Dining, Cafes & Multi-Branch Rooms"
                aspectClassName="aspect-[4/3]"
              />
            </div>

            <div className="lg:col-span-7 space-y-5">
              <div className="space-y-1.5">
                <div className="text-xs font-semibold uppercase tracking-[0.12em] text-amber-800 dark:text-amber-400">
                  Tailored by Service Format
                </div>
                <h3 className="font-display text-xl sm:text-2xl font-bold text-[#0D1B2A] dark:text-stone-100">
                  One core operating system tuned for how your guests dine.
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {HOSPITALITY_FORMATS.map((fmt) => (
                  <div
                    key={fmt.name}
                    className="rounded-xl border border-stone-200/90 dark:border-stone-800 bg-white dark:bg-[#141A20] p-4 space-y-1"
                  >
                    <div className="text-sm font-bold text-[#0D1B2A] dark:text-stone-100">
                      {fmt.name}
                    </div>
                    <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                      {fmt.detail}
                    </p>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs font-semibold pt-1">
                <Link
                  to="/solutions"
                  className="text-amber-800 dark:text-amber-400 hover:underline underline-offset-4"
                >
                  Compare workflows by hospitality format →
                </Link>
                <span aria-hidden="true" className="text-stone-300 dark:text-stone-700">|</span>
                <Link
                  to="/integrations"
                  className="text-stone-700 dark:text-stone-300 hover:underline underline-offset-4"
                >
                  Check printer &amp; UPI hardware support →
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 7. Proof-Adjacent Operator Spotlight */}
      <section className="bg-[#F8F7F4] dark:bg-[#0F1419] border-b border-stone-200 dark:border-stone-800 py-14 sm:py-16 lg:py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] p-6 sm:p-8 lg:p-10 shadow-xs">
            <div className="lg:col-span-5">
              <BrandedImage
                src={RESTOCRAFT_IMAGES.waiterService}
                alt="Restaurant floor waiter holding RestoCraft Waiter Service tablet beside dining table"
                caption="Two-Step Waiter Pickup & Clean Table Workflow"
                aspectClassName="aspect-[4/3]"
              />
            </div>

            <div className="lg:col-span-7 space-y-5">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-amber-800 dark:text-amber-400">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>Verified Floor Coordination</span>
              </div>

              <blockquote className="font-editorial italic text-xl sm:text-2xl text-[#0D1B2A] dark:text-stone-100 leading-snug">
                “Moving from paper pass slips to RestoCraft KDS and two-step waiter pickup cut 18 minutes off our weekend table turns across 24 tables.”
              </blockquote>

              <div className="text-xs text-stone-600 dark:text-stone-400">
                <strong className="text-stone-900 dark:text-stone-100">Rohan Deshmukh</strong> · General Manager, Saffron &amp; Ember (Bengaluru)
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-5 pt-4 border-t border-stone-200/80 dark:border-stone-800">
                <div>
                  <div className="font-mono-num text-base sm:text-xl font-bold text-[#0D1B2A] dark:text-stone-100">
                    -18 min
                  </div>
                  <div className="text-[11px] sm:text-xs text-stone-500 dark:text-stone-400">
                    Avg weekend table turn
                  </div>
                </div>
                <div>
                  <div className="font-mono-num text-base sm:text-xl font-bold text-[#0D1B2A] dark:text-stone-100">
                    100%
                  </div>
                  <div className="text-[11px] sm:text-xs text-stone-500 dark:text-stone-400">
                    Two-step pass handoffs
                  </div>
                </div>
                <div>
                  <div className="font-mono-num text-base sm:text-xl font-bold text-[#0D1B2A] dark:text-stone-100">
                    &lt; 25 min
                  </div>
                  <div className="text-[11px] sm:text-xs text-stone-500 dark:text-stone-400">
                    Branch team onboarding
                  </div>
                </div>
              </div>

              <div className="pt-1 flex flex-wrap items-center gap-4 text-xs font-semibold">
                <Link
                  to="/customers"
                  className="text-amber-800 dark:text-amber-400 hover:underline underline-offset-4"
                >
                  Read Customer Case Studies →
                </Link>
                <span aria-hidden="true" className="text-stone-300 dark:text-stone-700">|</span>
                <Link
                  to="/security"
                  className="text-stone-700 dark:text-stone-300 hover:underline underline-offset-4"
                >
                  Explore Multi-Tenant Security →
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 8. Launch in 3 Simple Steps */}
      <section className="bg-white dark:bg-[#141A20] border-b border-stone-200 dark:border-stone-800 py-20 sm:py-24 lg:py-28">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
          <RevealOnScroll>
            <div className="max-w-2xl space-y-3.5">
              <div className="text-xs font-semibold uppercase tracking-[0.14em] text-amber-800 dark:text-amber-400">
                Effortless Onboarding
              </div>
              <h2 className="font-display text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-tight leading-[1.12] text-[#0D1B2A] dark:text-stone-100">
                From signup to dinner service in under 30 minutes.
              </h2>
              <p className="text-sm sm:text-base text-stone-600 dark:text-stone-400 leading-[1.7] max-w-xl">
                No expensive hardware lock-in or week-long setup consultants. Open RestoCraft in any tablet, laptop, or Android phone and run service the same evening.
              </p>
            </div>
          </RevealOnScroll>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {LAUNCH_STEPS.map((item, idx) => (
              <RevealOnScroll key={item.step} delay={idx * 90}>
                <div className="h-full rounded-2xl border border-stone-200/90 dark:border-stone-800 bg-[#FBF9F5] dark:bg-[#181F26] p-7 sm:p-8 flex flex-col justify-between gap-6 hover:-translate-y-0.5 hover:shadow-[0_10px_28px_rgba(28,25,23,0.06)] hover:border-amber-300/90 dark:hover:border-amber-700/60 transition-all duration-300">
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <span className="font-mono-num text-sm font-bold text-amber-800 dark:text-amber-400 bg-amber-100/80 dark:bg-amber-950/60 px-2.5 py-1 rounded-lg">
                        {item.step}
                      </span>
                      <span className="font-mono-num text-[11px] font-medium text-stone-500 dark:text-stone-400">
                        ~{item.duration}
                      </span>
                    </div>
                    <h3 className="font-display text-xl font-bold text-[#0D1B2A] dark:text-stone-100">
                      {item.title}
                    </h3>
                    <p className="text-sm text-stone-600 dark:text-stone-400 leading-[1.7]">
                      {item.description}
                    </p>
                  </div>
                  <div className="h-1 w-12 rounded-full bg-amber-700/30 dark:bg-amber-500/30" />
                </div>
              </RevealOnScroll>
            ))}
          </div>
        </div>
      </section>

      {/* Dark Editorial Impact Band */}
      <section className="relative overflow-hidden bg-[#0D1B2A] text-white py-16 sm:py-20 border-b border-stone-800">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[720px] h-[300px] rounded-full opacity-25 blur-3xl"
          style={{
            background: 'radial-gradient(circle, rgba(245,158,11,0.35) 0%, transparent 70%)',
          }}
        />
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <RevealOnScroll>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-8 lg:gap-10">
              {PLATFORM_IMPACT_METRICS.map((m) => (
                <div key={m.value} className="space-y-2 border-l border-white/10 pl-5">
                  <div className="font-mono-num text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-tight text-white">
                    {m.value}
                  </div>
                  <div className="text-xs sm:text-sm text-stone-300/90 leading-relaxed max-w-[220px]">
                    {m.label}
                  </div>
                </div>
              ))}
            </div>
          </RevealOnScroll>
        </div>
      </section>

      {/* Enterprise Reliability & Security Grid */}
      <section className="bg-white dark:bg-[#141A20] border-b border-stone-200 dark:border-stone-800 py-20 sm:py-24 lg:py-28">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
          <RevealOnScroll>
            <div className="max-w-2xl space-y-3.5">
              <div className="text-xs font-semibold uppercase tracking-[0.14em] text-amber-800 dark:text-amber-400">
                Reliability &amp; Security
              </div>
              <h2 className="font-display text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-tight leading-[1.12] text-[#0D1B2A] dark:text-stone-100">
                Built to stay calm during peak Friday night rush.
              </h2>
              <p className="text-sm sm:text-base text-stone-600 dark:text-stone-400 leading-[1.7] max-w-xl">
                Behind the minimal interface sits serious operational engineering — from role-locked permissions to automatic fake-order screening.
              </p>
            </div>
          </RevealOnScroll>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {RELIABILITY_PILLARS.map((pillar, idx) => {
              const Icon = pillar.icon;
              return (
                <RevealOnScroll key={pillar.title} delay={idx * 60}>
                  <div className="h-full rounded-2xl border border-stone-200/85 dark:border-stone-800 bg-[#FBF9F5]/70 dark:bg-[#181F26] p-6 sm:p-7 space-y-3.5 hover:bg-white dark:hover:bg-[#1C242C] hover:shadow-[0_8px_24px_rgba(28,25,23,0.05)] transition-all duration-300">
                    <span className="inline-flex w-10 h-10 rounded-xl bg-amber-100/80 dark:bg-amber-950/60 border border-amber-200/60 dark:border-amber-800/60 text-amber-800 dark:text-amber-400 items-center justify-center">
                      <Icon className="w-4.5 h-4.5" />
                    </span>
                    <h3 className="font-display text-lg font-bold text-[#0D1B2A] dark:text-stone-100">
                      {pillar.title}
                    </h3>
                    <p className="text-sm text-stone-600 dark:text-stone-400 leading-[1.65]">
                      {pillar.description}
                    </p>
                  </div>
                </RevealOnScroll>
              );
            })}
          </div>
        </div>
      </section>

      {/* 9. Comparison: RestoCraft vs Fragmented Software */}
      <section className="bg-[#F8F7F4] dark:bg-[#0F1419] border-b border-stone-200 dark:border-stone-800 py-16 sm:py-20 lg:py-24">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="text-center max-w-2xl mx-auto space-y-3">
            <div className="text-xs font-semibold uppercase tracking-[0.14em] text-amber-800 dark:text-amber-400">
              Built for Modern Margins
            </div>
            <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#0D1B2A] dark:text-stone-100">
              Why restaurants switch to one unified operating system.
            </h2>
          </div>

          {/* Mobile Stacked Comparison Cards */}
          <div className="md:hidden space-y-3">
            {COMPARISON_ROWS.map((row) => (
              <div
                key={row.feature}
                className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] p-4 space-y-2.5 shadow-2xs"
              >
                <div className="text-sm font-semibold text-[#0D1B2A] dark:text-stone-100">
                  {row.feature}
                </div>
                <div className="grid grid-cols-1 gap-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-stone-50 dark:bg-stone-900/60 text-stone-500 dark:text-stone-400">
                    <span className="font-medium shrink-0">Legacy:</span>
                    <span className="text-right">{row.legacy}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/35 border border-emerald-200/60 dark:border-emerald-900/50 text-emerald-800 dark:text-emerald-300 font-semibold">
                    <span className="inline-flex items-center gap-1 shrink-0">
                      <Check className="w-3.5 h-3.5" />
                      RestoCraft:
                    </span>
                    <span className="text-right">{row.restocraft}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop 3-Column Comparison Table */}
          <div className="hidden md:block rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] overflow-hidden shadow-xs">
            <div className="grid grid-cols-12 border-b border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/50 text-xs font-semibold uppercase tracking-wider">
              <div className="col-span-5 px-5 py-3.5 text-stone-500 dark:text-stone-400">Capability</div>
              <div className="col-span-3 px-4 py-3.5 text-stone-500 dark:text-stone-400">Legacy / Separate Apps</div>
              <div className="col-span-4 px-5 py-3.5 text-amber-800 dark:text-amber-400 bg-amber-50/60 dark:bg-amber-950/30">
                RestoCraft
              </div>
            </div>
            <div className="divide-y divide-stone-100 dark:divide-stone-800/80 text-sm">
              {COMPARISON_ROWS.map((row) => (
                <div key={row.feature} className="grid grid-cols-12 items-center">
                  <div className="col-span-5 px-5 py-4 font-medium text-[#0D1B2A] dark:text-stone-100">
                    {row.feature}
                  </div>
                  <div className="col-span-3 px-4 py-4 text-stone-500 dark:text-stone-400">
                    {row.legacy}
                  </div>
                  <div className="col-span-4 px-5 py-4 font-semibold text-emerald-800 dark:text-emerald-400 bg-amber-50/35 dark:bg-amber-950/15 flex items-center gap-2">
                    <Check className="w-4 h-4 shrink-0" />
                    <span>{row.restocraft}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 10. Customer Testimonials */}
      <section className="bg-white dark:bg-[#141A20] border-b border-stone-200 dark:border-stone-800 py-16 sm:py-20 lg:py-24">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="max-w-2xl space-y-3">
              <div className="text-xs font-semibold uppercase tracking-[0.14em] text-amber-800 dark:text-amber-400">
                Trusted by Operators
              </div>
              <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#0D1B2A] dark:text-stone-100">
                Loved by owners, kitchen leads, and floor teams.
              </h2>
            </div>
            <Link
              to="/customers"
              className="text-xs sm:text-sm font-semibold text-amber-800 dark:text-amber-400 hover:underline underline-offset-4 whitespace-nowrap shrink-0"
            >
              View all customer stories →
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {TESTIMONIALS.map((t) => (
              <figure
                key={t.author}
                className="rounded-2xl border border-stone-200/90 dark:border-stone-800 bg-[#FBF9F5] dark:bg-[#181F26] p-7 flex flex-col justify-between gap-6 shadow-[0_1px_3px_rgba(0,0,0,0.02)]"
              >
                <div className="space-y-4">
                  <div className="inline-flex items-center px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/70 dark:border-emerald-900/60 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                    {t.metric}
                  </div>
                  <blockquote className="text-sm sm:text-[15px] text-stone-700 dark:text-stone-200 leading-relaxed">
                    &ldquo;{t.quote}&rdquo;
                  </blockquote>
                </div>
                <figcaption className="pt-4 border-t border-stone-200/70 dark:border-stone-800">
                  <div className="text-sm font-bold text-[#0D1B2A] dark:text-stone-100">{t.author}</div>
                  <div className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">{t.role}</div>
                  <div className="text-[11px] text-amber-800 dark:text-amber-400 font-medium mt-1">
                    {t.city}
                  </div>
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      </section>

      {/* 11. Transparent INR SaaS Pricing (Live PostgreSQL Data with Fallback) */}
      <section
        id="pricing"
        className="scroll-mt-20 bg-[#F8F7F4] dark:bg-[#0F1419] border-b border-stone-200 dark:border-stone-800 py-16 sm:py-20 lg:py-24"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <div className="text-xs font-semibold uppercase tracking-[0.14em] text-amber-800 dark:text-amber-400">
                SaaS Subscription Plans
              </div>
              <h2 className="mt-2 font-display text-2xl sm:text-4xl font-bold tracking-tight text-[#0D1B2A] dark:text-stone-100">
                Straightforward INR pricing as your outlets grow.
              </h2>
            </div>

            <div className="inline-flex items-center p-1 rounded-xl bg-stone-200/80 dark:bg-stone-800 self-start">
              <button
                type="button"
                onClick={() => setBillingCycle('monthly')}
                className={`min-h-[38px] px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  billingCycle === 'monthly'
                    ? 'bg-white dark:bg-[#181F26] text-stone-900 dark:text-stone-100 shadow-xs'
                    : 'text-stone-600 dark:text-stone-400'
                }`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setBillingCycle('yearly')}
                className={`min-h-[38px] px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  billingCycle === 'yearly'
                    ? 'bg-white dark:bg-[#181F26] text-stone-900 dark:text-stone-100 shadow-xs'
                    : 'text-stone-600 dark:text-stone-400'
                }`}
              >
                Yearly (Save 17%)
              </button>
            </div>
          </div>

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
                  className={`rounded-2xl border p-6 sm:p-7 flex flex-col justify-between bg-white dark:bg-[#181F26] shadow-[0_1px_3px_rgba(0,0,0,0.03)] ${
                    isHighlighted
                      ? 'border-amber-700 dark:border-amber-500 ring-1 ring-amber-700/20'
                      : 'border-stone-200 dark:border-stone-800'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-lg font-bold text-[#0D1B2A] dark:text-stone-100">
                        {p.name}
                      </h3>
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
                        : 'bg-white dark:bg-stone-900 border border-stone-300 dark:border-stone-700 text-stone-900 dark:text-stone-100 hover:bg-stone-100 dark:hover:bg-stone-800'
                    }`}
                  >
                    <span>Start with {p.name}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              );
            })}
          </div>

          <div className="pt-2 flex flex-wrap items-center justify-between gap-4 text-xs text-stone-500 dark:text-stone-400">
            <Link
              to="/pricing"
              className="font-semibold text-amber-800 dark:text-amber-400 hover:underline underline-offset-4"
            >
              View full plan comparison matrix &amp; ROI breakdown →
            </Link>
            <div className="flex flex-wrap items-center gap-4">
              <Link to="/faq" className="hover:text-stone-900 dark:hover:text-stone-200">
                Read FAQ
              </Link>
              <span aria-hidden="true">·</span>
              <Link to="/contact" className="hover:text-stone-900 dark:hover:text-stone-200">
                Talk to Sales
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* 12. Quick Answers FAQ & Conversion CTA Banner */}
      <section className="bg-white dark:bg-[#141A20] py-16 sm:py-20 lg:py-24">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-14">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
            <div className="lg:col-span-5 space-y-4">
              <div className="text-xs font-semibold uppercase tracking-[0.14em] text-amber-800 dark:text-amber-400">
                Common Questions
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0D1B2A] dark:text-stone-100">
                Clear answers before you launch your outlets.
              </h2>
              <p className="text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
                Explore onboarding timelines, offline fallback protection, thermal printer setup, and staff permission isolation.
              </p>
              <div className="pt-1">
                <Link
                  to="/faq"
                  className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-amber-800 dark:text-amber-400 hover:underline underline-offset-4"
                >
                  <span>Browse all {PLATFORM_FAQ_ITEMS.length} Help Center questions</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>

            <div className="lg:col-span-7 bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-2xl divide-y divide-stone-100 dark:divide-stone-800 overflow-hidden shadow-xs">
              {homeFaqs.map((item, idx) => {
                const isOpen = openFaqIndex === idx;
                return (
                  <div key={item.question}>
                    <button
                      type="button"
                      onClick={() => setOpenFaqIndex(isOpen ? -1 : idx)}
                      aria-expanded={isOpen}
                      data-testid={`home-faq-toggle-${idx}`}
                      className="w-full min-h-[54px] px-5 sm:px-6 py-4 text-left flex items-center justify-between gap-4 hover:bg-stone-50/70 dark:hover:bg-stone-800/40 transition-colors"
                    >
                      <span className="text-sm font-semibold text-[#0D1B2A] dark:text-stone-100 leading-snug">
                        {item.question}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 text-stone-400 shrink-0 transition-transform duration-200 ${
                          isOpen ? 'rotate-180 text-amber-700 dark:text-amber-400' : ''
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <div className="px-5 sm:px-6 pb-5 pt-0.5 text-xs sm:text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
                        {item.answer}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Closing Conversion Banner */}
          <div className="rounded-2xl bg-[#0D1B2A] dark:bg-[#161E27] border border-stone-800 px-6 py-8 sm:px-10 sm:py-12 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-2.5 max-w-2xl">
              <div className="text-xs font-semibold uppercase tracking-[0.14em] text-amber-400">
                Ready for Dinner Rush
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
                Bring QR menus, GST POS, KDS, and branch P&amp;L under one roof today.
              </h2>
              <p className="text-sm text-stone-300 leading-relaxed">
                Go live in under 30 minutes with printable table standees, custom restaurant URLs, and role-isolated logins for your whole floor and kitchen team.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-3 shrink-0">
              <Link
                to="/register"
                className="inline-flex items-center justify-center gap-2 min-h-[46px] px-5 py-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold transition-colors whitespace-nowrap"
              >
                <span>Register Your Restaurant</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/contact"
                className="inline-flex items-center justify-center gap-2 min-h-[46px] px-5 py-3 rounded-xl border border-stone-600 bg-white/5 hover:bg-white/10 text-stone-100 text-sm font-semibold transition-colors whitespace-nowrap"
              >
                <span>Book a Live Walkthrough</span>
              </Link>
            </div>
          </div>
        </div>
      </section>
    </PublicSiteLayout>
  );
}
