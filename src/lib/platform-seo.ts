import { escapeHtmlAttr } from './subdomain.ts';

export type PlatformPageKey =
  | 'home'
  | 'features'
  | 'solutions'
  | 'integrations'
  | 'security'
  | 'customers'
  | 'pricing'
  | 'about'
  | 'contact'
  | 'privacy'
  | 'terms'
  | 'refund'
  | 'cookie'
  | 'faq'
  | 'customer'
  | 'create_shop'
  | 'login'
  | 'register';

export interface PlatformPageSeoSpec {
  key: PlatformPageKey;
  path: string;
  aliases?: string[];
  title: string;
  description: string;
  keywords: string;
  changefreq: 'daily' | 'weekly' | 'monthly';
  priority: string;
  includeInSitemap: boolean;
  robotsIndex: boolean;
  schemaType: 'SoftwareApplication' | 'WebPage' | 'AboutPage' | 'ContactPage' | 'FAQPage';
}

export const PLATFORM_FAQ_ITEMS: Array<{
  category: 'Platform' | 'POS & KDS' | 'QR & Ordering' | 'Billing & Plans' | 'Security';
  question: string;
  answer: string;
}> = [
  {
    category: 'Platform',
    question: 'How quickly can our restaurant go live on RestoCraft?',
    answer:
      'Most single-outlet and multi-branch restaurants launch within 30 minutes. Register your restaurant workspace, add categories and dishes, generate printable table or dining-area QR standees, and invite your staff with role-specific access.',
  },
  {
    category: 'Platform',
    question: 'Does RestoCraft support multiple branches under one owner account?',
    answer:
      'Yes. Growth Dining supports up to 5 branches and Enterprise Chain supports unlimited branches with branch-level menus, dining floor maps, stock levels, cash register shifts, and consolidated P&L analytics.',
  },
  {
    category: 'POS & KDS',
    question: 'How do Kitchen Display (KDS), Waiter Service, and POS stay synchronized?',
    answer:
      'Every order from Table QR, POS, or your public restaurant website flows into the Kitchen Display queue in real time via Socket.IO. When chefs mark an order ready, Waiter Service receives an instant pickup alert for two-step pickup and table delivery.',
  },
  {
    category: 'POS & KDS',
    question: 'Does RestoCraft deduct recipe ingredients automatically when food is ordered?',
    answer:
      'Yes. Link menu items and portion variants to raw ingredients in your inventory catalog. When tickets enter preparation, RestoCraft calculates dish food-cost percentages and deducts ingredient quantities from branch stock.',
  },
  {
    category: 'QR & Ordering',
    question: 'What is the difference between Table QR codes and Area QR codes?',
    answer:
      'Table QR codes automatically identify the exact table number (such as Table T1) on scan. Area QR codes cover an entire dining zone (such as Terrace or Main Hall) and prompt the guest to enter their table number before ordering or requesting table cleaning.',
  },
  {
    category: 'QR & Ordering',
    question: 'Can guests request table cleaning directly from their phone?',
    answer:
      'Yes. Every QR menu screen includes a direct Clean Table action that alerts floor waiters immediately with an urgent table-cleaning task and audio/visual notification.',
  },
  {
    category: 'Billing & Plans',
    question: 'Are there per-order commissions on QR or website orders?',
    answer:
      'No. RestoCraft charges a transparent monthly or annual INR SaaS subscription per workspace with zero commission fees on dine-in QR orders, takeaway orders, or your branded restaurant website.',
  },
  {
    category: 'Billing & Plans',
    question: 'Does POS billing support Indian GST rates and UPI payments?',
    answer:
      'Yes. Configure custom GST percentages, service charges, delivery fees, thermal receipts, and UPI QR payment settlement alongside cash, card, and guest wallet balances.',
  },
  {
    category: 'Security',
    question: 'How is staff access isolated across roles?',
    answer:
      'RestoCraft enforces strict role-based access control on both the server and client. Chefs access Kitchen Display and Menu availability, Waiters access Waiter Service, Tables, and POS intake, Cashiers handle billing, and only the immutable Owner account controls billing plans and team governance.',
  },
  {
    category: 'Security',
    question: 'Can dining guests view their order history or delete their account?',
    answer:
      'Yes. Guests who sign in with Google on the QR menu or Customer Portal can review past orders, track wallet credits, submit feedback or complaints, and permanently delete their guest profile anytime.',
  },
  {
    category: 'POS & KDS',
    question: 'What happens if restaurant Wi-Fi drops briefly during peak dinner service?',
    answer:
      'Kitchen Display and Waiter Service automatically reconnect to Socket.IO and run background 5-second synchronization alongside a dedicated manual Refresh button so zero tickets are lost.',
  },
  {
    category: 'POS & KDS',
    question: 'Do 80mm thermal receipt and KOT printers work without custom drivers?',
    answer:
      'Yes. RestoCraft renders formatted 80mm thermal billing receipts and kitchen pass tickets straight through standard browser USB/LAN print dialogs across Windows, Android tablets, and macOS.',
  },
  {
    category: 'Billing & Plans',
    question: 'Can cashiers track opening drawer cash, UPI totals, and shift handovers?',
    answer:
      'Yes. Built-in Cash Register Shift audits track opening float, cash sales, UPI/card settlements, petty expenses, and expected vs actual drawer totals on every shift close.',
  },
  {
    category: 'Platform',
    question: 'Does RestoCraft publish a website and XML sitemap for each restaurant?',
    answer:
      'Yes. Every restaurant receives a public 5-page SEO storefront with custom subdomain support, Schema.org restaurant markup, OpenGraph metadata, and an automatic XML sitemap.',
  },
];

