import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRestaurantPublicWhatsAppUrl,
  buildWhatsAppChatUrl,
  buildWhatsAppQuickTemplates,
  extractWhatsAppAccountFromSocialJson,
  normalizeWhatsAppInput,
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

  const legacy = extractWhatsAppAccountFromSocialJson(
    { whatsapp: '+919845011223' },
    'Royal Biryani'
  );
  assert.equal(legacy.connected, true);
  assert.equal(legacy.e164Digits, '919845011223');
  assert.equal(legacy.displayNumber, '+91 98450 11223');

  const structured = extractWhatsAppAccountFromSocialJson(
    {
      whatsappAccount: {
        connected: true,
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
      },
    },
    'Royal Biryani'
  );
  assert.equal(structured.connected, true);
  assert.equal(structured.businessName, 'Royal Desk');
  assert.equal(structured.showOnWebsite, false);
  assert.equal(structured.greetingMessage, 'Namaste!');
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
    publicWebsiteUrl: 'https://restocraft.app/site/saffron-table',
    digitalMenuUrl: 'https://restocraft.app/site/saffron-table/menu',
  });
  assert.equal(templates.length, 4);
  for (const tpl of templates) {
    assert.equal(tpl.shareUrl.startsWith('https://wa.me/919876543210?text='), true);
    assert.equal(tpl.message.includes('Saffron Table'), true);
  }
});
