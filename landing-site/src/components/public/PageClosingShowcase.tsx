import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2 } from 'lucide-react';
import { BrandedImage, RESTOCRAFT_IMAGES } from './BrandedImage';
import { RevealOnScroll } from './RevealOnScroll';

interface GalleryItem {
  src: string;
  alt: string;
  caption: string;
  title: string;
  description: string;
}

interface PageClosingShowcaseProps {
  eyebrow: string;
  title: string;
  description: string;
  gallery: GalleryItem[];
  highlights?: string[];
  primaryLabel?: string;
  primaryTo?: string;
  secondaryLabel?: string;
  secondaryTo?: string;
}

export function PageClosingShowcase({
  eyebrow,
  title,
  description,
  gallery,
  highlights = [
    'Live in under 30 minutes',
    'Zero per-order commission fees',
    'Works on tablets, Android & desktop',
  ],
  primaryLabel = 'Register Your Restaurant',
  primaryTo = '/register',
  secondaryLabel = 'Book a Walkthrough',
  secondaryTo = '/contact',
}: PageClosingShowcaseProps) {
  return (
    <>
      {/* Visual Gallery Showcase */}
      <section className="bg-[#F8F7F4] dark:bg-[#0F1419] border-t border-stone-200/80 dark:border-stone-800 py-16 sm:py-20 lg:py-24">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
          <RevealOnScroll>
            <div className="max-w-2xl space-y-3">
              <div className="text-xs font-semibold uppercase tracking-[0.14em] text-amber-800 dark:text-amber-400">
                {eyebrow}
              </div>
              <h2 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-[#0D1B2A] dark:text-stone-100 leading-[1.12]">
                {title}
              </h2>
              <p className="text-sm sm:text-base text-stone-600 dark:text-stone-400 leading-[1.7]">
                {description}
              </p>
            </div>
          </RevealOnScroll>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {gallery.map((item, idx) => (
              <RevealOnScroll key={item.title} delay={idx * 90}>
                <article className="h-full rounded-2xl border border-stone-200/90 dark:border-stone-800 bg-white dark:bg-[#181F26] overflow-hidden shadow-[0_1px_3px_rgba(0,0,0,0.03)] hover:shadow-[0_12px_30px_-10px_rgba(28,25,23,0.12)] hover:-translate-y-0.5 transition-all duration-300 flex flex-col">
                  <div className="p-3 pb-0">
                    <BrandedImage
                      src={item.src}
                      alt={item.alt}
                      caption={item.caption}
                      aspectClassName="aspect-[16/10]"
                    />
                  </div>
                  <div className="p-5 sm:p-6 space-y-2 flex-1">
                    <h3 className="font-display text-lg font-bold text-[#0D1B2A] dark:text-stone-100">
                      {item.title}
                    </h3>
                    <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-400 leading-[1.65]">
                      {item.description}
                    </p>
                  </div>
                </article>
              </RevealOnScroll>
            ))}
          </div>
        </div>
      </section>

      {/* Elevated Closing CTA Banner */}
      <section className="bg-white dark:bg-[#141A20] py-14 sm:py-16 lg:py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <RevealOnScroll>
            <div className="relative overflow-hidden rounded-3xl bg-[#0D1B2A] border border-stone-800 px-6 py-10 sm:px-12 sm:py-14 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-20 right-0 w-[420px] h-[260px] rounded-full opacity-25 blur-3xl"
                style={{
                  background:
                    'radial-gradient(circle, rgba(245,158,11,0.45) 0%, transparent 70%)',
                }}
              />
              <div className="relative space-y-4 max-w-2xl">
                <div className="text-xs font-semibold uppercase tracking-[0.14em] text-amber-400">
                  Ready to Modernize Service
                </div>
                <h2 className="font-display text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-white leading-[1.12]">
                  Bring every outlet, kitchen, and QR table under one calm workspace.
                </h2>
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1 text-xs text-stone-300">
                  {highlights.map((h) => (
                    <span key={h} className="inline-flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <span>{h}</span>
                    </span>
                  ))}
                </div>
              </div>

              <div className="relative flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
                <Link
                  to={primaryTo}
                  className="inline-flex items-center justify-center gap-2 h-12 px-6 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold transition-colors whitespace-nowrap shadow-sm"
                >
                  <span>{primaryLabel}</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  to={secondaryTo}
                  className="inline-flex items-center justify-center h-12 px-6 rounded-xl border border-stone-600 bg-white/5 hover:bg-white/10 text-stone-100 text-sm font-semibold transition-colors whitespace-nowrap"
                >
                  {secondaryLabel}
                </Link>
              </div>
            </div>
          </RevealOnScroll>
        </div>
      </section>
    </>
  );
}

export const SHOWCASE_GALLERIES = {
  features: [
    {
      src: RESTOCRAFT_IMAGES.kdsKitchen,
      alt: 'Kitchen Display System in action',
      caption: 'Live KDS Queue',
      title: 'Zero Paper Kitchen Tickets',
      description: 'Route accepted orders straight to prep screens with live cooking timers, rush alerts, and one-tap dish completion.',
    },
    {
      src: RESTOCRAFT_IMAGES.waiterService,
      alt: 'Waiter Service floor alerts',
      caption: 'Two-Step Floor Alerts',
      title: 'Synchronized Waiter Dispatch',
      description: 'Staff hear instant voice alerts when dishes hit the pass and track every delivery and cleaning checklist on mobile.',
    },
    {
      src: RESTOCRAFT_IMAGES.analyticsLaptop,
      alt: 'Multi-branch analytics dashboard',
      caption: 'Owner Command Center',
      title: 'Live Margin & Outlet Analytics',
      description: 'Compare branch sales, GST tax collections, top-selling dishes, and recipe food costs from any laptop.',
    },
  ],
  pricing: [
    {
      src: RESTOCRAFT_IMAGES.billingTerminal,
      alt: 'GST POS billing terminal',
      caption: 'Zero Hidden Fees',
      title: 'Built-In GST Billing & UPI QR',
      description: 'Every plan includes thermal 80mm receipt formatting, dynamic UPI QR codes, and split-payment support at no extra cost.',
    },
    {
      src: RESTOCRAFT_IMAGES.websiteSubdomain,
      alt: 'Branded restaurant website',
      caption: 'Free Storefront',
      title: 'Your Own Restaurant Website',
      description: 'Launch a fast, SEO-ready restaurant website and QR dining menu on your own subdomain without paying agency fees.',
    },
    {
      src: RESTOCRAFT_IMAGES.inventoryBom,
      alt: 'Recipe inventory management',
      caption: 'Food Cost Control',
      title: 'Save Thousands Monthly on Waste',
      description: 'Recipe-based auto deduction and low-stock alerts help kitchens control ingredient variance automatically.',
    },
  ],
  about: [
    {
      src: RESTOCRAFT_IMAGES.diningLounge,
      alt: 'Modern dining room powered by RestoCraft',
      caption: 'Hospitality First',
      title: 'Crafted Around Real Floor Pressure',
      description: 'Every tap target, audio chime, and status transition is tested against busy weekend dinner rush realities.',
    },
    {
      src: RESTOCRAFT_IMAGES.onboardingDesk,
      alt: 'RestoCraft onboarding and support desk',
      caption: 'Dedicated Support',
      title: 'Guided Outlet Launch Teams',
      description: 'Our onboarding specialists help import menus, configure printers, and train your managers before opening night.',
    },
    {
      src: RESTOCRAFT_IMAGES.cafeBar,
      alt: 'Specialty cafe running RestoCraft',
      caption: 'Every Format',
      title: 'From Corner Cafes to Hotel Chains',
      description: 'Scale seamlessly from a single takeaway counter to 50+ city branches under one isolated multi-tenant architecture.',
    },
  ],
  contact: [
    {
      src: RESTOCRAFT_IMAGES.onboardingDesk,
      alt: 'Book a live walkthrough',
      caption: 'Guided Demo',
      title: 'Personalized Live Walkthrough',
      description: 'See POS, KDS, QR ordering, and WhatsApp alerts running live with menu items modeled for your exact restaurant format.',
    },
    {
      src: RESTOCRAFT_IMAGES.printerSoundbox,
      alt: 'Thermal printer and soundbox compatibility',
      caption: 'Hardware Ready',
      title: 'Hardware & Printer Verification',
      description: 'Check compatibility with your existing 80mm thermal printers, tablets, Android phones, and billing counters.',
    },
    {
      src: RESTOCRAFT_IMAGES.cloudKitchen,
      alt: 'Multi-branch cloud kitchen migration',
      caption: 'Smooth Migration',
      title: 'Menu & Data Migration Assistance',
      description: 'Switching from legacy software? Our team helps migrate your categories, pricing, and staff roles smoothly.',
    },
  ],
  faq: [
    {
      src: RESTOCRAFT_IMAGES.qrStandee,
      alt: 'Printable QR standees',
      caption: 'Instant Setup',
      title: 'Print Table QR Standees in Minutes',
      description: 'Download ready-to-print QR codes for every table, terrace, and VIP zone straight from your workspace.',
    },
    {
      src: RESTOCRAFT_IMAGES.securityDesk,
      alt: 'Security and audit trail',
      caption: 'Enterprise Safety',
      title: 'Protected Role-Isolated Access',
      description: 'Chefs, waiters, cashiers, and owners each sign in with verified role-scoped sessions and full audit logs.',
    },
    {
      src: RESTOCRAFT_IMAGES.cleaningFloor,
      alt: 'Table cleaning workflow',
      caption: 'Auto Reset',
      title: 'Automated Table Turnaround',
      description: 'Paid tables automatically enter the floor cleaning queue so hosts know the exact second a table is ready again.',
    },
  ],
  solutions: [
    {
      src: RESTOCRAFT_IMAGES.cafeBar,
      alt: 'Cafes and bakeries',
      caption: 'Cafes & QSR',
      title: 'High-Speed Counter Service',
      description: 'Instant modifier combos, token numbers, UPI settlements, and morning prep visibility for fast-moving counters.',
    },
    {
      src: RESTOCRAFT_IMAGES.diningLounge,
      alt: 'Fine dining restaurants',
      caption: 'Fine Dining',
      title: 'Calm Full-Service Hospitality',
      description: 'Course-aware table ordering, visual floor maps, guest notes, and discreet service alerts for premium dining rooms.',
    },
    {
      src: RESTOCRAFT_IMAGES.cloudKitchen,
      alt: 'Cloud kitchens',
      caption: 'Cloud Kitchens',
      title: 'Multi-Brand Kitchen Precision',
      description: 'Track high-volume delivery tickets, prep times, packaging checks, and outlet profitability from one kitchen screen.',
    },
  ],
  integrations: [
    {
      src: RESTOCRAFT_IMAGES.printerSoundbox,
      alt: '80mm printers and voice alerts',
      caption: 'Audio & Print',
      title: 'Thermal Printers & Soundbox Alerts',
      description: 'Connect browser-based 80mm KOT/receipt printers and spoken voice alerts for new orders and kitchen pickups.',
    },
    {
      src: RESTOCRAFT_IMAGES.websiteSubdomain,
      alt: 'Custom domain and storefronts',
      caption: 'Direct Web',
      title: 'Branded Subdomain Storefronts',
      description: 'Give every branch a dedicated mobile-first storefront with live menu availability and zero third-party fees.',
    },
    {
      src: RESTOCRAFT_IMAGES.billingTerminal,
      alt: 'UPI and payment gateways',
      caption: 'Payments',
      title: 'Dynamic UPI QR & Payment Gateways',
      description: 'Accept UPI, cash, and card settlements with instant UTR tracking and automated GST invoice numbering.',
    },
  ],
  security: [
    {
      src: RESTOCRAFT_IMAGES.securityDesk,
      alt: 'Multi-tenant security desk',
      caption: 'Tenant Isolation',
      title: 'Strict Database-Level Isolation',
      description: 'Every restaurant tenant’s orders, staff, customers, and financial records are strictly scoped and verified server-side.',
    },
    {
      src: RESTOCRAFT_IMAGES.analyticsLaptop,
      alt: 'Full audit trail visibility',
      caption: 'Audit Logs',
      title: 'Every Sensitive Action Recorded',
      description: 'Track voids, refunds, wallet credits, role updates, and admin logins with timestamps and device metadata.',
    },
    {
      src: RESTOCRAFT_IMAGES.onboardingDesk,
      alt: 'Admin access governance',
      caption: 'RBAC Governance',
      title: '6 Granular Operational Roles',
      description: 'Assign exact module access for Owners, Managers, Cashiers, Chefs, Waiters, and Delivery staff with instant revocation.',
    },
  ],
  customers: [
    {
      src: RESTOCRAFT_IMAGES.customersDining,
      alt: 'Guests dining in busy restaurant',
      caption: 'Higher Turns',
      title: 'Faster Service, Happier Guests',
      description: 'Eliminate waiting for menus and paper bills so tables turn faster while guests enjoy a smoother dining experience.',
    },
    {
      src: RESTOCRAFT_IMAGES.kdsKitchen,
      alt: 'Organized kitchen line',
      caption: 'Calm Kitchens',
      title: 'Less Chaos During Peak Rush',
      description: 'Clear color-coded timers and zero illegible handwriting keep chefs focused on plating quality food on time.',
    },
    {
      src: RESTOCRAFT_IMAGES.heroPos,
      alt: 'Owners monitoring live operations',
      caption: 'Owner Clarity',
      title: 'Total Control From Anywhere',
      description: 'Check live revenue, active tables, pending payments, and kitchen load from your phone or laptop in real time.',
    },
  ],
} as const;
