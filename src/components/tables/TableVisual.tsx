import {
  computeTableSeatLayout,
  getTableShapeLabel,
  isFourSidedTableShape,
  SEAT_SIDE_ORDER,
  TABLE_SHAPE_OPTIONS,
  type SeatDot,
  type SeatSideKey,
  type TableSeatSides,
  type TableSurface,
} from '../../lib/table-geometry';
import type { DiningTable, TableShape } from '../../types/restaurant';

interface TableVisualProps {
  shape?: TableShape | string;
  sides?: Partial<TableSeatSides> | null;
  tableNumber: string;
  capacity: number;
  occupiedSeats?: number;
  tableStatus?: DiningTable['status'];
  size?: 'card' | 'preview';
  className?: string;
}

/**
 * Computes rotation in degrees so a local chair/guest facing UP (-Y)
 * always faces squarely inward toward the table edge.
 */
function computeSeatRotation(seat: SeatDot, surface: TableSurface, centerX: number, centerY: number): number {
  if (seat.side === 'bottom') return 0;
  if (seat.side === 'top') return 180;
  if (seat.side === 'left') return 90;
  if (seat.side === 'right') return -90;

  let dx = centerX - seat.cx;
  let dy = centerY - seat.cy;
  if (surface.kind === 'ellipse' && surface.rx > 0 && surface.ry > 0) {
    // True inward normal of the ellipse so end-curve guests face squarely toward the rim
    dx = dx / (surface.rx * surface.rx);
    dy = dy / (surface.ry * surface.ry);
  }
  return Math.round(((Math.atan2(dy, dx) * 180) / Math.PI + 90) * 10) / 10;
}

/**
 * Selects which chair indices are occupied so partial seating looks natural
 * (opposite pairs facing each other on 4-sided tables; evenly spaced on round/oval/counter).
 */
function computeOccupiedSeatIndices(seats: SeatDot[], occupiedCount: number): Set<number> {
  const n = seats.length;
  const result = new Set<number>();
  const clamped = Math.max(0, Math.min(n, Math.round(occupiedCount)));
  if (clamped <= 0 || n === 0) return result;
  if (clamped >= n) {
    for (let i = 0; i < n; i++) result.add(i);
    return result;
  }

  const bySide: Record<'top' | 'bottom' | 'left' | 'right' | 'radial', number[]> = {
    top: [],
    bottom: [],
    left: [],
    right: [],
    radial: [],
  };
  seats.forEach((seat, idx) => {
    bySide[seat.side].push(idx);
  });

  if (bySide.radial.length === n || bySide.bottom.length === n) {
    // Round, oval, or single-side counter: distribute evenly
    for (let k = 0; k < clamped; k++) {
      result.add(Math.floor((k * n) / clamped));
    }
    return result;
  }

  // Four-sided tables: interleave opposite sides so diners naturally face each other
  const ordered: number[] = [];
  const maxTB = Math.max(bySide.top.length, bySide.bottom.length);
  for (let i = 0; i < maxTB; i++) {
    if (i < bySide.top.length) ordered.push(bySide.top[i]);
    if (i < bySide.bottom.length) ordered.push(bySide.bottom[i]);
  }
  const maxLR = Math.max(bySide.left.length, bySide.right.length);
  for (let i = 0; i < maxLR; i++) {
    if (i < bySide.left.length) ordered.push(bySide.left[i]);
    if (i < bySide.right.length) ordered.push(bySide.right[i]);
  }
  for (let i = 0; i < clamped && i < ordered.length; i++) {
    result.add(ordered[i]);
  }
  return result;
}

/**
 * Top-down architectural empty dining chair tucked neatly toward the table edge (-Y).
 * Normalized around (0, 0) for base seat radius 7.2.
 */
