import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SWIPE_DELETE_THRESHOLD_PX,
  evaluateNotificationSwipe,
  formatNotificationTimestamp,
  getNotificationCategoryLabel,
} from './notifications-helpers';

test('evaluateNotificationSwipe triggers delete on left OR right swipe past threshold or fast flick', () => {
  const leftDelete = evaluateNotificationSwipe(-(SWIPE_DELETE_THRESHOLD_PX + 12), 14, null, 300);
  assert.equal(leftDelete.axis, 'x');
  assert.equal(leftDelete.direction, 'left');
  assert.equal(leftDelete.willDelete, true);
  assert.equal(leftDelete.isTap, false);

  const rightDelete = evaluateNotificationSwipe(SWIPE_DELETE_THRESHOLD_PX + 20, -10, null, 300);
  assert.equal(rightDelete.axis, 'x');
  assert.equal(rightDelete.direction, 'right');
  assert.equal(rightDelete.willDelete, true);
  assert.equal(rightDelete.isTap, false);

  // Quick thumb flick of 50px in 90ms (velocity ~0.55 px/ms) deletes reliably
  const quickLeftFlick = evaluateNotificationSwipe(-50, 8, null, 90);
  assert.equal(quickLeftFlick.axis, 'x');
  assert.equal(quickLeftFlick.direction, 'left');
  assert.equal(quickLeftFlick.willDelete, true);

  const quickRightFlick = evaluateNotificationSwipe(48, -6, null, 80);
  assert.equal(quickRightFlick.axis, 'x');
  assert.equal(quickRightFlick.direction, 'right');
  assert.equal(quickRightFlick.willDelete, true);
});

test('evaluateNotificationSwipe snaps back on slow partial swipe, preserves vertical scroll, and detects taps', () => {
  const slowPartialSwipe = evaluateNotificationSwipe(48, 2, null, 500);
  assert.equal(slowPartialSwipe.axis, 'x');
  assert.equal(slowPartialSwipe.willDelete, false);
  assert.equal(slowPartialSwipe.direction, 'right');

  const verticalScroll = evaluateNotificationSwipe(5, 42, null, 200);
  assert.equal(verticalScroll.axis, 'y');
  assert.equal(verticalScroll.clampedDx, 0);
  assert.equal(verticalScroll.willDelete, false);

  const cleanTap = evaluateNotificationSwipe(3, -2, null, 120);
  assert.equal(cleanTap.axis, null);
  assert.equal(cleanTap.isTap, true);
  assert.equal(cleanTap.willDelete, false);
});

test('getNotificationCategoryLabel and formatNotificationTimestamp format cleanly', () => {
  assert.equal(getNotificationCategoryLabel('order'), 'Order');
  assert.equal(getNotificationCategoryLabel('KITCHEN'), 'Kitchen');
  assert.equal(getNotificationCategoryLabel(''), 'Alert');
  assert.equal(formatNotificationTimestamp(''), '');
  assert.ok(formatNotificationTimestamp('2026-12-11T16:30:00Z').length > 4);
});