export const PLATFORM_PUBLIC_PAGES: PlatformPageSeoSpec[] = [
  {
    key: 'home',
    path: '/',
    aliases: ['/landing'],
    title: 'RestoCraft — Multi-Branch Restaurant Management & Automation SaaS',
    description:
      'Run QR table ordering, GST POS billing, Kitchen Display queues, waiter service, recipe inventory, and multi-branch financials from one platform.',
    keywords:
      'restaurant management software india, qr table ordering system, kitchen display system, gst restaurant pos, multi-branch restaurant saas',
    changefreq: 'daily',
    priority: '1.0',
    includeInSitemap: true,
    robotsIndex: true,
    schemaType: 'SoftwareApplication',
  },
  {
    key: 'features',
    path: '/features',
    title: 'Features & Modules — RestoCraft Restaurant Operating System',
    description:
      'Explore RestoCraft modules: GST POS billing, live Kitchen Display (KDS), Waiter Service alerts, QR table menus, recipe stock control, CRM wallets, and AI advisor.',
    keywords:
      'restaurant pos features, kds kitchen display, waiter pickup app, recipe inventory deduction, restaurant crm loyalty',
    changefreq: 'weekly',
    priority: '0.9',
    includeInSitemap: true,
    robotsIndex: true,
    schemaType: 'WebPage',
  },
  {
    key: 'solutions',
    path: '/solutions',
    title: 'Hospitality Solutions — Fine Dining, QSR, Cafes & Cloud Kitchens',
    description:
      'See how RestoCraft adapts to fine dining rooms, fast-casual cafes, cloud kitchens, and multi-city hospitality groups with tailored workflows.',
    keywords:
      'fine dining pos software, qsr cafe ordering system, cloud kitchen kds software, multi branch restaurant solution',
    changefreq: 'weekly',
    priority: '0.88',
    includeInSitemap: true,
    robotsIndex: true,
    schemaType: 'WebPage',
  },
  {
    key: 'integrations',
    path: '/integrations',
    title: 'Integrations & Hardware — UPI, Printers, WhatsApp & Custom Domains',
    description:
      'Connect RestoCraft with UPI QR payments, 80mm thermal POS printers, WhatsApp Business chat, Google Sign-In, Voice Soundbox alerts, and custom domains.',
    keywords:
      'restaurant pos thermal printer, upi qr restaurant billing, whatsapp restaurant ordering, custom domain restaurant website',
    changefreq: 'weekly',
    priority: '0.82',
    includeInSitemap: true,
    robotsIndex: true,
    schemaType: 'WebPage',
  },
  {
    key: 'security',
    path: '/security',
    title: 'Security, Privacy & Tenant Isolation — RestoCraft Trust Center',
    description:
      'Learn how RestoCraft protects hospitality data with strict PostgreSQL tenant isolation, 6-role RBAC, signed HttpOnly sessions, and DPDP compliance.',
    keywords:
      'restaurant software security, multi tenant isolation, restaurant rbac access control, dpdp compliance saas',
    changefreq: 'monthly',
    priority: '0.78',
    includeInSitemap: true,
    robotsIndex: true,
    schemaType: 'WebPage',
  },
  {
    key: 'customers',
    path: '/customers',
    aliases: ['/case-studies'],
    title: 'Customer Stories & Case Studies — Restaurants Powered by RestoCraft',
    description:
      'Discover how multi-branch restaurants, neighborhood cafes, and busy dining halls reduce table turn times and kitchen errors with RestoCraft.',
    keywords:
      'restaurant software case studies, restocraft customer stories, restaurant automation results india',
    changefreq: 'weekly',
    priority: '0.82',
    includeInSitemap: true,
    robotsIndex: true,
    schemaType: 'WebPage',
  },
  {
    key: 'pricing',
    path: '/pricing',
    title: 'Pricing in INR — RestoCraft Restaurant SaaS Plans',
    description:
      'Compare transparent monthly and yearly INR plans for Starter Cafe, Growth Dining, and Enterprise Chain outlets with zero per-order commissions.',
    keywords:
      'restaurant software pricing india, pos billing plan inr, multi branch restaurant subscription, zero commission qr ordering',
    changefreq: 'weekly',
    priority: '0.9',
    includeInSitemap: true,
    robotsIndex: true,
    schemaType: 'SoftwareApplication',
  },
  {
    key: 'about',
    path: '/about',
    title: 'About RestoCraft — Built for Modern Hospitality Operations',
    description:
      'Learn how RestoCraft helps Indian and global restaurants unify dining floor service, kitchen execution, branded websites, and multi-branch analytics.',
    keywords:
      'about restocraft, hospitality technology india, restaurant automation platform, multi-tenant restaurant software',
    changefreq: 'monthly',
    priority: '0.8',
    includeInSitemap: true,
    robotsIndex: true,
    schemaType: 'AboutPage',
  },
  {
    key: 'contact',
    path: '/contact',
    title: 'Contact Sales & Support — RestoCraft',
    description:
      'Book a live RestoCraft product walkthrough, request enterprise multi-branch onboarding, or reach our hospitality support team in Bengaluru.',
    keywords:
      'contact restocraft, restaurant pos demo, hospitality software support india, enterprise restaurant onboarding',
    changefreq: 'monthly',
    priority: '0.85',
    includeInSitemap: true,
    robotsIndex: true,
    schemaType: 'ContactPage',
  },
  {
    key: 'faq',
    path: '/faq',
    title: 'Frequently Asked Questions — RestoCraft Help Center',
    description:
      'Answers on RestoCraft onboarding, GST POS billing, Kitchen Display timers, QR table menus, recipe inventory, staff roles, and subscription plans.',
    keywords:
      'restocraft faq, restaurant pos help, qr menu setup questions, kds kitchen display support',
    changefreq: 'weekly',
    priority: '0.8',
    includeInSitemap: true,
    robotsIndex: true,
    schemaType: 'FAQPage',
  },
  {
    key: 'privacy',
    path: '/privacy',
    aliases: ['/privacy-policy'],
    title: 'Privacy Policy — RestoCraft',
    description:
      'Read how RestoCraft collects, isolates, encrypts, and protects restaurant workspace records, guest QR order data, and authentication sessions.',
    keywords:
      'restocraft privacy policy, restaurant data protection, guest order privacy, dpdp compliance',
    changefreq: 'monthly',
    priority: '0.6',
    includeInSitemap: true,
    robotsIndex: true,
    schemaType: 'WebPage',
  },
  {
    key: 'terms',
    path: '/terms',
    aliases: ['/terms-of-service'],
    title: 'Terms & Conditions — RestoCraft',
    description:
      'Review the RestoCraft SaaS Terms & Conditions covering workspace ownership, subscription billing, acceptable use, data isolation, and uptime.',
    keywords:
      'restocraft terms and conditions, saas terms of service, restaurant software agreement',
    changefreq: 'monthly',
    priority: '0.6',
    includeInSitemap: true,
    robotsIndex: true,
    schemaType: 'WebPage',
  },
  {
    key: 'refund',
    path: '/refund-policy',
    title: 'Refund & Cancellation Policy — RestoCraft',
    description:
      'Understand RestoCraft subscription cancellations, 14-day onboarding review eligibility, plan upgrades, and partner restaurant guest order refunds.',
    keywords:
      'restocraft refund policy, subscription cancellation terms, restaurant saas billing policy',
    changefreq: 'monthly',
    priority: '0.55',
    includeInSitemap: true,
    robotsIndex: true,
    schemaType: 'WebPage',
  },
  {
    key: 'cookie',
    path: '/cookie-policy',
    title: 'Cookie & Session Policy — RestoCraft',
    description:
      'Details on how RestoCraft uses essential authentication cookies, QR guest cart storage, and theme preferences with zero invasive ad tracking.',
    keywords:
      'restocraft cookie policy, restaurant website cookies, session security storage',
    changefreq: 'monthly',
    priority: '0.5',
    includeInSitemap: true,
    robotsIndex: true,
    schemaType: 'WebPage',
  },
  {
    key: 'customer',
    path: '/customer',
    title: 'Dining Customer Portal — RestoCraft Partner Restaurants',
    description:
      'Browse partner restaurants, open your table QR menu, book dining reservations, and track your loyalty rewards in the RestoCraft Customer Portal.',
    keywords:
      'restaurant customer portal, scan table qr menu, book restaurant table, dining loyalty points',
    changefreq: 'weekly',
    priority: '0.75',
    includeInSitemap: true,
    robotsIndex: true,
    schemaType: 'WebPage',
  },
  {
    key: 'create_shop',
    path: '/create-shop',
    title: 'Restaurant Website & Custom Subdomain Studio — RestoCraft',
    description:
      'Launch a custom subdomain storefront and downloadable QR standee for your restaurant brand with RestoCraft.',
    keywords:
      'restaurant website builder, custom restaurant subdomain, qr menu standee generator',
    changefreq: 'weekly',
    priority: '0.75',
    includeInSitemap: true,
    robotsIndex: true,
    schemaType: 'WebPage',
  },
  {
    key: 'login',
    path: '/login',
    title: 'Owner & Staff Sign In — RestoCraft',
    description:
      'Sign in to your RestoCraft restaurant workspace to manage POS billing, Kitchen Display, Waiter Service, tables, and analytics.',
    keywords: 'restocraft login, restaurant staff portal sign in, pos workspace login',
    changefreq: 'monthly',
    priority: '0.5',
    includeInSitemap: true,
    robotsIndex: true,
    schemaType: 'WebPage',
  },
  {
    key: 'register',
    path: '/register',
    title: 'Register Your Restaurant — Start on RestoCraft',
    description:
      'Create your multi-branch RestoCraft restaurant workspace in minutes with POS, Kitchen Display, Waiter Service, and QR ordering included.',
    keywords: 'register restaurant software, create restaurant pos account, start restocraft',
    changefreq: 'monthly',
    priority: '0.8',
    includeInSitemap: true,
    robotsIndex: true,
    schemaType: 'WebPage',
  },
];

