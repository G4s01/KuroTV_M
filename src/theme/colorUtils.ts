/**
 * Re-export shim for canonical color utilities from `@kurotv/common/themes`.
 */
export {
  colorToOpaqueHex,
  compositeRgba,
  deriveAccentTokens,
  formatAlpha,
  formatContrastRatio,
  formatRgba,
  getContrastBadge,
  getContrastRatio,
  getContrastTextColor,
  getRelativeLuminance,
  hexToHsv,
  hexToRgb,
  hsvToHex,
  hsvToRgb,
  isValidColorInput,
  mixRgb,
  normalizeColorInput,
  normalizeHexColor,
  parseColorToRgba,
  rgbToHex,
  rgbToHsv,
  rgbaToHex8,
} from '@kurotv/common/themes';

export type {
  ContrastBadgeInfo,
  ContrastLevel,
  HsvColor,
  NormalizeColorOptions,
  RgbColor,
  RgbaColor,
} from '@kurotv/common/themes';
