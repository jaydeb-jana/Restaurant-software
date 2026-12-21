import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_WEBSITE_FRONT_IMAGE,
  WEBSITE_PAGES,
  buildCategoryChapterSummaries,
  buildEditorialGallery,
  buildFullWebsiteGallery,
  buildGoogleMapsDirectionsUrl,
  buildHeroEyebrow,
  buildHomeDiningFacts,
  buildHomeExperiencePillars,
  buildHomeFaqItems,
  buildPrivacyPolicySections,
  buildRestaurantJsonLd,
  buildRestaurantSeoMeta,
  buildRestaurantSitemapPath,
  buildRestaurantSitemapUrl,
  buildRestaurantSitemapXml,
  buildRestaurantWebsitePath,
  buildRestaurantWebsiteUrl,
  buildStoryEditorialContent,
  extractGoogleVerificationCode,
  filterPublicMenuItems,
  formatCouponBenefit,
  formatWebsiteSlugInput,
  getReadableTextOnHex,
  normalizeGoogleTagId,
  normalizeWebsitePageKey,
  resolveRestaurantFrontImage,
  sanitizeBrandHex,
  sanitizePublicWebsiteDescription,
  sanitizeWebsiteSlug,
  selectSignatureDishes,
  validateWebsiteReservationInput,
  validateWebsiteSlug,
  type PublicRestaurantSitePayload,
  type PublicSiteMenuItem,
} from './restaurant-website';

const SAMPLE_ITEMS: PublicSiteMenuItem[] = [
  {
    id: 1,
    categoryId: 10,
    categoryName: 'Biryani',
    name: 'Kolkata Chicken Dum Biryani',
    description: 'Fragrant saffron basmati with slow-cooked chicken and potato',
    priceInr: 320,
    imageUrl: '/img/biryani.jpg',
    dietaryType: 'non_veg',
    allergens: ['Dairy'],
    ingredientsSummary: 'Basmati rice, chicken, saffron',
    variants: [{ name: 'Regular', priceDelta: 0 }],
    isFeatured: true,
    isBestseller: true,
    prepTimeMins: 20,
    availabilityStatus: 'available',
  },
  {
    id: 2,
    categoryId: 11,
    categoryName: 'Starters',
    name: 'Smoked Paneer Tikka',
    description: 'Char-grilled cottage cheese marinated in spiced hung curd',
    priceInr: 260,
    imageUrl: '/img/paneer.jpg',
    dietaryType: 'veg',
    allergens: ['Dairy'],
    ingredientsSummary: 'Paneer, bell peppers, Kashmiri chilli',
    variants: [],
    isFeatured: false,
    isBestseller: true,
    prepTimeMins: 15,
    availabilityStatus: 'available',
  },
  {
    id: 3,
    categoryId: 11,
    categoryName: 'Starters',
    name: 'Crispy Corn Salt & Pepper',
    description: 'Golden sweet corn kernels tossed with spring onion',
    priceInr: 190,
    imageUrl: '',
    dietaryType: 'vegan',
    allergens: [],
    ingredientsSummary: 'Sweet corn, scallion, pepper',
    variants: [],
    isFeatured: false,
    isBestseller: false,
    prepTimeMins: 12,
    availabilityStatus: 'available',
  },
];

