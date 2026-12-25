import type { TableShape } from '../types/restaurant';

export interface TableShapeOption {
  id: TableShape;
  label: string;
  shortDesc: string;
}

export const TABLE_SHAPE_OPTIONS: ReadonlyArray<TableShapeOption> = [
  { id: 'round', label: 'Round', shortDesc: 'Circular dining' },
  { id: 'square', label: 'Square', shortDesc: 'Compact 4-sided' },
  { id: 'rectangle', label: 'Rectangle', shortDesc: 'Long family table' },
  { id: 'oval', label: 'Oval', shortDesc: 'Curved VIP table' },
  { id: 'bar', label: 'Counter', shortDesc: 'Single-side counter' },
] as const;

export const VALID_TABLE_SHAPES: ReadonlyArray<TableShape> = [
  'round',
  'square',
  'rectangle',
  'oval',
  'bar',
];

export type SeatSideKey = 'top' | 'bottom' | 'left' | 'right';

export interface TableSeatSides {
  top: boolean;
  bottom: boolean;
  left: boolean;
  right: boolean;
}

export const ALL_SEAT_SIDES: Readonly<TableSeatSides> = {
  top: true,
  bottom: true,
  left: true,
  right: true,
};

export const COUNTER_SEAT_SIDES: Readonly<TableSeatSides> = {
  top: false,
  bottom: true,
  left: false,
  right: false,
};

export const SEAT_SIDE_ORDER: ReadonlyArray<SeatSideKey> = ['top', 'bottom', 'left', 'right'];

export const MAX_RENDERED_SEAT_DOTS = 50;

export function isFourSidedTableShape(shape: TableShape): boolean {
  return shape === 'square' || shape === 'rectangle';
}

export function sanitizeSeatSides(sides?: Partial<TableSeatSides> | null): TableSeatSides {
  const next: TableSeatSides = {
    top: sides?.top !== undefined ? Boolean(sides.top) : true,
    bottom: sides?.bottom !== undefined ? Boolean(sides.bottom) : true,
    left: sides?.left !== undefined ? Boolean(sides.left) : true,
    right: sides?.right !== undefined ? Boolean(sides.right) : true,
  };
  if (!next.top && !next.bottom && !next.left && !next.right) {
    return { ...ALL_SEAT_SIDES };
  }
  return next;
}

/**
 * Parses a persisted shape string such as 'rectangle', 'square:blr', 'rectangle:tb', or 'bar'.
 * Backward-compatible with legacy plain shape names.
 */
export function parseTableShapeSpec(value: unknown): {
  shape: TableShape;
  sides: TableSeatSides;
} {
  if (typeof value !== 'string') {
    return { shape: 'rectangle', sides: { ...ALL_SEAT_SIDES } };
  }
  const clean = value.trim().toLowerCase();
  const [rawShape, rawMask] = clean.split(':');
  const shape: TableShape = (VALID_TABLE_SHAPES as ReadonlyArray<string>).includes(rawShape)
    ? (rawShape as TableShape)
    : 'rectangle';

  if (shape === 'bar') {
    // Counter tables strictly seat guests on ONE side only (bottom/front)
    return { shape: 'bar', sides: { ...COUNTER_SEAT_SIDES } };
  }

  if (!isFourSidedTableShape(shape) || !rawMask) {
    return { shape, sides: { ...ALL_SEAT_SIDES } };
  }

  const maskChars = new Set(rawMask.replace(/[^tblr]/g, '').split(''));
  if (maskChars.size === 0) {
    return { shape, sides: { ...ALL_SEAT_SIDES } };
  }

  return {
    shape,
    sides: {
      top: maskChars.has('t'),
      bottom: maskChars.has('b'),
      left: maskChars.has('l'),
      right: maskChars.has('r'),
    },
  };
}

/**
 * Encodes a shape and optional active seating sides into a compact canonical string
 * suitable for storing in dining_tables.shape (e.g. 'square', 'square:blr', 'rectangle:tb', 'bar').
 */
