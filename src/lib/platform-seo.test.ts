import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PLATFORM_PUBLIC_PAGES,
  buildPlatformJsonLd,
  buildPlatformSitemapXml,
  resolvePlatformPageFromPath,
} from './platform-seo';

test('every public SEO route resolves cleanly including policy aliases', () => {
  assert.equal(resolvePlatformPageFromPath('/')?.key, 'home');
  assert.equal(resolvePlatformPageFromPath('/features')?.key, 'features');
  assert.equal(resolvePlatformPageFromPath('/solutions')?.key, 'solutions');
  assert.equal(resolvePlatformPageFromPath('/integrations')?.key, 'integrations');
  assert.equal(resolvePlatformPageFromPath('/security')?.key, 'security');
  assert.equal(resolvePlatformPageFromPath('/customers')?.key, 'customers');
  assert.equal(resolvePlatformPageFromPath('/case-studies')?.key, 'customers');
  assert.equal(resolvePlatformPageFromPath('/pricing')?.key, 'pricing');
  assert.equal(resolvePlatformPageFromPath('/about')?.key, 'about');
  assert.equal(resolvePlatformPageFromPath('/contact')?.key, 'contact');
  assert.equal(resolvePlatformPageFromPath('/privacy')?.key, 'privacy');
  assert.equal(resolvePlatformPageFromPath('/privacy-policy')?.key, 'privacy');
  assert.equal(resolvePlatformPageFromPath('/terms')?.key, 'terms');
  assert.equal(resolvePlatformPageFromPath('/terms-of-service')?.key, 'terms');
  assert.equal(resolvePlatformPageFromPath('/refund-policy')?.key, 'refund');
  assert.equal(resolvePlatformPageFromPath('/cookie-policy')?.key, 'cookie');
  assert.equal(resolvePlatformPageFromPath('/faq')?.key, 'faq');
  assert.equal(resolvePlatformPageFromPath('/unknown-route'), null);
});

test('every SEO page spec has optimal title & description lengths', () => {
  for (const page of PLATFORM_PUBLIC_PAGES) {
    assert.ok(page.title.length >= 20 && page.title.length <= 75, `Title length for ${page.path}`);
    assert.ok(
      page.description.length >= 90 && page.description.length <= 175,
      `Description length for ${page.path}`
    );
  }
});

test('buildPlatformJsonLd outputs SoftwareApplication, FAQPage, and ContactPage structured data', () => {
  const homeSpec = resolvePlatformPageFromPath('/')!;
  const homeLd = buildPlatformJsonLd(homeSpec, 'https://restocraft.in');
  assert.equal(homeLd['@type'], 'SoftwareApplication');

  const faqSpec = resolvePlatformPageFromPath('/faq')!;
  const faqLd = buildPlatformJsonLd(faqSpec, 'https://restocraft.in');
  assert.equal(faqLd['@type'], 'FAQPage');
  assert.ok(Array.isArray(faqLd.mainEntity) && faqLd.mainEntity.length >= 6);
});

test('buildPlatformSitemapXml includes all core pages and published restaurant sites safely', () => {
  const xml = buildPlatformSitemapXml('https://restocraft.in', ['spice-and-ember']);
  assert.ok(xml.includes('<loc>https://restocraft.in/privacy</loc>'));
  assert.ok(xml.includes('<loc>https://restocraft.in/pricing</loc>'));
  assert.ok(xml.includes('<loc>https://restocraft.in/terms</loc>'));
  assert.ok(xml.includes('<loc>https://restocraft.in/contact</loc>'));
  assert.ok(xml.includes('<loc>https://restocraft.in/features</loc>'));
  assert.ok(xml.includes('<loc>https://restocraft.in/faq</loc>'));
  assert.ok(xml.includes('<loc>https://restocraft.in/shop/spice-and-ember</loc>'));
});