const SAMPLE_SITE: PublicRestaurantSitePayload = {
  found: true,
  restaurant: {
    id: 1,
    slug: 'dada-boudi',
    name: 'Dada Boudi',
    tagline: '',
    description: '',
    logoUrl: '',
    coverImageUrl: '',
    brandColor: '#B45309',
    phone: '+91 98300 12345',
    address: 'Barrackpore, Kolkata',
    city: 'Kolkata',
    gstin: '19AABCU9603R1ZM',
    businessHours: '11:00 AM – 11:00 PM',
    currency: 'INR',
    onlineOrderingEnabled: true,
    taxRatePercent: 5,
    serviceChargePercent: 0,
    deliveryChargeInr: 40,
    loyaltyPointsPer100Inr: 10,
    loyaltyRedeemValueInr: 1,
    socialLinks: {},
    primaryQrToken: 'tok-1',
    customSubdomainUrl: null,
  },
  stats: {
    totalDishes: 3,
    totalCategories: 2,
    totalTables: 8,
    availableTablesNow: 5,
    totalSeats: 32,
    diningRoomCount: 2,
    averageRating: 4.8,
    averageFoodRating: 4.9,
    averageServiceRating: 4.7,
    reviewCount: 12,
    vegDishCount: 2,
    nonVegDishCount: 1,
    eggDishCount: 0,
    minDishPriceInr: 190,
    maxDishPriceInr: 320,
    avgPrepTimeMins: 16,
    completedOrderCount: 42,
    teamCount: 6,
    branchCount: 2,
  },
  branches: [
    {
      id: 1,
      name: 'Barrackpore Flagship',
      city: 'Kolkata',
      address: 'SN Banerjee Road, Barrackpore',
      phone: '+91 98300 12345',
      openingHours: '11:00 AM – 11:00 PM',
      managerName: 'Rohan Sen',
    },
    {
      id: 2,
      name: 'Salt Lake Bistro',
      city: 'Kolkata',
      address: 'Sector V, Salt Lake',
      phone: '+91 98300 54321',
      openingHours: '12:00 PM – 11:00 PM',
      managerName: '',
    },
  ],
  categories: [],
  menuItems: SAMPLE_ITEMS,
  diningZones: [
    { name: 'Main Hall', description: '', tableCount: 5, availableTablesNow: 3, totalSeats: 20 },
    { name: 'Window', description: '', tableCount: 3, availableTablesNow: 2, totalSeats: 12 },
  ],
  activeCoupons: [
    {
      id: 1,
      code: 'WELCOME15',
      title: 'Welcome Dining Privilege',
      discountType: 'percentage',
      discountValue: 15,
      minOrderInr: 500,
      maxDiscountInr: 250,
      isFirstOrderOnly: true,
      expiresAt: '2027-12-31',
    },
  ],
  topOrderedDishes: [{ menuItemId: 3, name: 'Crispy Corn Salt & Pepper', orderCount: 18 }],
  reviews: [],
};

test('website page routing and canonical URL builders generate all 6 pages cleanly', () => {
  assert.equal(WEBSITE_PAGES.length, 6);
  assert.deepEqual(
    WEBSITE_PAGES.map((p) => p.key),
    ['home', 'menu', 'gallery', 'about', 'contact', 'privacy']
  );
  assert.equal(buildRestaurantWebsitePath('dada-boudi', 'home'), '/shop/dada-boudi');
  assert.equal(buildRestaurantWebsitePath('dada-boudi', 'menu'), '/shop/dada-boudi/menu');
  assert.equal(buildRestaurantWebsitePath('dada-boudi', 'gallery'), '/shop/dada-boudi/gallery');
  assert.equal(buildRestaurantWebsitePath('dada-boudi', 'about'), '/shop/dada-boudi/about');
  assert.equal(buildRestaurantWebsitePath('dada-boudi', 'contact'), '/shop/dada-boudi/contact');
  assert.equal(buildRestaurantWebsitePath('dada-boudi', 'privacy'), '/shop/dada-boudi/privacy');
  assert.equal(
    buildRestaurantWebsiteUrl('dada-boudi', 'menu', 'https://example.com/'),
    'https://example.com/shop/dada-boudi/menu'
  );
  assert.equal(normalizeWebsitePageKey('photos'), 'gallery');
  assert.equal(normalizeWebsitePageKey('gallery'), 'gallery');
  assert.equal(normalizeWebsitePageKey('story'), 'about');
  assert.equal(normalizeWebsitePageKey('reservations'), 'contact');
  assert.equal(normalizeWebsitePageKey('privacy'), 'privacy');
  assert.equal(normalizeWebsitePageKey('unknown'), 'home');
});

test('brand color sanitization and contrast calculation keep buttons readable', () => {
  assert.equal(sanitizeBrandHex('#B45309'), '#B45309');
  assert.equal(sanitizeBrandHex('javascript:alert(1)'), '#B45309');
  assert.equal(getReadableTextOnHex('#B45309'), '#FFFFFF');
  assert.equal(getReadableTextOnHex('#18181B'), '#FFFFFF');
  assert.equal(getReadableTextOnHex('#FDE047'), '#18181B');
});

