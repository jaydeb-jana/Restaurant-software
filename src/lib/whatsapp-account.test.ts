import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_QR_LINKED_ACCOUNTS,
  buildRestaurantPublicWhatsAppUrl,
  buildWhatsAppChatUrl,
  buildWhatsAppQuickTemplates,
  extractWhatsAppAccountFromSocialJson,
  isPrivateOrReservedIp,
  normalizeQrAccountsList,
  normalizeWhatsAppAutomations,
  normalizeWhatsAppInput,
  sanitizeTenantSocialLinksJson,
  validateGatewayPin,
  validateWhatsAppGatewayUrl,
} from './whatsapp-account';

test('normalizeWhatsAppInput normalizes Indian, international, and trunk-zero numbers cleanly', () => {
  const indian = normalizeWhatsAppInput({ countryCode: '91', phoneNumber: '98765 43210' });
  assert.equal(indian.ok, true);
  assert.equal(indian.countryCode, '91');
  assert.equal(indian.localNumber, '9876543210');
  assert.equal(indian.e164Digits, '919876543210');
  assert.equal(indian.displayNumber, '+91 98765 43210');

  const withPrefix = normalizeWhatsAppInput({ countryCode: '+91', phoneNumber: '+91 98765-43210' });
  assert.equal(withPrefix.ok, true);
  assert.equal(withPrefix.e164Digits, '919876543210');

  const withLeadingZero = normalizeWhatsAppInput({ countryCode: '91', phoneNumber: '09876543210' });
  assert.equal(withLeadingZero.ok, true);
  assert.equal(withLeadingZero.e164Digits, '919876543210');

  const bd = normalizeWhatsAppInput({ countryCode: '880', phoneNumber: '01712345678' });
  assert.equal(bd.ok, true);
  assert.equal(bd.e164Digits, '8801712345678');
  assert.equal(bd.displayNumber, '+880 1712-345678');
});

test('normalizeWhatsAppInput rejects empty, too-short, and too-long numbers', () => {
  assert.equal(normalizeWhatsAppInput({ countryCode: '91', phoneNumber: '' }).ok, false);
  assert.equal(normalizeWhatsAppInput({ countryCode: '91', phoneNumber: '1234' }).ok, false);
  assert.equal(
    normalizeWhatsAppInput({ countryCode: '91', phoneNumber: '123456789012345678' }).ok,
    false
  );
});

test('buildWhatsAppChatUrl enforces digits-only wa.me links and encodes greeting text safely', () => {
  const url = buildWhatsAppChatUrl('919876543210', 'Hello Dada Boudi! Menu please.');
  assert.equal(
    url,
    'https://wa.me/919876543210?text=Hello%20Dada%20Boudi!%20Menu%20please.'
  );
  assert.equal(buildWhatsAppChatUrl('javascript:alert(1)', 'hi'), '');
  assert.equal(buildWhatsAppChatUrl('919876543210'), 'https://wa.me/919876543210');
});

test('extractWhatsAppAccountFromSocialJson handles structured config, legacy whatsapp string, and empty state', () => {
  const empty = extractWhatsAppAccountFromSocialJson({}, 'Spice Garden');
  assert.equal(empty.connected, false);
  assert.equal(empty.businessName, 'Spice Garden');
  assert.equal(empty.countryCode, '91');
  assert.equal(empty.qrAccounts?.length, MAX_QR_LINKED_ACCOUNTS);

  const legacy = extractWhatsAppAccountFromSocialJson(
    { whatsapp: '+919845011223' },
    'Royal Biryani'
  );
  assert.equal(legacy.connected, true);
  assert.equal(legacy.e164Digits, '919845011223');
  assert.equal(legacy.displayNumber, '+91 98450 11223');

  const structured = extractWhatsAppAccountFromSocialJson(
    {
      whatsappSecrets: {
        officialAccessToken: 'EAAGSUPERSECRETTOKEN9988',
        qrGatewayPin: '482910',
      },
      whatsappAccount: {
        connected: true,
        connectionMode: 'qr_gateway',
        countryCode: '91',
        phoneNumber: '9000011111',
        e164Digits: '919000011111',
        displayNumber: '+91 90000 11111',
        businessName: 'Royal Desk',
        greetingMessage: 'Namaste!',
        showOnWebsite: false,
        enableOrderUpdates: true,
        enableTableBooking: true,
        enableMenuSharing: true,
        linkedAt: '2026-12-12T00:00:00.000Z',
        updatedAt: '2026-12-12T00:00:00.000Z',
        officialApi: {
          enabled: true,
          phoneNumberId: '1234567890',
          wabaId: '9876543210',
          displayNumber: '+91 90000 11111',
        },
        qrGateway: {
          gatewayUrl: 'https://wa.arventaventures.online',
        },
      },
    },
    'Royal Biryani'
  );
  assert.equal(structured.connected, true);
  assert.equal(structured.connectionMode, 'qr_gateway');
  assert.equal(structured.businessName, 'Royal Desk');
  assert.equal(structured.showOnWebsite, false);
  assert.equal(structured.greetingMessage, 'Namaste!');
  assert.equal(structured.officialApi?.hasAccessToken, true);
  assert.equal(structured.officialApi?.accessTokenMasked, '••••9988');
  assert.equal(structured.qrGateway?.configured, true);
  assert.equal(structured.qrGateway?.pinMasked, '••••10');
});

