export const SWIPE_DELETE_THRESHOLD_PX = 68;
export const SWIPE_FLICK_MIN_DISTANCE_PX = 42;
export const SWIPE_FLICK_VELOCITY_PX_PER_MS = 0.35;
export const SWIPE_LOCK_THRESHOLD_PX = 6;
export const SWIPE_TAP_SLOP_PX = 8;
export const SWIPE_MAX_OFFSET_PX = 220;

export type SwipeAxis = 'x' | 'y' | null;

export interface SwipeEvaluation {
  axis: SwipeAxis;
  clampedDx: number;
  willDelete: boolean;
  direction: 'left' | 'right' | null;
  isTap: boolean;
}

/**
 * Evaluates horizontal swipe-to-delete gesture for notifications.
 * Supports swiping either LEFT (dx < 0) or RIGHT (dx > 0) past the distance threshold
 * or via a quick horizontal flick, while preserving natural vertical scrolling when dy dominates.
 */
export function evaluateNotificationSwipe(
  dx: number,
  dy: number,
  currentAxis: SwipeAxis = null,
  elapsedMs?: number
): SwipeEvaluation {
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);

  let axis: SwipeAxis = currentAxis;
  if (!axis) {
    if (absX > SWIPE_LOCK_THRESHOLD_PX && absX >= absY * 0.8) {
      axis = 'x';
    } else if (absY > SWIPE_LOCK_THRESHOLD_PX && absY > absX) {
      axis = 'y';
    }
  }

  if (axis === 'y') {
    return {
      axis: 'y',
      clampedDx: 0,
      willDelete: false,
      direction: null,
      isTap: false,
    };
  }

  const clampedDx =
    axis === 'x'
      ? Math.max(-SWIPE_MAX_OFFSET_PX, Math.min(SWIPE_MAX_OFFSET_PX, dx))
      : 0;

  const velocity =
    typeof elapsedMs === 'number' && elapsedMs > 0 ? absX / elapsedMs : 0;
  const reachedDistance = Math.abs(clampedDx) >= SWIPE_DELETE_THRESHOLD_PX;
  const reachedFlick =
    Math.abs(clampedDx) >= SWIPE_FLICK_MIN_DISTANCE_PX &&
    velocity >= SWIPE_FLICK_VELOCITY_PX_PER_MS;

  const willDelete = axis === 'x' && (reachedDistance || reachedFlick);
  const direction =
    clampedDx < -SWIPE_TAP_SLOP_PX
      ? 'left'
      : clampedDx > SWIPE_TAP_SLOP_PX
        ? 'right'
        : null;
  const isTap = axis === null && absX <= SWIPE_TAP_SLOP_PX && absY <= SWIPE_TAP_SLOP_PX;

  return {
    axis,
    clampedDx,
    willDelete,
    direction,
    isTap,
  };
}

export function getNotificationCategoryLabel(type?: string | null): string {
  const normalized = (type || '').trim().toLowerCase();
  switch (normalized) {
    case 'order':
      return 'Order';
    case 'kitchen':
      return 'Kitchen';
    case 'inventory':
      return 'Inventory';
    case 'reservation':
      return 'Reservation';
    case 'payment':
      return 'Payment';
    case 'system':
      return 'System';
    default:
      return normalized ? normalized.charAt(0).toUpperCase() + normalized.slice(1) : 'Alert';
  }
}

export function formatNotificationTimestamp(iso?: string | null): string {
  if (!iso) return '';
  try {
    const parsed = new Date(iso);
    if (Number.isNaN(parsed.getTime())) return '';
    return parsed.toLocaleString('en-IN', {
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}