test('menu filtering, signature selection, gallery assembly, and maps link work accurately', () => {
  const vegOnly = filterPublicMenuItems(SAMPLE_ITEMS, {
    categoryId: 'all',
    dietary: 'veg',
    search: '',
  });
  assert.equal(vegOnly.length, 1);
  assert.equal(vegOnly[0].name, 'Smoked Paneer Tikka');

  const searchHits = filterPublicMenuItems(SAMPLE_ITEMS, {
    categoryId: 10,
    dietary: 'all',
    search: 'saffron',
  });
  assert.equal(searchHits.length, 1);

  const signatures = selectSignatureDishes(SAMPLE_ITEMS, 2);
  assert.equal(signatures[0].id, 1);
  assert.equal(signatures[1].id, 2);

  // Real order history boosts top ordered dish naturally
  const orderedBoost = selectSignatureDishes(SAMPLE_ITEMS, 3, [
    { menuItemId: 3, name: 'Crispy Corn Salt & Pepper', orderCount: 18 },
  ]);
  assert.equal(orderedBoost[0].id, 1); // bestseller + featured + image = 7
  assert.equal(orderedBoost[1].id, 3); // topOrdered (5) + bestseller(0) beats id 2 (5) via orderCount tiebreak

  const gallery = buildEditorialGallery('Dada Boudi', '/img/cover.jpg', SAMPLE_ITEMS, [
    { url: '/img/fallback1.jpg', caption: 'Ambience' },
    { url: '/img/cover.jpg', caption: 'Duplicate should be ignored' },
  ]);
  assert.equal(gallery[0].url, '/img/cover.jpg');
  assert.equal(gallery.length, 4);

  const mapsUrl = buildGoogleMapsDirectionsUrl('Dada Boudi', 'Barrackpore, Kolkata');
  assert.ok(mapsUrl.startsWith('https://www.google.com/maps/search/?api=1&query='));
  assert.ok(mapsUrl.includes('Dada%20Boudi'));
});

test('validateWebsiteReservationInput enforces valid contact, party size, and non-past dates', () => {
  assert.equal(
    validateWebsiteReservationInput({
      customerName: 'Aarav Sen',
      customerPhone: '+91 98765 43210',
      guestCount: 4,
      reservationDate: '2026-12-12',
      startTime: '19:30',
      todayIso: '2026-12-11',
    }).ok,
    true
  );

  const pastDate = validateWebsiteReservationInput({
    customerName: 'Aarav Sen',
    customerPhone: '9876543210',
    guestCount: 4,
    reservationDate: '2026-12-10',
    startTime: '19:30',
    todayIso: '2026-12-11',
  });
  assert.equal(pastDate.ok, false);

  const badParty = validateWebsiteReservationInput({
    customerName: 'Aarav Sen',
    customerPhone: '9876543210',
    guestCount: 25,
    reservationDate: '2026-12-12',
    startTime: '19:30',
    todayIso: '2026-12-11',
  });
  assert.equal(badParty.ok, false);
});

test('public website description sanitizer and hero eyebrow deduplicate city and hide internal workspace boilerplate', () => {
  assert.equal(
    sanitizePublicWebsiteDescription(
      'Official RasoiOS workspace for Velvet Saffron House.',
      'Seasonal craft and warm hospitality.'
    ),
    'Seasonal craft and warm hospitality.'
  );
  assert.equal(
    sanitizePublicWebsiteDescription(
      'Family-run wood-fired kitchen in Park Street.',
      'Fallback'
    ),
    'Family-run wood-fired kitchen in Park Street.'
  );
  assert.equal(
    buildHeroEyebrow('Kolkata', 'Kolkata Culinary Hospitality'),
    'Kolkata Culinary Hospitality'
  );
  assert.equal(
    buildHeroEyebrow('Kolkata', 'Modern Heritage Dining'),
    'Kolkata · Modern Heritage Dining'
  );
});

test('privacy policy routing, 10-chapter policy builder, and story text builder tailor copy to each restaurant', () => {
  assert.equal(normalizeWebsitePageKey('privacy'), 'privacy');
  assert.equal(normalizeWebsitePageKey('privacy-policy'), 'privacy');
  assert.equal(buildRestaurantWebsitePath('dada-boudi', 'privacy'), '/shop/dada-boudi/privacy');

  const sections = buildPrivacyPolicySections({
    name: 'Dada Boudi',
    address: 'Barrackpore, Kolkata',
    phone: '+91 98300 12345',
    gstin: '19AABCU9603R1ZM',
    onlineOrderingEnabled: true,
    loyaltyPointsPer100Inr: 10,
    loyaltyRedeemValueInr: 1,
    branchCount: 2,
  });
  assert.equal(sections.length, 10);
  assert.ok(sections[0].summary.includes('Dada Boudi'));
  assert.ok(sections[0].points[0].includes('2 active dining outlets'));
  assert.ok(sections[7].points[0].includes('19AABCU9603R1ZM'));
  assert.ok(sections[9].points[3].includes('+91 98300 12345'));

  const story = buildStoryEditorialContent(SAMPLE_SITE);
  assert.equal(story.leadParagraphs.length, 3);
  assert.equal(story.kitchenPillars.length, 4);
  assert.equal(story.dailyRhythm.length, 3);
  assert.equal(story.commitments.length, 4);
  assert.ok(story.leadParagraphs[0].includes('Dada Boudi'));
  assert.ok(story.kitchenPillars[1].body.includes('16 minutes'));
});

