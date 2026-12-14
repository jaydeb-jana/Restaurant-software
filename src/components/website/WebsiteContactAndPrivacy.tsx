import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Copy,
  ExternalLink,
  MapPin,
  MessageCircle,
  Phone,
  Send,
  ShieldCheck,
  UtensilsCrossed,
} from 'lucide-react';
import {
  buildGoogleMapsDirectionsUrl,
  buildPrivacyPolicySections,
  buildRestaurantWebsitePath,
  getReadableTextOnHex,
  resolveRestaurantFrontImage,
  sanitizeBrandHex,
  type PublicRestaurantSitePayload,
} from '../../lib/restaurant-website';
import { buildRestaurantPublicWhatsAppUrl } from '../../lib/whatsapp-account';

const PRIVATE_DINING_IMAGE = '/src/assets/images/site_private_dining_1797008831875.jpg';
const CRAFT_LOUNGE_IMAGE = '/src/assets/images/site_craft_lounge_1797009773505.jpg';
const LUXURY_HERO_IMAGE = '/src/assets/images/site_luxury_hero_dining_1797009772729.jpg';

const INQUIRY_TOPICS = [
  { id: 'General Inquiry', label: 'General Inquiry', hint: 'Menu, seating & visits' },
  {
    id: 'Private Events & Catering',
    label: 'Private Events',
    hint: 'Celebrations & catering',
  },
  { id: 'Group Dining', label: 'Group Dining', hint: 'Parties of 8+ guests' },
  { id: 'Feedback', label: 'Feedback', hint: 'Share your experience' },
] as const;

type InquiryTopicId = (typeof INQUIRY_TOPICS)[number]['id'];

/**
 * Page 5: Elevated Luxury Hospitality Contact & Concierge Page (/site/:slug/contact)
 */
