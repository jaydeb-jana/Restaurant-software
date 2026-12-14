import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeTableSeatLayout,
  encodeTableShapeSpec,
  formatSeatingSidesSummary,
  getTableShapeLabel,
  MAX_RENDERED_SEAT_DOTS,
  normalizeTableShape,
  normalizeTableShapeSpec,
  parseTableShapeSpec,
  VALID_TABLE_SHAPES,
} from './table-geometry';

test('normalizeTableShape accepts all 5 supported shapes and encoded side specs safely', () => {
  for (const shape of VALID_TABLE_SHAPES) {
    assert.equal(normalizeTableShape(shape), shape);
    assert.equal(normalizeTableShape(`  ${shape.toUpperCase()}  `), shape);
  }
  assert.equal(normalizeTableShape('square:blr'), 'square');
  assert.equal(normalizeTableShape('rectangle:tb'), 'rectangle');
  assert.equal(normalizeTableShape('hexagon'), 'rectangle');
  assert.equal(normalizeTableShape(''), 'rectangle');
  assert.equal(normalizeTableShape(null), 'rectangle');
  assert.equal(getTableShapeLabel('bar'), 'Counter');
  assert.equal(getTableShapeLabel('square:blr'), 'Square');
  assert.equal(getTableShapeLabel('round'), 'Round');
});

test('encodeTableShapeSpec, parseTableShapeSpec, and normalizeTableShapeSpec round-trip cleanly', () => {
  assert.equal(
    encodeTableShapeSpec('square', { top: true, bottom: true, left: true, right: true }),
    'square'
  );
  assert.equal(
    encodeTableShapeSpec('square', { top: false, bottom: true, left: true, right: true }),
    'square:blr'
  );
  assert.equal(
    encodeTableShapeSpec('rectangle', { top: true, bottom: true, left: false, right: false }),
    'rectangle:tb'
  );
  // Counter always ignores multi-side overrides
  assert.equal(
    encodeTableShapeSpec('bar', { top: true, bottom: true, left: true, right: true }),
    'bar'
  );

  const parsed = parseTableShapeSpec('square:blr');
  assert.equal(parsed.shape, 'square');
  assert.deepEqual(parsed.sides, { top: false, bottom: true, left: true, right: true });

  assert.equal(normalizeTableShapeSpec('rectangle:bt'), 'rectangle:tb');
  assert.equal(normalizeTableShapeSpec('square:tblr'), 'square');
  assert.equal(normalizeTableShapeSpec('bar'), 'bar');
  assert.equal(normalizeTableShapeSpec('bar:tb'), null);
  assert.equal(normalizeTableShapeSpec('round:t'), null);
  assert.equal(normalizeTableShapeSpec('square:xyz'), null);

  assert.equal(formatSeatingSidesSummary('rectangle:tb'), 'Top & Bottom');
  assert.equal(formatSeatingSidesSummary('square:blr'), '3 sides');
  assert.equal(formatSeatingSidesSummary('bar'), '1 side only');
  assert.equal(formatSeatingSidesSummary('square'), null);
});

test('Counter (bar) strictly seats ALL 1 to 50 guests on ONE side only (bottom) with zero seats on other sides', () => {
  const sampleCapacities = [1, 2, 4, 8, 10, 12, 16, 20, 30, 50];
  for (const cap of sampleCapacities) {
    const layout = computeTableSeatLayout('bar', cap);
    assert.equal(layout.shape, 'bar');
    assert.equal(layout.seats.length, cap);
    assert.deepEqual(layout.activeSides, {
      top: false,
      bottom: true,
      left: false,
      right: false,
    });
    for (const dot of layout.seats) {
      assert.equal(dot.side, 'bottom', `Counter cap=${cap} placed a seat on ${dot.side}`);
      assert.ok(dot.cx - dot.r >= 0 && dot.cx + dot.r <= layout.viewBoxWidth);
      assert.ok(dot.cy - dot.r >= 0 && dot.cy + dot.r <= layout.viewBoxHeight);
    }
  }
});