function EmptyDiningChair({
  cx,
  cy,
  r,
  rotationDeg,
}: {
  cx: number;
  cy: number;
  r: number;
  rotationDeg: number;
}) {
  const s = r / 7.2;
  return (
    <g
      transform={`translate(${cx} ${cy}) rotate(${rotationDeg}) scale(${s.toFixed(3)}) translate(0 -1.6)`}
      className="transition-transform duration-200"
    >
      {/* Soft Floor Contact Shadow */}
      <rect
        x={-10.2}
        y={-4.6}
        width={20.4}
        height={15.2}
        rx={5.2}
        className="fill-stone-900/[0.045] dark:fill-black/25"
      />

      {/* Empty Seat Cushion */}
      <rect
        x={-9.2}
        y={-5.8}
        width={18.4}
        height={13.2}
        rx={4.0}
        className="fill-stone-100 stroke-stone-300 dark:fill-slate-800/85 dark:stroke-slate-600/85"
        strokeWidth={0.95}
      />

      {/* Subtle Quilted Inner Cushion Panel */}
      <rect
        x={-6.4}
        y={-3.4}
        width={12.8}
        height={8.2}
        rx={2.4}
        className="fill-white/80 stroke-stone-200/90 dark:fill-slate-700/40 dark:stroke-slate-600/50"
        strokeWidth={0.7}
      />

      {/* Side Chair Frame Rails */}
      <path
        d="M -9.8 -2.4 L -9.8 4.4 C -9.8 6.0 -8.9 7.1 -7.4 7.7"
        fill="none"
        className="stroke-stone-400/80 dark:stroke-slate-500/80"
        strokeWidth={1.45}
        strokeLinecap="round"
      />
      <path
        d="M 9.8 -2.4 L 9.8 4.4 C 9.8 6.0 8.9 7.1 7.4 7.7"
        fill="none"
        className="stroke-stone-400/80 dark:stroke-slate-500/80"
        strokeWidth={1.45}
        strokeLinecap="round"
      />

      {/* Curved Dining Chair Backrest (calm neutral finish for vacant state) */}
      <path
        d="M -10.6 3.0 C -10.0 8.0 -5.4 10.4 0 10.4 C 5.4 10.4 10.0 8.0 10.6 3.0 L 8.5 2.7 C 7.9 6.2 4.3 7.7 0 7.7 C -4.3 7.7 -7.9 6.2 -8.5 2.7 Z"
        className="fill-stone-300 stroke-stone-400/70 dark:fill-slate-600 dark:stroke-slate-500/70"
        strokeWidth={0.65}
      />
    </g>
  );
}

/**
 * Top-down architectural dining chair with a seated guest facing UP (-Y).
 * Normalized around (0, 0) for base seat radius 7.2.
 */
