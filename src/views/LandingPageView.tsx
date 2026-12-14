import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  Check,
  ChefHat,
  ClipboardCheck,
  Globe,
  Grid2x2,
  IndianRupee,
  Moon,
  Package,
  QrCode,
  ShoppingBag,
  Sparkles,
  Sun,
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { RestoCraftLogo } from '../components/brand/RestoCraftBrand';
import type { SubscriptionPlan } from '../types/restaurant';

interface PublicLandingPayload {
  plans: SubscriptionPlan[];
  stats: {
    activeWorkspaces: number;
    connectedBranches: number;
    sampleQrToken: string;
  };
}

const CAPABILITIES = [
  {
    icon: ShoppingBag,
    title: 'POS & GST Billing',
    description:
      'Dine-in, takeaway, and delivery billing with split payments, UPI/Cash/Card tracking, coupon rules, and printable GST invoices.',
  },
  {
    icon: ChefHat,
    title: 'Live Kitchen Display',
    description:
      'Color-timed station queues synchronized in real time with order intake, item-level prep status, and instant 86 dish toggles.',
  },
  {
    icon: Grid2x2,
    title: 'Floor Plan, QR & Bookings',
    description:
      'Table-linked QR codes, visual dining floor status, waitlist management, and server-enforced double-booking prevention.',
  },
  {
    icon: Package,
    title: 'Recipe BOM & Inventory',
    description:
      'Automatic ingredient deduction as kitchen tickets fire, real-time dish food-cost percentages, suppliers, and one-click PO receiving.',
  },
  {
    icon: ClipboardCheck,
    title: 'Automated Table Cleaning',
    description:
      'Bill settlement automatically assigns table sanitization checklists to housekeeping; completing the checklist unlocks the table.',
  },
  {
    icon: IndianRupee,
    title: 'Multi-Branch P&L & AI Advisor',
    description:
      'Branch comparison, cash register shift reconciliation, custom date-range analytics, and a read-only AI executive advisor grounded in live data.',
  },
];

const WORKFLOW_STAGES = [
  {
    step: '01',
    title: 'Contactless QR & Counter Intake',
    summary:
      'Guests scan their table QR code to customize variants and add-ons with live availability sync, or cashiers ring orders rapidly at POS.',
    image: '/src/assets/images/dish_paneer_tikka_1796816381539.jpg',
    alt: 'Tandoori Paneer Tikka served at table',
  },
  {
    step: '02',
    title: 'Instant KDS & Recipe Stock Control',
    summary:
      'Orders route straight to kitchen stations with live prep timers while linked recipe ingredients deduct automatically from branch stock.',
    image: '/src/assets/images/dish_hyderabadi_biryani_1796816381789.jpg',
    alt: 'Hyderabadi Chicken Dum Biryani plated for pass',
  },
  {
    step: '03',
    title: 'Settlement, Cleaning & Loyalty',
    summary:
      'Closing a check credits guest loyalty points, logs verified revenue, and triggers housekeeping checklists so tables turn faster.',
    image: '/src/assets/images/dish_butter_chicken_1796816381709.jpg',
    alt: 'Old Delhi Butter Chicken and Garlic Naan',
  },
];

