import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PAY0_BASE_URL,
  countActivePaymentGateways,
  extractPaymentGatewaysFromSocialJson,
  maskGatewaySecret,
  validatePay0BaseUrl,
  validatePay0RedirectUrl,
  validatePay0UserToken,
  validateRazorpayKeyId,
  validateRazorpaySecret,
} from './payment-gateways';
import { sanitizeTenantSocialLinksJson } from './whatsapp-account';

test('maskGatewaySecret hides secret body and keeps only last 4 characters', () => {
  assert.equal(maskGatewaySecret(''), '');
  assert.equal(maskGatewaySecret('abcd'), '••••');
  assert.equal(maskGatewaySecret('rzp_secret_9876543210'), '••••3210');
});

test('validateRazorpayKeyId enforces format and warns on mode mismatch', () => {
  assert.equal(validateRazorpayKeyId('', 'test').ok, false);
  assert.equal(validateRazorpayKeyId('invalid_key', 'test').ok, false);

  const okTest = validateRazorpayKeyId('rzp_test_AbCdEf123456', 'test');
  assert.equal(okTest.ok, true);
  assert.equal(okTest.warning, undefined);

  const mismatch = validateRazorpayKeyId('rzp_live_AbCdEf123456', 'test');
  assert.equal(mismatch.ok, true);
  assert.ok(mismatch.warning && mismatch.warning.includes('LIVE'));
});

test('validateRazorpaySecret and validatePay0UserToken reject blank, short, and spaced secrets', () => {
  assert.equal(validateRazorpaySecret('short').ok, false);
  assert.equal(validateRazorpaySecret('has space secret').ok, false);
  assert.equal(validateRazorpaySecret('valid_secret_12345').ok, true);

  assert.equal(validatePay0UserToken('1234').ok, false);
  assert.equal(validatePay0UserToken('token with space').ok, false);
  assert.equal(validatePay0UserToken('pay0_merchant_token_abc123').ok, true);
});

test('validatePay0BaseUrl defaults to pro.pay0.shop and blocks private/loopback URLs', () => {
  const def = validatePay0BaseUrl('');
  assert.equal(def.ok, true);
  assert.equal(def.url, DEFAULT_PAY0_BASE_URL);

  const mirror = validatePay0BaseUrl('https://pro.pay0.shop/');
  assert.equal(mirror.ok, true);
  assert.equal(mirror.url, 'https://pro.pay0.shop');

  assert.equal(validatePay0BaseUrl('http://127.0.0.1:8080').ok, false);
  assert.equal(validatePay0BaseUrl('http://localhost:3000').ok, false);
  assert.equal(validatePay0BaseUrl('http://169.254.169.254/latest/meta-data').ok, false);
  assert.equal(validatePay0BaseUrl('javascript:alert(1)').ok, false);
});

test('validatePay0RedirectUrl allows blank or clean http/https URLs', () => {
  assert.equal(validatePay0RedirectUrl('').ok, true);
  assert.equal(validatePay0RedirectUrl('https://example.com/order/done').ok, true);
  assert.equal(validatePay0RedirectUrl('ftp://example.com/done').ok, false);
  assert.equal(validatePay0RedirectUrl('https://user:pass@example.com/done').ok, false);
});

test('extractPaymentGatewaysFromSocialJson masks secrets and validates defaultProvider', () => {
  const raw = {
    paymentGateways: {
      defaultProvider: 'pay0',
      razorpay: {
        enabled: true,
        mode: 'live',
        keyId: 'rzp_live_1234567890',
        autoCapture: false,
      },
      pay0: {
        enabled: true,
        baseUrl: 'https://pro.pay0.shop',
        merchantLabel: 'Fast UPI',
      },
    },
    paymentGatewaySecrets: {
      razorpayKeySecret: 'super_secret_rzp_9999',
      razorpayWebhookSecret: 'whsec_secret_8888',
      pay0UserToken: 'pay0_tok_7777',
    },
  };

  const config = extractPaymentGatewaysFromSocialJson(raw);
  assert.equal(config.defaultProvider, 'pay0');
  assert.equal(config.razorpay.configured, true);
  assert.equal(config.razorpay.enabled, true);
  assert.equal(config.razorpay.mode, 'live');
  assert.equal(config.razorpay.autoCapture, false);
  assert.equal(config.razorpay.keySecretMasked, '••••9999');
  assert.equal(config.razorpay.webhookSecretMasked, '••••8888');
  assert.equal(config.pay0.configured, true);
  assert.equal(config.pay0.enabled, true);
  assert.equal(config.pay0.userTokenMasked, '••••7777');
  assert.equal(countActivePaymentGateways(config), 2);

  // Serialized sanitized tenant object must never expose raw secrets
  const sanitized = sanitizeTenantSocialLinksJson(raw) as Record<string, unknown>;
  assert.equal('paymentGatewaySecrets' in sanitized, false);
  assert.equal(JSON.stringify(sanitized).includes('super_secret_rzp_9999'), false);
  assert.equal(JSON.stringify(sanitized).includes('pay0_tok_7777'), false);

  // If pay0 has no token, it cannot stay enabled or default
  const brokenPay0 = extractPaymentGatewaysFromSocialJson({
    paymentGateways: { defaultProvider: 'pay0', pay0: { enabled: true, baseUrl: 'https://pro.pay0.shop' } },
  });
  assert.equal(brokenPay0.pay0.enabled, false);
  assert.equal(brokenPay0.defaultProvider, 'none');
  assert.equal(countActivePaymentGateways(brokenPay0), 0);
});
