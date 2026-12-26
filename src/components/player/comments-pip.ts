export type PipCorner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

export interface PipSize {
  width: number;
  height: number;
}

export interface PipBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface PipInsets {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export interface PipPosition {
  x: number;
  y: number;
}

function clamp(value: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.max(min, Math.min(max, value));
}

export function computeCommentsPipSize(params: {
  width: number;
  height: number;
  isTablet: boolean;
}): PipSize {
  const { width, height, isTablet } = params;
  const safeWidth = Math.max(240, width || 360);
  const isLandscape = safeWidth > (height || 640);

  let pipWidth: number;
  if (isTablet) {
    pipWidth = clamp(Math.round(safeWidth * 0.3), 220, 320);
  } else if (isLandscape) {
    pipWidth = clamp(Math.round(safeWidth * 0.28), 184, 260);
  } else {
    pipWidth = clamp(Math.round(safeWidth * 0.44), 160, 220);
  }

  return {
    width: pipWidth,
    height: Math.round((pipWidth * 9) / 16),
  };
}

export function computeCommentsPipBounds(params: {
  width: number;
  height: number;
  pipWidth: number;
  pipHeight: number;
  insets: PipInsets;
  keyboardHeight?: number;
  margin?: number;
  topSafeOffset?: number;
}): PipBounds {
  const {
    width,
    height,
    pipWidth,
    pipHeight,
    insets,
    keyboardHeight = 0,
    margin = 12,
    topSafeOffset = 0,
  } = params;

  const minX = Math.max(margin, insets.left + margin);
  const maxX = Math.max(
    minX,
    width - pipWidth - Math.max(margin, insets.right + margin)
  );
  const minY = Math.max(margin, insets.top + margin + topSafeOffset);
  const bottomClearance =
    keyboardHeight > 0
      ? keyboardHeight + margin
      : Math.max(margin, insets.bottom + margin);
  const maxY = Math.max(minY, height - pipHeight - bottomClearance);

  return { minX, maxX, minY, maxY };
}

export function clampPipPosition(
  x: number,
  y: number,
  bounds: PipBounds
): PipPosition {
  return {
    x: clamp(x, bounds.minX, bounds.maxX),
    y: clamp(y, bounds.minY, bounds.maxY),
  };
}

export function getPipCornerPosition(
  corner: PipCorner,
  bounds: PipBounds
): PipPosition {
  const x =
    corner === 'top-left' || corner === 'bottom-left'
      ? bounds.minX
      : bounds.maxX;
  const y =
    corner === 'top-left' || corner === 'top-right'
      ? bounds.minY
      : bounds.maxY;
  return { x, y };
}

export function computeNearestPipCorner(params: {
  x: number;
  y: number;
  vx?: number;
  vy?: number;
  bounds: PipBounds;
}): PipCorner {
  const { x, y, vx = 0, vy = 0, bounds } = params;
  const projectedX = x + vx * 120;
  const projectedY = y + vy * 120;
  const midX = (bounds.minX + bounds.maxX) / 2;
  const midY = (bounds.minY + bounds.maxY) / 2;

  const isRight = projectedX >= midX;
  const isBottom = projectedY >= midY;

  if (isBottom) {
    return isRight ? 'bottom-right' : 'bottom-left';
  }
  return isRight ? 'top-right' : 'top-left';
}

export function resolvePipCornerForKeyboard(
  corner: PipCorner,
  keyboardHeight: number
): PipCorner {
  if (keyboardHeight <= 0) {
    return corner;
  }
  if (corner === 'bottom-left') return 'top-left';
  if (corner === 'bottom-right') return 'top-right';
  return corner;
}

export function isTabletViewport(width: number, height: number): boolean {
  return Math.min(width, height) >= 600;
}
