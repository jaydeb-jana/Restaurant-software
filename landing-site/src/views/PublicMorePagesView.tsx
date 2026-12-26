import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  Check,
  Clock,
  Coffee,
  Cpu,
  CreditCard,
  Database,
  Flame,
  Globe,
  KeyRound,
  Lock,
  MessageSquare,
  Printer,
  QrCode,
  ShieldCheck,
  Store,
  Users,
  Volume2,
  type LucideIcon,
} from 'lucide-react';
import { PublicSiteLayout } from '../components/public/PublicSiteLayout';
import { PublicPageHero } from '../components/public/PublicPageHero';
import { BrandedImage, RESTOCRAFT_IMAGES } from '../components/public/BrandedImage';
import {
  PageClosingShowcase,
  SHOWCASE_GALLERIES,
} from '../components/public/PageClosingShowcase';
import { LegalDocumentShell } from './PublicPagesView';

interface SolutionBlueprint {
  id: string;
  tabLabel: string;
  format: string;
  tagline: string;
  icon: LucideIcon;
  image: string;
  imageAlt: string;
  imageCaption: string;
  summary: string;
  highlights: string[];
  playbookSteps: string[];
  recommendedPlan: string;
}

const SOLUTIONS: SolutionBlueprint[] = [
  {
    id: 'fine-dining',
    tabLabel: 'Fine Dining',
    format: 'Fine Dining & Multi-Zone Lounges',
    tagline: 'Course pacing, reservations & table hygiene',
    icon: Store,
    image: RESTOCRAFT_IMAGES.diningLounge,
    imageAlt: 'Upscale contemporary restaurant dining room with RestoCraft tabletop QR discs',
    imageCaption: 'Main Hall, Terrace & Private Dining Zones',
    summary:
      'Manage Main Hall, Terrace, and Private Dining zones with visual table maps, post-bill housekeeping checklists, split settlement across wallet/UPI/card, and discreet table-side QR menus.',
    highlights: [
      'Two-step Waiter Pick Up -> Mark Delivered tracking',
      '1-tap guest Clean Table alert routed to floor waiters',
      'Double-booking reservation conflict protection',
    ],
    playbookSteps: [
      'Assign zones and table capacities (2–16 seats) on interactive floor maps.',
      'Route kitchen tickets to pass displays while waiters monitor tray readiness.',
      'Trigger automatic sanitization tasks on bill settlement or guest tap.',
    ],
    recommendedPlan: 'Growth Dining',
  },
  {
    id: 'qsr-cafe',
    tabLabel: 'Cafes & QSR',
    format: 'QSR, Bakeries & Neighborhood Cafes',
    tagline: 'High-speed counter intake & Area QR standees',
    icon: Coffee,
    image: RESTOCRAFT_IMAGES.cafeBar,
    imageAlt:
      'Artisanal cafe bar counter with matte white RestoCraft QR standee and RestoCraft POS tablet',
    imageCaption: 'Cafe Counter POS & Self-Order QR Standees',
    summary:
      'Ring takeaway and quick-service bills rapidly with hold/resume tickets, portion & add-on modifiers, dynamic UPI QR codes, and kitchen pass chimes so morning queues stay clear.',
    highlights: [
      '80mm thermal customer receipt & KOT pass printing',
      'Cash register shift opening/closing reconciliation',
      'Store wallets, order history & coupon promo rules',
    ],
    playbookSteps: [
      'Place Area QR standees across outdoor patio and window counters.',
      'Configure espresso milk/size add-ons and morning pastry combo pricing.',
      'Reconcile opening float, UPI QR settlements, and cash drawer in 2 minutes.',
    ],
    recommendedPlan: 'Starter Cafe',
  },
  {
    id: 'cloud-kitchen',
    tabLabel: 'Cloud Kitchens',
    format: 'Cloud Kitchens & Multi-Brand Delivery',
    tagline: 'Kitchen pass velocity & recipe BOM control',
    icon: Flame,
    image: RESTOCRAFT_IMAGES.cloudKitchen,
    imageAlt:
      'Commercial cloud kitchen prep pass under dual mounted RestoCraft KDS display screens',
    imageCaption: 'Dual-Screen Cloud Kitchen KDS & Pass',
    summary:
      'Route incoming tickets straight to wide Kitchen Display screens with item-level plating checkoffs, automated ingredient deduction, low-stock supplier POs, and instant 86 dish toggles.',
    highlights: [
      'Real-time Socket.IO intake + voice announcements',
      'Recipe BOM food-cost % per dish & portion variant',
      'Branded 5-page website with custom subdomain',
    ],
    playbookSteps: [
      'Group multi-item delivery orders with synchronized prep timers per station.',
      'Deduct meat, rice, dairy, and packaging consumables on ticket start.',
      'Publish custom subdomain storefronts to take direct delivery without fees.',
    ],
    recommendedPlan: 'Growth Dining',
  },
  {
    id: 'enterprise-chain',
    tabLabel: 'Multi-Branch Chains',
    format: 'Multi-Branch Hospitality Groups',
    tagline: 'Central governance & branch P&L comparison',
    icon: Building2,
    image: RESTOCRAFT_IMAGES.analyticsLaptop,
    imageAlt:
      'Executive laptop displaying RestoCraft Analytics multi-branch revenue curves and branch comparisons',
    imageCaption: 'Multi-Branch P&L & Role Governance',
    summary:
      'Standardize menus and recipe costs centrally while empowering each branch manager with isolated shifts, local dining floor maps, and role-scoped staff invites.',
    highlights: [
      'Consolidated & per-branch net profit analytics',
      'Branch-scoped Chef, Waiter, Cashier & Manager roles',
      'Read-only AI business advisor over verified ledgers',
    ],
    playbookSteps: [
      'Clone central menu catalogs across new city outlets in minutes.',
      'Isolate branch cash drawers, floor maps, and chef/waiter accounts cleanly.',
      'Compare outlet net margins and top dishes side by side each evening.',
    ],
    recommendedPlan: 'Enterprise Chain',
  },
];

const SHIFT_TIMELINE = [
  {
    time: '09:00 AM',
    phase: 'Shift Open & Inventory Check',
    detail:
      'Cashier opens register float in POS while kitchen staff verify low-stock ingredient alerts and toggle 86 items.',
  },
  {
    time: '01:15 PM',
    phase: 'Peak Lunch QR & Counter Rush',
    detail:
      'Guests scan Table QR standees, Kitchen Display syncs tickets live, and Waiter Service announces ready trays at the pass.',
  },
  {
    time: '05:30 PM',
    phase: 'Mid-Shift Cleaning & Cost Review',
    detail:
      'Housekeeping completes post-bill table sanitization checklists while managers inspect food-cost margins and guest feedback.',
  },
  {
    time: '11:30 PM',
    phase: 'Cash & UPI Drawer Close',
    detail:
      'Branch manager reconciles cash drawer variance, GST tax totals, and UPI/card payouts before locking the shift ledger.',
  },
];

const ROLLOUT_CHECKLIST = [
  {
    step: '01',
    title: 'Import Menu & GST Slabs',
    detail: 'Upload dish categories, portion variants, add-on modifiers, and 5% GST rules.',
  },
  {
    step: '02',
    title: 'Print Table & Zone Standees',
    detail: 'Generate crisp Table QR or Area QR plaques directly from Tables & Reservations.',
  },
  {
    step: '03',
    title: 'Connect Printers & Roles',
    detail: 'Pair USB/LAN 80mm printers and send role-scoped login invites to chefs and waiters.',
  },
];