function SeatedGuestChair({
  cx,
  cy,
  r,
  rotationDeg,
}: {
  cx: number;
  cy: number;
  r: number;
  rotationDeg: number;
}) {
  const s = r / 7.2;
  return (
    <g
      transform={`translate(${cx} ${cy}) rotate(${rotationDeg}) scale(${s.toFixed(3)})`}
      className="transition-transform duration-200"
    >
      {/* Subtle Floor Contact Shadow */}
      <rect
        x={-11.2}
        y={-5.2}
        width={22.4}
        height={17.6}
        rx={6.5}
        className="fill-stone-900/[0.08] dark:fill-black/40"
      />

      {/* Chair Seat Cushion */}
      <rect
        x={-9.8}
        y={-6.4}
        width={19.6}
        height={14.6}
        rx={4.6}
        className="fill-amber-100/95 stroke-amber-400/85 dark:fill-amber-950/65 dark:stroke-amber-600/70"
        strokeWidth={0.9}
      />

      {/* Subtle Side Chair Frame / Arm Rests */}
      <path
        d="M -10.4 -2.2 L -10.4 4.8 C -10.4 6.6 -9.4 7.8 -7.8 8.4"
        fill="none"
        className="stroke-amber-700/85 dark:stroke-amber-500/80"
        strokeWidth={1.65}
        strokeLinecap="round"
      />
      <path
        d="M 10.4 -2.2 L 10.4 4.8 C 10.4 6.6 9.4 7.8 7.8 8.4"
        fill="none"
        className="stroke-amber-700/85 dark:stroke-amber-500/80"
        strokeWidth={1.65}
        strokeLinecap="round"
      />

      {/* Curved Dining Chair Backrest */}
      <path
        d="M -11.4 3.4 C -10.8 8.8 -5.8 11.4 0 11.4 C 5.8 11.4 10.8 8.8 11.4 3.4 L 9.1 3.0 C 8.4 6.8 4.6 8.4 0 8.4 C -4.6 8.4 -8.4 6.8 -9.1 3.0 Z"
        className="fill-amber-700 stroke-amber-900/20 dark:fill-amber-500 dark:stroke-amber-200/25"
        strokeWidth={0.6}
      />

      {/* Seated Guest — Forearms Resting Forward Toward Table */}
      <path
        d="M -8.6 0.4 C -8.7 -3.2 -7.3 -6.8 -5.1 -9.0 C -4.4 -9.7 -3.2 -9.3 -3.3 -8.2 C -3.5 -6.2 -4.8 -4.2 -5.0 -1.6 Z"
        className="fill-stone-700 dark:fill-slate-300"
      />
      <path
        d="M 8.6 0.4 C 8.7 -3.2 7.3 -6.8 5.1 -9.0 C 4.4 -9.7 3.2 -9.3 3.3 -8.2 C 3.5 -6.2 4.8 -4.2 5.0 -1.6 Z"
        className="fill-stone-700 dark:fill-slate-300"
      />

      {/* Hands Peeking Slightly Forward Near Table Edge */}
      <circle cx={-4.1} cy={-9.2} r={1.45} className="fill-[#E4C2A2] dark:fill-[#E8CCB0]" />
      <circle cx={4.1} cy={-9.2} r={1.45} className="fill-[#E4C2A2] dark:fill-[#E8CCB0]" />

      {/* Seated Guest — Shoulders & Torso */}
      <path
        d="M -9.2 1.8 C -9.2 -2.6 -5.8 -4.5 0 -4.5 C 5.8 -4.5 9.2 -2.6 9.2 1.8 C 9.2 5.2 6.0 6.8 0 6.8 C -6.0 6.8 -9.2 5.2 -9.2 1.8 Z"
        className="fill-stone-800 stroke-stone-950/15 dark:fill-slate-200 dark:stroke-slate-900/20"
        strokeWidth={0.6}
      />

      {/* Subtle Shoulder Collar Fold Highlight */}
      <path
        d="M -4.2 -2.4 C -2.2 -3.6 2.2 -3.6 4.2 -2.4"
        fill="none"
        className="stroke-white/25 dark:stroke-slate-900/20"
        strokeWidth={0.9}
        strokeLinecap="round"
      />

      {/* Seated Guest — Head (Forehead/Skin Edge + Dark Hair Crown) */}
      <circle
        cx={0}
        cy={-0.9}
        r={4.55}
        className="fill-[#E4C2A2] stroke-stone-900/25 dark:fill-[#E8CCB0] dark:stroke-slate-900/40"
        strokeWidth={0.75}
      />
      {/* Hair Crown Covering Rear & Sides Facing Away From Table */}
      <path
        d="M -4.45 -1.3 C -4.65 2.0 -2.65 3.75 0 3.75 C 2.65 3.75 4.65 2.0 4.45 -1.3 C 3.4 -3.1 1.6 -3.8 0 -3.4 C -1.6 -3.8 -3.4 -3.1 -4.45 -1.3 Z"
        className="fill-stone-900 dark:fill-stone-800"
      />
      {/* Subtle Top-Down Crown Highlight */}
      <path
        d="M -2.2 1.1 C -1.0 2.0 1.0 2.0 2.2 1.1"
        fill="none"
        className="stroke-white/25 dark:stroke-white/30"
        strokeWidth={0.85}
        strokeLinecap="round"
      />
    </g>
  );
}

/**
 * Top-down architectural dining table visual with realistic chairs and seated guests
 * indicating exactly how many guests sit at the table and on which sides.
 */
