import test from 'node:test';
import assert from 'node:assert/strict';
import { canonicalPhoneKey, isSamePhoneNumber } from './phone-utils';

test('canonicalPhoneKey normalizes Indian and international mobile formats consistently', () => {
  assert.equal(canonicalPhoneKey('7872490719'), '7872490719');
  assert.equal(canonicalPhoneKey('+91 78724 90719'), '7872490719');
  assert.equal(canonicalPhoneKey('+917872490719'), '7872490719');
  assert.equal(canonicalPhoneKey('07872490719'), '7872490719');
  assert.equal(canonicalPhoneKey('91-78724-90719'), '7872490719');
  assert.equal(canonicalPhoneKey('+91 07872490719'), '7872490719');
  assert.equal(canonicalPhoneKey('+1 415 555 2671'), '14155552671');
  assert.equal(canonicalPhoneKey('123'), '');
});

test('isSamePhoneNumber matches formatted equivalents and differentiates distinct numbers', () => {
  assert.equal(isSamePhoneNumber('+91 98765 43210', '9876543210'), true);
  assert.equal(isSamePhoneNumber('09876543210', '+919876543210'), true);
  assert.equal(isSamePhoneNumber('9876543210', '9876543211'), false);
  assert.equal(isSamePhoneNumber('', '9876543210'), false);
});