export function encodeTableShapeSpec(
  rawShape: unknown,
  sides?: Partial<TableSeatSides> | null
): string {
  const shape = normalizeTableShape(rawShape);
  if (shape === 'bar') return 'bar';
  if (!isFourSidedTableShape(shape)) return shape;

  const cleanSides = sanitizeSeatSides(sides);
  if (cleanSides.top && cleanSides.bottom && cleanSides.left && cleanSides.right) {
    return shape;
  }

  const mask =
    (cleanSides.top ? 't' : '') +
    (cleanSides.bottom ? 'b' : '') +
    (cleanSides.left ? 'l' : '') +
    (cleanSides.right ? 'r' : '');

  return mask ? `${shape}:${mask}` : shape;
}

/**
 * Validates and canonicalizes a shape specification received from API payloads.
 * Returns null if the base shape or side mask is invalid.
 */
export function normalizeTableShapeSpec(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const clean = value.trim().toLowerCase();
  if (!clean) return null;
  const parts = clean.split(':');
  if (parts.length > 2) return null;
  const [rawShape, rawMask] = parts;
  if (!(VALID_TABLE_SHAPES as ReadonlyArray<string>).includes(rawShape)) {
    return null;
  }
  const shape = rawShape as TableShape;
  if (parts.length === 1) {
    return shape;
  }
  if (!isFourSidedTableShape(shape)) {
    return null;
  }
  if (!rawMask || !/^[tblr]{1,4}$/.test(rawMask)) {
    return null;
  }
  const parsed = parseTableShapeSpec(clean);
  return encodeTableShapeSpec(parsed.shape, parsed.sides);
}

export function normalizeTableShape(value: unknown): TableShape {
  return parseTableShapeSpec(value).shape;
}

export function getTableShapeLabel(shape: unknown): string {
  const normalized = normalizeTableShape(shape);
  return TABLE_SHAPE_OPTIONS.find((opt) => opt.id === normalized)?.label || 'Rectangle';
}

export function formatSeatingSidesSummary(rawSpec: unknown): string | null {
  const { shape, sides } = parseTableShapeSpec(rawSpec);
  if (shape === 'bar') return '1 side only';
  if (!isFourSidedTableShape(shape)) return null;

  const active = SEAT_SIDE_ORDER.filter((k) => sides[k]);
  if (active.length === 4) return null;
  if (active.length === 2 && sides.top && sides.bottom) return 'Top & Bottom';
  if (active.length === 2 && sides.left && sides.right) return 'Left & Right';
  return `${active.length} ${active.length === 1 ? 'side' : 'sides'}`;
}

export interface SeatDot {
  cx: number;
  cy: number;
  r: number;
  side: 'top' | 'bottom' | 'left' | 'right' | 'radial';
}

export interface TableSurfaceRect {
  kind: 'rect';
  x: number;
  y: number;
  width: number;
  height: number;
  rx: number;
}

export interface TableSurfaceCircle {
  kind: 'circle';
  cx: number;
  cy: number;
  r: number;
}

export interface TableSurfaceEllipse {
  kind: 'ellipse';
  cx: number;
  cy: number;
  rx: number;
  ry: number;
}

export type TableSurface = TableSurfaceRect | TableSurfaceCircle | TableSurfaceEllipse;

export interface TableSeatLayout {
  viewBoxWidth: number;
  viewBoxHeight: number;
  shape: TableShape;
  activeSides: TableSeatSides;
  capacity: number;
  renderedSeats: number;
  overflowSeats: number;
  centerX: number;
  centerY: number;
  labelFontSize: number;
  surface: TableSurface;
  seats: SeatDot[];
}

function roundCoord(n: number): number {
  return Math.round(n * 100) / 100;
}

function distributeEvenly(start: number, length: number, count: number): number[] {
  if (count <= 0) return [];
  const step = length / (count + 1);
  return Array.from({ length: count }, (_, i) => roundCoord(start + step * (i + 1)));
}