export function SolutionsPageView() {
  const [selectedSolutionId, setSelectedSolutionId] = useState<string>(SOLUTIONS[0].id);
  const activeSolution =
    SOLUTIONS.find((s) => s.id === selectedSolutionId) || SOLUTIONS[0];

  return (
    <PublicSiteLayout activePage="solutions">
      <PublicPageHero
        breadcrumbLabel="Hospitality Solutions"
        eyebrow="Solutions by Format"
        title="Engineered for every table format from espresso bars to multi-city chains."
        description="Configure RestoCraft around how your dining floor and kitchen actually run—whether guests order at the counter, scan a Table QR, or book tasting rooms online."
        aside={
          <BrandedImage
            src={RESTOCRAFT_IMAGES.diningLounge}
            alt="Upscale contemporary restaurant dining room with RestoCraft tabletop QR discs"
            caption="Fine Dining & Bistro Architecture"
            aspectClassName="aspect-[4/3]"
          />
        }
        actions={
          <>
            <Link
              to="/register"
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-3 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-sm font-semibold transition-colors whitespace-nowrap"
            >
              <span>Launch Your Workspace</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              to="/customers"
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-3 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#181F26] text-sm font-semibold hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors whitespace-nowrap"
            >
              <span>Read Customer Stories</span>
            </Link>
          </>
        }
        metricsStrip={[
          { value: '4 Formats', label: 'Fine dining, QSR, Cloud Kitchen & Chains' },
          { value: 'Table + Area', label: 'Dual QR standee modes per branch' },
          { value: '80mm', label: 'Instant thermal KOT & GST printouts' },
          { value: '14 Days', label: 'Guided onboarding guarantee' },
        ]}
      />

      {/* Interactive Format Playbook Explorer */}
      <section className="bg-white dark:bg-[#141A20] border-b border-stone-200 dark:border-stone-800 py-12 sm:py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="max-w-2xl">
              <div className="text-xs font-semibold uppercase tracking-[0.14em] text-amber-800 dark:text-amber-400">
                Interactive Format Playbook
              </div>
              <h2 className="mt-2 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0D1B2A] dark:text-stone-100">
                Choose your hospitality concept to preview the workflow.
              </h2>
            </div>
            <span className="text-xs text-stone-500 dark:text-stone-400">
              Switch tabs to inspect live station photography
            </span>
          </div>

          <div
            role="tablist"
            aria-label="Hospitality Concept Playbooks"
            className="grid grid-cols-2 lg:grid-cols-4 gap-2 p-1.5 rounded-2xl bg-stone-200/70 dark:bg-[#0F1419] border border-stone-200 dark:border-stone-800"
          >
            {SOLUTIONS.map((sol) => {
              const Icon = sol.icon;
              const isSelected = sol.id === activeSolution.id;
              return (
                <button
                  key={sol.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  data-testid={`solution-tab-${sol.id}`}
                  onClick={() => setSelectedSolutionId(sol.id)}
                  className={`min-h-[44px] px-3 py-2.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-2 transition-all whitespace-nowrap ${
                    isSelected
                      ? 'bg-white dark:bg-[#1F2730] text-[#0D1B2A] dark:text-stone-50 shadow-xs border border-stone-200/90 dark:border-stone-700'
                      : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
                  }`}
                >
                  <Icon
                    className={`w-3.5 h-3.5 shrink-0 ${
                      isSelected ? 'text-amber-700 dark:text-amber-400' : 'text-stone-500'
                    }`}
                  />
                  <span className="truncate">{sol.tabLabel}</span>
                </button>
              );
            })}
          </div>

          <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-[#F8F7F4] dark:bg-[#181F26] p-5 sm:p-8 lg:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-6 order-2 lg:order-1 space-y-5">
              <div className="space-y-2">
                <div className="text-xs font-semibold uppercase tracking-[0.12em] text-amber-800 dark:text-amber-400">
                  {activeSolution.tagline} · Recommended: {activeSolution.recommendedPlan}
                </div>
                <h3 className="font-display text-2xl sm:text-3xl font-bold text-[#0D1B2A] dark:text-stone-100">
                  {activeSolution.format}
                </h3>
                <p className="text-sm sm:text-base text-stone-600 dark:text-stone-400 leading-relaxed">
                  {activeSolution.summary}
                </p>
              </div>

              <div className="space-y-2.5 pt-2 border-t border-stone-200/80 dark:border-stone-800">
                <div className="text-xs font-semibold uppercase tracking-[0.1em] text-stone-500 dark:text-stone-400">
                  Daily Rollout Playbook
                </div>
                <ol className="space-y-2 text-xs sm:text-sm text-stone-700 dark:text-stone-300">
                  {activeSolution.playbookSteps.map((step, idx) => (
                    <li key={step} className="flex items-start gap-2.5">
                      <span className="font-mono-num text-xs font-bold text-amber-800 dark:text-amber-400 mt-0.5 shrink-0">
                        0{idx + 1}
                      </span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ol>
              </div>

              <div className="pt-1 flex flex-wrap items-center gap-3">
                <Link
                  to="/register"
                  className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
                >
                  <span>Start with {activeSolution.recommendedPlan}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
                <Link
                  to="/pricing"
                  className="text-xs sm:text-sm font-semibold text-stone-700 dark:text-stone-300 hover:underline underline-offset-4 whitespace-nowrap"
                >
                  Compare all INR tiers →
                </Link>
              </div>
            </div>

            <div className="lg:col-span-6 order-1 lg:order-2">
              <BrandedImage
                key={activeSolution.id}
                src={activeSolution.image}
                alt={activeSolution.imageAlt}
                caption={activeSolution.imageCaption}
                aspectClassName="aspect-[4/3]"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Full Format Grid + Shift Timeline + Rollout Roadmap */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 space-y-12">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {SOLUTIONS.map((sol) => {
            const Icon = sol.icon;
            return (
              <article
                key={sol.id}
                className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-2xl p-6 sm:p-7 flex flex-col justify-between space-y-5 shadow-xs"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-400 flex items-center justify-center shrink-0">
                      <Icon className="w-5 h-5" />
                    </div>
                    <span className="text-xs font-medium text-stone-500 dark:text-stone-400">
                      Recommended: <strong className="text-stone-800 dark:text-stone-200">{sol.recommendedPlan}</strong>
                    </span>
                  </div>

                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-[0.1em] text-amber-800 dark:text-amber-400">
                      {sol.tagline}
                    </div>
                    <h2 className="font-display text-xl font-bold text-[#0D1B2A] dark:text-stone-100 mt-1">
                      {sol.format}
                    </h2>
                  </div>

                  <p className="text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
                    {sol.summary}
                  </p>
                </div>

                <ul className="pt-4 border-t border-stone-100 dark:border-stone-800 space-y-2 text-xs text-stone-700 dark:text-stone-300">
                  {sol.highlights.map((item) => (
                    <li key={item} className="flex items-center gap-2">
                      <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </article>
            );
          })}
        </div>

        {/* Full-Day Service Rhythm */}
        <div className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="max-w-2xl space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-amber-800 dark:text-amber-400">
              <Clock className="w-4 h-4" />
              <span>Day-in-the-Life Automation</span>
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-[#0D1B2A] dark:text-stone-100">
              How RestoCraft carries a full restaurant shift from opening float to night close
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {SHIFT_TIMELINE.map((slot) => (
              <div
                key={slot.time}
                className="rounded-xl border border-stone-200 dark:border-stone-800 bg-[#F8F7F4] dark:bg-stone-900/50 p-4 space-y-2"
              >
                <div className="font-mono-num text-xs font-bold text-amber-800 dark:text-amber-400">
                  {slot.time}
                </div>
                <div className="text-sm font-bold text-[#0D1B2A] dark:text-stone-100">
                  {slot.phase}
                </div>
                <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                  {slot.detail}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* 30-Minute Launch Blueprint */}
        <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] p-6 sm:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="text-xs font-semibold uppercase tracking-[0.12em] text-amber-800 dark:text-amber-400">
                Same-Day Go-Live
              </div>
              <h2 className="mt-1 font-display text-xl sm:text-2xl font-bold text-[#0D1B2A] dark:text-stone-100">
                Go live across floor, kitchen, and counter in three practical steps.
              </h2>
            </div>
            <Link
              to="/contact"
              className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              <span>Book Onboarding Help</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {ROLLOUT_CHECKLIST.map((item) => (
              <div
                key={item.step}
                className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-[#F8F7F4] dark:bg-stone-900/50 p-5 space-y-2"
              >
                <div className="font-mono-num text-xs font-bold text-amber-800 dark:text-amber-400">
                  Step {item.step}
                </div>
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
      </section>

      {/* Format Fit Comparison Matrix */}
      <section className="bg-white dark:bg-[#141A20] border-t border-stone-200 dark:border-stone-800 py-14 sm:py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="max-w-2xl space-y-2">
            <div className="text-xs font-semibold uppercase tracking-[0.14em] text-amber-800 dark:text-amber-400">
              Format Matrix
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0D1B2A] dark:text-stone-100">
              See which modules activate for your restaurant type.
            </h2>
          </div>
          <div className="rounded-2xl border border-stone-200 dark:border-stone-800 overflow-x-auto bg-[#FBF9F5] dark:bg-[#181F26]">
            <table className="w-full text-left border-collapse text-xs sm:text-sm min-w-[600px]">
              <thead>
                <tr className="border-b border-stone-200 dark:border-stone-800 bg-stone-50/80 dark:bg-stone-900/50 text-[11px] uppercase tracking-wider text-stone-500">
                  <th className="py-3.5 px-5 font-semibold">Module</th>
                  <th className="py-3.5 px-4 font-semibold">Cafe &amp; QSR</th>
                  <th className="py-3.5 px-4 font-semibold">Fine Dining</th>
                  <th className="py-3.5 px-4 font-semibold">Cloud Kitchen</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                {[
                  ['GST POS & 80mm Prints', 'Included', 'Included', 'Included'],
                  ['Table QR Self-Ordering', 'Counter / Table', 'Full Course QR', 'Direct Web Storefront'],
                  ['Kitchen Display (KDS)', 'Barista + Pass', 'Multi-Station', 'Brand-Tagged Queue'],
                  ['Waiter Service & Cleaning', 'Optional', 'Automated 2-Step', 'Packaging Check'],
                  ['Recipe BOM & Inventory', 'Pastry Counts', 'Full Auto-Deduction', 'Bulk Batch Tracking'],
                ].map(([mod, qsr, fine, cloud]) => (
                  <tr key={mod}>
                    <td className="py-3.5 px-5 font-semibold text-[#0D1B2A] dark:text-stone-100">{mod}</td>
                    <td className="py-3.5 px-4 text-stone-600 dark:text-stone-300">{qsr}</td>
                    <td className="py-3.5 px-4 text-emerald-700 dark:text-emerald-400 font-medium">{fine}</td>
                    <td className="py-3.5 px-4 text-stone-600 dark:text-stone-300">{cloud}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <PageClosingShowcase
        eyebrow="Built for Every Format"
        title="One platform that adapts effortlessly to cafes, fine dining, and cloud kitchens."
        description="Configure service flows, tax rules, and staff permissions uniquely per outlet without juggling separate software vendors."
        gallery={[...SHOWCASE_GALLERIES.solutions]}
      />
    </PublicSiteLayout>
  );
}

type IntegrationCategory = 'All' | 'Payments' | 'Printers & Audio' | 'Guest Channels' | 'Web & Identity';

const INTEGRATIONS: Array<{
  name: string;
  category: Exclude<IntegrationCategory, 'All'>;
  status: string;
  spec: string;
  icon: LucideIcon;
  description: string;
}> = [
  {
    name: 'Dynamic UPI QR Settlement',
    category: 'Payments',
    status: 'Built-in',
    spec: '0% Fee · Instant Ref',
    icon: QrCode,
    description:
      'Generate scannable UPI QR payment codes directly inside POS settlement and split-bill screens with instant UPI reference logging.',
  },
  {
    name: 'Guest Wallets, Cash & Card Splits',
    category: 'Payments',
    status: 'Built-in',
    spec: 'Multi-Tender Split',
    icon: CreditCard,
    description:
      'Split any check across guest store-credit wallets, cash register drawers, card terminals, and UPI with zero per-order fees.',
  },
  {
    name: '80mm Thermal Receipt & KOT Printers',
    category: 'Printers & Audio',
    status: 'Plug & Play',
    spec: 'USB / LAN / Bluetooth',
    icon: Printer,
    description:
      'Formatted 80mm thermal print layouts for GST customer invoices and kitchen pass tickets straight from desktop browsers or tablets.',
  },
  {
    name: 'Soundbox & Voice Announcements',
    category: 'Printers & Audio',
    status: 'Built-in Audio',
    spec: 'TTS Spoken Alerts',
    icon: Volume2,
    description:
      'Automatic spoken order & waiter pickup alerts on Kitchen Display and Waiter Service devices so busy stations never miss a rush order.',
  },
  {
    name: 'WhatsApp Order & Support Desk',
    category: 'Guest Channels',
    status: 'Workspace Module',
    spec: 'OTPs & Digital Bills',
    icon: MessageSquare,
    description:
      'Manage WhatsApp order inquiries, table confirmations, and automated broadcast templates inside your RestoCraft workspace.',
  },
  {
    name: 'Printable Table & Area QR Standees',
    category: 'Guest Channels',
    status: 'Built-in Studio',
    spec: 'Print-Ready SVG/PNG',
    icon: QrCode,
    description:
      'Download high-resolution branded QR standees with table or dining-zone tokens and instant 1-tap Clean Table waiter alerts.',
  },
  {
    name: 'Google Sign-In (Staff & Guests)',
    category: 'Web & Identity',
    status: 'Firebase Auth',
    spec: '1-Tap Verified Login',
    icon: KeyRound,
    description:
      'One-tap Google authentication for workspace owners and repeat dining guests tracking order history and wallets.',
  },
  {
    name: 'Custom Subdomain & SEO Website',
    category: 'Web & Identity',
    status: 'Live Storefront',
    spec: 'SSR + XML Sitemap',
    icon: Globe,
    description:
      'Launch a hosted 5-page restaurant site with your own subdomain, dynamic OpenGraph tags, Schema.org metadata, and XML sitemap.',
  },
];

const HARDWARE_SPECS = [
  { device: '80mm Thermal Printers', examples: 'Epson TM-T82, TVS RP-3200, Xprinter, Star', connection: 'USB / LAN / Bluetooth' },
  { device: 'POS & KDS Displays', examples: 'Android 10+ tablets, iPads, Windows/Mac POS', connection: 'Modern Browser + Socket.IO' },
  { device: 'Floor Waiter Handhelds', examples: 'Android smartphones & compact 6–8" tablets', connection: 'Wi-Fi / 4G + Voice Alerts' },
  { device: 'Counter UPI & Audio', examples: 'Business UPI VPA + RestoCraft Soundbox alerts', connection: 'Instant QR + Audio Out' },
];

export function IntegrationsPageView() {
  const [activeCat, setActiveCat] = useState<IntegrationCategory>('All');
  const categories: IntegrationCategory[] = [
    'All',
    'Payments',
    'Printers & Audio',
    'Guest Channels',
    'Web & Identity',
  ];

  const countForCategory = (cat: IntegrationCategory) =>
    cat === 'All'
      ? INTEGRATIONS.length
      : INTEGRATIONS.filter((item) => item.category === cat).length;

  const visible =
    activeCat === 'All'
      ? INTEGRATIONS
      : INTEGRATIONS.filter((item) => item.category === activeCat);

  return (
    <PublicSiteLayout activePage="integrations">
      <PublicPageHero
        breadcrumbLabel="Integrations & Hardware"
        eyebrow="Hardware & Ecosystem"
        title="Works seamlessly with the printers, UPI QRs, and phones your team already owns."
        description="Zero proprietary hardware lock-in. Run RestoCraft across Android phones, iPads, counter desktops, and standard 80mm thermal printers."
        aside={
          <BrandedImage
            src={RESTOCRAFT_IMAGES.printerSoundbox}
            alt="RestoCraft Soundbox speaker, 80mm Epson thermal receipt printer, POS tablet, and RestoCraft Pay UPI QR plaque"
            caption="80mm Printer · Soundbox · RestoCraft Pay"
            aspectClassName="aspect-[16/10]"
          />
        }
        actions={
          <>
            <Link
              to="/contact"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-[46px] px-6 py-3 rounded-xl bg-amber-700 hover:bg-amber-800 active:scale-[0.98] text-white text-sm font-semibold shadow-[0_6px_18px_-4px_rgba(180,83,9,0.45)] transition-all whitespace-nowrap"
            >
              <span>Verify Your Hardware Setup</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              to="/pricing"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-[46px] px-6 py-3 rounded-xl border border-stone-300/90 dark:border-stone-700 bg-white dark:bg-[#181F26] text-[#0D1B2A] dark:text-stone-100 text-sm font-semibold hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors whitespace-nowrap"
            >
              <span>Compare Plans (INR)</span>
            </Link>
          </>
        }
        metricsStrip={[
          { value: '80mm', label: 'Driver-free browser thermal printouts' },
          { value: 'UPI QR', label: 'Dynamic bill amount & split settlements' },
          { value: 'TTS Voice', label: 'Kitchen & waiter spoken alerts built in' },
          { value: 'Zero Lock-In', label: 'Runs on existing Android, iPad & PC' },
        ]}
      />

      {/* Filterable Ecosystem Integrations Grid (Balanced 4x2 on desktop, 2x4 tablet, stacked mobile) */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 lg:py-20 space-y-12 sm:space-y-16">
        <div className="space-y-7 sm:space-y-8">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
            <div className="space-y-2 max-w-2xl">
              <div className="text-xs font-semibold uppercase tracking-[0.14em] text-amber-800 dark:text-amber-400">
                Built-In Ecosystem
              </div>
              <h2 className="font-display text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-[#0D1B2A] dark:text-stone-100 leading-[1.12]">
                Everything connects out of the box — no paid add-on plugins.
              </h2>
            </div>

            {/* Smooth Single-Row Pill Filter on Mobile (no ugly 2-line wrap) */}
            <div
              role="tablist"
              aria-label="Filter integrations"
              className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5 -mx-4 px-4 sm:mx-0 sm:px-0 lg:flex-wrap lg:justify-end"
            >
              {categories.map((cat) => {
                const isActive = activeCat === cat;
                const count = countForCategory(cat);
                return (
                  <button
                    key={cat}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setActiveCat(cat)}
                    className={`min-h-[38px] px-3.5 py-2 rounded-full text-xs font-semibold transition-all whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 border ${
                      isActive
                        ? 'bg-[#0D1B2A] dark:bg-amber-700 border-[#0D1B2A] dark:border-amber-700 text-white shadow-xs'
                        : 'bg-white dark:bg-[#161C23] border-stone-200/90 dark:border-stone-800 text-stone-600 dark:text-stone-300 hover:border-stone-300 dark:hover:border-stone-700'
                    }`}
                  >
                    <span>{cat}</span>
                    <span
                      className={`font-mono-num text-[10px] px-1.5 py-0.5 rounded-full leading-none ${
                        isActive
                          ? 'bg-white/20 text-white'
                          : 'bg-stone-100 dark:bg-stone-800 text-stone-500 dark:text-stone-400'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
            {visible.map((item) => {
              const Icon = item.icon;
              return (
                <article
                  key={item.name}
                  className="group h-full bg-white dark:bg-[#161C23] border border-stone-200/90 dark:border-stone-800 hover:border-amber-700/40 dark:hover:border-amber-700/50 rounded-2xl p-5 flex flex-col justify-between gap-5 shadow-[0_1px_4px_rgba(13,27,42,0.03)] hover:shadow-[0_14px_30px_-14px_rgba(13,27,42,0.14)] hover:-translate-y-0.5 transition-all duration-200"
                >
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="w-11 h-11 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200/70 dark:border-amber-800/60 text-amber-800 dark:text-amber-400 flex items-center justify-center shrink-0 group-hover:bg-amber-700 group-hover:text-white group-hover:border-amber-700 transition-colors">
                        <Icon className="w-5 h-5" />
                      </div>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-900/60 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 whitespace-nowrap shrink-0">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" aria-hidden="true" />
                        <span>{item.status}</span>
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      <div className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-stone-400 dark:text-stone-500">
                        {item.category}
                      </div>
                      <h3 className="font-display text-base font-bold text-[#0D1B2A] dark:text-stone-100 leading-snug">
                        {item.name}
                      </h3>
                      <p className="text-xs sm:text-[13px] text-stone-600 dark:text-stone-400 leading-[1.65]">
                        {item.description}
                      </p>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-stone-100 dark:border-stone-800/90 flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-mono-num font-semibold text-amber-800 dark:text-amber-400 truncate">
                      {item.spec}
                    </span>
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  </div>
                </article>
              );
            })}
          </div>
        </div>

        {/* Storefront Website & Subdomain Showcase Card */}
        <div className="rounded-3xl border border-stone-200/90 dark:border-stone-800 bg-gradient-to-br from-white via-[#FBF9F5] to-amber-50/35 dark:from-[#161C23] dark:via-[#141A21] dark:to-[#1C1A16] p-5 sm:p-8 lg:p-10 grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-10 items-center shadow-[0_6px_26px_-14px_rgba(13,27,42,0.1)]">
          <div className="lg:col-span-6">
            <BrandedImage
              src={RESTOCRAFT_IMAGES.websiteSubdomain}
              alt="Laptop and smartphone showing custom RestoCraft restaurant website storefront and reservations"
              caption="SEO Storefront & Custom Subdomain"
              aspectClassName="aspect-[16/10]"
            />
          </div>
          <div className="lg:col-span-6 space-y-5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-100/80 dark:bg-amber-950/60 border border-amber-200/70 dark:border-amber-800/60 text-[11px] font-semibold uppercase tracking-[0.1em] text-amber-900 dark:text-amber-300">
              <Globe className="w-3.5 h-3.5" />
              <span>Branded Web Channel</span>
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0D1B2A] dark:text-stone-100 leading-[1.14]">
              Every outlet launches with a search-indexed digital storefront.
            </h2>
            <p className="text-sm text-stone-600 dark:text-stone-400 leading-[1.7]">
              Publish live menu pricing and dish photography straight from your POS catalog on your own subdomain — complete with automatic Schema.org metadata and direct ordering.
            </p>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs font-medium text-stone-700 dark:text-stone-300">
              {[
                'Custom restaurant subdomain',
                'Live POS catalog & price sync',
                'Schema.org JSON-LD & sitemap',
                '0% commission direct orders',
              ].map((perk) => (
                <li key={perk} className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>{perk}</span>
                </li>
              ))}
            </ul>
            <div className="pt-1 flex flex-col sm:flex-row sm:items-center gap-3">
              <Link
                to="/contact"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
              >
                <span>Request Storefront Demo</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/features"
                className="w-full sm:w-auto inline-flex items-center justify-center min-h-[44px] px-4 py-2.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs sm:text-sm font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors whitespace-nowrap"
              >
                Explore All Modules →
              </Link>
            </div>
          </div>
        </div>

        {/* Verified Floor & Counter Hardware Matrix (Cards on Mobile, Crisp Table on Desktop) */}
        <div className="bg-white dark:bg-[#161C23] border border-stone-200/90 dark:border-stone-800 rounded-3xl overflow-hidden shadow-[0_2px_12px_-4px_rgba(13,27,42,0.05)]">
          <div className="px-5 sm:px-7 py-5 border-b border-stone-200/80 dark:border-stone-800 flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg sm:text-xl font-bold text-[#0D1B2A] dark:text-stone-100">
                Verified Floor &amp; Counter Hardware Matrix
              </h2>
              <p className="text-xs sm:text-sm text-stone-500 dark:text-stone-400 mt-0.5">
                Plug-and-play compatibility across everyday commercial devices.
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200/70 dark:border-amber-800/60 text-amber-800 dark:text-amber-400 flex items-center justify-center shrink-0">
              <Cpu className="w-5 h-5" />
            </div>
          </div>

          {/* Mobile Stacked Hardware Cards */}
          <div className="md:hidden divide-y divide-stone-100 dark:divide-stone-800">
            {HARDWARE_SPECS.map((row) => (
              <div key={row.device} className="p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-bold text-[#0D1B2A] dark:text-stone-100">
                    {row.device}
                  </h3>
                  <span className="font-mono-num text-[10px] font-semibold text-amber-800 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/60 border border-amber-200/70 dark:border-amber-800/60 px-2 py-0.5 rounded-full whitespace-nowrap shrink-0">
                    {row.connection}
                  </span>
                </div>
                <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                  {row.examples}
                </p>
              </div>
            ))}
          </div>

          {/* Desktop 3-Column Specification Table */}
          <div className="hidden md:block">
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="border-b border-stone-200/80 dark:border-stone-800 bg-stone-50/80 dark:bg-stone-900/40 text-xs uppercase tracking-[0.06em] text-stone-500 dark:text-stone-400">
                  <th className="py-3.5 px-7 font-semibold">Hardware Category</th>
                  <th className="py-3.5 px-5 font-semibold">Tested Models &amp; Devices</th>
                  <th className="py-3.5 px-7 font-semibold text-right">Connection</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                {HARDWARE_SPECS.map((row) => (
                  <tr
                    key={row.device}
                    className="hover:bg-stone-50/60 dark:hover:bg-stone-800/30 transition-colors"
                  >
                    <td className="py-4 px-7 font-semibold text-[#0D1B2A] dark:text-stone-100 whitespace-nowrap">
                      {row.device}
                    </td>
                    <td className="py-4 px-5 text-stone-600 dark:text-stone-300">
                      {row.examples}
                    </td>
                    <td className="py-4 px-7 text-right">
                      <span className="inline-flex font-mono-num text-xs font-semibold text-amber-800 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/50 border border-amber-200/70 dark:border-amber-800/60 px-2.5 py-1 rounded-full whitespace-nowrap">
                        {row.connection}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Hardware & Integration Setup Timeline */}
      <section className="bg-white dark:bg-[#141A20] border-t border-stone-200/80 dark:border-stone-800 py-14 sm:py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="max-w-2xl space-y-2">
              <div className="text-xs font-semibold uppercase tracking-[0.14em] text-amber-800 dark:text-amber-400">
                Quick Setup Flow
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0D1B2A] dark:text-stone-100">
                Connect your entire counter hardware in four quick steps.
              </h2>
            </div>
            <span className="inline-flex items-center gap-1.5 self-start sm:self-auto px-3 py-1.5 rounded-full bg-stone-100 dark:bg-stone-800 text-xs font-semibold text-stone-700 dark:text-stone-300 whitespace-nowrap">
              Avg setup: ~15 minutes
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {[
              {
                step: '01',
                title: 'Pair 80mm Printer',
                detail: 'Use Chrome/Edge print directly with USB, LAN, or Bluetooth thermal printers — no paid drivers.',
              },
              {
                step: '02',
                title: 'Add Restaurant UPI ID',
                detail: 'Enter your merchant VPA once to generate dynamic, exact-amount QR codes on every bill.',
              },
              {
                step: '03',
                title: 'Enable Soundbox Voice',
                detail: 'Turn on live spoken alerts for incoming Live Orders, KDS tickets, and Waiter pickups.',
              },
              {
                step: '04',
                title: 'Link WhatsApp Alerts',
                detail: 'Connect your self-hosted WhatsApp gateway to send instant OTPs and digital receipts.',
              },
            ].map((item) => (
              <div
                key={item.step}
                className="relative rounded-2xl border border-stone-200/90 dark:border-stone-800 bg-[#FAF9F6] dark:bg-[#181F26] p-5 sm:p-6 space-y-3 hover:border-amber-700/35 transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="w-9 h-9 rounded-xl bg-[#0D1B2A] dark:bg-amber-700 text-white font-mono-num text-xs font-bold flex items-center justify-center shrink-0">
                    {item.step}
                  </span>
                  <span className="text-[10px] font-semibold uppercase tracking-[0.1em] text-stone-400">
                    Step {item.step}
                  </span>
                </div>
                <h3 className="font-display text-[15px] font-bold text-[#0D1B2A] dark:text-stone-100">
                  {item.title}
                </h3>
                <p className="text-xs sm:text-[13px] text-stone-600 dark:text-stone-400 leading-relaxed">
                  {item.detail}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <PageClosingShowcase
        eyebrow="Plug-and-Play Hardware & Channels"
        title="Connect printers, soundbox alerts, UPI payments, and storefronts in minutes."
        description="No proprietary hardware lock-in — run RestoCraft on the tablets, Android phones, and thermal printers you already own."
        gallery={[...SHOWCASE_GALLERIES.integrations]}
      />
    </PublicSiteLayout>
  );
}

const RBAC_ROLES = [
  {
    role: 'Owner (Immutable)',
    scope: 'All branches',
    access: 'Full workspace control, Subscription & Billing, Team Roles, Branch P&L, AI Advisor',
  },
  {
    role: 'Manager',
    scope: 'Assigned branch',
    access: 'POS, Orders, KDS, Waiter Service, Menu & Inventory, CRM & Cash Register Audits',
  },
  {
    role: 'Cashier',
    scope: 'Assigned branch',
    access: 'POS Counter Billing, Order Settlement, GST Invoices, Shift Opening & Closing',
  },
  {
    role: 'Chef',
    scope: 'Kitchen pass',
    access: 'Live Kitchen Display (KDS), Item Checkoffs, 86 Dish Availability Toggles',
  },
  {
    role: 'Waiter',
    scope: 'Dining floor',
    access: 'Waiter Service (Pick Up -> Delivered), Cleaning Alerts, Floor Tables, Order Intake',
  },
  {
    role: 'Staff',
    scope: 'Front desk',
    access: 'Waiter Service, Dining Floor & Housekeeping Table Sanitization Checklists',
  },
];

const SECURITY_CONTROLS = [
  {
    step: '01',
    title: 'Signed HttpOnly & Firebase Tokens',
    detail: 'Staff logins issue tamper-evident HttpOnly cookies and verify Firebase ID tokens server-side.',
  },
  {
    step: '02',
    title: 'Mandatory Tenant Scoping',
    detail: 'Every PostgreSQL read/write explicitly resolves tenantId from the verified session—never client headers alone.',
  },
  {
    step: '03',
    title: 'Immutable Owner Governance',
    detail: 'Managers can invite station roles but cannot delete, edit, or override the primary workspace Owner.',
  },
  {
    step: '04',
    title: 'Payment & Guest Privacy Guard',
    detail: 'Zero card numbers or UPI PINs stored; QR diners can self-delete their guest profile anytime.',
  },
];

export function SecurityPageView() {
  return (
    <PublicSiteLayout activePage="security">
      <PublicPageHero
        breadcrumbLabel="Security & Isolation"
        eyebrow="RestoCraft Trust Center"
        title="Strict multi-tenant isolation built into every database query and API route."
        description="Your menus, supplier pricing, GST ledgers, and dining guest records are strictly isolated per restaurant workspace with server-enforced role permissions."
        aside={
          <BrandedImage
            src={RESTOCRAFT_IMAGES.securityDesk}
            alt="Hospitality operations director inspecting RestoCraft Access Control Dashboard with verified Owner, Manager, Chef and Waiter roles"
            caption="Role-Scoped Multi-Tenant Governance"
            aspectClassName="aspect-[4/3]"
          />
        }
        actions={
          <>
            <Link
              to="/privacy"
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-3 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-sm font-semibold transition-colors whitespace-nowrap"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>Read Privacy Policy</span>
            </Link>
            <Link
              to="/terms"
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-3 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#181F26] text-sm font-semibold hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors whitespace-nowrap"
            >
              <span>Review SaaS Terms</span>
            </Link>
          </>
        }
        metricsStrip={[
          { value: 'PostgreSQL', label: 'Tenant-scoped queries on every route' },
          { value: '6 Roles', label: 'Server & client route isolation' },
          { value: 'HttpOnly', label: 'Signed session cookies + scrypt hashes' },
          { value: 'DPDP Ready', label: 'Self-serve guest profile deletion' },
        ]}
      />

      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 space-y-12">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-2xl p-6 space-y-2.5 shadow-xs">
            <Database className="w-5 h-5 text-amber-700 dark:text-amber-400" />
            <h2 className="font-display text-lg font-bold text-[#0D1B2A] dark:text-stone-100">
              PostgreSQL Tenant Scoping
            </h2>
            <p className="text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
              Every query and mutation verifies the authenticated workspace tenant boundary server-side so no restaurant can ever inspect or modify another brand&apos;s orders, staff, or customers.
            </p>
          </div>

          <div className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-2xl p-6 space-y-2.5 shadow-xs">
            <Lock className="w-5 h-5 text-amber-700 dark:text-amber-400" />
            <h2 className="font-display text-lg font-bold text-[#0D1B2A] dark:text-stone-100">
              Signed HttpOnly Sessions
            </h2>
            <p className="text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
              Staff sign-ins issue cryptographically signed HttpOnly session cookies alongside verified Firebase ID tokens, protecting accounts from client-side script exfiltration.
            </p>
          </div>

          <div className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-2xl p-6 space-y-2.5 shadow-xs">
            <Users className="w-5 h-5 text-amber-700 dark:text-amber-400" />
            <h2 className="font-display text-lg font-bold text-[#0D1B2A] dark:text-stone-100">
              Guest Rights &amp; DPDP Ready
            </h2>
            <p className="text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
              Zero card numbers or UPI PINs are ever stored. Dining guests signed in on QR menus can review their history and permanently delete their guest account anytime.
            </p>
          </div>
        </div>

        {/* Defense-in-Depth Control Flow */}
        <div className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="max-w-2xl">
            <div className="text-xs font-semibold uppercase tracking-[0.12em] text-amber-800 dark:text-amber-400">
              Defense-in-Depth Request Pipeline
            </div>
            <h2 className="mt-1 font-display text-xl sm:text-2xl font-bold text-[#0D1B2A] dark:text-stone-100">
              Every action passes four independent safeguards before reaching the kitchen or ledger.
            </h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {SECURITY_CONTROLS.map((ctrl) => (
              <div
                key={ctrl.step}
                className="rounded-xl border border-stone-200 dark:border-stone-800 bg-[#F8F7F4] dark:bg-stone-900/50 p-4 space-y-2"
              >
                <div className="font-mono-num text-xs font-bold text-amber-800 dark:text-amber-400">
                  Gate {ctrl.step}
                </div>
                <div className="text-sm font-bold text-[#0D1B2A] dark:text-stone-100">
                  {ctrl.title}
                </div>
                <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                  {ctrl.detail}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Role-Based Access Control Matrix */}
        <div className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-2xl overflow-hidden shadow-xs">
          <div className="px-6 py-4 border-b border-stone-200 dark:border-stone-800">
            <h2 className="font-display text-lg font-bold text-[#0D1B2A] dark:text-stone-100">
              6-Role Server-Enforced Access Matrix
            </h2>
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
              Station employees see only the screens and APIs required for their shift.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-xs sm:text-sm border-collapse">
              <thead>
                <tr className="border-b border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/40 text-stone-500 dark:text-stone-400">
                  <th className="py-3 px-4 sm:px-6 font-semibold">Workspace Role</th>
                  <th className="py-3 px-4 font-semibold">Data Scope</th>
                  <th className="py-3 px-4 sm:px-6 font-semibold">Permitted Stations &amp; Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                {RBAC_ROLES.map((row) => (
                  <tr key={row.role}>
                    <td className="py-3.5 px-6 font-semibold text-stone-900 dark:text-stone-100 whitespace-nowrap">
                      {row.role}
                    </td>
                    <td className="py-3.5 px-4 text-amber-800 dark:text-amber-400 font-medium whitespace-nowrap">
                      {row.scope}
                    </td>
                    <td className="py-3.5 px-6 text-stone-600 dark:text-stone-300">
                      {row.access}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Legal & Compliance Hub Links */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Link
            to="/privacy"
            className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] p-5 hover:border-amber-700/60 transition-colors space-y-1.5"
          >
            <div className="text-sm font-bold text-[#0D1B2A] dark:text-stone-100">Privacy Policy →</div>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              How workspace and guest QR data are isolated and protected.
            </p>
          </Link>
          <Link
            to="/terms"
            className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] p-5 hover:border-amber-700/60 transition-colors space-y-1.5"
          >
            <div className="text-sm font-bold text-[#0D1B2A] dark:text-stone-100">Terms &amp; Conditions →</div>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Master SaaS agreement, data ownership &amp; uptime commitments.
            </p>
          </Link>
          <Link
            to="/cookie-policy"
            className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] p-5 hover:border-amber-700/60 transition-colors space-y-1.5"
          >
            <div className="text-sm font-bold text-[#0D1B2A] dark:text-stone-100">Cookie &amp; Session Policy →</div>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Essential HttpOnly auth cookies and zero behavioral ad trackers.
            </p>
          </Link>
        </div>
      </section>

      {/* Security Architecture & Standards */}
      <section className="bg-white dark:bg-[#141A20] border-t border-stone-200 dark:border-stone-800 py-14 sm:py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="max-w-2xl space-y-2">
            <div className="text-xs font-semibold uppercase tracking-[0.14em] text-amber-800 dark:text-amber-400">
              Defense in Depth
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0D1B2A] dark:text-stone-100">
              Engineered from day one for strict multi-tenant protection.
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
            {[
              { code: 'DB-ISOLATION', title: 'Scoped Tenant Queries', detail: 'Every SQL query is strictly bound to the verified tenant ID resolved from server-side sessions.' },
              { code: 'HMAC-SHA256', title: 'HttpOnly Session Cookies', detail: 'Signed, tamper-proof session tokens stored safely in HttpOnly cookies — never exposed to localStorage.' },
              { code: 'RISK-GUARD', title: 'Anti-Fraud Order Filter', detail: 'Automated device, IP, and repeat-pattern screening holds suspicious QR orders before reaching KDS.' },
              { code: 'ZERO-TRACK', title: 'No Behavioral Ad Trackers', detail: 'Clean privacy posture with essential auth cookies only and zero third-party ad network scripts.' },
            ].map((item) => (
              <div
                key={item.code}
                className="rounded-xl border border-stone-200/90 dark:border-stone-800 bg-[#FBF9F5] dark:bg-[#181F26] p-5 space-y-2.5"
              >
                <span className="font-mono-num text-[10.5px] font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/60 dark:border-emerald-800/60 px-2 py-0.5 rounded-md">
                  {item.code}
                </span>
                <h3 className="text-sm font-bold text-[#0D1B2A] dark:text-stone-100">{item.title}</h3>
                <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">{item.detail}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <PageClosingShowcase
        eyebrow="Enterprise-Grade Protection"
        title="Strict tenant isolation, role-locked access, and transparent audit logs."
        description="Built so restaurant owners stay in complete control of financial records, staff actions, and guest data."
        gallery={[...SHOWCASE_GALLERIES.security]}
      />
    </PublicSiteLayout>
  );
}

const CASE_STUDIES = [
  {
    brand: 'Saffron & Ember',
    city: 'Indiranagar, Bengaluru',
    format: 'Fine Dining',
    image: RESTOCRAFT_IMAGES.waiterService,
    quote:
      '“Waiters never stand guessing at the kitchen pass anymore—ready alerts chime on mobile and Clean Table requests clear dirty tables twice as fast.”',
    spokesperson: 'Rohan Deshmukh, General Manager',
    headline: 'Cut weekend table turnaround time by 18 minutes across 24 tables.',
    summary:
      'Replacing paper KOT runners with RestoCraft QR menus, KDS item checkoffs, and two-step Waiter Service alerts eliminated missed kitchen pickups during peak Friday dinners.',
    metrics: [
      '18 min faster table turn on weekends',
      '100% digital GST & UPI settlement',
      '1-tap Clean Table guest requests',
    ],
  },
  {
    brand: 'Brews & Crumb Collective',
    city: 'Koregaon Park, Pune',
    format: 'Cafe & Bakery',
    image: RESTOCRAFT_IMAGES.cafeBar,
    quote:
      '“Customers on our sunlit courtyard scan the Table QR standee for second coffees without queueing at the register—and we pay zero commission.”',
    spokesperson: 'Meera Nair, Co-Founder',
    headline: 'Zero per-order commission across 4,200+ monthly QR & counter tickets.',
    summary:
      'Guests scan Area QR standees to reorder espresso and pastries directly to their table, while cashiers reconcile cash and UPI drawer shifts in two minutes.',
    metrics: [
      '₹0 per-order commission paid',
      'Recipe BOM food-cost tracking',
      'Branded subdomain storefront live',
    ],
  },
  {
    brand: 'Nizam’s Spice Kitchen',
    city: 'Banjara Hills, Hyderabad',
    format: 'Multi-Branch',
    image: RESTOCRAFT_IMAGES.cloudKitchen,
    quote:
      '“Our chefs check off every biryani and tandoor plate on RestoCraft KDS while head office monitors branch margins live from one dashboard.”',
    spokesperson: 'Tariq Siddiqui, Director of Operations',
    headline: 'Unified 4 branches under one owner ledger with real-time stock control.',
    summary:
      'Branch managers track branch-specific expenses and supplier POs independently, while head office compares branch profit margins and AI margin insights in real time.',
    metrics: [
      '4 branches managed centrally',
      'Automated raw-spice stock deduction',
      'Role-scoped Chef & Waiter logins',
    ],
  },
];

const BENCHMARK_ROWS = [
  { metric: 'Weekend Table Turnaround', before: '54 minutes avg', after: '36 minutes avg (-18 min)' },
  { metric: 'Kitchen-to-Pass Handoff', before: 'Verbal callouts & lost slips', after: 'Socket.IO KDS + Two-step Waiter Pickup' },
  { metric: 'Table Sanitization Dispatch', before: 'Manual floor walkthroughs', after: '1-tap Clean Table guest & post-bill alerts' },
  { metric: 'Direct QR & Website Commission', before: '18% – 25% marketplace cut', after: '0% commission on all direct channels' },
  { metric: 'Nightly Cash & UPI Close', before: '45 min spreadsheet tally', after: '2 min shift drawer reconciliation' },
];

export function CustomersPageView() {
  const [selectedFormat, setSelectedFormat] = useState<string>('All');
  const formats = ['All', 'Fine Dining', 'Cafe & Bakery', 'Multi-Branch'];

  const filtered =
    selectedFormat === 'All'
      ? CASE_STUDIES
      : CASE_STUDIES.filter((c) => c.format === selectedFormat);

  return (
    <PublicSiteLayout activePage="customers">
      <PublicPageHero
        breadcrumbLabel="Customer Stories"
        eyebrow="Hospitality Case Studies"
        title="How ambitious dining rooms run calmer, faster shifts on RestoCraft."
        description="Operational blueprints from independent fine dining halls, specialty coffee bars, and multi-branch kitchen groups running on RestoCraft."
        aside={
          <BrandedImage
            src={RESTOCRAFT_IMAGES.customersDining}
            alt="Lively contemporary dining room running live RestoCraft table QR discs and attentive floor service"
            caption="Partner Dining Halls Across India"
            aspectClassName="aspect-[16/10]"
          />
        }
        actions={
          <>
            <Link
              to="/register"
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-3 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-sm font-semibold transition-colors whitespace-nowrap"
            >
              <span>Start Your Restaurant Story</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              to="/contact"
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-3 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#181F26] text-sm font-semibold hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors whitespace-nowrap"
            >
              <span>Book an Onboarding Session</span>
            </Link>
          </>
        }
        metricsStrip={[
          { value: '18 min', label: 'Faster average weekend table turn' },
          { value: '₹0', label: 'Aggregator commission on direct QR orders' },
          { value: '4,200+', label: 'Monthly tickets synced without dropoffs' },
          { value: '2 min', label: 'End-of-night cash & UPI shift close' },
        ]}
      />

      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 space-y-12">
        <div className="space-y-6">
          <div className="flex flex-wrap items-center gap-2">
            {formats.map((fmt) => (
              <button
                key={fmt}
                type="button"
                onClick={() => setSelectedFormat(fmt)}
                className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
                  selectedFormat === fmt
                    ? 'bg-[#0D1B2A] dark:bg-stone-100 text-white dark:text-stone-900'
                    : 'bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 text-stone-600 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800'
                }`}
              >
                {fmt}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {filtered.map((cs) => (
              <article
                key={cs.brand}
                className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-2xl overflow-hidden flex flex-col justify-between shadow-xs"
              >
                <div>
                  <div className="aspect-[4/3] bg-stone-900 overflow-hidden">
                    <img
                      src={cs.image}
                      alt={`${cs.brand} operating RestoCraft`}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="p-6 space-y-3">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.1em] text-amber-800 dark:text-amber-400">
                      {cs.format} · {cs.city}
                    </div>
                    <h2 className="font-display text-lg font-bold text-[#0D1B2A] dark:text-stone-100 leading-snug">
                      {cs.brand}: {cs.headline}
                    </h2>
                    <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
                      {cs.summary}
                    </p>
                    <blockquote className="pt-2 border-t border-stone-100 dark:border-stone-800/80 space-y-1">
                      <p className="font-editorial italic text-xs sm:text-sm text-stone-800 dark:text-stone-200 leading-relaxed">
                        {cs.quote}
                      </p>
                      <footer className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
                        — {cs.spokesperson}
                      </footer>
                    </blockquote>
                  </div>
                </div>

                <ul className="px-6 pb-6 pt-3 border-t border-stone-100 dark:border-stone-800 space-y-1.5 text-xs text-stone-700 dark:text-stone-300">
                  {cs.metrics.map((m) => (
                    <li key={m} className="flex items-center gap-2">
                      <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                      <span>{m}</span>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </div>

        {/* Before & After Operational Matrix */}
        <div className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-2xl overflow-hidden shadow-xs">
          <div className="px-6 py-4 border-b border-stone-200 dark:border-stone-800">
            <h2 className="font-display text-lg font-bold text-[#0D1B2A] dark:text-stone-100">
              Measured Floor Impact: Before vs After RestoCraft
            </h2>
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
              Benchmarks reported across single-outlet cafes and multi-city groups after 60 days live.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-xs sm:text-sm border-collapse">
              <thead>
                <tr className="border-b border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/40 text-stone-500 dark:text-stone-400">
                  <th className="py-3 px-4 sm:px-6 font-semibold">Operational Area</th>
                  <th className="py-3 px-4 font-semibold">Fragmented Legacy Setup</th>
                  <th className="py-3 px-4 sm:px-6 font-semibold text-amber-800 dark:text-amber-400">
                    RestoCraft Unified OS
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                {BENCHMARK_ROWS.map((row) => (
                  <tr key={row.metric}>
                    <td className="py-3.5 px-6 font-semibold text-stone-900 dark:text-stone-100">
                      {row.metric}
                    </td>
                    <td className="py-3.5 px-4 text-stone-500 dark:text-stone-400">
                      {row.before}
                    </td>
                    <td className="py-3.5 px-6 font-medium text-emerald-700 dark:text-emerald-400">
                      {row.after}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Same-Afternoon Migration Spotlight */}
        <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-5">
            <BrandedImage
              src={RESTOCRAFT_IMAGES.onboardingDesk}
              alt="RestoCraft onboarding specialist guiding restaurant manager on POS tablet and printed QR standees in Bengaluru"
              caption="Hands-On Menu & Hardware Migration"
              aspectClassName="aspect-[16/10]"
            />
          </div>
          <div className="lg:col-span-7 space-y-4">
            <div className="text-xs font-semibold uppercase tracking-[0.12em] text-amber-800 dark:text-amber-400">
              Guided Same-Afternoon Onboarding
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0D1B2A] dark:text-stone-100">
              Want to migrate your menu, GST slabs, and tables before evening service?
            </h2>
            <p className="text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
              Our Bengaluru onboarding engineers import your existing dishes, portion prices, and recipe BOMs, test your 80mm thermal printers, and generate your custom QR standees so dinner shift opens smoothly.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                to="/contact"
                className="inline-flex items-center gap-2 min-h-[42px] px-5 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
              >
                <span>Schedule Onboarding</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
              <Link
                to="/pricing"
                className="inline-flex items-center gap-2 min-h-[42px] px-5 py-2.5 rounded-xl border border-stone-300 dark:border-stone-700 text-xs sm:text-sm font-semibold hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors whitespace-nowrap"
              >
                <span>View Plans in INR</span>
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Verified Operator Quotes */}
      <section className="bg-white dark:bg-[#141A20] border-t border-stone-200 dark:border-stone-800 py-14 sm:py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="max-w-2xl space-y-2">
            <div className="text-xs font-semibold uppercase tracking-[0.14em] text-amber-800 dark:text-amber-400">
              In Their Own Words
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0D1B2A] dark:text-stone-100">
              What founders and managers say after switching.
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[
              {
                quote: '“Kitchen tickets arrive in less than a second with clear modifiers and overdue timers. Our weekend wait times dropped noticeably.”',
                author: 'Rohan Mukherjee',
                role: 'Saffron & Ember Kitchen · Kolkata',
                stat: '38% faster turns',
              },
              {
                quote: '“Zero commission on our QR and direct website orders paid for our entire annual subscription within the first month.”',
                author: 'Priya Nair',
                role: 'Malabar Bistro · Bengaluru',
                stat: '₹42,000 saved / mo',
              },
              {
                quote: '“Waiter alerts and automatic table cleaning checklists mean our floor staff always know which table needs attention next.”',
                author: 'Vikram Deshmukh',
                role: 'Deccan Spice Group · Pune',
                stat: '4 outlets unified',
              },
            ].map((q) => (
              <figure
                key={q.author}
                className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-[#FBF9F5] dark:bg-[#181F26] p-6 flex flex-col justify-between gap-5"
              >
                <div className="space-y-3">
                  <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/70 dark:border-emerald-900/60 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                    {q.stat}
                  </span>
                  <blockquote className="text-sm text-stone-700 dark:text-stone-200 leading-relaxed">
                    {q.quote}
                  </blockquote>
                </div>
                <figcaption className="pt-3 border-t border-stone-200/70 dark:border-stone-800">
                  <div className="text-sm font-bold text-[#0D1B2A] dark:text-stone-100">{q.author}</div>
                  <div className="text-xs text-stone-500 dark:text-stone-400">{q.role}</div>
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      </section>

      <PageClosingShowcase
        eyebrow="Real Hospitality Impact"
        title="Faster table turns, calmer kitchens, and clearer owner visibility."
        description="See how teams replace paper slips and fragmented apps with one unified RestoCraft workspace."
        gallery={[...SHOWCASE_GALLERIES.customers]}
      />
    </PublicSiteLayout>
  );
}

export function CookiePolicyView() {
  return (
    <LegalDocumentShell
      activePage="cookie"
      eyebrow="Browser Storage & Sessions"
      title="Cookie & Session Policy"
      description="Transparent breakdown of essential cookies and browser storage used across RestoCraft workspaces and restaurant QR menus."
      lastUpdated="December 17, 2026"
      highlights={[
        { label: 'Auth Session', detail: 'Signed HttpOnly cookie (no client script access)' },
        { label: 'QR Cart State', detail: 'Local storage saves diner cart across refreshes' },
        { label: 'Ad Trackers', detail: 'Zero third-party ad networks or retargeting pixels' },
      ]}
      sections={[
        {
          id: 'essential-cookies',
          heading: 'Strictly Essential Authentication Cookies',
          paragraphs: [
            'When restaurant owners or team members sign in using workspace credentials, RestoCraft sets a cryptographically signed HttpOnly session cookie so protected POS, KDS, and Waiter endpoints verify your session securely on every request.',
            'These essential cookies cannot be read by third-party scripts and expire automatically upon sign-out or session timeout.',
          ],
        },
        {
          id: 'local-storage',
          heading: 'Functional Browser Storage (Cart, Theme & Preferences)',
          paragraphs: [
            'When dining guests scan a Table QR menu or Area QR standee, local browser storage remembers their active dish cart, selected dining table number, and Google Sign-In state across page refreshes.',
            'We also store light/dark display theme preferences and Kitchen Display / Waiter Service audio toggle choices locally on the device.',
          ],
        },
        {
          id: 'no-ad-trackers',
          heading: 'Zero Third-Party Ad Trackers',
          paragraphs: [
            'RestoCraft does not embed third-party behavioral advertising networks, cross-site retargeting pixels, or social-media ad trackers inside restaurant workspaces or customer QR ordering pages.',
          ],
        },
        {
          id: 'managing-storage',
          heading: 'Managing Cookies & Clearing Local Data',
          paragraphs: [
            'You can clear cookies or browser storage anytime through your browser privacy settings. Clearing essential session cookies will sign out active workspace sessions, and clearing local storage will reset unsent QR menu carts.',
          ],
        },
      ]}
    />
  );
}
