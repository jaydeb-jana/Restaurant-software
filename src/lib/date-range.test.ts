import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDashboardQueryParams,
  formatDateRangeLabel,
  isWithinDateBounds,
  parseQueryDateBounds,
  resolvePresetDateRange,
  validateCustomDateRange,
} from './date-range';

test('resolvePresetDateRange computes Today, Yesterday, Last 7 and 30 Days accurately', () => {
  const ref = new Date(2026, 11, 14, 15, 30, 0); // 14 Dec 2026
  assert.deepEqual(resolvePresetDateRange('today', ref), {
    preset: 'today',
    startDate: '2026-12-14',
    endDate: '2026-12-14',
  });
  assert.deepEqual(resolvePresetDateRange('yesterday', ref), {
    preset: 'yesterday',
    startDate: '2026-12-13',
    endDate: '2026-12-13',
  });
  assert.deepEqual(resolvePresetDateRange('last_7_days', ref), {
    preset: 'last_7_days',
    startDate: '2026-12-08',
    endDate: '2026-12-14',
  });
  assert.deepEqual(resolvePresetDateRange('last_30_days', ref), {
    preset: 'last_30_days',
    startDate: '2026-11-15',
    endDate: '2026-12-14',
  });
});

test('resolvePresetDateRange handles Last Month across year boundary and leap years', () => {
  const janRef = new Date(2026, 0, 10); // 10 Jan 2026 -> Dec 2025
  assert.deepEqual(resolvePresetDateRange('last_month', janRef), {
    preset: 'last_month',
    startDate: '2025-12-01',
    endDate: '2025-12-31',
  });

  const marLeapRef = new Date(2024, 2, 5); // 5 Mar 2024 -> Feb 2024 (29 days)
  assert.deepEqual(resolvePresetDateRange('last_month', marLeapRef), {
    preset: 'last_month',
    startDate: '2024-02-01',
    endDate: '2024-02-29',
  });
});

test('resolvePresetDateRange handles This Month, Last 6 Months, This Year, and All Time', () => {
  const ref = new Date(2026, 11, 14);
  assert.deepEqual(resolvePresetDateRange('this_month', ref), {
    preset: 'this_month',
    startDate: '2026-12-01',
    endDate: '2026-12-14',
  });
  assert.deepEqual(resolvePresetDateRange('last_6_months', ref), {
    preset: 'last_6_months',
    startDate: '2026-07-01',
    endDate: '2026-12-14',
  });
  assert.deepEqual(resolvePresetDateRange('this_year', ref), {
    preset: 'this_year',
    startDate: '2026-01-01',
    endDate: '2026-12-14',
  });
  assert.deepEqual(resolvePresetDateRange('all_time', ref), {
    preset: 'all_time',
    startDate: null,
    endDate: null,
  });
});

test('validateCustomDateRange rejects reversed or invalid dates and accepts valid ranges', () => {
  const reversed = validateCustomDateRange('2026-12-15', '2026-12-01');
  assert.equal(reversed.valid, false);
  assert.ok(reversed.error);

  const invalid = validateCustomDateRange('2026-02-31', '2026-03-01');
  assert.equal(invalid.valid, false);

  const valid = validateCustomDateRange('2026-10-01', '2026-11-15');
  assert.equal(valid.valid, true);
  assert.deepEqual(valid.range, {
    preset: 'custom',
    startDate: '2026-10-01',
    endDate: '2026-11-15',
  });
});

test('parseQueryDateBounds & isWithinDateBounds handle custom start/end, all_time, and legacy days', () => {
  const allTime = parseQueryDateBounds({ range: 'all_time' });
  assert.equal(allTime.isAllTime, true);
  assert.equal(allTime.start, null);
  assert.equal(allTime.end, null);
  assert.equal(isWithinDateBounds(new Date(2020, 0, 1), allTime.start, allTime.end), true);

  const custom = parseQueryDateBounds({ startDate: '2026-11-01', endDate: '2026-11-30' });
  assert.equal(custom.isAllTime, false);
  assert.equal(isWithinDateBounds(new Date(2026, 10, 1, 0, 0, 0), custom.start, custom.end), true);
  assert.equal(isWithinDateBounds(new Date(2026, 10, 30, 23, 59, 59), custom.start, custom.end), true);
  assert.equal(isWithinDateBounds(new Date(2026, 9, 31, 23, 59, 59), custom.start, custom.end), false);
  assert.equal(isWithinDateBounds(new Date(2026, 11, 1, 0, 0, 0), custom.start, custom.end), false);
});

test('formatDateRangeLabel and buildDashboardQueryParams produce readable labels and params', () => {
  assert.equal(
    formatDateRangeLabel({ preset: 'custom', startDate: '2026-11-01', endDate: '2026-11-30' }),
    '1 Nov – 30 Nov 2026'
  );
  assert.equal(
    formatDateRangeLabel({ preset: 'last_month', startDate: '2026-11-01', endDate: '2026-11-30' }),
    'Last Month'
  );
  const params = buildDashboardQueryParams(
    { preset: 'all_time', startDate: null, endDate: null },
    4
  );
  assert.equal(params.get('range'), 'all_time');
  assert.equal(params.get('branchId'), '4');
});