function computeSquareSideCounts(
  count: number,
  sides: TableSeatSides
): Record<SeatSideKey, number> {
  const result: Record<SeatSideKey, number> = { top: 0, bottom: 0, left: 0, right: 0 };
  const active = SEAT_SIDE_ORDER.filter((s) => sides[s]);
  if (active.length === 0) return result;

  // For 3 seats with all 4 sides enabled, balance top + left + right cleanly
  if (count === 3 && active.length === 4) {
    return { top: 1, bottom: 0, left: 1, right: 1 };
  }

  for (let i = 0; i < count; i++) {
    const side = active[i % active.length];
    result[side] += 1;
  }
  return result;
}

function computeRectangleSideCounts(
  count: number,
  sides: TableSeatSides
): Record<SeatSideKey, number> {
  const result: Record<SeatSideKey, number> = { top: 0, bottom: 0, left: 0, right: 0 };
  const active = SEAT_SIDE_ORDER.filter((s) => sides[s]);
  if (active.length === 0) return result;

  const horizSides = (['top', 'bottom'] as const).filter((s) => sides[s]);
  const vertSides = (['left', 'right'] as const).filter((s) => sides[s]);

  // Only horizontal OR only vertical sides enabled -> split evenly across enabled sides
  if (horizSides.length === 0 || vertSides.length === 0) {
    for (let i = 0; i < count; i++) {
      result[active[i % active.length]] += 1;
    }
    return result;
  }

  // Both horizontal and vertical sides are enabled.
  // If count <= active.length, fill horizontal sides first, then vertical ends (max 1 each).
  if (count <= active.length) {
    const ordered: SeatSideKey[] = [...horizSides, ...vertSides];
    for (let i = 0; i < count; i++) {
      result[ordered[i]] += 1;
    }
    return result;
  }

  // Place proportional head seats on each enabled vertical end, and remaining seats along enabled horizontal sides
  const desiredHeadEach =
    count >= 39 ? 4 : count >= 25 ? 3 : count >= 13 ? 2 : 1;
  const maxHeadsTotal = Math.max(vertSides.length, count - horizSides.length);
  const headEach = Math.max(1, Math.min(desiredHeadEach, Math.floor(maxHeadsTotal / vertSides.length)));

  let remaining = count;
  for (const vs of vertSides) {
    result[vs] = headEach;
    remaining -= headEach;
  }

  for (let i = 0; i < remaining; i++) {
    result[horizSides[i % horizSides.length]] += 1;
  }

  return result;
}

/**
 * Samples points at equal arc-length intervals around an ellipse so seats
 * are uniformly spaced without bunching at the curved ends.
 */
function sampleUniformEllipsePoints(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  count: number
): Array<{ x: number; y: number }> {
  if (count <= 0) return [];
  const samples = 720;
  const cumLen = new Float64Array(samples + 1);
  let prevX = cx + rx * Math.cos(-Math.PI / 2);
  let prevY = cy + ry * Math.sin(-Math.PI / 2);
  for (let i = 1; i <= samples; i++) {
    const theta = -Math.PI / 2 + (2 * Math.PI * i) / samples;
    const x = cx + rx * Math.cos(theta);
    const y = cy + ry * Math.sin(theta);
    cumLen[i] = cumLen[i - 1] + Math.hypot(x - prevX, y - prevY);
    prevX = x;
    prevY = y;
  }
  const totalLen = cumLen[samples];
  const points: Array<{ x: number; y: number }> = [];

  for (let k = 0; k < count; k++) {
    const target = (totalLen * k) / count;
    let lo = 0;
    let hi = samples;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cumLen[mid] < target) lo = mid + 1;
      else hi = mid;
    }
    const idx = Math.max(1, lo);
    const segLen = cumLen[idx] - cumLen[idx - 1] || 1;
    const t = Math.max(0, Math.min(1, (target - cumLen[idx - 1]) / segLen));
    const theta = -Math.PI / 2 + (2 * Math.PI * (idx - 1 + t)) / samples;
    points.push({
      x: roundCoord(cx + rx * Math.cos(theta)),
      y: roundCoord(cy + ry * Math.sin(theta)),
    });
  }

  return points;
}

