import test from 'node:test';
import assert from 'node:assert/strict';
import { computeSelectMenuPosition, getNextEnabledOptionIndex } from './select-helpers';

test('computeSelectMenuPosition opens downward when ample space exists below', () => {
  const pos = computeSelectMenuPosition(
    { top: 120, bottom: 160, left: 40, right: 260, width: 220, height: 40 },
    { width: 1440, height: 900 },
    4
  );
  assert.equal(pos.placement, 'bottom');
  assert.equal(pos.top, 166);
  assert.equal(pos.width, 220);
  assert.equal(pos.left, 40);
});

test('computeSelectMenuPosition widens menu to fit long option labels without truncating', () => {
  const pos = computeSelectMenuPosition(
    { top: 200, bottom: 234, left: 900, right: 1060, width: 160, height: 34 },
    { width: 1440, height: 900 },
    5,
    'Temporarily Unavailable'.length
  );
  assert.ok(pos.width >= 250, `expected menu width >= 250, got ${pos.width}`);
  assert.ok(pos.left + pos.width <= 1440 - 8);
});

test('computeSelectMenuPosition flips upward near viewport bottom and clamps left on narrow mobile', () => {
  const pos = computeSelectMenuPosition(
    { top: 760, bottom: 800, left: 260, right: 380, width: 120, height: 40 },
    { width: 390, height: 844 },
    6,
    'Temporarily Unavailable'.length
  );
  assert.equal(pos.placement, 'top');
  assert.ok(pos.top < 760);
  assert.ok(pos.width >= 250);
  assert.ok(pos.left + pos.width <= 390 - 8);
  assert.ok(pos.left >= 8);
});

test('getNextEnabledOptionIndex wraps cleanly and skips disabled items', () => {
  const opts = [
    { disabled: false },
    { disabled: true },
    { disabled: false },
    { disabled: false },
  ];
  assert.equal(getNextEnabledOptionIndex(opts, 0, 1), 2);
  assert.equal(getNextEnabledOptionIndex(opts, 2, -1), 0);
  assert.equal(getNextEnabledOptionIndex(opts, 0, -1), 3);
  assert.equal(getNextEnabledOptionIndex(opts, 3, 1), 0);
});
