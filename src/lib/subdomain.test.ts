import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RESERVED_SUBDOMAINS,
  buildDomainConfig,
  buildShopSubdomainUrl,
  buildShopWhatsAppUrl,
  escapeHtmlAttr,
  extractSubdomainFromHost,
  formatSubdomainInput,
  isValidShopPhotoUrl,
  sanitizeSubdomainSlug,
  serializeForInlineScript,
  validateSubdomainSlug,
} from './subdomain';

test('sanitizeSubdomainSlug normalizes spaces, uppercase, and special symbols safely', () => {
  assert.equal(sanitizeSubdomainSlug('  Dada Boudi Biryani!!  '), 'dada-boudi-biryani');
  assert.equal(sanitizeSubdomainSlug('Royal___Spice & Grill #1'), 'royal-spice-grill-1');
  assert.equal(sanitizeSubdomainSlug('---cafe--99---'), 'cafe-99');
  assert.equal(formatSubdomainInput('My Shop '), 'my-shop-');
});

test('validateSubdomainSlug blocks all required reserved subdomains and invalid formats', () => {
  for (const reserved of ['www', 'api', 'admin', 'app', 'mail', 'payment', 'dashboard', 'support']) {
    assert.ok(RESERVED_SUBDOMAINS.includes(reserved));
    const result = validateSubdomainSlug(reserved);
    assert.equal(result.ok, false, `Expected ${reserved} to be blocked`);
    assert.equal(result.reason, 'reserved');
  }

  assert.equal(validateSubdomainSlug('').ok, false);
  assert.equal(validateSubdomainSlug('ab').reason, 'too_short');
  assert.equal(validateSubdomainSlug('chai-house').ok, true);
  assert.equal(validateSubdomainSlug('Chai House 24').slug, 'chai-house-24');
  assert.equal(validateSubdomainSlug('Chai House 24').ok, true);
});

test('extractSubdomainFromHost distinguishes main domain, www, valid subdomains, and localhost testing', () => {
  assert.equal(extractSubdomainFromHost('arventaventures.online'), null);
  assert.equal(extractSubdomainFromHost('www.arventaventures.online'), null);
  assert.equal(extractSubdomainFromHost('arventaventures.online:443'), null);
  assert.equal(extractSubdomainFromHost('localhost:3000'), null);
  assert.equal(extractSubdomainFromHost('127.0.0.1:3000'), null);
  assert.equal(extractSubdomainFromHost('ais-dev-123.asia-southeast1.run.app'), null);

  // Valid wildcard subdomains on arventaventures.online
  assert.equal(extractSubdomainFromHost('dada-boudi.arventaventures.online'), 'dada-boudi');
  assert.equal(extractSubdomainFromHost('CHAI-BAR.arventaventures.online:443'), 'chai-bar');
  assert.equal(
    extractSubdomainFromHost('spice99.arventaventures.online, proxy.internal'),
    'spice99'
  );

  // Nested or malformed subdomains must be rejected safely
  assert.equal(extractSubdomainFromHost('a.b.arventaventures.online'), null);
  assert.equal(extractSubdomainFromHost('evil-site.com'), null);
  assert.equal(extractSubdomainFromHost('arventaventures.online.evil.com'), null);

  // Local wildcard testing support
  assert.equal(extractSubdomainFromHost('dada-boudi.localhost:3000'), 'dada-boudi');
  assert.equal(extractSubdomainFromHost('www.localhost:3000'), null);
});

test('buildShopSubdomainUrl ALWAYS encodes exact subdomain URL and NEVER main-site /shop/ path', () => {
  const httpsUrl = buildShopSubdomainUrl('Dada Boudi', {
    protocol: 'https',
    rootDomain: 'arventaventures.online',
  });
  assert.equal(httpsUrl, 'https://dada-boudi.arventaventures.online');
  assert.equal(httpsUrl.includes('/shop'), false);

  const httpUrl = buildShopSubdomainUrl('chai-corner', {
    protocol: 'http',
    rootDomain: 'arventaventures.online',
  });
  assert.equal(httpUrl, 'http://chai-corner.arventaventures.online');
  assert.match(httpUrl, /^https?:\/\/[a-z0-9-]+\.arventaventures\.online$/);

  // Malicious protocol falls back safely to https
  const safeFallback = buildDomainConfig({ protocol: 'javascript', rootDomain: 'arventaventures.online' });
  assert.equal(safeFallback.protocol, 'https');
  assert.equal(safeFallback.mainSiteUrl, 'https://arventaventures.online');
});

test('shop photo validation, WhatsApp links, and SSR escaping protect against XSS', () => {
  assert.equal(isValidShopPhotoUrl(''), true);
  assert.equal(isValidShopPhotoUrl('data:image/png;base64,iVBORw0KGgo='), true);
  assert.equal(isValidShopPhotoUrl('data:image/svg+xml;base64,PHN2Zz4='), false);
  assert.equal(isValidShopPhotoUrl('javascript:alert(1)'), false);
  assert.equal(isValidShopPhotoUrl('/assets/../etc/passwd'), false);

  assert.equal(
    buildShopWhatsAppUrl('9876543210', 'Chai House').startsWith('https://wa.me/919876543210?text='),
    true
  );

  assert.equal(escapeHtmlAttr('<script>"x"</script>'), '&lt;script&gt;&quot;x&quot;&lt;/script&gt;');
  assert.equal(
    serializeForInlineScript({ name: '</script><script>alert(1)</script>' }).includes('</script>'),
    false
  );
});