/**
 * Pure geometric layout engine for dining table top-down floor diagrams.
 * - Scales table dimensions dynamically so ALL seats (1..50) render 1:1 with zero overlap.
 * - Counter ('bar') tables strictly seat guests on ONE side only (bottom/front).
 * - Four-sided tables ('square' & 'rectangle') respect configured active seating sides
 *   so zero seats appear on blocked/wall sides.
 */
export function computeTableSeatLayout(
  rawShape: unknown,
  rawCapacity: number,
  sidesOverride?: Partial<TableSeatSides> | null
): TableSeatLayout {
  const parsedSpec = parseTableShapeSpec(rawShape);
  const shape = parsedSpec.shape;
  const activeSides: TableSeatSides =
    shape === 'bar'
      ? { ...COUNTER_SEAT_SIDES }
      : isFourSidedTableShape(shape)
      ? sidesOverride
        ? sanitizeSeatSides(sidesOverride)
        : parsedSpec.sides
      : { ...ALL_SEAT_SIDES };

  const safeCapacity = Number.isFinite(rawCapacity)
    ? Math.max(1, Math.min(MAX_RENDERED_SEAT_DOTS, Math.round(rawCapacity)))
    : 4;
  const renderedSeats = safeCapacity;
  const overflowSeats = 0;

  const dotRadius =
    renderedSeats <= 6
      ? 7.2
      : renderedSeats <= 12
      ? 6.4
      : renderedSeats <= 24
      ? 5.6
      : renderedSeats <= 36
      ? 5.0
      : 4.5;
  // Clearance tuned for top-down dining chairs with seated guests (~3.4r wide, ~3.1r deep)
  const minSpacing = dotRadius * 3.7 + 3.2;
  const dotGap = dotRadius * 1.3 + 2.6;
  const outerPad = dotRadius * 1.85 + 4.5;

  const seats: SeatDot[] = [];

  if (shape === 'round') {
    const minOrbitR =
      renderedSeats >= 2
        ? minSpacing / (2 * Math.sin(Math.PI / renderedSeats))
        : 0;
    const r = Math.max(38, Math.ceil(minOrbitR - dotGap));
    const orbitR = r + dotGap;
    const size = Math.ceil((orbitR + outerPad) * 2);
    const centerX = size / 2;
    const centerY = size / 2;

    for (let i = 0; i < renderedSeats; i++) {
      const angle = (2 * Math.PI * i) / renderedSeats - Math.PI / 2;
      seats.push({
        cx: roundCoord(centerX + orbitR * Math.cos(angle)),
        cy: roundCoord(centerY + orbitR * Math.sin(angle)),
        r: dotRadius,
        side: 'radial',
      });
    }

    const labelFontSize = Math.round(Math.min(30, Math.max(18, r * 0.48)));

    return {
      viewBoxWidth: size,
      viewBoxHeight: size,
      shape,
      activeSides,
      capacity: safeCapacity,
      renderedSeats,
      overflowSeats,
      centerX,
      centerY,
      labelFontSize,
      surface: { kind: 'circle', cx: centerX, cy: centerY, r },
      seats,
    };
  }

  if (shape === 'oval') {
    const aspect = renderedSeats >= 20 ? 1.85 : 1.65;
    let ry = 32;
    let rx = Math.round(ry * aspect);

    if (renderedSeats >= 2) {
      const targetPerimeter = renderedSeats * (minSpacing + 0.6);
      const h = Math.pow(aspect - 1, 2) / Math.pow(aspect + 1, 2);
      const perimFactor = Math.PI * (aspect + 1) * (1 + (3 * h) / (10 + Math.sqrt(4 - 3 * h)));
      const neededOrbitRy = targetPerimeter / perimFactor;
      ry = Math.max(32, Math.ceil(neededOrbitRy - dotGap));
      rx = Math.round(ry * aspect);
    }

    const orbitRx = rx + dotGap;
    const orbitRy = ry + dotGap;
    const viewBoxWidth = Math.ceil((orbitRx + outerPad) * 2);
    const viewBoxHeight = Math.ceil((orbitRy + outerPad) * 2);
    const centerX = viewBoxWidth / 2;
    const centerY = viewBoxHeight / 2;

    const pts = sampleUniformEllipsePoints(centerX, centerY, orbitRx, orbitRy, renderedSeats);
    for (const pt of pts) {
      seats.push({ cx: pt.x, cy: pt.y, r: dotRadius, side: 'radial' });
    }

    const labelFontSize = Math.round(Math.min(30, Math.max(18, ry * 0.56)));

    return {
      viewBoxWidth,
      viewBoxHeight,
      shape,
      activeSides,
      capacity: safeCapacity,
      renderedSeats,
      overflowSeats,
      centerX,
      centerY,
      labelFontSize,
      surface: { kind: 'ellipse', cx: centerX, cy: centerY, rx, ry },
      seats,
    };
  }

  if (shape === 'square') {
    const counts = computeSquareSideCounts(renderedSeats, activeSides);
    const maxSide = Math.max(counts.top, counts.bottom, counts.left, counts.right);
    const cornerInset = 10;
    const sideLen = Math.max(76, Math.ceil((maxSide + 1) * minSpacing + cornerInset * 2));

    const topMargin = counts.top > 0 ? dotGap + outerPad : outerPad + 4;
    const bottomMargin = counts.bottom > 0 ? dotGap + outerPad : outerPad + 4;
    const leftMargin = counts.left > 0 ? dotGap + outerPad : outerPad + 4;
    const rightMargin = counts.right > 0 ? dotGap + outerPad : outerPad + 4;

    const viewBoxWidth = Math.ceil(sideLen + leftMargin + rightMargin);
    const viewBoxHeight = Math.ceil(sideLen + topMargin + bottomMargin);
    const x = roundCoord(leftMargin);
    const y = roundCoord(topMargin);
    const centerX = roundCoord(x + sideLen / 2);
    const centerY = roundCoord(y + sideLen / 2);

    for (const sx of distributeEvenly(x + cornerInset, sideLen - cornerInset * 2, counts.top)) {
      seats.push({ cx: sx, cy: roundCoord(y - dotGap), r: dotRadius, side: 'top' });
    }
    for (const sx of distributeEvenly(x + cornerInset, sideLen - cornerInset * 2, counts.bottom)) {
      seats.push({ cx: sx, cy: roundCoord(y + sideLen + dotGap), r: dotRadius, side: 'bottom' });
    }
    for (const sy of distributeEvenly(y + cornerInset, sideLen - cornerInset * 2, counts.left)) {
      seats.push({ cx: roundCoord(x - dotGap), cy: sy, r: dotRadius, side: 'left' });
    }
    for (const sy of distributeEvenly(y + cornerInset, sideLen - cornerInset * 2, counts.right)) {
      seats.push({ cx: roundCoord(x + sideLen + dotGap), cy: sy, r: dotRadius, side: 'right' });
    }

    const labelFontSize = Math.round(Math.min(30, Math.max(19, sideLen * 0.28)));

    return {
      viewBoxWidth,
      viewBoxHeight,
      shape,
      activeSides,
      capacity: safeCapacity,
      renderedSeats,
      overflowSeats,
      centerX,
      centerY,
      labelFontSize,
      surface: { kind: 'rect', x, y, width: sideLen, height: sideLen, rx: 14 },
      seats,
    };
  }

  if (shape === 'bar') {
    // Strictly single-side counter: ALL 1..50 seats sit ONLY along the front (bottom) edge.
    const barDotRadius =
      renderedSeats <= 8 ? 7.0 : renderedSeats <= 16 ? 6.0 : renderedSeats <= 28 ? 5.2 : 4.5;
    const barMinSpacing = barDotRadius * 3.7 + 3.0;
    const barDotGap = barDotRadius * 1.3 + 2.6;
    const barOuterPad = barDotRadius * 1.85 + 4.5;
    const edgeInset = 10;

    const width = Math.max(156, Math.ceil((renderedSeats + 1) * barMinSpacing + edgeInset * 2));
    const height = Math.max(42, Math.min(72, Math.round(width * 0.14)));
    const viewBoxWidth = Math.ceil(width + barOuterPad * 2 + 8);
    const topSpace = Math.max(16, Math.round(barDotRadius * 2 + 4));
    const bottomSpace = barDotGap + barOuterPad + 2;
    const viewBoxHeight = Math.ceil(height + topSpace + bottomSpace);
    const centerX = viewBoxWidth / 2;
    const x = roundCoord(centerX - width / 2);
    const y = roundCoord(topSpace);

    for (const sx of distributeEvenly(x + edgeInset, width - edgeInset * 2, renderedSeats)) {
      seats.push({
        cx: sx,
        cy: roundCoord(y + height + barDotGap + 1),
        r: barDotRadius,
        side: 'bottom',
      });
    }

    const labelFontSize = Math.round(Math.min(26, Math.max(17, height * 0.46)));

    return {
      viewBoxWidth,
      viewBoxHeight,
      shape,
      activeSides,
      capacity: safeCapacity,
      renderedSeats,
      overflowSeats,
      centerX,
      centerY: roundCoord(y + height / 2),
      labelFontSize,
      surface: { kind: 'rect', x, y, width, height, rx: 10 },
      seats,
    };
  }

  // Default: 'rectangle'
  const counts = computeRectangleSideCounts(renderedSeats, activeSides);
  const maxHoriz = Math.max(counts.top, counts.bottom);
  const maxVert = Math.max(counts.left, counts.right);
  const cornerInset = 10;

  const width = Math.max(122, Math.ceil((maxHoriz + 1) * minSpacing + cornerInset * 2));
  const height = Math.max(62, Math.ceil((maxVert + 1) * minSpacing + cornerInset * 2));

  const topMargin = counts.top > 0 ? dotGap + outerPad : outerPad + 4;
  const bottomMargin = counts.bottom > 0 ? dotGap + outerPad : outerPad + 4;
  const leftMargin = counts.left > 0 ? dotGap + outerPad : outerPad + 4;
  const rightMargin = counts.right > 0 ? dotGap + outerPad : outerPad + 4;

  const viewBoxWidth = Math.ceil(width + leftMargin + rightMargin);
  const viewBoxHeight = Math.ceil(height + topMargin + bottomMargin);
  const x = roundCoord(leftMargin);
  const y = roundCoord(topMargin);
  const centerX = roundCoord(x + width / 2);
  const centerY = roundCoord(y + height / 2);

  for (const sx of distributeEvenly(x + cornerInset, width - cornerInset * 2, counts.top)) {
    seats.push({ cx: sx, cy: roundCoord(y - dotGap), r: dotRadius, side: 'top' });
  }
  for (const sx of distributeEvenly(x + cornerInset, width - cornerInset * 2, counts.bottom)) {
    seats.push({ cx: sx, cy: roundCoord(y + height + dotGap), r: dotRadius, side: 'bottom' });
  }
  for (const sy of distributeEvenly(y + cornerInset, height - cornerInset * 2, counts.left)) {
    seats.push({ cx: roundCoord(x - dotGap), cy: sy, r: dotRadius, side: 'left' });
  }
  for (const sy of distributeEvenly(y + cornerInset, height - cornerInset * 2, counts.right)) {
    seats.push({ cx: roundCoord(x + width + dotGap), cy: sy, r: dotRadius, side: 'right' });
  }

  const labelFontSize = Math.round(Math.min(28, Math.max(20, height * 0.36)));

  return {
    viewBoxWidth,
    viewBoxHeight,
    shape: 'rectangle',
    activeSides,
    capacity: safeCapacity,
    renderedSeats,
    overflowSeats,
    centerX,
    centerY,
    labelFontSize,
    surface: { kind: 'rect', x, y, width, height, rx: 14 },
    seats,
  };
}