export function TableVisual({
  shape,
  sides,
  tableNumber,
  capacity,
  occupiedSeats,
  tableStatus,
  size = 'card',
  className = '',
}: TableVisualProps) {
  const layout = computeTableSeatLayout(shape, capacity, sides);
  const cleanLabel = tableNumber.trim().slice(0, 8).toUpperCase() || '#';
  const isPreview = size === 'preview';

  const resolvedOccupiedCount =
    occupiedSeats === undefined
      ? layout.renderedSeats
      : Math.max(0, Math.min(layout.renderedSeats, Math.round(occupiedSeats)));
  const occupiedIndices = computeOccupiedSeatIndices(layout.seats, resolvedOccupiedCount);
  const isEmptyTable = resolvedOccupiedCount === 0;
  const isReservedEmpty = isEmptyTable && tableStatus === 'reserved';

  const tableStrokeClass = isEmptyTable
    ? isReservedEmpty
      ? 'fill-white dark:fill-[#1e262f] stroke-amber-400/80 dark:stroke-amber-500/65 transition-all duration-200'
      : 'fill-white dark:fill-[#1e262f] stroke-stone-300 dark:stroke-slate-600 transition-all duration-200'
    : 'fill-white dark:fill-[#1e262f] stroke-amber-500/85 dark:stroke-amber-500/75 transition-all duration-200';

  const tableInnerClass = isEmptyTable
    ? isReservedEmpty
      ? 'fill-amber-50/30 dark:fill-amber-950/15 stroke-amber-200/70 dark:stroke-amber-800/40'
      : 'fill-stone-50/75 dark:fill-slate-800/35 stroke-stone-200/85 dark:stroke-slate-700/65'
    : 'fill-amber-50/45 dark:fill-amber-950/20 stroke-amber-200/75 dark:stroke-amber-800/45';

  // Proportional display size: crisp and unclipped inside both mobile modal previews and floor cards
  const scale = isPreview ? 1.0 : 1.06;
  const maxW = isPreview ? 360 : 350;
  const maxH = isPreview ? 168 : 225;
  const fitRatio = Math.min(
    scale,
    maxW / layout.viewBoxWidth,
    maxH / layout.viewBoxHeight
  );
  const svgWidth = Math.round(layout.viewBoxWidth * fitRatio);
  const svgHeight = Math.round(layout.viewBoxHeight * fitRatio);

  const labelFontSize =
    cleanLabel.length >= 6
      ? Math.max(13, Math.round(layout.labelFontSize * 0.72))
      : cleanLabel.length >= 4
      ? Math.max(15, Math.round(layout.labelFontSize * 0.85))
      : layout.labelFontSize;

  const activeSideMask = SEAT_SIDE_ORDER.filter((k) => layout.activeSides[k]).join(',');

  return (
    <div
      className={`relative inline-flex items-center justify-center max-w-full select-none ${className}`}
      data-testid={isPreview ? 'table-live-preview' : 'table-card-visual'}
      data-table-shape={layout.shape}
      data-seat-dots={layout.renderedSeats}
      data-occupied-seats={resolvedOccupiedCount}
      data-active-sides={activeSideMask}
    >
      <svg
        width={svgWidth}
        height={svgHeight}
        viewBox={`0 0 ${layout.viewBoxWidth} ${layout.viewBoxHeight}`}
        className="max-w-full h-auto block"
        role="img"
        aria-label={`${getTableShapeLabel(layout.shape)} table ${cleanLabel} with ${resolvedOccupiedCount} occupied and ${
          layout.renderedSeats - resolvedOccupiedCount
        } empty ${layout.renderedSeats - resolvedOccupiedCount === 1 ? 'chair' : 'chairs'}`}
      >
        {/* Top-Down Dining Chairs — Seated Guests vs Empty Tucked Chairs */}
        {layout.seats.map((seat, idx) => {
          const rot = computeSeatRotation(seat, layout.surface, layout.centerX, layout.centerY);
          return occupiedIndices.has(idx) ? (
            <SeatedGuestChair key={`seat-${idx}`} cx={seat.cx} cy={seat.cy} r={seat.r} rotationDeg={rot} />
          ) : (
            <EmptyDiningChair key={`seat-${idx}`} cx={seat.cx} cy={seat.cy} r={seat.r} rotationDeg={rot} />
          );
        })}

        {/* Tabletop Surface */}
        {layout.surface.kind === 'circle' && (
          <>
            <circle
              cx={layout.surface.cx}
              cy={layout.surface.cy + 1.5}
              r={layout.surface.r}
              className="fill-stone-900/[0.04] dark:fill-black/25"
            />
            <circle
              cx={layout.surface.cx}
              cy={layout.surface.cy}
              r={layout.surface.r}
              className={tableStrokeClass}
              strokeWidth={2}
              strokeDasharray={isReservedEmpty ? '5 4' : undefined}
            />
            <circle
              cx={layout.surface.cx}
              cy={layout.surface.cy}
              r={Math.max(10, layout.surface.r - 6)}
              className={tableInnerClass}
              strokeWidth={1}
            />
          </>
        )}

        {layout.surface.kind === 'ellipse' && (
          <>
            <ellipse
              cx={layout.surface.cx}
              cy={layout.surface.cy + 1.5}
              rx={layout.surface.rx}
              ry={layout.surface.ry}
              className="fill-stone-900/[0.04] dark:fill-black/25"
            />
            <ellipse
              cx={layout.surface.cx}
              cy={layout.surface.cy}
              rx={layout.surface.rx}
              ry={layout.surface.ry}
              className={tableStrokeClass}
              strokeWidth={2}
              strokeDasharray={isReservedEmpty ? '5 4' : undefined}
            />
            <ellipse
              cx={layout.surface.cx}
              cy={layout.surface.cy}
              rx={Math.max(10, layout.surface.rx - 6)}
              ry={Math.max(10, layout.surface.ry - 6)}
              className={tableInnerClass}
              strokeWidth={1}
            />
          </>
        )}

        {layout.surface.kind === 'rect' && (
          <>
            <rect
              x={layout.surface.x}
              y={layout.surface.y + 1.5}
              width={layout.surface.width}
              height={layout.surface.height}
              rx={layout.surface.rx}
              className="fill-stone-900/[0.04] dark:fill-black/25"
            />
            <rect
              x={layout.surface.x}
              y={layout.surface.y}
              width={layout.surface.width}
              height={layout.surface.height}
              rx={layout.surface.rx}
              className={tableStrokeClass}
              strokeWidth={2}
              strokeDasharray={isReservedEmpty ? '5 4' : undefined}
            />
            {layout.shape === 'bar' ? (
              <line
                x1={layout.surface.x + 14}
                y1={layout.surface.y + 8}
                x2={layout.surface.x + layout.surface.width - 14}
                y2={layout.surface.y + 8}
                className={
                  isEmptyTable
                    ? 'stroke-stone-300 dark:stroke-slate-600'
                    : 'stroke-amber-300/90 dark:stroke-amber-700/70'
                }
                strokeWidth={1.75}
                strokeLinecap="round"
              />
            ) : (
              <rect
                x={layout.surface.x + 6}
                y={layout.surface.y + 6}
                width={Math.max(12, layout.surface.width - 12)}
                height={Math.max(12, layout.surface.height - 12)}
                rx={Math.max(4, layout.surface.rx - 4)}
                className={tableInnerClass}
                strokeWidth={1}
              />
            )}
          </>
        )}

        {/* Centered Table Number */}
        <text
          x={layout.centerX}
          y={layout.centerY + (layout.shape === 'bar' ? 3 : 1)}
          textAnchor="middle"
          dominantBaseline="central"
          className={
            isEmptyTable
              ? 'fill-stone-700 dark:fill-slate-200 font-mono-num font-bold'
              : 'fill-stone-900 dark:fill-amber-100 font-mono-num font-bold'
          }
          fontSize={labelFontSize}
          letterSpacing="-0.02em"
        >
          {cleanLabel}
        </text>
      </svg>
    </div>
  );
}

