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

export interface PipWidthLimits {
  defaultWidth: number;
  minWidth: number;
  maxWidth: number;
}

function clamp(value: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.max(min, Math.min(max, value));
}

export function computeCommentsPipWidthLimits(params: {
  width: number;
  height: number;
  isTablet: boolean;
  margin?: number;
}): PipWidthLimits {
  const { width, height, isTablet, margin = 12 } = params;
  const safeWidth = Math.max(240, width || 360);
  const safeHeight = Math.max(240, height || 640);
  const isLandscape = safeWidth > safeHeight;

  let defaultWidth: number;
  let minWidth: number;
  let rawMaxWidth: number;

  if (isTablet) {
    defaultWidth = clamp(Math.round(safeWidth * 0.3), 220, 320);
    minWidth = 180;
    rawMaxWidth = Math.min(safeWidth - margin * 2, 520);
  } else if (isLandscape) {
    defaultWidth = clamp(Math.round(safeWidth * 0.28), 184, 260);
    minWidth = 152;
    rawMaxWidth = Math.min(safeWidth - margin * 2, 420);
  } else {
    defaultWidth = clamp(Math.round(safeWidth * 0.44), 160, 220);
    minWidth = 132;
    rawMaxWidth = safeWidth - margin * 2;
  }

  // Never let the resized 16:9 mini-player exceed ~52% of container height
  const heightCappedMaxWidth = Math.round((safeHeight * 0.52 * 16) / 9);
  const maxWidth = Math.max(
    defaultWidth,
    Math.min(rawMaxWidth, heightCappedMaxWidth)
  );

  return {
    defaultWidth,
    minWidth: Math.min(minWidth, defaultWidth),
    maxWidth,
  };
}

export function computeCommentsPipSize(params: {
  width: number;
  height: number;
  isTablet: boolean;
  scale?: number;
}): PipSize {
  const { width, height, isTablet, scale = 1 } = params;
  const limits = computeCommentsPipWidthLimits({ width, height, isTablet });
  const safeScale = Number.isFinite(scale) && scale > 0 ? scale : 1;
  const pipWidth = clamp(
    Math.round(limits.defaultWidth * safeScale),
    limits.minWidth,
    limits.maxWidth
  );

  return {
    width: pipWidth,
    height: Math.round((pipWidth * 9) / 16),
  };
}

export function computePinchPipScale(params: {
  startWidth: number;
  pinchRatio: number;
  limits: PipWidthLimits;
}): {
  visualScale: number;
  committedScaleFactor: number;
  hitLimit: boolean;
} {
  const { startWidth, pinchRatio, limits } = params;
  const safeStartWidth = Math.max(1, startWidth);
  const safeRatio =
    Number.isFinite(pinchRatio) && pinchRatio > 0 ? pinchRatio : 1;
  const desiredWidth = safeStartWidth * safeRatio;
  const clampedWidth = clamp(desiredWidth, limits.minWidth, limits.maxWidth);

  return {
    visualScale: clampedWidth / safeStartWidth,
    committedScaleFactor: clampedWidth / Math.max(1, limits.defaultWidth),
    hitLimit:
      desiredWidth <= limits.minWidth || desiredWidth >= limits.maxWidth,
  };
}

export function computeScaledPipTranslate(params: {
  startCenterX: number;
  startCenterY: number;
  baseWidth: number;
  baseHeight: number;
  visualScale: number;
  containerWidth: number;
  containerHeight: number;
  insets: PipInsets;
  keyboardHeight?: number;
  margin?: number;
  topSafeOffset?: number;
}): PipPosition {
  const {
    startCenterX,
    startCenterY,
    baseWidth,
    baseHeight,
    visualScale,
    containerWidth,
    containerHeight,
    insets,
    keyboardHeight = 0,
    margin = 12,
    topSafeOffset = 0,
  } = params;

  const visualWidth = baseWidth * visualScale;
  const visualHeight = baseHeight * visualScale;
  const liveBounds = computeCommentsPipBounds({
    width: containerWidth,
    height: containerHeight,
    pipWidth: visualWidth,
    pipHeight: visualHeight,
    insets,
    keyboardHeight,
    margin,
    topSafeOffset,
  });

  const desiredVisualX = startCenterX - visualWidth / 2;
  const desiredVisualY = startCenterY - visualHeight / 2;
  const clampedVisual = clampPipPosition(
    desiredVisualX,
    desiredVisualY,
    liveBounds
  );

  // React Native scales around the view center, so convert visual top-left back to translateX/Y
  return {
    x: clampedVisual.x + (visualWidth - baseWidth) / 2,
    y: clampedVisual.y + (visualHeight - baseHeight) / 2,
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
