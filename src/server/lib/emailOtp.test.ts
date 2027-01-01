import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRegistrationOtpEmailContent,
  clearEmailOtpChallenge,
  createEmailOtpChallenge,
  createRegistrationEmailProofToken,
  createRegistrationWhatsAppProofToken,
  getTestModeStaticOtp,
  verifyEmailOtpChallenge,
  verifyRegistrationEmailProofToken,
  verifyRegistrationWhatsAppProofToken,
} from './emailOtp.ts';

test('email OTP generation enforces format, cooldown, expiry, and single-use consumption', () => {
  const email = 'owner-test-1@example.com';
  clearEmailOtpChallenge(email);

  const now = 1_700_000_000_000;
  const created = createEmailOtpChallenge(email, { nowMs: now });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  assert.match(created.otp, /^\d{6}$/);

  // Immediate resend hits cooldown
  const tooSoon = createEmailOtpChallenge(email, { nowMs: now + 5_000 });
  assert.equal(tooSoon.ok, false);
  if (!tooSoon.ok) {
    assert.ok(tooSoon.retryAfterSeconds > 0 && tooSoon.retryAfterSeconds <= 30);
  }

  // Wrong OTP rejected
  const wrong = verifyEmailOtpChallenge(email, created.otp === '000000' ? '111111' : '000000', {
    nowMs: now + 10_000,
  });
  assert.equal(wrong.ok, false);

  // Correct OTP verifies once and is consumed
  const ok = verifyEmailOtpChallenge(email.toUpperCase(), created.otp, { nowMs: now + 12_000 });
  assert.equal(ok.ok, true);

  const replay = verifyEmailOtpChallenge(email, created.otp, { nowMs: now + 13_000 });
  assert.equal(replay.ok, false);
  if (!replay.ok) assert.equal(replay.reason, 'missing');
});

test('email OTP locks out after 5 invalid attempts and expires after 10 minutes', () => {
  const email = 'owner-test-2@example.com';
  clearEmailOtpChallenge(email);
  const now = 1_700_000_100_000;

  const created = createEmailOtpChallenge(email, { nowMs: now });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  const badCode = created.otp === '999999' ? '888888' : '999999';

  for (let i = 0; i < 4; i++) {
    const res = verifyEmailOtpChallenge(email, badCode, { nowMs: now + 1000 });
    assert.equal(res.ok, false);
    if (!res.ok) assert.equal(res.reason, 'invalid');
  }
  const fifth = verifyEmailOtpChallenge(email, badCode, { nowMs: now + 1000 });
  assert.equal(fifth.ok, false);
  if (!fifth.ok) assert.equal(fifth.reason, 'locked');

  // Even the real code no longer works after lockout
  const afterLock = verifyEmailOtpChallenge(email, created.otp, { nowMs: now + 1000 });
  assert.equal(afterLock.ok, false);

  // Expiry check
  const created2 = createEmailOtpChallenge(email, { nowMs: now + 2000, enforceCooldown: false });
  assert.equal(created2.ok, true);
  if (!created2.ok) return;
  const expired = verifyEmailOtpChallenge(email, created2.otp, { nowMs: now + 2000 + 10 * 60 * 1000 + 1 });
  assert.equal(expired.ok, false);
  if (!expired.ok) assert.equal(expired.reason, 'expired');
});

test('signed email proof token binds strictly to matching email and rejects tampering', () => {
  const token = createRegistrationEmailProofToken('Owner@Example.com', 60);
  assert.equal(verifyRegistrationEmailProofToken(token, 'owner@example.com'), true);
  assert.equal(verifyRegistrationEmailProofToken(token, 'other@example.com'), false);
  assert.equal(verifyRegistrationEmailProofToken(`${token}x`, 'owner@example.com'), false);
  assert.equal(verifyRegistrationEmailProofToken('invalid', 'owner@example.com'), false);
});

test('signed WhatsApp proof token binds strictly to matching email and phone', () => {
  const token = createRegistrationWhatsAppProofToken('Owner@Example.com', '+91 78724 90719', 60);
  assert.equal(
    verifyRegistrationWhatsAppProofToken(token, 'owner@example.com', '7872490719'),
    true
  );
  assert.equal(
    verifyRegistrationWhatsAppProofToken(token, 'owner@example.com', '9876543210'),
    false
  );
  assert.equal(
    verifyRegistrationWhatsAppProofToken(token, 'other@example.com', '7872490719'),
    false
  );
  assert.equal(
    verifyRegistrationWhatsAppProofToken(`${token}z`, 'owner@example.com', '7872490719'),
    false
  );
});

test('OTP email HTML template escapes user-provided name', () => {
  const content = buildRegistrationOtpEmailContent({
    fullName: '<script>alert(1)</script>',
    otp: '123456',
    brandName: 'RestoCraft',
  });
  assert.equal(content.subject.includes('123456'), true);
  assert.equal(content.text.includes('123456'), true);
  assert.equal(content.html.includes('<script>'), false);
  assert.equal(content.html.includes('&lt;script&gt;'), true);
});

test('getTestModeStaticOtp returns 123456 in test mode and null in live mode', () => {
  const prevMode = process.env.OTP_DELIVERY_MODE;
  const prevCode = process.env.TEST_OTP_CODE;
  try {
    delete process.env.OTP_DELIVERY_MODE;
    delete process.env.TEST_OTP_CODE;
    assert.equal(getTestModeStaticOtp(), '123456');

    const testKey = 'static-otp-test@example.com';
    clearEmailOtpChallenge(testKey);
    const created = createEmailOtpChallenge(testKey, {
      fixedOtp: '123456',
      enforceCooldown: false,
    });
    assert.equal(created.ok, true);
    if (!created.ok) return;
    assert.equal(created.otp, '123456');
    assert.equal(verifyEmailOtpChallenge(testKey, '654321').ok, false);
    assert.equal(verifyEmailOtpChallenge(testKey, '123456').ok, true);

    process.env.OTP_DELIVERY_MODE = 'live';
    assert.equal(getTestModeStaticOtp(), null);
  } finally {
    if (prevMode === undefined) delete process.env.OTP_DELIVERY_MODE;
    else process.env.OTP_DELIVERY_MODE = prevMode;
    if (prevCode === undefined) delete process.env.TEST_OTP_CODE;
    else process.env.TEST_OTP_CODE = prevCode;
  }
});