export function WebsiteContactPage({ site }: { site: PublicRestaurantSitePayload }) {
  const { restaurant, stats } = site;
  const accent = sanitizeBrandHex(restaurant.brandColor);
  const accentText = getReadableTextOnHex(accent);
  const whatsappUrl = buildRestaurantPublicWhatsAppUrl({
    whatsapp: restaurant.whatsapp,
    fallbackPhone: restaurant.phone,
    restaurantName: restaurant.name,
  });
  const mapsUrl = buildGoogleMapsDirectionsUrl(restaurant.name, restaurant.address);
  const telHref = restaurant.phone ? `tel:${restaurant.phone.replace(/[^+\d]/g, '')}` : '';
  const privacyPath = buildRestaurantWebsitePath(restaurant.slug, 'privacy');

  const [senderName, setSenderName] = useState('');
  const [senderContact, setSenderContact] = useState('');
  const [topic, setTopic] = useState<InquiryTopicId>('General Inquiry');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [sentSummary, setSentSummary] = useState<{
    senderName: string;
    topic: InquiryTopicId;
  } | null>(null);
  const [copiedAddr, setCopiedAddr] = useState(false);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);

  const faqs = useMemo(
    () => [
      {
        q: `What are the dining hours at ${restaurant.name}?`,
        a: restaurant.businessHours
          ? `Our kitchen and dining room welcome guests during ${restaurant.businessHours}. Walk-ins are warmly welcomed every day, and you can message our desk below for larger group visits.`
          : `Our dining room welcomes walk-in guests and planned family gatherings daily. Reach our desk directly or write to us below for group seating.`,
      },
      {
        q: 'How can I host a private celebration or group dinner?',
        a:
          stats.totalSeats > 0
            ? `With ${stats.totalTables} tables and ${stats.totalSeats} total seats across our dining spaces, we gladly coordinate birthdays, family feasts, and corporate dinners. Select "Private Events" or "Group Dining" above and our manager will reply directly.`
            : 'We welcome family celebrations, private dinners, and bespoke catering requests. Choose "Private Events" in the inquiry form above and our team will coordinate every detail.',
      },
      {
        q: 'Can I preview your live menu and dietary options before visiting?',
        a: `Yes — our live menu showcases ${stats.totalDishes > 0 ? `all ${stats.totalDishes} freshly prepared dishes` : 'all seasonal dishes'} with Vegetarian, Non-Veg, Egg, and Vegan filters, plus portion pricing and preparation times.`,
      },
      {
        q: 'How is my personal contact information protected?',
        a: `Any name, phone number, or message you share is used strictly to answer your inquiry or assist your dining visit and is never sold or shared with third-party advertisers. You can review our full Privacy Policy anytime.`,
        showPrivacyLink: true,
      },
    ],
    [restaurant.name, restaurant.businessHours, stats.totalDishes, stats.totalSeats, stats.totalTables]
  );

  async function handleCopyAddress() {
    if (!restaurant.address) return;
    try {
      await navigator.clipboard.writeText(restaurant.address);
      setCopiedAddr(true);
      setTimeout(() => setCopiedAddr(false), 2000);
    } catch {
      // Ignore clipboard fallback
    }
  }

  async function handleContactSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await fetch(`/api/public/site/${encodeURIComponent(restaurant.slug)}/contact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          senderName: senderName.trim(),
          senderContact: senderContact.trim(),
          topic,
          message: message.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Could not send message.');
      }
      setSentSummary({ senderName: senderName.trim(), topic });
      setMessage('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to send your message right now.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div data-testid="website-page-contact">
      {/* Section 1: Atmospheric Editorial Contact Masthead */}
      <section className="relative bg-[#141210] text-white overflow-hidden">
        <div className="absolute inset-0">
          <img
            src={PRIVATE_DINING_IMAGE}
            alt={`Hospitality desk at ${restaurant.name}`}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-center opacity-40"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#141210] via-[#141210]/72 to-[#141210]/65" />
          <div className="absolute inset-0 bg-gradient-to-r from-[#141210]/85 via-[#141210]/35 to-transparent" />
        </div>

        <div className="relative max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-28 sm:pt-36 pb-16 flex flex-col lg:flex-row lg:items-end justify-between gap-8">
          <div className="space-y-4 max-w-2xl">
            <div className="flex items-center gap-3 text-xs sm:text-sm font-medium text-stone-200/90">
              <span
                aria-hidden="true"
                className="w-7 h-[1.5px] shrink-0"
                style={{ backgroundColor: accent }}
              />
              <span className="font-editorial italic text-sm sm:text-base text-stone-200">
                Concierge &amp; hospitality desk
              </span>
            </div>
            <h1 className="font-editorial text-4xl sm:text-5xl lg:text-[3.4rem] font-semibold text-white leading-[1.08]">
              Visit or write to {restaurant.name}
            </h1>
            <p className="text-sm sm:text-base text-stone-300 leading-relaxed max-w-xl">
              Reach our management desk for private dining rooms, family celebrations, bespoke
              catering, or directions to our tables.
            </p>
          </div>

          {/* Direct Quick-Connect Actions */}
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {telHref && (
              <a
                href={telHref}
                className="min-h-[46px] px-5 py-2.5 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-opacity hover:opacity-92 whitespace-nowrap"
                style={{ backgroundColor: accent, color: accentText }}
              >
                <Phone className="w-4 h-4 shrink-0" />
                <span>Call Desk</span>
              </a>
            )}
            {whatsappUrl && (
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[46px] px-5 py-2.5 rounded-lg bg-white/10 hover:bg-white/20 backdrop-blur-sm border border-white/25 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                <MessageCircle className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>WhatsApp</span>
              </a>
            )}
            {mapsUrl && (
              <a
                href={mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[46px] px-5 py-2.5 rounded-lg bg-white/10 hover:bg-white/20 backdrop-blur-sm border border-white/25 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                <MapPin className="w-4 h-4 text-stone-300 shrink-0" />
                <span>Directions</span>
              </a>
            )}
          </div>
        </div>
      </section>

      {/* Main Content Container */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-14 lg:py-20 space-y-16 lg:space-y-20">
        {/* Section 2: 3-Column Architectural Quick-Connect Cards */}
        <section
          aria-label="Restaurant contact details"
          className="grid grid-cols-1 md:grid-cols-3 gap-6"
        >
          {/* Card 01: Address */}
          <div className="bg-white rounded-2xl border border-stone-200/80 p-7 flex flex-col justify-between gap-5">
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs text-stone-400">
                <span className="font-mono-num">01.</span>
                <MapPin className="w-4 h-4 text-stone-400" />
              </div>
              <h2 className="font-editorial text-xl font-semibold text-stone-950">
                Dining Room Location
              </h2>
              <p className="text-sm text-stone-600 leading-relaxed">
                {restaurant.address ||
                  restaurant.city ||
                  `Welcome to ${restaurant.name}. Call our desk for landmark directions.`}
              </p>
            </div>
            <div className="pt-4 border-t border-stone-100 flex flex-wrap items-center justify-between gap-3 text-xs font-semibold">
              {mapsUrl ? (
                <a
                  href={mapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-stone-950 hover:underline"
                >
                  <span>Google Maps</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              ) : (
                <span className="text-stone-400 font-normal">Walk-ins welcome</span>
              )}
              {restaurant.address && (
                <button
                  type="button"
                  data-testid="website-contact-copy-address"
                  onClick={handleCopyAddress}
                  className="inline-flex items-center gap-1 text-stone-500 hover:text-stone-950 transition-colors"
                >
                  {copiedAddr ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      <span className="text-emerald-700">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>

          {/* Card 02: Direct Line & Concierge */}
          <div className="bg-white rounded-2xl border border-stone-200/80 p-7 flex flex-col justify-between gap-5">
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs text-stone-400">
                <span className="font-mono-num">02.</span>
                <Phone className="w-4 h-4 text-stone-400" />
              </div>
              <h2 className="font-editorial text-xl font-semibold text-stone-950">
                Direct Host Line
              </h2>
              <p className="text-sm text-stone-600 leading-relaxed">
                {restaurant.phone ? (
                  <span className="font-mono-num text-base font-semibold text-stone-950 block">
                    {restaurant.phone}
                  </span>
                ) : (
                  'Send a message below and our management team will call you back promptly.'
                )}
                {restaurant.phone && (
                  <span className="block text-xs text-stone-500 mt-1">
                    Immediate help with menu questions, takeaway, and group gatherings.
                  </span>
                )}
              </p>
            </div>
            <div className="pt-4 border-t border-stone-100 flex flex-wrap items-center gap-4 text-xs font-semibold">
              {telHref && (
                <a href={telHref} className="inline-flex items-center gap-1.5 text-stone-950 hover:underline">
                  <Phone className="w-3.5 h-3.5" />
                  <span>Call Now</span>
                </a>
              )}
              {whatsappUrl && (
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-emerald-700 hover:underline"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>WhatsApp Us</span>
                </a>
              )}
              {!telHref && !whatsappUrl && (
                <Link
                  to={buildRestaurantWebsitePath(restaurant.slug, 'menu')}
                  className="inline-flex items-center gap-1.5 text-stone-950 hover:underline"
                >
                  <span>Browse Live Menu</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              )}
            </div>
          </div>

          {/* Card 03: Hours & Credentials */}
          <div className="bg-white rounded-2xl border border-stone-200/80 p-7 flex flex-col justify-between gap-5">
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs text-stone-400">
                <span className="font-mono-num">03.</span>
                <Clock className="w-4 h-4 text-stone-400" />
              </div>
              <h2 className="font-editorial text-xl font-semibold text-stone-950">
                Service Hours
              </h2>
              <p className="text-sm font-medium text-stone-900 leading-relaxed">
                {restaurant.businessHours || 'Open Daily for Lunch & Dinner'}
              </p>
              <p className="text-xs text-stone-500 font-mono-num">
                {stats.totalTables > 0
                  ? `${stats.totalTables} tables · ${stats.totalSeats} seats`
                  : 'Walk-ins & group visits welcome'}
              </p>
            </div>
            <div className="pt-4 border-t border-stone-100 flex items-center justify-between gap-2 text-xs text-stone-500 font-mono-num">
              <span>
                {restaurant.gstin ? `GSTIN · ${restaurant.gstin}` : 'Direct Hospitality Desk'}
              </span>
            </div>
          </div>
        </section>

        {/* Section 3: Concierge Showcase + Direct Message Workspace */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
          {/* Left Showcase Column */}
          <div className="lg:col-span-5 flex flex-col justify-between gap-6">
            <div className="bg-white rounded-2xl border border-stone-200/80 overflow-hidden flex-1 flex flex-col">
              <div className="aspect-[16/10] w-full bg-stone-200 overflow-hidden">
                <img
                  src={CRAFT_LOUNGE_IMAGE}
                  alt={`Private dining and lounge at ${restaurant.name}`}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-7 flex-1 flex flex-col justify-between gap-6">
                <div className="space-y-3">
                  <div className="font-editorial italic text-sm text-stone-500">
                    Private dining &amp; celebrations
                  </div>
                  <h2 className="font-editorial text-2xl font-semibold text-stone-950 leading-snug">
                    Hosting a gathering or bespoke feast?
                  </h2>
                  <p className="text-sm text-stone-600 leading-relaxed">
                    Whether you are planning an intimate anniversary dinner, a family milestone, or
                    a corporate luncheon, our hospitality desk helps tailor seating, courses, and
                    timing directly with our kitchen.
                  </p>
                </div>

                {/* Quick Destination Links */}
                <div className="pt-5 border-t border-stone-100 space-y-2.5">
                  <Link
                    to={buildRestaurantWebsitePath(restaurant.slug, 'menu')}
                    className="group flex items-center justify-between p-3.5 rounded-xl bg-[#FAF8F4] hover:bg-[#F2EDE4] border border-stone-200/70 transition-colors"
                  >
                    <span className="inline-flex items-center gap-2.5 text-sm font-semibold text-stone-950">
                      <UtensilsCrossed className="w-4 h-4 text-stone-500 shrink-0" />
                      <span>Preview Live Menu</span>
                    </span>
                    <ArrowRight className="w-4 h-4 text-stone-400 group-hover:text-stone-900 group-hover:translate-x-0.5 transition-all" />
                  </Link>

                  <Link
                    to={buildRestaurantWebsitePath(restaurant.slug, 'about')}
                    className="group flex items-center justify-between p-3.5 rounded-xl bg-[#FAF8F4] hover:bg-[#F2EDE4] border border-stone-200/70 transition-colors"
                  >
                    <span className="inline-flex items-center gap-2.5 text-sm font-semibold text-stone-950">
                      <BookOpen className="w-4 h-4 text-stone-500 shrink-0" />
                      <span>Read Our Story</span>
                    </span>
                    <ArrowRight className="w-4 h-4 text-stone-400 group-hover:text-stone-900 group-hover:translate-x-0.5 transition-all" />
                  </Link>

                  <Link
                    to={privacyPath}
                    className="group flex items-center justify-between p-3.5 rounded-xl bg-[#FAF8F4] hover:bg-[#F2EDE4] border border-stone-200/70 transition-colors"
                  >
                    <span className="inline-flex items-center gap-2.5 text-sm font-semibold text-stone-950">
                      <ShieldCheck className="w-4 h-4 text-stone-500 shrink-0" />
                      <span>Guest Privacy Policy</span>
                    </span>
                    <ArrowRight className="w-4 h-4 text-stone-400 group-hover:text-stone-900 group-hover:translate-x-0.5 transition-all" />
                  </Link>
                </div>
              </div>
            </div>
          </div>

          {/* Right Direct Concierge Form */}
          <div className="lg:col-span-7 bg-white rounded-2xl border border-stone-200/90 overflow-hidden flex flex-col">
            {sentSummary ? (
              <div data-testid="website-contact-sent" className="flex-1 flex flex-col">
                <div className="bg-[#141210] text-white px-7 py-8 space-y-2">
                  <div className="inline-flex items-center gap-1.5 text-xs font-mono-num text-emerald-400">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Message Delivered</span>
                  </div>
                  <h2 className="font-editorial text-2xl sm:text-3xl font-semibold text-white">
                    Thank you, {sentSummary.senderName}
                  </h2>
                  <p className="text-xs sm:text-sm text-stone-300">
                    Topic · {sentSummary.topic}
                  </p>
                </div>

                <div className="p-7 sm:p-8 flex-1 flex flex-col justify-between gap-6">
                  <p className="text-sm sm:text-base text-stone-600 leading-relaxed">
                    Your inquiry has arrived directly in the live management desk at{' '}
                    <span className="font-semibold text-stone-950">{restaurant.name}</span>. A team
                    member will reach out to you shortly.
                  </p>
                  <div className="flex flex-wrap items-center gap-3 pt-4 border-t border-stone-100">
                    <button
                      type="button"
                      onClick={() => setSentSummary(null)}
                      className="min-h-[46px] px-6 py-2.5 rounded-xl border border-stone-300 text-sm font-semibold text-stone-900 hover:bg-stone-50 transition-colors"
                    >
                      Send Another Message
                    </button>
                    <Link
                      to={buildRestaurantWebsitePath(restaurant.slug, 'menu')}
                      className="min-h-[46px] px-6 py-2.5 rounded-xl text-sm font-semibold inline-flex items-center gap-2 transition-opacity hover:opacity-90"
                      style={{ backgroundColor: accent, color: accentText }}
                    >
                      <span>Explore Menu</span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                  </div>
                </div>
              </div>
            ) : (
              <form onSubmit={handleContactSubmit} className="p-7 sm:p-9 space-y-6 flex-1">
                <div className="space-y-1.5 pb-4 border-b border-stone-100">
                  <div className="font-editorial italic text-sm text-stone-500">Direct inbox</div>
                  <h2 className="font-editorial text-2xl sm:text-3xl font-semibold text-stone-950">
                    Write to Our Hospitality Team
                  </h2>
                  <p className="text-xs sm:text-sm text-stone-500">
                    Delivered straight to the restaurant manager — no automated call centers.
                  </p>
                </div>

                {/* Interactive Topic Selector Grid */}
                <div className="space-y-2">
                  <span className="block text-xs font-semibold text-stone-700">
                    How can we help?
                  </span>
                  <div
                    role="group"
                    aria-label="Select inquiry topic"
                    className="grid grid-cols-2 gap-2.5"
                  >
                    {INQUIRY_TOPICS.map((item) => {
                      const active = topic === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          data-testid={`website-contact-topic-${item.id.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
                          onClick={() => setTopic(item.id)}
                          className={`text-left px-3.5 py-3 rounded-xl border transition-colors ${
                            active
                              ? 'bg-[#141210] text-white border-[#141210]'
                              : 'bg-[#FAF8F4] text-stone-800 border-stone-200 hover:border-stone-400'
                          }`}
                        >
                          <div className="text-xs sm:text-sm font-semibold leading-tight">
                            {item.label}
                          </div>
                          <div
                            className={`text-[11px] mt-0.5 ${
                              active ? 'text-stone-300' : 'text-stone-500'
                            }`}
                          >
                            {item.hint}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="contact-name"
                      className="block text-xs font-semibold text-stone-700 mb-1.5"
                    >
                      Your Name
                    </label>
                    <input
                      id="contact-name"
                      data-testid="website-contact-name"
                      type="text"
                      required
                      minLength={2}
                      value={senderName}
                      onChange={(e) => setSenderName(e.target.value)}
                      placeholder="Full name"
                      className="w-full min-h-[46px] rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm focus:outline-none focus:border-stone-900"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="contact-info"
                      className="block text-xs font-semibold text-stone-700 mb-1.5"
                    >
                      Phone or Email
                    </label>
                    <input
                      id="contact-info"
                      data-testid="website-contact-info"
                      type="text"
                      required
                      minLength={5}
                      value={senderContact}
                      onChange={(e) => setSenderContact(e.target.value)}
                      placeholder="+91 98765 43210 or email"
                      className="w-full min-h-[46px] rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm focus:outline-none focus:border-stone-900"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="contact-message"
                      className="block text-xs font-semibold text-stone-700"
                    >
                      Message
                    </label>
                    <span className="font-mono-num text-[11px] text-stone-400">
                      {message.length} / 800
                    </span>
                  </div>
                  <textarea
                    id="contact-message"
                    data-testid="website-contact-message"
                    required
                    minLength={5}
                    rows={4}
                    maxLength={800}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Share your preferred date, guest count, celebration details, or question..."
                    className="w-full rounded-xl border border-stone-300 px-3.5 py-3 text-sm resize-none focus:outline-none focus:border-stone-900"
                  />
                </div>

                {error && (
                  <div
                    role="alert"
                    className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs font-medium text-red-700"
                  >
                    {error}
                  </div>
                )}

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
                  <p className="text-xs text-stone-500 leading-relaxed max-w-sm">
                    Your details are kept confidential under our{' '}
                    <Link
                      to={privacyPath}
                      data-testid="website-contact-privacy-link"
                      className="font-semibold text-stone-800 underline underline-offset-2 hover:text-stone-950"
                    >
                      Privacy Policy
                    </Link>
                    .
                  </p>

                  <button
                    type="submit"
                    data-testid="website-contact-submit"
                    disabled={submitting}
                    className="w-full sm:w-auto min-h-[48px] px-7 py-3 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 transition-opacity hover:opacity-92 disabled:opacity-50 shrink-0 whitespace-nowrap"
                    style={{ backgroundColor: accent, color: accentText }}
                  >
                    <Send className="w-4 h-4 shrink-0" />
                    <span>{submitting ? 'Sending...' : 'Send Message'}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </section>

        {/* Section 4: Editorial Guest FAQ Accordion */}
        <section className="bg-[#F2EDE4] rounded-3xl border border-stone-200/80 p-7 sm:p-10 lg:p-12 space-y-8">
          <div className="max-w-xl space-y-1.5">
            <div className="font-editorial italic text-sm text-stone-500">Helpful details</div>
            <h2 className="font-editorial text-2xl sm:text-3xl font-semibold text-stone-950">
              Questions before you visit
            </h2>
          </div>

          <div className="divide-y divide-stone-300/70 border-y border-stone-300/70">
            {faqs.map((faq, idx) => {
              const isOpen = openFaqIdx === idx;
              return (
                <div key={faq.q}>
                  <button
                    type="button"
                    data-testid={`website-contact-faq-${idx}`}
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                    className="w-full py-5 flex items-center justify-between gap-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stone-900 rounded-md"
                  >
                    <span className="font-editorial text-lg font-semibold text-stone-950">
                      {faq.q}
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 text-stone-500 shrink-0 transition-transform duration-200 ${
                        isOpen ? 'rotate-180 text-stone-950' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="pb-5 pr-6 text-sm text-stone-700 leading-relaxed space-y-2.5">
                      <p>{faq.a}</p>
                      {faq.showPrivacyLink && (
                        <Link
                          to={privacyPath}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-950 hover:underline"
                        >
                          <span>Read Full Privacy Policy</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}

const PRIVACY_CHARTER_PILLARS = [
  {
    number: '01.',
    title: 'Zero Data Selling',
    body: 'We never sell, rent, or trade your phone number, email, or dining records to advertisers.',
  },
  {
    number: '02.',
    title: 'Minimal Collection',
    body: 'Only details genuinely needed to prepare orders, issue receipts, or answer inquiries are collected.',
  },
  {
    number: '03.',
    title: 'Protected Infrastructure',
    body: 'HTTPS encryption, strict tenant isolation, and role-based access protect every guest record.',
  },
  {
    number: '04.',
    title: 'Full Guest Control',
    body: 'Request access, correction, or deletion of your optional guest details at any time.',
  },
] as const;

/**
 * Page 5: Comprehensive, Flexible Long-Form Restaurant Privacy Policy (/site/:slug/privacy)
 * Strictly ONE editorial photograph in the entire page; everything else authoritative legal text.
 */
export function WebsitePrivacyPage({ site }: { site: PublicRestaurantSitePayload }) {
  const { restaurant, branches } = site;
  const accent = sanitizeBrandHex(restaurant.brandColor);
  const accentText = getReadableTextOnHex(accent);
  const telHref = restaurant.phone ? `tel:${restaurant.phone.replace(/[^+\d]/g, '')}` : '';

  const sections = useMemo(
    () =>
      buildPrivacyPolicySections({
        name: restaurant.name,
        address: restaurant.address,
        city: restaurant.city,
        phone: restaurant.phone,
        gstin: restaurant.gstin,
        businessHours: restaurant.businessHours,
        onlineOrderingEnabled: restaurant.onlineOrderingEnabled,
        loyaltyPointsPer100Inr: restaurant.loyaltyPointsPer100Inr,
        loyaltyRedeemValueInr: restaurant.loyaltyRedeemValueInr,
        taxRatePercent: restaurant.taxRatePercent,
        branchCount: branches.length,
      }),
    [restaurant, branches.length]
  );

  const updatedDate = useMemo(
    () =>
      new Date().toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }),
    []
  );

  const contactChapterNumber = `${String(sections.length + 1).padStart(2, '0')}.`;

  return (
    <div data-testid="website-page-privacy" className="bg-[#FAF8F4]">
      {/* Light Editorial Privacy Masthead — harmonizes with light navbar */}
      <section className="border-b border-stone-200/80 bg-[#FAF8F4]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-28 sm:pt-32 pb-12 sm:pb-16 space-y-8">
          <div className="max-w-3xl space-y-4">
            <div className="flex items-center gap-3">
              <span
                aria-hidden="true"
                className="w-8 h-[2px] shrink-0"
                style={{ backgroundColor: accent }}
              />
              <span className="font-editorial italic text-sm sm:text-base text-stone-600">
                Official Guest Trust &amp; Data Protection Charter
              </span>
            </div>
            <h1 className="font-editorial text-4xl sm:text-5xl lg:text-[3.5rem] font-semibold text-stone-950 leading-[1.08] tracking-tight">
              Privacy Policy
            </h1>
            <p className="text-base sm:text-lg text-stone-600 leading-relaxed max-w-2xl">
              A complete, plain-language guide to how{' '}
              <span className="font-semibold text-stone-900">{restaurant.name}</span> collects,
              uses, safeguards, and respects your personal information across dine-in visits,
              digital menus, loyalty wallets, and direct hospitality inquiries.
            </p>
            <div className="pt-1 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-mono-num text-stone-500">
              <span>Effective · {updatedDate}</span>
              <span aria-hidden="true" className="text-stone-300">
                ·
              </span>
              <span>{sections.length + 1} Chapters</span>
              {restaurant.city && (
                <>
                  <span aria-hidden="true" className="text-stone-300">
                    ·
                  </span>
                  <span>{restaurant.city}</span>
                </>
              )}
              {restaurant.gstin && (
                <>
                  <span aria-hidden="true" className="text-stone-300">
                    ·
                  </span>
                  <span>GSTIN {restaurant.gstin}</span>
                </>
              )}
            </div>
          </div>

          {/* The Single Editorial Photograph on the Privacy Policy Page */}
          <figure className="rounded-2xl overflow-hidden bg-white border border-stone-200/90 shadow-[0_24px_48px_-32px_rgba(20,18,16,0.22)]">
            <div className="w-full bg-[#F3EFE8] overflow-hidden flex items-center justify-center">
              <img
                src={resolveRestaurantFrontImage(restaurant.coverImageUrl, LUXURY_HERO_IMAGE)}
                alt={`Dining hospitality at ${restaurant.name}`}
                referrerPolicy="no-referrer"
                className="w-full h-auto max-h-[420px] object-contain block"
              />
            </div>
            <figcaption className="px-5 sm:px-7 py-3.5 bg-white border-t border-stone-100 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500">
              <span className="font-medium text-stone-800">
                {restaurant.name} · Official Guest Privacy &amp; Data Governance Policy
              </span>
              <span className="font-mono-num">
                {branches.length > 1
                  ? `Applies across all ${branches.length} dining locations`
                  : restaurant.address || restaurant.city || 'Official Restaurant Policy'}
              </span>
            </figcaption>
          </figure>

          {/* 4-Column Text-Only Key Commitments Summary */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5 pt-2">
            {PRIVACY_CHARTER_PILLARS.map((pillar) => (
              <div
                key={pillar.number}
                className="bg-white rounded-xl border border-stone-200/80 p-5 space-y-2"
              >
                <div className="font-mono-num text-xs text-stone-400">{pillar.number}</div>
                <h2 className="font-editorial text-lg font-semibold text-stone-950">
                  {pillar.title}
                </h2>
                <p className="text-xs sm:text-[13px] text-stone-600 leading-relaxed">
                  {pillar.body}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Main Long-Form Policy Body: Sticky TOC + All 10 Comprehensive Chapters + Grievance Desk */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-14 lg:py-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
          {/* Sticky Table of Contents & Entity Summary */}
          <aside className="lg:col-span-4 lg:sticky lg:top-24 space-y-5">
            <div className="bg-white rounded-2xl border border-stone-200/80 p-6 space-y-4">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-stone-100">
                <div className="flex items-center gap-2 text-xs font-semibold text-stone-900">
                  <ShieldCheck className="w-4 h-4 text-stone-700" />
                  <span>Table of Contents</span>
                </div>
                <span className="font-mono-num text-[11px] text-stone-400">
                  {sections.length + 1} sections
                </span>
              </div>
              <nav aria-label="Privacy policy chapters" className="space-y-2 text-[13px]">
                {sections.map((sec) => (
                  <a
                    key={sec.id}
                    href={`#${sec.id}`}
                    className="flex items-baseline gap-2.5 py-0.5 text-stone-600 hover:text-stone-950 transition-colors"
                  >
                    <span className="font-mono-num text-[11px] text-stone-400 shrink-0">
                      {sec.number}
                    </span>
                    <span className="leading-snug">{sec.title}</span>
                  </a>
                ))}
                <a
                  href="#privacy-contact"
                  className="flex items-baseline gap-2.5 py-0.5 text-stone-600 hover:text-stone-950 transition-colors"
                >
                  <span className="font-mono-num text-[11px] text-stone-400 shrink-0">
                    {contactChapterNumber}
                  </span>
                  <span className="leading-snug">Contact &amp; Grievance Desk</span>
                </a>
              </nav>
            </div>

            <div className="bg-[#F2EDE4] rounded-2xl border border-stone-200/80 p-6 space-y-4">
              <div className="space-y-1.5">
                <div className="font-editorial text-lg font-semibold text-stone-950">
                  Entity &amp; Privacy Assistance
                </div>
                <p className="text-xs text-stone-600 leading-relaxed">
                  Have a question about your order history, loyalty wallet, or contact details?
                  Write directly to {restaurant.name}&apos;s management desk.
                </p>
              </div>
              <dl className="space-y-2 text-xs border-t border-stone-300/70 pt-3.5 text-stone-700">
                <div className="flex justify-between gap-3">
                  <dt className="text-stone-500">Data Controller</dt>
                  <dd className="font-semibold text-stone-900 text-right">{restaurant.name}</dd>
                </div>
                {restaurant.city && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-stone-500">Location</dt>
                    <dd className="font-medium text-right">{restaurant.city}</dd>
                  </div>
                )}
                <div className="flex justify-between gap-3">
                  <dt className="text-stone-500">Last Reviewed</dt>
                  <dd className="font-mono-num text-right">{updatedDate}</dd>
                </div>
              </dl>
              <Link
                to={buildRestaurantWebsitePath(restaurant.slug, 'contact')}
                className="w-full min-h-[42px] px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-2 transition-opacity hover:opacity-90"
                style={{ backgroundColor: accent, color: accentText }}
              >
                <span>Go to Contact Page</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </aside>

          {/* Editorial Long-Form Legal Chapters (Text-Only) */}
          <div className="lg:col-span-8 space-y-6 sm:space-y-7">
            {sections.map((section) => (
              <section
                key={section.id}
                id={section.id}
                data-testid={`website-privacy-chapter-${section.id}`}
                className="bg-white rounded-2xl border border-stone-200/80 p-6 sm:p-8 lg:p-9 space-y-4 scroll-mt-24"
              >
                <div className="flex items-baseline gap-3 border-b border-stone-100 pb-4">
                  <span
                    className="font-mono-num text-xs font-semibold shrink-0"
                    style={{ color: accent }}
                  >
                    {section.number}
                  </span>
                  <h2 className="font-editorial text-2xl sm:text-[1.65rem] font-semibold text-stone-950 leading-snug">
                    {section.title}
                  </h2>
                </div>
                <p className="text-sm sm:text-[15px] text-stone-800 leading-relaxed font-medium">
                  {section.summary}
                </p>
                <ul className="space-y-3.5 pt-1">
                  {section.points.map((point) => (
                    <li
                      key={point}
                      className="flex items-start gap-3 text-sm text-stone-600 leading-relaxed"
                    >
                      <span
                        aria-hidden="true"
                        className="w-1.5 h-1.5 rounded-full mt-2 shrink-0 bg-stone-400"
                      />
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}

            {/* Final Chapter: Direct Restaurant Management & Privacy Grievance Desk */}
            <section
              id="privacy-contact"
              className="bg-[#141210] text-white rounded-2xl p-7 sm:p-9 space-y-6 scroll-mt-24"
            >
              <div className="flex items-baseline gap-3 border-b border-stone-800 pb-4">
                <span className="font-mono-num text-xs text-stone-400">{contactChapterNumber}</span>
                <h2 className="font-editorial text-2xl sm:text-[1.65rem] font-semibold text-white">
                  Contact &amp; Privacy Grievance Desk
                </h2>
              </div>
              <p className="text-sm sm:text-[15px] text-stone-300 leading-relaxed">
                If you have questions about this Privacy Policy, wish to inspect or correct your
                guest profile, or want to request deletion of optional personal records held by{' '}
                {restaurant.name}, please reach our management desk directly. Every request is
                reviewed personally by restaurant leadership.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 text-sm text-stone-200 pt-1 border-t border-stone-800/90">
                <div>
                  <div className="text-xs text-stone-400">Restaurant Name</div>
                  <div className="mt-1 font-medium text-white">{restaurant.name}</div>
                </div>
                {restaurant.businessHours && (
                  <div>
                    <div className="text-xs text-stone-400">Desk Service Hours</div>
                    <div className="mt-1">{restaurant.businessHours}</div>
                  </div>
                )}
                {restaurant.address && (
                  <div className="sm:col-span-2">
                    <div className="text-xs text-stone-400">Registered Dining Address</div>
                    <div className="mt-1 leading-relaxed">{restaurant.address}</div>
                  </div>
                )}
                {restaurant.phone && (
                  <div>
                    <div className="text-xs text-stone-400">Direct Telephone</div>
                    <a
                      href={telHref}
                      className="mt-1 inline-block font-mono-num text-white hover:underline"
                    >
                      {restaurant.phone}
                    </a>
                  </div>
                )}
                {restaurant.gstin && (
                  <div>
                    <div className="text-xs text-stone-400">Registered GSTIN</div>
                    <div className="mt-1 font-mono-num text-xs text-stone-200">
                      {restaurant.gstin}
                    </div>
                  </div>
                )}
              </div>

              <div className="pt-2 flex flex-wrap items-center gap-3">
                <Link
                  to={buildRestaurantWebsitePath(restaurant.slug, 'contact')}
                  className="min-h-[46px] px-6 py-2.5 rounded-lg text-sm font-semibold inline-flex items-center gap-2 transition-opacity hover:opacity-90"
                  style={{ backgroundColor: accent, color: accentText }}
                >
                  <span>Write to Our Management Desk</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  to={buildRestaurantWebsitePath(restaurant.slug, 'menu')}
                  className="min-h-[46px] px-6 py-2.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/20 text-white text-sm font-semibold inline-flex items-center transition-colors"
                >
                  Explore Live Menu
                </Link>
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}