test('buildRestaurantPublicWhatsAppUrl prioritizes linked WhatsApp account and respects showOnWebsite toggle', () => {
  const connectedUrl = buildRestaurantPublicWhatsAppUrl({
    whatsapp: {
      connected: true,
      showOnWebsite: true,
      e164Digits: '919876543210',
      displayNumber: '+91 98765 43210',
      greetingMessage: 'Welcome to Biryani House!',
    },
    fallbackPhone: '9000000000',
    restaurantName: 'Biryani House',
  });
  assert.equal(
    connectedUrl,
    'https://wa.me/919876543210?text=Welcome%20to%20Biryani%20House!'
  );

  const hiddenUrl = buildRestaurantPublicWhatsAppUrl({
    whatsapp: {
      connected: true,
      showOnWebsite: false,
      e164Digits: '919876543210',
      displayNumber: '+91 98765 43210',
      greetingMessage: 'Welcome!',
    },
    fallbackPhone: '9000000000',
    restaurantName: 'Biryani House',
  });
  assert.equal(hiddenUrl, '');

  const fallbackUrl = buildRestaurantPublicWhatsAppUrl({
    whatsapp: null,
    fallbackPhone: '9876543210',
    restaurantName: 'Biryani House',
  });
  assert.equal(fallbackUrl.startsWith('https://wa.me/919876543210?text='), true);
});

test('buildWhatsAppQuickTemplates generates four actionable templates with valid wa.me URLs', () => {
  const templates = buildWhatsAppQuickTemplates({
    restaurantName: 'Saffron Table',
    e164Digits: '919876543210',
    publicWebsiteUrl: 'https://restocraft.app/shop/saffron-table',
    digitalMenuUrl: 'https://restocraft.app/shop/saffron-table/menu',
  });
  assert.equal(templates.length, 4);
  for (const tpl of templates) {
    assert.equal(tpl.shareUrl.startsWith('https://wa.me/919876543210?text='), true);
    assert.equal(tpl.message.includes('Saffron Table'), true);
  }
});

test('validateWhatsAppGatewayUrl accepts valid public URLs and blocks loopback/private/metadata targets', () => {
  const ok = validateWhatsAppGatewayUrl('https://wa.example.com/');
  assert.equal(ok.ok, true);
  assert.equal(ok.url, 'https://wa.example.com');

  const withPath = validateWhatsAppGatewayUrl('https://wa.example.com/gateway///');
  assert.equal(withPath.ok, true);
  assert.equal(withPath.url, 'https://wa.example.com/gateway');

  for (const bad of [
    '',
    'ftp://wa.example.com',
    'javascript:alert(1)',
    'https://user:pass@wa.example.com',
    'http://localhost:3000',
    'http://127.0.0.1:8080',
    'http://169.254.169.254/latest/meta-data',
    'http://10.0.0.5:3000',
    'http://192.168.1.10',
    'http://172.16.0.4',
    'http://metadata.google.internal',
    'http://printer.local',
    'http://[::1]:3000',
  ]) {
    assert.equal(validateWhatsAppGatewayUrl(bad).ok, false, `Expected ${bad} to be blocked`);
  }

  assert.equal(isPrivateOrReservedIp('::ffff:127.0.0.1'), true);
  assert.equal(isPrivateOrReservedIp('8.8.8.8'), false);
});

test('validateGatewayPin requires an exact 6-digit numeric PIN', () => {
  assert.equal(validateGatewayPin('123456').ok, true);
  assert.equal(validateGatewayPin('004819').pin, '004819');
  assert.equal(validateGatewayPin('12345').ok, false);
  assert.equal(validateGatewayPin('1234567').ok, false);
  assert.equal(validateGatewayPin('12ab56').ok, false);
  assert.equal(validateGatewayPin('').ok, false);
});

test('normalizeQrAccountsList enforces a strict maximum of 2 slots', () => {
  const result = normalizeQrAccountsList([
    { slot: 1, label: 'Front Desk', status: 'connected', phoneNumber: '+919800000001' },
    { slot: 2, label: 'Kitchen Desk', status: 'disconnected' },
    { slot: 3, label: 'Illegal Slot', status: 'connected' },
  ]);
  assert.equal(result.length, 2);
  assert.equal(result[0].label, 'Front Desk');
  assert.equal(result[0].status, 'connected');
  assert.equal(result[1].label, 'Kitchen Desk');
});

test('sanitizeTenantSocialLinksJson strips private whatsappSecrets before client responses', () => {
  const sanitized = sanitizeTenantSocialLinksJson({
    instagram: '@demo',
    whatsappSecrets: { officialAccessToken: 'secret', qrGatewayPin: '999999' },
  });
  assert.equal('whatsappSecrets' in sanitized, false);
  assert.equal(sanitized.instagram, '@demo');
});

test('normalizeWhatsAppAutomations honors overrides and legacy flags', () => {
  const auto = normalizeWhatsAppAutomations(
    { orderPreparing: true, reviewFeedbackRequest: true },
    { showOnWebsite: false, enableTableBooking: false }
  );
  assert.equal(auto.orderPreparing, true);
  assert.equal(auto.reviewFeedbackRequest, true);
  assert.equal(auto.websiteChatButton, false);
  assert.equal(auto.reservationConfirmed, false);
});