function MiniChair({ x, y, rot, chairClass, guestClass }: { x: number; y: number; rot: number; chairClass: string; guestClass: string }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot})`}>
      <path d="M -3 0.9 C -2.6 2.9 2.6 2.9 3 0.9" fill="none" strokeWidth="1.25" strokeLinecap="round" className={chairClass} />
      <circle cx="0" cy="-0.4" r="1.45" className={guestClass} />
    </g>
  );
}

/**
 * Compact visual icon for each table shape inside the selector buttons.
 */
function ShapeGlyph({ shape, active }: { shape: TableShape; active: boolean }) {
  const strokeClass = active
    ? 'stroke-amber-700 dark:stroke-amber-300 fill-amber-100/90 dark:fill-amber-900/50'
    : 'stroke-stone-500 dark:stroke-stone-400 fill-stone-100 dark:fill-stone-800/80';
  const chairClass = active
    ? 'stroke-amber-700 dark:stroke-amber-400'
    : 'stroke-stone-400 dark:stroke-stone-500';
  const guestClass = active
    ? 'fill-stone-800 dark:fill-stone-100'
    : 'fill-stone-500 dark:fill-stone-400';

  return (
    <svg viewBox="0 0 44 30" className="w-9 h-6 shrink-0" aria-hidden="true">
      {shape === 'round' && (
        <>
          <circle cx="22" cy="15" r="7.8" strokeWidth="1.7" className={strokeClass} />
          <MiniChair x={22} y={3.4} rot={180} chairClass={chairClass} guestClass={guestClass} />
          <MiniChair x={22} y={26.6} rot={0} chairClass={chairClass} guestClass={guestClass} />
          <MiniChair x={10.4} y={15} rot={90} chairClass={chairClass} guestClass={guestClass} />
          <MiniChair x={33.6} y={15} rot={-90} chairClass={chairClass} guestClass={guestClass} />
        </>
      )}
      {shape === 'square' && (
        <>
          <rect x="14" y="7" width="16" height="16" rx="3" strokeWidth="1.7" className={strokeClass} />
          <MiniChair x={22} y={3.4} rot={180} chairClass={chairClass} guestClass={guestClass} />
          <MiniChair x={22} y={26.6} rot={0} chairClass={chairClass} guestClass={guestClass} />
          <MiniChair x={10.4} y={15} rot={90} chairClass={chairClass} guestClass={guestClass} />
          <MiniChair x={33.6} y={15} rot={-90} chairClass={chairClass} guestClass={guestClass} />
        </>
      )}
      {shape === 'rectangle' && (
        <>
          <rect x="8.5" y="8" width="27" height="14" rx="3" strokeWidth="1.7" className={strokeClass} />
          <MiniChair x={16} y={3.9} rot={180} chairClass={chairClass} guestClass={guestClass} />
          <MiniChair x={28} y={3.9} rot={180} chairClass={chairClass} guestClass={guestClass} />
          <MiniChair x={16} y={26.1} rot={0} chairClass={chairClass} guestClass={guestClass} />
          <MiniChair x={28} y={26.1} rot={0} chairClass={chairClass} guestClass={guestClass} />
          <MiniChair x={4.3} y={15} rot={90} chairClass={chairClass} guestClass={guestClass} />
          <MiniChair x={39.7} y={15} rot={-90} chairClass={chairClass} guestClass={guestClass} />
        </>
      )}
      {shape === 'oval' && (
        <>
          <ellipse cx="22" cy="15" rx="13.5" ry="7.3" strokeWidth="1.7" className={strokeClass} />
          <MiniChair x={15.5} y={4.0} rot={162} chairClass={chairClass} guestClass={guestClass} />
          <MiniChair x={28.5} y={4.0} rot={-162} chairClass={chairClass} guestClass={guestClass} />
          <MiniChair x={15.5} y={26.0} rot={18} chairClass={chairClass} guestClass={guestClass} />
          <MiniChair x={28.5} y={26.0} rot={-18} chairClass={chairClass} guestClass={guestClass} />
          <MiniChair x={4.5} y={15} rot={90} chairClass={chairClass} guestClass={guestClass} />
          <MiniChair x={39.5} y={15} rot={-90} chairClass={chairClass} guestClass={guestClass} />
        </>
      )}
      {shape === 'bar' && (
        <>
          <rect x="6" y="7" width="32" height="9" rx="2.5" strokeWidth="1.7" className={strokeClass} />
          <MiniChair x={11} y={21.8} rot={0} chairClass={chairClass} guestClass={guestClass} />
          <MiniChair x={18.3} y={21.8} rot={0} chairClass={chairClass} guestClass={guestClass} />
          <MiniChair x={25.7} y={21.8} rot={0} chairClass={chairClass} guestClass={guestClass} />
          <MiniChair x={33} y={21.8} rot={0} chairClass={chairClass} guestClass={guestClass} />
        </>
      )}
    </svg>
  );
}

export function TableShapePicker({
  value,
  onChange,
}: {
  value: TableShape;
  onChange: (shape: TableShape) => void;
}) {
  return (
    <div
      className="grid grid-cols-3 sm:grid-cols-5 gap-2"
      role="radiogroup"
      aria-label="Table shape"
    >
      {TABLE_SHAPE_OPTIONS.map((opt) => {
        const active = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(opt.id)}
            className={`flex flex-col items-center justify-center gap-1 py-2.5 px-2 rounded-xl border text-center transition-all ${
              active
                ? 'border-amber-600 bg-amber-50/85 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 ring-1 ring-amber-600/30'
                : 'border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-600 dark:text-stone-300 hover:border-stone-300 dark:hover:border-stone-600 hover:bg-stone-50 dark:hover:bg-stone-800/60'
            }`}
          >
            <ShapeGlyph shape={opt.id} active={active} />
            <span className="text-[11px] font-semibold leading-tight">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

const SIDE_BUTTON_LABELS: ReadonlyArray<{ key: SeatSideKey; label: string }> = [
  { key: 'top', label: 'Top' },
  { key: 'bottom', label: 'Bottom' },
  { key: 'left', label: 'Left' },
  { key: 'right', label: 'Right' },
];

/**
 * Interactive seating-side configurator for four-sided tables (Square & Rectangle)
 * and a clear single-side rule indicator for Counter tables.
 */
export function TableSeatingSidesPicker({
  shape,
  sides,
  onChange,
}: {
  shape: TableShape;
  sides: TableSeatSides;
  onChange: (next: TableSeatSides) => void;
}) {
  if (shape === 'bar') {
    return (
      <div
        data-testid="counter-single-side-note"
        className="rounded-lg border border-amber-200/80 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30 px-3 py-2 text-xs text-amber-900 dark:text-amber-200"
      >
        Counter seating places all guests strictly on one side only.
      </div>
    );
  }

  if (!isFourSidedTableShape(shape)) {
    return null;
  }

  const activeCount = SEAT_SIDE_ORDER.filter((k) => sides[k]).length;

  function toggleSide(sideKey: SeatSideKey) {
    const isCurrentlyOn = sides[sideKey];
    if (isCurrentlyOn && activeCount <= 1) {
      return; // Always keep at least 1 active seating side
    }
    onChange({
      ...sides,
      [sideKey]: !isCurrentlyOn,
    });
  }

  return (
    <div className="space-y-1.5" data-testid="seating-sides-picker">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-stone-700 dark:text-stone-300">
          Seating Sides
        </span>
        <span className="text-[11px] text-stone-400 dark:text-stone-500">
          Turn off any side with no seats (e.g. wall side)
        </span>
      </div>
      <div className="grid grid-cols-4 gap-2" role="group" aria-label="Active seating sides">
        {SIDE_BUTTON_LABELS.map(({ key, label }) => {
          const active = sides[key];
          const lockedLast = active && activeCount <= 1;
          return (
            <button
              key={key}
              type="button"
              aria-pressed={active}
              disabled={lockedLast}
              onClick={() => toggleSide(key)}
              data-testid={`seat-side-toggle-${key}`}
              className={`min-h-[38px] px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-all ${
                active
                  ? 'border-amber-600 bg-amber-50 dark:bg-amber-950/45 text-amber-900 dark:text-amber-200'
                  : 'border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900/60 text-stone-400 dark:text-stone-500 line-through hover:text-stone-600 dark:hover:text-stone-300'
              } ${lockedLast ? 'opacity-80 cursor-not-allowed' : ''}`}
            >
              {label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