test('Square and Rectangle place ZERO seats on disabled sides and distribute all seats on enabled sides', () => {
  // Square against top wall (3 active sides: bottom, left, right)
  const sqWall = computeTableSeatLayout('square:blr', 4);
  assert.equal(sqWall.seats.length, 4);
  assert.equal(sqWall.seats.filter((s) => s.side === 'top').length, 0);
  assert.ok(sqWall.seats.filter((s) => s.side === 'bottom').length >= 1);
  assert.ok(sqWall.seats.filter((s) => s.side === 'left').length >= 1);
  assert.ok(sqWall.seats.filter((s) => s.side === 'right').length >= 1);

  // Rectangle booth (only Top & Bottom, no Left or Right)
  const rectBooth = computeTableSeatLayout('rectangle:tb', 6);
  assert.equal(rectBooth.seats.length, 6);
  assert.equal(rectBooth.seats.filter((s) => s.side === 'left').length, 0);
  assert.equal(rectBooth.seats.filter((s) => s.side === 'right').length, 0);
  assert.equal(rectBooth.seats.filter((s) => s.side === 'top').length, 3);
  assert.equal(rectBooth.seats.filter((s) => s.side === 'bottom').length, 3);

  // Rectangle with all 4 sides enabled and 4 seats places 1 seat per side
  const rectAll4 = computeTableSeatLayout('rectangle', 4);
  assert.equal(rectAll4.seats.filter((s) => s.side === 'top').length, 1);
  assert.equal(rectAll4.seats.filter((s) => s.side === 'bottom').length, 1);
  assert.equal(rectAll4.seats.filter((s) => s.side === 'left').length, 1);
  assert.equal(rectAll4.seats.filter((s) => s.side === 'right').length, 1);

  // Corner table (only Bottom & Right enabled)
  const sqCorner = computeTableSeatLayout('square:br', 8);
  assert.equal(sqCorner.seats.length, 8);
  assert.equal(sqCorner.seats.filter((s) => s.side === 'top' || s.side === 'left').length, 0);
  assert.equal(sqCorner.seats.filter((s) => s.side === 'bottom').length, 4);
  assert.equal(sqCorner.seats.filter((s) => s.side === 'right').length, 4);
});

test('computeTableSeatLayout renders exact 1:1 seat dot count for ALL 1 to 50 seats across all 5 shapes with zero overflow', () => {
  const sampleCapacities = [1, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20, 24, 30, 36, 42, 50];
  for (const shape of VALID_TABLE_SHAPES) {
    for (const cap of sampleCapacities) {
      const layout = computeTableSeatLayout(shape, cap);
      assert.equal(layout.shape, shape);
      assert.equal(layout.capacity, cap);
      assert.equal(layout.renderedSeats, cap);
      assert.equal(layout.overflowSeats, 0);
      assert.equal(layout.seats.length, cap, `Expected ${cap} dots for ${shape}`);

      for (const dot of layout.seats) {
        assert.ok(
          dot.cx - dot.r >= 0 && dot.cx + dot.r <= layout.viewBoxWidth,
          `${shape} cap=${cap} dot X out of bounds: ${dot.cx} (w=${layout.viewBoxWidth})`
        );
        assert.ok(
          dot.cy - dot.r >= 0 && dot.cy + dot.r <= layout.viewBoxHeight,
          `${shape} cap=${cap} dot Y out of bounds: ${dot.cy} (h=${layout.viewBoxHeight})`
        );
      }
    }
  }
});

test('computeTableSeatLayout keeps ALL seat dots strictly non-overlapping from 2 up to 50 seats across every shape', () => {
  const sampleCapacities = [2, 4, 6, 8, 12, 16, 24, 36, 50];
  for (const shape of VALID_TABLE_SHAPES) {
    for (const cap of sampleCapacities) {
      const layout = computeTableSeatLayout(shape, cap);
      for (let i = 0; i < layout.seats.length; i++) {
        for (let j = i + 1; j < layout.seats.length; j++) {
          const a = layout.seats[i];
          const b = layout.seats[j];
          const dist = Math.hypot(a.cx - b.cx, a.cy - b.cy);
          assert.ok(
            dist >= a.r + b.r + 1.0,
            `Overlapping/crowded dots on ${shape} cap=${cap}: dist=${dist.toFixed(2)}, min=${(a.r + b.r + 1.0).toFixed(2)}`
          );
        }
      }
    }
  }
});

test('table visual scales larger as capacity increases', () => {
  assert.equal(MAX_RENDERED_SEAT_DOTS, 50);

  const rect2 = computeTableSeatLayout('rectangle', 2);
  const rect50 = computeTableSeatLayout('rectangle', 50);
  assert.ok(rect50.viewBoxWidth > rect2.viewBoxWidth * 1.8);
  assert.equal(rect50.seats.length, 50);

  const round4 = computeTableSeatLayout('round', 4);
  const round50 = computeTableSeatLayout('round', 50);
  assert.ok(round50.viewBoxWidth > round4.viewBoxWidth * 1.8);
  assert.equal(round50.seats.length, 50);
});