test('home menu chapters, pillars, dining facts ledger, coupons, and FAQs hydrate from real restaurant data', () => {
  const chapters = buildCategoryChapterSummaries(
    [
      { id: 10, name: 'Biryani', description: 'Slow-sealed aromatic rice', menuPeriod: 'all_day' },
      { id: 11, name: 'Starters', description: '', menuPeriod: 'all_day' },
      { id: 12, name: 'Empty Category', description: '', menuPeriod: 'all_day' },
    ],
    SAMPLE_ITEMS
  );
  assert.equal(chapters.length, 2);
  assert.equal(chapters[0].name, 'Biryani');
  assert.equal(chapters[0].itemCount, 1);
  assert.equal(chapters[0].startingPriceInr, 320);
  assert.equal(chapters[1].name, 'Starters');
  assert.equal(chapters[1].itemCount, 2);
  assert.equal(chapters[1].startingPriceInr, 190);

  const pillars = buildHomeExperiencePillars(SAMPLE_SITE);
  assert.equal(pillars.length, 3);
  assert.ok(pillars[0].body.includes('3 live menu dishes'));
  assert.ok(pillars[0].body.includes('16 mins'));
  assert.ok(pillars[1].body.includes('5 tables open right now'));
  assert.ok(pillars[2].body.includes('10 loyalty points per ₹100'));

  const facts = buildHomeDiningFacts(SAMPLE_SITE);
  assert.ok(facts.some((f) => f.label === 'Menu Price Range' && f.value === '₹190 – ₹320'));
  assert.ok(facts.some((f) => f.label === 'Live Dining Floor' && f.value === '5 of 8 tables open now'));
  assert.ok(facts.some((f) => f.label === 'Billing & Taxes' && f.value.includes('No service charge')));
  assert.ok(facts.some((f) => f.label === 'Guest Loyalty Rewards' && f.value === '10 pts per ₹100'));
  assert.ok(facts.some((f) => f.label === 'Live Track Record' && f.value.includes('42 guest orders')));

  assert.equal(formatCouponBenefit(SAMPLE_SITE.activeCoupons[0]), '15% OFF');
  assert.equal(
    formatCouponBenefit({ ...SAMPLE_SITE.activeCoupons[0], discountType: 'fixed', discountValue: 150 }),
    '₹150 OFF'
  );

  const faqs = buildHomeFaqItems(SAMPLE_SITE);
  assert.equal(faqs.length, 5);
  assert.ok(faqs[0].answer.includes('2 active outlets'));
  assert.ok(faqs[1].answer.includes('₹190 to ₹320'));
  assert.ok(faqs[2].answer.includes('Main Hall, Window'));
  assert.ok(faqs[3].answer.includes('19AABCU9603R1ZM'));
  assert.ok(faqs[4].answer.includes('WELCOME15'));
});

