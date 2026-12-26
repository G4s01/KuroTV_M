/**
 * Re-export shim for canonical KuroSync DTOs, normalizers, and shared theme helpers
 * from `@kurotv/common/sync` and `@kurotv/common/themes`.
 */
export * from '@kurotv/common/sync';

export {
  APP_THEME_FAMILIES,
  CUSTOM_THEME_PRESET_IDS,
  DEFAULT_THEME_SETTINGS,
  MAX_CUSTOM_THEMES,
  createCustomThemeEntry,
  createCustomThemeId,
  createDefaultThemeSettings,
  getUserCustomThemeById,
  normalizeThemeSettings,
  parseThemePaletteJson,
  resolveThemeColors,
  sanitizeCustomThemeColors,
  sanitizeCustomThemeName,
  sanitizeCustomThemes,
  serializeThemePaletteJson,
} from '@kurotv/common/themes';

export type {
  AppThemeFamily,
  AppThemeMode,
  CustomThemeEntry,
  ThemeColors,
  ThemeSettings,
} from '@kurotv/common/themes';
