import {
  computeTableSeatLayout,
  getTableShapeLabel,
  isFourSidedTableShape,
  SEAT_SIDE_ORDER,
  TABLE_SHAPE_OPTIONS,
  type SeatSideKey,
  type TableSeatSides,
} from '../../lib/table-geometry';
import type { TableShape } from '../../types/restaurant';

interface TableVisualProps {
  shape?: TableShape | string;
  sides?: Partial<TableSeatSides> | null;
  tableNumber: string;
  capacity: number;
  size?: 'card' | 'preview';
  className?: string;
}

/**
 * Top-down architectural dining table visual with exact perimeter seat dots
 * indicating how many guests can sit at the table and on which sides.
 */
export function TableVisual({
  shape,
  sides,
  tableNumber,
  capacity,
  size = 'card',
  className = '',
}: TableVisualProps) {
  const layout = computeTableSeatLayout(shape, capacity, sides);
  const cleanLabel = tableNumber.trim().slice(0, 8).toUpperCase() || '#';
  const isPreview = size === 'preview';

  // Proportional display size: crisp and unclipped inside both mobile modal previews and floor cards
  const scale = isPreview ? 1.0 : 1.04;
  const maxW = isPreview ? 360 : 350;
  const maxH = isPreview ? 156 : 215;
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
      data-active-sides={activeSideMask}
    >
      <svg
        width={svgWidth}
        height={svgHeight}
        viewBox={`0 0 ${layout.viewBoxWidth} ${layout.viewBoxHeight}`}
        className="max-w-full h-auto block"
        role="img"
        aria-label={`${getTableShapeLabel(layout.shape)} table ${cleanLabel} with ${layout.capacity} ${
          layout.capacity === 1 ? 'seat' : 'seats'
        }`}
      >
        {/* Perimeter Seat Dots (every single guest seat rendered 1:1) */}
        {layout.seats.map((dot, idx) => (
          <g key={`seat-${idx}`}>
            <circle
              cx={dot.cx}
              cy={dot.cy}
              r={dot.r}
              className="fill-amber-600 dark:fill-amber-400 transition-all duration-200"
            />
            {dot.r >= 4.5 && (
              <circle
                cx={dot.cx}
                cy={dot.cy}
                r={Math.max(1.3, dot.r * 0.34)}
                className="fill-amber-50/85 dark:fill-stone-950/65"
              />
            )}
          </g>
        ))}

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
              className="fill-white dark:fill-[#1e262f] stroke-amber-500/85 dark:stroke-amber-500/75 transition-all duration-200"
              strokeWidth={2}
            />
            <circle
              cx={layout.surface.cx}
              cy={layout.surface.cy}
              r={Math.max(10, layout.surface.r - 6)}
              className="fill-amber-50/45 dark:fill-amber-950/20 stroke-amber-200/75 dark:stroke-amber-800/45"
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
              className="fill-white dark:fill-[#1e262f] stroke-amber-500/85 dark:stroke-amber-500/75 transition-all duration-200"
              strokeWidth={2}
            />
            <ellipse
              cx={layout.surface.cx}
              cy={layout.surface.cy}
              rx={Math.max(10, layout.surface.rx - 6)}
              ry={Math.max(10, layout.surface.ry - 6)}
              className="fill-amber-50/45 dark:fill-amber-950/20 stroke-amber-200/75 dark:stroke-amber-800/45"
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
              className="fill-white dark:fill-[#1e262f] stroke-amber-500/85 dark:stroke-amber-500/75 transition-all duration-200"
              strokeWidth={2}
            />
            {layout.shape === 'bar' ? (
              <line
                x1={layout.surface.x + 14}
                y1={layout.surface.y + 8}
                x2={layout.surface.x + layout.surface.width - 14}
                y2={layout.surface.y + 8}
                className="stroke-amber-300/90 dark:stroke-amber-700/70"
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
                className="fill-amber-50/45 dark:fill-amber-950/20 stroke-amber-200/75 dark:stroke-amber-800/45"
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
          className="fill-stone-900 dark:fill-amber-100 font-mono-num font-bold"
          fontSize={labelFontSize}
          letterSpacing="-0.02em"
        >
          {cleanLabel}
        </text>
      </svg>
    </div>
  );
}

/**
 * Compact visual icon for each table shape inside the selector buttons.
 */
function ShapeGlyph({ shape, active }: { shape: TableShape; active: boolean }) {
  const strokeClass = active
    ? 'stroke-amber-700 dark:stroke-amber-300 fill-amber-100/90 dark:fill-amber-900/50'
    : 'stroke-stone-500 dark:stroke-stone-400 fill-stone-100 dark:fill-stone-800/80';
  const dotClass = active
    ? 'fill-amber-700 dark:fill-amber-400'
    : 'fill-stone-400 dark:fill-stone-500';

  return (
    <svg viewBox="0 0 44 30" className="w-9 h-6 shrink-0" aria-hidden="true">
      {shape === 'round' && (
        <>
          <circle cx="22" cy="15" r="8" strokeWidth="1.8" className={strokeClass} />
          <circle cx="22" cy="3.5" r="1.8" className={dotClass} />
          <circle cx="22" cy="26.5" r="1.8" className={dotClass} />
          <circle cx="10.5" cy="15" r="1.8" className={dotClass} />
          <circle cx="33.5" cy="15" r="1.8" className={dotClass} />
        </>
      )}
      {shape === 'square' && (
        <>
          <rect x="14" y="7" width="16" height="16" rx="3" strokeWidth="1.8" className={strokeClass} />
          <circle cx="22" cy="3.5" r="1.8" className={dotClass} />
          <circle cx="22" cy="26.5" r="1.8" className={dotClass} />
          <circle cx="10.5" cy="15" r="1.8" className={dotClass} />
          <circle cx="33.5" cy="15" r="1.8" className={dotClass} />
        </>
      )}
      {shape === 'rectangle' && (
        <>
          <rect x="8" y="8" width="28" height="14" rx="3" strokeWidth="1.8" className={strokeClass} />
          <circle cx="16" cy="4" r="1.8" className={dotClass} />
          <circle cx="28" cy="4" r="1.8" className={dotClass} />
          <circle cx="16" cy="26" r="1.8" className={dotClass} />
          <circle cx="28" cy="26" r="1.8" className={dotClass} />
          <circle cx="4" cy="15" r="1.8" className={dotClass} />
          <circle cx="40" cy="15" r="1.8" className={dotClass} />
        </>
      )}
      {shape === 'oval' && (
        <>
          <ellipse cx="22" cy="15" rx="14" ry="7.5" strokeWidth="1.8" className={strokeClass} />
          <circle cx="15" cy="4.2" r="1.8" className={dotClass} />
          <circle cx="29" cy="4.2" r="1.8" className={dotClass} />
          <circle cx="15" cy="25.8" r="1.8" className={dotClass} />
          <circle cx="29" cy="25.8" r="1.8" className={dotClass} />
          <circle cx="4.5" cy="15" r="1.8" className={dotClass} />
          <circle cx="39.5" cy="15" r="1.8" className={dotClass} />
        </>
      )}
      {shape === 'bar' && (
        <>
          <rect x="6" y="7" width="32" height="9" rx="2.5" strokeWidth="1.8" className={strokeClass} />
          <circle cx="11" cy="22" r="1.9" className={dotClass} />
          <circle cx="18.3" cy="22" r="1.9" className={dotClass} />
          <circle cx="25.7" cy="22" r="1.9" className={dotClass} />
          <circle cx="33" cy="22" r="1.9" className={dotClass} />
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