export function LandingPageView() {
  const { theme, toggleTheme } = useAppStore();
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'yearly'>('monthly');

  const { data } = useQuery<PublicLandingPayload>({
    queryKey: ['public-landing'],
    queryFn: async () => {
      const res = await fetch('/api/public/landing');
      if (!res.ok) throw new Error('Unable to load plans');
      return res.json();
    },
  });

  const plans = data?.plans || [];
  const sampleQrToken = data?.stats.sampleQrToken || 'SE-BLR-T1-A9X2';

  return (
    <div className="min-h-screen bg-[#F8F7F4] dark:bg-[#0F1419] text-stone-900 dark:text-stone-100">
      {/* Top Commercial Navigation */}
      <header className="sticky top-0 z-30 bg-[#F8F7F4]/95 dark:bg-[#0F1419]/95 backdrop-blur-sm border-b border-stone-200 dark:border-stone-800">
        <div className="max-w-7xl mx-auto px-3.5 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2 sm:gap-4">
          <Link
            to="/"
            aria-label="RestoCraft Home"
            className="inline-flex items-center shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 rounded-lg"
          >
            <RestoCraftLogo variant="horizontal" size="sm" />
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-stone-600 dark:text-stone-300">
            <a href="#workflow" className="hover:text-stone-900 dark:hover:text-white transition-colors">
              Workflow
            </a>
            <a href="#platform" className="hover:text-stone-900 dark:hover:text-white transition-colors">
              Platform
            </a>
            <a href="#pricing" className="hover:text-stone-900 dark:hover:text-white transition-colors">
              Pricing
            </a>
            <Link
              to="/create-shop"
              className="inline-flex items-center gap-1.5 text-stone-700 dark:text-stone-200 hover:text-amber-800 dark:hover:text-amber-400 transition-colors"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>Shop Subdomain</span>
            </Link>
            <Link
              to="/customer"
              className="inline-flex items-center gap-1.5 text-amber-800 dark:text-amber-400 hover:underline"
            >
              <QrCode className="w-3.5 h-3.5" />
              <span>Customer Portal</span>
            </Link>
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
              className="p-2 rounded-lg text-stone-600 dark:text-stone-300 hover:bg-stone-200/60 dark:hover:bg-stone-800 transition-colors"
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>
            <Link
              to="/login"
              className="px-2.5 sm:px-3.5 py-2 rounded-lg border border-stone-300 dark:border-stone-700 text-xs sm:text-sm font-semibold text-stone-800 dark:text-stone-100 hover:bg-white dark:hover:bg-stone-800 transition-colors whitespace-nowrap"
            >
              <span className="sm:hidden">Sign In</span>
              <span className="hidden sm:inline">Owner Sign In</span>
            </Link>
            <Link
              to="/register"
              className="px-3 sm:px-4 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
            >
              <span className="sm:hidden">Register</span>
              <span className="hidden sm:inline">Register Restaurant</span>
            </Link>
          </div>
        </div>
      </header>

      {/* Editorial Split Hero */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 pb-16 lg:pt-20 lg:pb-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          <div className="lg:col-span-6 space-y-6">
            <div className="text-xs font-semibold uppercase tracking-[0.14em] text-amber-800 dark:text-amber-400">
              Multi-Branch Restaurant Operating System · Built for India & Global Hospitality
            </div>

            <h1 className="font-display text-4xl sm:text-5xl lg:text-[52px] font-bold tracking-tight leading-[1.08] text-stone-900 dark:text-stone-50">
              Run every table, kitchen ticket, and branch from one platform.
            </h1>

            <p className="text-base sm:text-lg text-stone-600 dark:text-stone-300 leading-relaxed max-w-xl">
              RestoCraft connects guest QR table ordering, GST POS billing, live Kitchen Display queues, recipe-level inventory deduction, automated table cleaning, and multi-branch financials in real time.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link
                to="/register"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-sm font-semibold transition-colors"
              >
                <span>Register Your Restaurant</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/login"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#181F26] text-stone-900 dark:text-stone-100 hover:bg-stone-50 dark:hover:bg-stone-800 text-sm font-semibold transition-colors"
              >
                <span>Owner & Staff Sign In</span>
              </Link>
            </div>

            <div className="pt-4 border-t border-stone-200 dark:border-stone-800 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-stone-500 dark:text-stone-400">
              <span>Dining guest?</span>
              <Link
                to="/customer"
                className="font-semibold text-amber-800 dark:text-amber-400 hover:underline underline-offset-4"
              >
                Open Separate Customer Portal →
              </Link>
              <span>·</span>
              <Link
                to={`/qr/${sampleQrToken}`}
                className="font-medium text-stone-700 dark:text-stone-300 hover:underline underline-offset-4"
              >
                Sample Table QR Menu
              </Link>
              <span>·</span>
              <Link
                to="/create-shop"
                className="font-semibold text-amber-800 dark:text-amber-400 hover:underline underline-offset-4"
              >
                Website Subdomain &amp; QR →
              </Link>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="rounded-2xl overflow-hidden border border-stone-200 dark:border-stone-800 bg-stone-900">
              <img
                src="/src/assets/images/hero_restaurant_interior_1796816384229.jpg"
                alt="Fine dining restaurant floor and open kitchen running RestoCraft"
                className="w-full aspect-[4/3] object-cover"
              />
            </div>
            <div className="mt-4 grid grid-cols-3 gap-4 border-t border-stone-200 dark:border-stone-800 pt-4">
              <div>
                <div className="font-mono-num text-xl font-bold text-stone-900 dark:text-stone-100">
                  5% GST
                </div>
                <div className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                  Invoice & UPI ready
                </div>
              </div>
              <div>
                <div className="font-mono-num text-xl font-bold text-stone-900 dark:text-stone-100">
                  Real-Time
                </div>
                <div className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                  POS · KDS · QR sync
                </div>
              </div>
              <div>
                <div className="font-mono-num text-xl font-bold text-stone-900 dark:text-stone-100">
                  Multi-Role
                </div>
                <div className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                  Isolated tenant RBAC
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Dedicated Portal Separation: Restaurant Owners vs Dining Customers */}
      <section className="border-t border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141A20] py-12 lg:py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-[#F8F7F4] dark:bg-[#181F26] p-6 sm:p-7 flex flex-col justify-between space-y-5">
              <div className="space-y-2">
                <div className="text-xs font-semibold uppercase tracking-[0.12em] text-amber-800 dark:text-amber-400">
                  Business Portal
                </div>
                <h2 className="font-display text-xl sm:text-2xl font-bold">
                  For Restaurant Owners, Managers & Staff
                </h2>
                <p className="text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
                  Register your restaurant brand or sign into your team workspace to operate POS billing, Kitchen Display, staff checklists, inventory recipes, and multi-branch financials.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Link
                  to="/register"
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold transition-colors"
                >
                  <span>Register Restaurant</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
                <Link
                  to="/login"
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-semibold hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors"
                >
                  <span>Owner & Staff Sign In</span>
                </Link>
              </div>
            </div>

            <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-[#F8F7F4] dark:bg-[#181F26] p-6 sm:p-7 flex flex-col justify-between space-y-5">
              <div className="space-y-2">
                <div className="text-xs font-semibold uppercase tracking-[0.12em] text-emerald-700 dark:text-emerald-400">
                  Separate Guest Area
                </div>
                <h2 className="font-display text-xl sm:text-2xl font-bold">
                  For Dining Customers & Guests
                </h2>
                <p className="text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
                  Completely separate from owner login. Sign in as a dining guest, browse partner restaurants, enter your table QR code to order, reserve seats, and track your loyalty points.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Link
                  to="/customer"
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 hover:bg-stone-800 dark:hover:bg-stone-200 text-xs font-semibold transition-colors"
                >
                  <span>Open Customer Portal</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
                <Link
                  to={`/qr/${sampleQrToken}`}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-semibold hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors"
                >
                  <QrCode className="w-3.5 h-3.5" />
                  <span>Try Table QR Menu</span>
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* End-to-End Service Automation Flow */}
      <section
        id="workflow"
        className="border-t border-stone-200 dark:border-stone-800 bg-[#F8F7F4] dark:bg-[#0F1419] py-16 lg:py-24"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="max-w-2xl">
            <div className="text-xs font-semibold uppercase tracking-[0.14em] text-amber-800 dark:text-amber-400">
              Closed-Loop Dining Automation
            </div>
            <h2 className="mt-2 font-display text-3xl sm:text-4xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
              Every station stays synchronized from first scan to clean table.
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {WORKFLOW_STAGES.map((stage) => (
              <article
                key={stage.step}
                className="bg-[#F8F7F4] dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden flex flex-col"
              >
                <img
                  src={stage.image}
                  alt={stage.alt}
                  className="w-full h-52 object-cover"
                />
                <div className="p-5 flex-1 flex flex-col">
                  <div className="font-mono-num text-xs font-bold text-amber-700 dark:text-amber-400">
                    STAGE {stage.step}
                  </div>
                  <h3 className="mt-1.5 text-lg font-semibold text-stone-900 dark:text-stone-100">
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

      {/* Platform Architecture Grid */}
      <section id="platform" className="py-16 lg:py-24 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="max-w-2xl">
            <div className="text-xs font-semibold uppercase tracking-[0.14em] text-amber-800 dark:text-amber-400">
              Complete Operational Suite
            </div>
            <h2 className="mt-2 font-display text-3xl sm:text-4xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
              Built for single cafes and multi-city hospitality groups.
            </h2>
          </div>
          <div className="inline-flex items-center gap-2 text-xs font-medium text-stone-500 dark:text-stone-400">
            <Sparkles className="w-4 h-4 text-amber-700 dark:text-amber-400" />
            <span>Includes read-only AI Business Intelligence Advisor</span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {CAPABILITIES.map((cap) => {
            const Icon = cap.icon;
            return (
              <div
                key={cap.title}
                className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-xl p-6 space-y-3"
              >
                <div className="w-9 h-9 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 flex items-center justify-center">
                  <Icon className="w-4 h-4" />
                </div>
                <h3 className="text-base font-semibold text-stone-900 dark:text-stone-100">
                  {cap.title}
                </h3>
                <p className="text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
                  {cap.description}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Transparent INR SaaS Pricing (Live PostgreSQL Data) */}
      <section
        id="pricing"
        className="border-t border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141A20] py-16 lg:py-24"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <div className="text-xs font-semibold uppercase tracking-[0.14em] text-amber-800 dark:text-amber-400">
                SaaS Subscription Plans
              </div>
              <h2 className="mt-2 font-display text-3xl sm:text-4xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
                Straightforward INR pricing as your outlets grow.
              </h2>
            </div>

            <div className="inline-flex items-center p-1 rounded-lg bg-stone-100 dark:bg-stone-800 self-start">
              <button
                type="button"
                onClick={() => setBillingCycle('monthly')}
                className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                  billingCycle === 'monthly'
                    ? 'bg-white dark:bg-[#181F26] text-stone-900 dark:text-stone-100 shadow-sm'
                    : 'text-stone-600 dark:text-stone-400'
                }`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setBillingCycle('yearly')}
                className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                  billingCycle === 'yearly'
                    ? 'bg-white dark:bg-[#181F26] text-stone-900 dark:text-stone-100 shadow-sm'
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
                  className={`rounded-xl border p-6 flex flex-col justify-between bg-[#F8F7F4] dark:bg-[#181F26] ${
                    isHighlighted
                      ? 'border-amber-700 dark:border-amber-500'
                      : 'border-stone-200 dark:border-stone-800'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-lg font-bold text-stone-900 dark:text-stone-100">
                        {p.name}
                      </h3>
                      {isHighlighted && (
                        <span className="text-xs font-semibold text-amber-700 dark:text-amber-400">
                          Most Popular
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">{p.tagline}</p>

                    <div className="mt-5 pb-5 border-b border-stone-200 dark:border-stone-800">
                      <span className="font-mono-num text-3xl font-bold text-stone-900 dark:text-stone-100">
                        ₹{price.toLocaleString('en-IN')}
                      </span>
                      <span className="text-xs text-stone-500"> / month</span>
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
                    className={`mt-6 w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg text-xs font-semibold transition-colors ${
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
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-stone-200 dark:border-stone-800 py-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-stone-500 dark:text-stone-400">
          <div className="flex flex-wrap items-center gap-3">
            <RestoCraftLogo variant="full" size="sm" />
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <Link to="/login" className="hover:text-stone-900 dark:hover:text-stone-200">
              Sign In
            </Link>
            <Link to="/register" className="hover:text-stone-900 dark:hover:text-stone-200">
              Start Free Trial
            </Link>
            <Link
              to={`/qr/${sampleQrToken}`}
              className="hover:text-stone-900 dark:hover:text-stone-200"
            >
              Customer QR Menu
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
