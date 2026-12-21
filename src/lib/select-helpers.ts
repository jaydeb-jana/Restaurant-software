export interface SelectRect {
  top: number;
  bottom: number;
  left: number;
  right: number;
  width: number;
  height: number;
}

export interface SelectMenuPosition {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
  placement: 'bottom' | 'top';
}

export function computeSelectMenuPosition(
  triggerRect: SelectRect,
  viewport: { width: number; height: number },
  optionCount: number,
  longestOptionChars = 0
): SelectMenuPosition {
  const margin = 8;
  const gap = 6;
  const estimatedHeight = Math.min(280, Math.max(48, optionCount * 40 + 16));

  const spaceBelow = Math.max(0, viewport.height - triggerRect.bottom - margin - gap);
  const spaceAbove = Math.max(0, triggerRect.top - margin - gap);

  const openUpward = spaceBelow < estimatedHeight && spaceAbove > spaceBelow;
  const placement: 'bottom' | 'top' = openUpward ? 'top' : 'bottom';
  const availableVertical = openUpward ? spaceAbove : spaceBelow;
  const maxHeight = Math.max(120, Math.min(280, availableVertical));

  const renderedHeight = Math.min(estimatedHeight, maxHeight);
  const top = openUpward
    ? Math.max(margin, triggerRect.top - gap - renderedHeight)
    : Math.min(viewport.height - margin - Math.min(renderedHeight, 120), triggerRect.bottom + gap);

  const maxAllowedWidth = Math.max(120, viewport.width - margin * 2);
  const contentFitWidth =
    longestOptionChars > 0 ? Math.min(340, Math.ceil(longestOptionChars * 8.4) + 72) : 0;
  const width = Math.min(
    maxAllowedWidth,
    Math.max(triggerRect.width, contentFitWidth, 160)
  );
  const left = Math.max(margin, Math.min(triggerRect.left, viewport.width - margin - width));

  return {
    top,
    left,
    width,
    maxHeight,
    placement,
  };
}

export function getNextEnabledOptionIndex(
  options: Array<{ disabled?: boolean }>,
  currentIndex: number,
  direction: 1 | -1
): number {
  const len = options.length;
  if (len === 0) return -1;
  for (let step = 1; step <= len; step++) {
    const candidate = (currentIndex + direction * step + len) % len;
    if (!options[candidate]?.disabled) {
      return candidate;
    }
  }
  return -1;
}