test('front image resolution, full gallery assembly, automatic sitemap XML, Google tags, and SEO JSON-LD work cleanly', () => {
  assert.equal(resolveRestaurantFrontImage(''), DEFAULT_WEBSITE_FRONT_IMAGE);
  assert.equal(
    resolveRestaurantFrontImage('/src/assets/images/hero_restaurant_interior_1796816384229.jpg'),
    DEFAULT_WEBSITE_FRONT_IMAGE
  );
  assert.equal(
    resolveRestaurantFrontImage('data:image/jpeg;base64,/9j/custom'),
    'data:image/jpeg;base64,/9j/custom'
  );

  const fullGallery = buildFullWebsiteGallery({
    restaurantName: 'Dada Boudi',
    coverImageUrl: 'data:image/jpeg;base64,/9j/front',
    uploadedImages: [
      { id: 'u1', url: 'data:image/jpeg;base64,/9j/hall', caption: 'Main Dining Hall', category: 'Ambience' },
      { id: 'u2', url: 'data:image/jpeg;base64,/9j/front', caption: 'Duplicate should dedupe', category: 'Ambience' },
    ],
    menuItems: SAMPLE_ITEMS,
    fallbacks: [{ url: '/img/fb.jpg', caption: 'Fallback', category: 'Ambience' }],
  });
  assert.equal(fullGallery[0].id, 'u1');
  assert.equal(fullGallery[0].kind, 'uploaded');
  assert.equal(fullGallery.filter((p) => p.url === 'data:image/jpeg;base64,/9j/front').length, 1);

  assert.equal(normalizeGoogleTagId('g-abc123456'), 'G-ABC123456');
  assert.equal(normalizeGoogleTagId('AW-123456789'), 'AW-123456789');
  assert.equal(normalizeGoogleTagId('<script>alert(1)</script>'), null);
  assert.equal(normalizeGoogleTagId(''), '');

  assert.equal(
    extractGoogleVerificationCode('<meta name="google-site-verification" content="AbCdEf12345678_-" />'),
    'AbCdEf12345678_-'
  );
  assert.equal(extractGoogleVerificationCode('RawCode_1234567890'), 'RawCode_1234567890');
  assert.equal(extractGoogleVerificationCode('bad<tag>code'), null);

  assert.equal(buildRestaurantSitemapPath('dada-boudi'), '/shop/dada-boudi/sitemap.xml');
  assert.equal(
    buildRestaurantSitemapUrl('dada-boudi', 'https://example.com/'),
    'https://example.com/shop/dada-boudi/sitemap.xml'
  );

  const xml = buildRestaurantSitemapXml('dada-boudi', 'https://example.com', '2026-12-12');
  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
  assert.ok(xml.includes('<loc>https://example.com/shop/dada-boudi</loc>'));
  assert.ok(xml.includes('<loc>https://example.com/shop/dada-boudi/gallery</loc>'));
  assert.ok(xml.includes('<loc>https://example.com/shop/dada-boudi/privacy</loc>'));
  assert.equal((xml.match(/<url>/g) || []).length, 6);

  const seo = buildRestaurantSeoMeta({
    restaurant: {
      ...SAMPLE_SITE.restaurant,
      seo: {
        metaTitle: 'Dada Boudi Biryani · Barrackpore',
        metaDescription: 'Authentic Kolkata Dum Biryani & dining room.',
        keywords: 'biryani, barrackpore, kolkata dining',
        googleTagId: 'G-TEST12345',
        googleSiteVerification: 'VerifyToken_123456',
      },
    },
    page: 'home',
    origin: 'https://example.com',
  });
  assert.equal(seo.title, 'Dada Boudi Biryani · Barrackpore');
  assert.equal(seo.description, 'Authentic Kolkata Dum Biryani & dining room.');
  assert.equal(seo.keywords, 'biryani, barrackpore, kolkata dining');
  assert.equal(seo.googleTagId, 'G-TEST12345');
  assert.equal(seo.googleSiteVerification, 'VerifyToken_123456');
  assert.equal(seo.sitemapUrl, 'https://example.com/shop/dada-boudi/sitemap.xml');

  const menuSeo = buildRestaurantSeoMeta({
    restaurant: {
      ...SAMPLE_SITE.restaurant,
      seo: {
        metaTitle: 'Custom Home Title Only',
        metaDescription: 'Custom Home Desc Only',
        keywords: 'custom-home-keyword-only',
        googleSiteVerification: 'VerifyToken_123456',
      },
    },
    page: 'menu',
    origin: 'https://example.com',
  });
  assert.equal(menuSeo.title, 'Menu · Dada Boudi (Kolkata)');
  assert.ok(!menuSeo.title.includes('Custom Home Title Only'));
  assert.ok(!menuSeo.description.includes('Custom Home Desc Only'));
  assert.ok(!menuSeo.keywords.includes('custom-home-keyword-only'));
  assert.equal(menuSeo.googleSiteVerification, 'VerifyToken_123456');

  const ld = buildRestaurantJsonLd(SAMPLE_SITE, 'https://example.com');
  assert.equal(ld['@type'], 'Restaurant');
  assert.equal(ld.name, 'Dada Boudi');
  assert.equal(ld.hasMenu, 'https://example.com/shop/dada-boudi/menu');
});

test('website slug formatting, sanitization, and reserved-path validation work safely', () => {
  assert.equal(formatWebsiteSlugInput('Arventa Ventures! 05'), 'arventa-ventures-05');
  assert.equal(sanitizeWebsiteSlug('--Spice--House--'), 'spice-house');
  assert.deepEqual(validateWebsiteSlug('Saffron Courtyard'), {
    ok: true,
    slug: 'saffron-courtyard',
  });
  assert.equal(validateWebsiteSlug('ab').ok, false);
  assert.equal(validateWebsiteSlug('admin').ok, false);
  assert.equal(validateWebsiteSlug('login').ok, false);
});