const PAGE_BY_KEY = new Map<PlatformPageKey, PlatformPageSeoSpec>(
  PLATFORM_PUBLIC_PAGES.map((page) => [page.key, page])
);

export function resolvePlatformPageFromPath(pathname: string): PlatformPageSeoSpec | null {
  const clean = ((pathname || '/').split('?')[0].replace(/\/+$/, '') || '/').toLowerCase();
  for (const spec of PLATFORM_PUBLIC_PAGES) {
    if (spec.path === clean) return spec;
    if (spec.aliases?.includes(clean)) return spec;
  }
  return null;
}

export function getPlatformPageSeoSpec(key: PlatformPageKey): PlatformPageSeoSpec {
  return PAGE_BY_KEY.get(key) || PLATFORM_PUBLIC_PAGES[0];
}

export function buildPlatformJsonLd(
  spec: PlatformPageSeoSpec,
  origin: string
): Record<string, unknown> {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const pageUrl = `${cleanOrigin}${spec.path}`;

  const organizationRef = {
    '@type': 'Organization',
    name: 'RestoCraft',
    url: cleanOrigin,
    email: 'support@restocraft.in',
    address: {
      '@type': 'PostalAddress',
      streetAddress: '100 Feet Road, Indiranagar',
      addressLocality: 'Bengaluru',
      addressRegion: 'Karnataka',
      postalCode: '560038',
      addressCountry: 'IN',
    },
  };

  if (spec.schemaType === 'FAQPage') {
    return {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      name: spec.title,
      url: pageUrl,
      mainEntity: PLATFORM_FAQ_ITEMS.map((item) => ({
        '@type': 'Question',
        name: item.question,
        acceptedAnswer: {
          '@type': 'Answer',
          text: item.answer,
        },
      })),
    };
  }

  if (spec.schemaType === 'SoftwareApplication') {
    return {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: 'RestoCraft',
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web, Android, iOS',
      url: pageUrl,
      description: spec.description,
      provider: organizationRef,
      offers: {
        '@type': 'AggregateOffer',
        priceCurrency: 'INR',
        lowPrice: '2499',
        highPrice: '14999',
        offerCount: '3',
      },
    };
  }

  return {
    '@context': 'https://schema.org',
    '@type': spec.schemaType,
    name: spec.title,
    url: pageUrl,
    description: spec.description,
    isPartOf: {
      '@type': 'WebSite',
      name: 'RestoCraft',
      url: cleanOrigin,
    },
    breadcrumb:
      spec.path === '/'
        ? undefined
        : {
            '@type': 'BreadcrumbList',
            itemListElement: [
              {
                '@type': 'ListItem',
                position: 1,
                name: 'Home',
                item: cleanOrigin,
              },
              {
                '@type': 'ListItem',
                position: 2,
                name: spec.title.split('—')[0].trim(),
                item: pageUrl,
              },
            ],
          },
    publisher: organizationRef,
  };
}

export function buildPlatformSitemapXml(
  origin: string,
  restaurantSlugs: string[] = []
): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const nowIso = new Date().toISOString().slice(0, 10);

  const platformUrls = PLATFORM_PUBLIC_PAGES.filter((p) => p.includeInSitemap).map(
    (page) => `  <url>
    <loc>${escapeHtmlAttr(`${cleanOrigin}${page.path}`)}</loc>
    <lastmod>${nowIso}</lastmod>
    <changefreq>${page.changefreq}</changefreq>
    <priority>${page.priority}</priority>
  </url>`
  );

  const siteUrls = restaurantSlugs
    .filter((slug) => /^[a-z0-9][a-z0-9-]{0,79}$/.test(slug))
    .map(
      (slug) => `  <url>
    <loc>${escapeHtmlAttr(`${cleanOrigin}/shop/${encodeURIComponent(slug)}`)}</loc>
    <lastmod>${nowIso}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.7</priority>
  </url>`
    );

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...platformUrls,
    ...siteUrls,
    '</urlset>',
  ].join('\n');
}
