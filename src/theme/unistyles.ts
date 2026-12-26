import React from 'react';
import { StyleSheet as RNStyleSheet, Platform } from 'react-native';
import { getContrastTextColor, normalizeColorInput } from './colorUtils';
import {
  DEFAULT_LIGHT_COLORS,
  DEFAULT_OLED_COLORS,
  MAX_CUSTOM_THEMES,
  ORCHID_DARK_COLORS,
  ORCHID_LIGHT_COLORS,
  PIKACHU_DARK_COLORS,
  PIKACHU_LIGHT_COLORS,
  RAINBOW_DARK_COLORS,
  RAINBOW_LIGHT_COLORS,
  THEME_PALETTES,
  THEME_TOKEN_META,
  createCustomThemeEntry,
  getCustomThemePresetById,
  getUserCustomThemeById,
  sanitizeCustomThemeColors,
  sanitizeCustomThemeName,
  sanitizeCustomThemes,
  type AppThemeFamily,
  type CustomThemeEntry,
  type CustomThemePreset,
  type ThemeColors,
  type ThemeMode,
  type ThemePaletteMeta,
  type ThemeTokenKey,
} from './customPresets';

export { getContrastTextColor };
export type ThemeFamily = AppThemeFamily;
export type { ThemePaletteMeta };

export const FONT_MONO = Platform.select({
  ios: 'Menlo',
  android: 'monospace',
  default: 'monospace',
});

export const oledTheme = {
  name: 'oled' as const,
  colors: {
    background: '#000000',
    card: '#0D0D0D',
    surface: '#171717',
    surfaceSubtle: '#262626',
    border: '#2A2A2A',
    borderActive: '#E50914',
    text: '#FFFFFF',
    textSecondary: '#A3A3A3',
    textMuted: '#737373',
    primary: '#E50914',
    primaryHover: '#F40612',
    accent: '#E50914',
    focusGlow: 'transparent',
    focusRing: '#E50914',
    focusCard: '#171717',
    error: '#EF4444',
    success: '#10B981',
    warning: '#F59E0B',
    overlay: 'rgba(0, 0, 0, 0.85)',
  },
  spacing: {
    xs: 4,
    sm: 8,
    md: 16,
    lg: 20,
    xl: 24,
    xxl: 32,
    screenHorizontal: 16, // Mobile screen edge padding
    screenVertical: 12,
    minTouchTarget: 44, // Mobile minimum touch target >= 44dp
  },
  typography: {
    fontFamily: FONT_MONO,
    hero: {
      fontFamily: FONT_MONO,
      fontSize: 28,
      fontWeight: 'bold' as const,
      lineHeight: 34,
      textTransform: 'uppercase' as const,
    },
    title: {
      fontFamily: FONT_MONO,
      fontSize: 22,
      fontWeight: 'bold' as const,
      lineHeight: 28,
      textTransform: 'uppercase' as const,
    },
    subtitle: {
      fontFamily: FONT_MONO,
      fontSize: 18,
      fontWeight: '600' as const,
      lineHeight: 24,
      textTransform: 'uppercase' as const,
    },
    body: {
      fontFamily: FONT_MONO,
      fontSize: 15,
      fontWeight: 'normal' as const,
      lineHeight: 22,
      textTransform: 'uppercase' as const,
    },
    caption: {
      fontFamily: FONT_MONO,
      fontSize: 13,
      fontWeight: '500' as const,
      lineHeight: 18,
      textTransform: 'uppercase' as const,
    },
  },
  radius: {
    xs: 4,
    sm: 8,
    md: 12,
    lg: 16,
    xl: 24,
    full: 9999,
  },
};

export const darkTheme = {
  name: 'dark' as const,
  colors: {
    ...oledTheme.colors,
  },
  spacing: oledTheme.spacing,
  typography: oledTheme.typography,
  radius: oledTheme.radius,
};

export const lightTheme = {
  name: 'light' as const,
  colors: {
    background: '#FFFFFF',
    card: '#F5F5F5',
    surface: '#EEEEEE',
    surfaceSubtle: '#E0E0E0',
    border: '#CCCCCC',
    borderActive: '#000000',
    text: '#000000',
    textSecondary: '#4A4A4A',
    textMuted: '#6B6B6B',
    primary: '#E50914',
    primaryHover: '#D00812',
    accent: '#E50914',
    focusGlow: 'rgba(0, 0, 0, 0.2)',
    focusRing: '#000000',
    focusCard: '#E2E2E2',
    error: '#DC2626',
    success: '#059669',
    warning: '#D97706',
    overlay: 'rgba(255, 255, 255, 0.85)',
  },
  spacing: oledTheme.spacing,
  typography: oledTheme.typography,
  radius: oledTheme.radius,
};

export type ColorKey = keyof ThemeColors;

export interface CustomThemePalettes {
  dark: Partial<ThemeColors>;
  light: Partial<ThemeColors>;
}

export interface SetCustomTokenOptions {
  /** When false, updates live UI state without persisting to MMKV yet (for smooth dragging). */
  commit?: boolean;
}

export interface AppTheme {
  name: string;
  colors: ThemeColors;
  spacing: typeof oledTheme.spacing;
  typography: typeof oledTheme.typography;
  radius: typeof oledTheme.radius;
}

export type Theme = AppTheme;

export interface MaterialYouPalette {
  id: string;
  name: string;
  primary: string;
  primaryHover: string;
  accent: string;
  focusRing: string;
  focusCard: string;
  category?: string;
}

export const MATERIAL_YOU_PALETTES: MaterialYouPalette[] = [
  {
    id: 'kuro-red',
    name: 'ROSSO KURO',
    primary: '#E50914',
    primaryHover: '#F40612',
    accent: '#E50914',
    focusRing: '#FFFFFF',
    focusCard: '#1C1C1C',
  },
  {
    id: 'ocean-blue',
    name: 'BLU OCEANO',
    primary: '#3B82F6',
    primaryHover: '#60A5FA',
    accent: '#3B82F6',
    focusRing: '#93C5FD',
    focusCard: '#131D2E',
  },
  {
    id: 'emerald-green',
    name: 'SMERALDO',
    primary: '#10B981',
    primaryHover: '#34D399',
    accent: '#10B981',
    focusRing: '#6EE7B7',
    focusCard: '#0F261F',
  },
  {
    id: 'amethyst-purple',
    name: 'AMETISTA',
    primary: '#8B5CF6',
    primaryHover: '#A78BFA',
    accent: '#8B5CF6',
    focusRing: '#C4B5FD',
    focusCard: '#1E1730',
  },
  {
    id: 'amber-sunset',
    name: 'AMBRA',
    primary: '#F59E0B',
    primaryHover: '#FBBF24',
    accent: '#F59E0B',
    focusRing: '#FDE68A',
    focusCard: '#2B200E',
  },
  {
    id: 'monochrome',
    name: 'MONOCROMO',
    primary: '#E5E7EB',
    primaryHover: '#FFFFFF',
    accent: '#E5E7EB',
    focusRing: '#FFFFFF',
    focusCard: '#262626',
  },
  {
    id: 'pikachu',
    name: 'PIKACHU',
    primary: '#FAD61D',
    primaryHover: '#E19720',
    accent: '#FAD61D',
    focusRing: '#FAD61D',
    focusCard: '#241E00',
    category: 'custom',
  },
  {
    id: 'orchid',
    name: 'ORCHIDEA',
    primary: '#E941FB',
    primaryHover: '#6A26F2',
    accent: '#E941FB',
    focusRing: '#E941FB',
    focusCard: '#1E0F3D',
    category: 'custom',
  },
  {
    id: 'rainbow',
    name: 'RAINBOW',
    primary: '#73FEC8',
    primaryHover: '#81DBFF',
    accent: '#73FEC8',
    focusRing: '#73FEC8',
    focusCard: '#132B25',
    category: 'custom',
  },
];

export const customTheme = {
  name: 'custom' as const,
  colors: {
    ...oledTheme.colors,
  },
  spacing: oledTheme.spacing,
  typography: oledTheme.typography,
  radius: oledTheme.radius,
};

export const breakpoints = {
  xs: 0,
  sm: 360,
  md: 480,
  lg: 768,
  xl: 1024,
};

export const appThemes: Record<string, AppTheme> = {
  oled: oledTheme,
  dark: darkTheme,
  light: lightTheme,
  custom: customTheme,
};

export type ThemeName = 'oled' | 'dark' | 'light' | 'custom';

let currentThemeName: ThemeName = 'oled';
let currentThemeFamily: ThemeFamily = 'oled';
let currentThemeMode: ThemeMode = 'dark';
let currentPresetId: string | null = null;
let currentCustomPalettes: CustomThemePalettes = { dark: {}, light: {} };
let currentCustomThemes: CustomThemeEntry[] = [];

type ThemeListener = (themeName: ThemeName, theme: AppTheme) => void;
const themeListeners = new Set<ThemeListener>();

function notifyThemeListeners(name: ThemeName, theme: AppTheme): void {
  themeListeners.forEach((listener) => {
    try {
      listener(name, theme);
    } catch {
      // Ignore listener errors
    }
  });
}

export const UnistylesRuntime = {
  get themeName(): ThemeName {
    return currentThemeName;
  },
  setTheme(name: ThemeName): void {
    if (appThemes[name]) {
      currentThemeName = name;
      notifyThemeListeners(currentThemeName, appThemes[currentThemeName]);
    }
  },
  updateTheme(name: ThemeName, updater: (oldTheme: AppTheme) => AppTheme): void {
    if (appThemes[name]) {
      const updated = updater(appThemes[name]);
      if (updated && updated.colors) {
        Object.assign(appThemes[name].colors, updated.colors);
      }
      notifyThemeListeners(name, {
        ...appThemes[name],
        colors: { ...appThemes[name].colors },
      });
    }
  },
  get colorScheme(): 'dark' | 'light' {
    return currentThemeMode;
  },
  get hasAdaptiveThemes(): boolean {
    return false;
  },
  get breakpoints(): typeof breakpoints {
    return breakpoints;
  },
  get breakpoint(): string {
    return 'sm';
  },
  get enabled(): boolean {
    return true;
  },
  get insets(): { top: number; bottom: number; left: number; right: number } {
    return { top: 0, bottom: 0, left: 0, right: 0 };
  },
  get screen(): { width: number; height: number } {
    return { width: 360, height: 800 };
  },
  setRootViewBackgroundColor(_color?: string): void {},
  statusBar: {
    setColor(_color?: string): void {},
    setHidden(_hidden?: boolean): void {},
  },
  navigationBar: {
    setColor(_color?: string): void {},
    setHidden(_hidden?: boolean): void {},
  },
  addListener(listener: ThemeListener): () => void {
    themeListeners.add(listener);
    return () => {
      themeListeners.delete(listener);
    };
  },
};

export const StyleSheet = {
  ...RNStyleSheet,
  configure(config?: {
    settings?: { initialTheme?: string; adaptiveThemes?: boolean };
    breakpoints?: Record<string, number>;
    themes?: Record<string, any>;
  }): void {
    if (config?.settings?.initialTheme && appThemes[config.settings.initialTheme]) {
      currentThemeName = config.settings.initialTheme as ThemeName;
    }
  },
  create<T extends Record<string, any>>(
    styles: T | ((theme: AppTheme, rt: typeof UnistylesRuntime) => T)
  ): T {
    if (typeof styles === 'function') {
      const fn = styles;
      const targetObj = Object.assign(
        (...args: any[]) => (fn as any)(...args),
        { __builder: fn, __isUnistyles: true }
      );
      let cachedThemeName: string | null = null;
      let cachedEvaluated: any = null;

      return new Proxy(targetObj as any, {
        get(target, prop, receiver) {
          if (prop === '__builder' || prop === '__isUnistyles') {
            return fn;
          }
          if (cachedThemeName !== currentThemeName || !cachedEvaluated) {
            cachedThemeName = currentThemeName;
            const activeTheme = appThemes[currentThemeName] || oledTheme;
            cachedEvaluated = RNStyleSheet.create(fn(activeTheme, UnistylesRuntime));
          }
          return Reflect.get(cachedEvaluated, prop, receiver);
        },
      });
    }
    return RNStyleSheet.create(styles);
  },
};

StyleSheet.configure({
  settings: {
    initialTheme: 'oled',
    adaptiveThemes: false, // Default to pure OLED Black
  },
  breakpoints,
  themes: appThemes,
});

export const DEFAULT_DARK_COLORS: Readonly<ThemeColors> = DEFAULT_OLED_COLORS;

export function applyThemeColors(
  themeName: 'oled' | 'light' | 'dark',
  colors: Partial<ThemeColors>
): void {
  const targetTheme =
    themeName === 'light' ? lightTheme : themeName === 'dark' ? darkTheme : oledTheme;
  Object.assign(targetTheme.colors, colors);
  if (themeName === 'oled') {
    Object.assign(darkTheme.colors, colors);
  }
  UnistylesRuntime.updateTheme(themeName, (oldTheme) => ({
    ...oldTheme,
    colors: {
      ...oldTheme.colors,
      ...colors,
    },
  }));
}

export function resetThemeToDefaults(themeName: 'oled' | 'light' | 'custom' | 'dark'): void {
  if (themeName === 'custom') {
    Object.assign(customTheme.colors, DEFAULT_OLED_COLORS);
    UnistylesRuntime.updateTheme('custom', (oldTheme) => ({
      ...oldTheme,
      colors: {
        ...DEFAULT_OLED_COLORS,
      },
    }));
    return;
  }
  const defaults = themeName === 'light' ? DEFAULT_LIGHT_COLORS : DEFAULT_OLED_COLORS;
  const targetTheme =
    themeName === 'light' ? lightTheme : themeName === 'dark' ? darkTheme : oledTheme;
  Object.assign(targetTheme.colors, defaults);
  if (themeName === 'oled') {
    Object.assign(darkTheme.colors, defaults);
  }
  UnistylesRuntime.updateTheme(themeName, (oldTheme) => ({
    ...oldTheme,
    colors: {
      ...defaults,
    },
  }));
  if (themeName === 'oled') {
    Object.assign(customTheme.colors, defaults);
    UnistylesRuntime.updateTheme('custom', (oldTheme) => ({
      ...oldTheme,
      colors: {
        ...defaults,
      },
    }));
  }
}

export function applyCustomColors(colors: Partial<ThemeColors>): void {
  Object.assign(customTheme.colors, colors);
  UnistylesRuntime.updateTheme('custom', (oldTheme) => ({
    ...oldTheme,
    colors: {
      ...oldTheme.colors,
      ...colors,
    },
  }));
}

export function applyPikachuTheme(themeName: 'oled' | 'light'): void {
  const baseColors = themeName === 'light' ? PIKACHU_LIGHT_COLORS : PIKACHU_DARK_COLORS;
  applyThemeColors(themeName, baseColors);
  if (themeName === 'oled') {
    applyCustomColors(baseColors);
  }
}

export function applyOrchidTheme(themeName: 'oled' | 'light'): void {
  const baseColors = themeName === 'light' ? ORCHID_LIGHT_COLORS : ORCHID_DARK_COLORS;
  applyThemeColors(themeName, baseColors);
  if (themeName === 'oled') {
    applyCustomColors(baseColors);
  }
}

export function applyRainbowTheme(themeName: 'oled' | 'light'): void {
  const baseColors = themeName === 'light' ? RAINBOW_LIGHT_COLORS : RAINBOW_DARK_COLORS;
  applyThemeColors(themeName, baseColors);
  if (themeName === 'oled') {
    applyCustomColors(baseColors);
  }
}

const TOKEN_ALPHA_MAP = new Map<ThemeTokenKey, boolean>(
  THEME_TOKEN_META.map((meta) => [meta.key, meta.allowAlpha])
);

export function normalizeHexColor(input?: string | null, fallback = '#3B82F6'): string {
  if (!input || typeof input !== 'string') return fallback;
  const trimmed = input.trim();
  if (/^#[0-9A-Fa-f]{6}$/.test(trimmed)) return trimmed.toUpperCase();
  if (/^[0-9A-Fa-f]{6}$/.test(trimmed)) return `#${trimmed.toUpperCase()}`;
  return fallback;
}

export function resolveTheme(
  family: ThemeFamily,
  mode: ThemeMode,
  customOverridesOrPrimary: string | Partial<ThemeColors> = '#3B82F6'
): { family: ThemeFamily; mode: ThemeMode; colors: ThemeColors } {
  const base = mode === 'light' ? DEFAULT_LIGHT_COLORS : DEFAULT_OLED_COLORS;

  let override: Partial<ThemeColors> = {};
  switch (family) {
    case 'pikachu':
      override = mode === 'light' ? PIKACHU_LIGHT_COLORS : PIKACHU_DARK_COLORS;
      break;
    case 'orchid':
      override = mode === 'light' ? ORCHID_LIGHT_COLORS : ORCHID_DARK_COLORS;
      break;
    case 'rainbow':
      override = mode === 'light' ? RAINBOW_LIGHT_COLORS : RAINBOW_DARK_COLORS;
      break;
    case 'custom': {
      const defaultCustomPrimary = mode === 'light' ? '#2563EB' : '#3B82F6';
      if (typeof customOverridesOrPrimary === 'string') {
        const hex = normalizeHexColor(customOverridesOrPrimary, defaultCustomPrimary);
        override = {
          primary: hex,
          primaryHover: hex,
          accent: hex,
          focusRing: hex,
          borderActive: hex,
        };
      } else {
        const sanitized = sanitizeCustomThemeColors(customOverridesOrPrimary);
        const effectivePrimary = sanitized.primary ?? defaultCustomPrimary;
        override = {
          primary: effectivePrimary,
          primaryHover: sanitized.primaryHover ?? effectivePrimary,
          accent: sanitized.accent ?? effectivePrimary,
          focusRing: sanitized.focusRing ?? effectivePrimary,
          borderActive: sanitized.borderActive ?? effectivePrimary,
          ...sanitized,
        };
      }
      break;
    }
    case 'oled':
    default:
      override = {};
      break;
  }

  return {
    family,
    mode,
    colors: {
      ...base,
      ...override,
    },
  };
}

function resolvePresetOrUserTheme(
  family: ThemeFamily,
  presetId: string | null | undefined,
  customThemes: readonly CustomThemeEntry[]
): CustomThemePreset | CustomThemeEntry | undefined {
  if (family === 'custom' || !presetId || typeof presetId !== 'string') return undefined;
  const normalizedId = presetId.trim().toLowerCase();
  if (!normalizedId) return undefined;
  return (
    getCustomThemePresetById(normalizedId) ??
    getUserCustomThemeById(customThemes, normalizedId)
  );
}

function resolveActiveThemeName(
  family: ThemeFamily,
  presetId: string | null,
  customThemes: readonly CustomThemeEntry[] = currentCustomThemes
): string {
  const activePreset = resolvePresetOrUserTheme(family, presetId, customThemes);
  if (activePreset) return activePreset.name;
  return THEME_PALETTES.find((item) => item.id === family)?.name || 'OLED PURO';
}

function buildResolvedAppTheme(
  family: ThemeFamily,
  mode: ThemeMode,
  presetId: string | null,
  customPalettes: CustomThemePalettes,
  customThemes: readonly CustomThemeEntry[] = currentCustomThemes
): AppTheme {
  const targetName: ThemeName =
    family === 'custom' ? 'custom' : mode === 'light' ? 'light' : 'oled';

  const activePreset = resolvePresetOrUserTheme(family, presetId, customThemes);
  if (activePreset) {
    return {
      name: activePreset.mode === 'light' ? 'light' : 'oled',
      colors: { ...activePreset.colors },
      spacing: oledTheme.spacing,
      typography: oledTheme.typography,
      radius: oledTheme.radius,
    };
  }

  const activeCustom = customPalettes[mode];
  const resolved = resolveTheme(
    family,
    mode,
    family === 'custom' ? activeCustom : activeCustom.primary ?? '#3B82F6'
  );

  return {
    name: targetName,
    colors: resolved.colors,
    spacing: oledTheme.spacing,
    typography: oledTheme.typography,
    radius: oledTheme.radius,
  };
}

function syncRuntimeColors(
  family: ThemeFamily,
  mode: ThemeMode,
  presetId: string | null,
  customPalettes: CustomThemePalettes,
  customThemes: readonly CustomThemeEntry[] = currentCustomThemes,
  notify = true
): AppTheme {
  const safeCustomThemes = sanitizeCustomThemes(customThemes);
  const effectivePreset = resolvePresetOrUserTheme(family, presetId, safeCustomThemes);
  const effectiveMode: ThemeMode = effectivePreset ? effectivePreset.mode : mode;
  const effectivePresetId = effectivePreset ? effectivePreset.id : null;
  const effectiveFamily: ThemeFamily = effectivePreset ? 'oled' : family;
  const targetThemeName: ThemeName =
    effectiveFamily === 'custom' ? 'custom' : effectiveMode === 'light' ? 'light' : 'oled';

  currentThemeFamily = effectiveFamily;
  currentThemeMode = effectiveMode;
  currentPresetId = effectivePresetId;
  currentCustomPalettes = customPalettes;
  currentCustomThemes = safeCustomThemes;

  const built = buildResolvedAppTheme(
    effectiveFamily,
    effectiveMode,
    effectivePresetId,
    customPalettes,
    safeCustomThemes
  );
  const targetTheme = appThemes[targetThemeName] || oledTheme;
  Object.assign(targetTheme.colors, built.colors);
  if (targetThemeName === 'oled') {
    Object.assign(darkTheme.colors, built.colors);
  }
  currentThemeName = targetThemeName;

  if (notify) {
    notifyThemeListeners(currentThemeName, {
      ...targetTheme,
      colors: { ...targetTheme.colors },
    });
  }

  return {
    ...targetTheme,
    colors: { ...targetTheme.colors },
  };
}

function getAppStorageSafe(): any | null {
  try {
    // Dynamic require prevents circular dependency issues at early bundle initialization
    const { AppStorage } = require('@/services/storage');
    return AppStorage || null;
  } catch {
    return null;
  }
}

function toStorageFamily(family: ThemeFamily): 'default' | 'pikachu' | 'orchid' | 'rainbow' | 'custom' {
  return family === 'oled' ? 'default' : family;
}

function fromStorageFamily(family: string | undefined): ThemeFamily {
  if (family === 'pikachu' || family === 'orchid' || family === 'rainbow' || family === 'custom') {
    return family;
  }
  return 'oled';
}

function readModeFromStorage(storageRef: any, family: ThemeFamily): ThemeMode {
  if (!storageRef) return 'dark';
  if (family === 'pikachu') return storageRef.getPikachuMode?.() === 'light' ? 'light' : 'dark';
  if (family === 'orchid') return storageRef.getOrchidMode?.() === 'light' ? 'light' : 'dark';
  if (family === 'rainbow') return storageRef.getRainbowMode?.() === 'light' ? 'light' : 'dark';
  if (family === 'custom') return storageRef.getCustomMode?.() === 'light' ? 'light' : 'dark';
  return storageRef.getThemeMode?.() === 'light' ? 'light' : 'dark';
}

function readCustomPalettesFromStorage(storageRef: any): CustomThemePalettes {
  if (!storageRef) return { dark: {}, light: {} };
  const darkRaw =
    typeof storageRef.getCustomThemePalette === 'function'
      ? storageRef.getCustomThemePalette('dark')
      : storageRef.getCustomColors?.('custom') || {};
  const lightRaw =
    typeof storageRef.getCustomThemePalette === 'function'
      ? storageRef.getCustomThemePalette('light')
      : {};
  return {
    dark: sanitizeCustomThemeColors(darkRaw),
    light: sanitizeCustomThemeColors(lightRaw),
  };
}

function readCustomThemesFromStorage(storageRef: any): CustomThemeEntry[] {
  if (!storageRef || typeof storageRef.getCustomThemes !== 'function') {
    return [];
  }
  return sanitizeCustomThemes(storageRef.getCustomThemes());
}

function persistThemeSelection(family: ThemeFamily, mode: ThemeMode, presetId: string | null): void {
  const storageRef = getAppStorageSafe();
  if (!storageRef || typeof storageRef.saveSettings !== 'function') return;
  const partial: Record<string, any> = {
    themeFamily: toStorageFamily(family),
    themePresetId: presetId ?? '',
  };
  if (family === 'oled' && !presetId) partial.themeMode = mode === 'light' ? 'light' : 'oled';
  if (family === 'pikachu') partial.pikachuMode = mode;
  if (family === 'orchid') partial.orchidMode = mode;
  if (family === 'rainbow') partial.rainbowMode = mode;
  if (family === 'custom') partial.customMode = mode;
  storageRef.saveSettings(partial);
}

export function applyThemeFamily(
  family: string,
  mode: 'dark' | 'light' = 'dark',
  customOverrides?: Partial<ThemeColors>
): void {
  const isLight = mode === 'light';
  const normalizedFamily: ThemeFamily = fromStorageFamily(family);
  const targetThemeName: ThemeName =
    normalizedFamily === 'custom' ? 'custom' : isLight ? 'light' : 'oled';

  currentThemeFamily = normalizedFamily;
  currentThemeMode = mode;
  currentPresetId = null;

  if (normalizedFamily === 'pikachu') {
    applyPikachuTheme(isLight ? 'light' : 'oled');
  } else if (normalizedFamily === 'orchid') {
    applyOrchidTheme(isLight ? 'light' : 'oled');
  } else if (normalizedFamily === 'rainbow') {
    applyRainbowTheme(isLight ? 'light' : 'oled');
  } else if (normalizedFamily === 'custom') {
    const overrides = customOverrides
      ? sanitizeCustomThemeColors(customOverrides)
      : currentCustomPalettes[mode];
    currentCustomPalettes = {
      ...currentCustomPalettes,
      [mode]: overrides,
    };
    const resolved = resolveTheme('custom', mode, overrides);
    Object.assign(customTheme.colors, resolved.colors);
    UnistylesRuntime.updateTheme('custom', (oldTheme) => ({
      ...oldTheme,
      colors: {
        ...resolved.colors,
      },
    }));
  } else {
    resetThemeToDefaults(isLight ? 'light' : 'oled');
  }

  UnistylesRuntime.setTheme(targetThemeName);
}

export function initThemeFromStorage(storageOverride?: any): void {
  try {
    const storageRef = storageOverride || getAppStorageSafe();
    if (storageRef && typeof storageRef.getThemeFamily === 'function') {
      const family = fromStorageFamily(storageRef.getThemeFamily());
      const rawPresetId = storageRef.getThemePresetId?.();
      const customThemes = readCustomThemesFromStorage(storageRef);
      const validPreset = resolvePresetOrUserTheme(family, rawPresetId, customThemes);
      const mode: ThemeMode = validPreset
        ? validPreset.mode
        : readModeFromStorage(storageRef, family);
      const palettes = readCustomPalettesFromStorage(storageRef);

      syncRuntimeColors(
        validPreset ? 'oled' : family,
        mode,
        validPreset?.id ?? null,
        palettes,
        customThemes,
        true
      );
    }
  } catch {
    // Safely ignore if storage is not yet initialized or mocked
  }
}

// Safely attempt initial load of saved theme
try {
  initThemeFromStorage();
} catch {
  // Ignored
}

export function createStyleSheet<T extends Record<string, any>>(
  styles: T | ((theme: AppTheme, rt: typeof UnistylesRuntime) => T)
): T {
  return StyleSheet.create(styles);
}

export interface CreateCustomThemeInput {
  name: string;
  mode: ThemeMode;
  base?: 'active' | 'blank';
  colors?: Partial<ThemeColors>;
}

export interface UpdateCustomThemePatch {
  name?: string;
  colors?: Partial<ThemeColors>;
}

export interface ThemeContextValue {
  theme: AppTheme;
  themeName: ThemeName;
  family: ThemeFamily;
  mode: ThemeMode;
  activePresetId: string | null;
  activeThemeName: string;
  customColor: string;
  customColors: Partial<ThemeColors>;
  customPalettes: CustomThemePalettes;
  customThemes: CustomThemeEntry[];
  setTheme: (name: ThemeName) => void;
  updateTheme: (name: ThemeName, colors: Partial<ThemeColors>) => void;
  selectThemeFamily: (nextFamily: ThemeFamily) => void;
  selectPresetTheme: (presetId: string) => void;
  selectCustomTheme: (id: string) => void;
  createCustomTheme: (input: CreateCustomThemeInput) => CustomThemeEntry | null;
  updateCustomTheme: (
    id: string,
    patch: UpdateCustomThemePatch,
    options?: SetCustomTokenOptions
  ) => void;
  renameCustomTheme: (id: string, name: string) => void;
  deleteCustomTheme: (id: string) => void;
  setThemeMode: (nextMode: ThemeMode) => void;
  toggleThemeMode: () => void;
  setCustomColor: (hexColor: string) => void;
  setCustomToken: (key: ThemeTokenKey, value: string, options?: SetCustomTokenOptions) => void;
  commitCustomPalette: () => void;
  setCustomPalette: (colors: Partial<ThemeColors>, targetMode?: ThemeMode) => void;
  applyCustomPreset: (preset: CustomThemePreset) => void;
  resetCustomToken: (key: ThemeTokenKey) => void;
  resetCustomPalette: (targetMode?: ThemeMode) => void;
  cloneCurrentThemeToCustom: () => void;
}

export const ThemeContext = React.createContext<ThemeContextValue>({
  theme: oledTheme,
  themeName: 'oled',
  family: 'oled',
  mode: 'dark',
  activePresetId: null,
  activeThemeName: 'OLED PURO',
  customColor: '#3B82F6',
  customColors: {},
  customPalettes: { dark: {}, light: {} },
  customThemes: [],
  setTheme: () => {},
  updateTheme: () => {},
  selectThemeFamily: () => {},
  selectPresetTheme: () => {},
  selectCustomTheme: () => {},
  createCustomTheme: () => null,
  updateCustomTheme: () => {},
  renameCustomTheme: () => {},
  deleteCustomTheme: () => {},
  setThemeMode: () => {},
  toggleThemeMode: () => {},
  setCustomColor: () => {},
  setCustomToken: () => {},
  commitCustomPalette: () => {},
  setCustomPalette: () => {},
  applyCustomPreset: () => {},
  resetCustomToken: () => {},
  resetCustomPalette: () => {},
  cloneCurrentThemeToCustom: () => {},
});

function readInitialProviderState(): {
  family: ThemeFamily;
  mode: ThemeMode;
  presetId: string | null;
  customPalettes: CustomThemePalettes;
  customThemes: CustomThemeEntry[];
} {
  const storageRef = getAppStorageSafe();
  if (!storageRef || typeof storageRef.getThemeFamily !== 'function') {
    return {
      family: currentThemeFamily,
      mode: currentThemeMode,
      presetId: currentPresetId,
      customPalettes: currentCustomPalettes,
      customThemes: currentCustomThemes,
    };
  }
  const family = fromStorageFamily(storageRef.getThemeFamily());
  const rawPresetId = storageRef.getThemePresetId?.();
  const customThemes = readCustomThemesFromStorage(storageRef);
  const validPreset = resolvePresetOrUserTheme(family, rawPresetId, customThemes);
  const mode: ThemeMode = validPreset
    ? validPreset.mode
    : readModeFromStorage(storageRef, family);
  const customPalettes = readCustomPalettesFromStorage(storageRef);
  return {
    family: validPreset ? 'oled' : family,
    mode,
    presetId: validPreset?.id ?? null,
    customPalettes,
    customThemes,
  };
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [initialState] = React.useState(readInitialProviderState);
  const [family, setFamily] = React.useState<ThemeFamily>(initialState.family);
  const [mode, setMode] = React.useState<ThemeMode>(initialState.mode);
  const [presetId, setPresetId] = React.useState<string | null>(initialState.presetId);
  const [customPalettes, setCustomPalettes] = React.useState<CustomThemePalettes>(
    initialState.customPalettes
  );
  const [customThemes, setCustomThemes] = React.useState<CustomThemeEntry[]>(
    initialState.customThemes
  );
  const [themeVersion, setThemeVersion] = React.useState(0);

  const familyRef = React.useRef(family);
  const modeRef = React.useRef(mode);
  const presetIdRef = React.useRef(presetId);
  const palettesRef = React.useRef(customPalettes);
  const customThemesRef = React.useRef(customThemes);
  const isInternalNotifyRef = React.useRef(false);
  familyRef.current = family;
  modeRef.current = mode;
  presetIdRef.current = presetId;
  palettesRef.current = customPalettes;
  customThemesRef.current = customThemes;

  const activeTheme = React.useMemo(
    () => buildResolvedAppTheme(family, mode, presetId, customPalettes, customThemes),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [family, mode, presetId, customPalettes, customThemes, themeVersion]
  );

  const themeName: ThemeName =
    family === 'custom' ? 'custom' : mode === 'light' ? 'light' : 'oled';

  const activeThemeName = React.useMemo(
    () => resolveActiveThemeName(family, presetId, customThemes),
    [family, presetId, customThemes]
  );

  const activeCustomColors = customPalettes[mode];
  const customColor =
    activeCustomColors.primary ?? (mode === 'light' ? '#2563EB' : '#3B82F6');

  const applyAndSync = React.useCallback(
    (
      nextFamily: ThemeFamily,
      nextMode: ThemeMode,
      nextPresetId: string | null,
      nextPalettes: CustomThemePalettes,
      nextCustomThemes: CustomThemeEntry[] = customThemesRef.current
    ) => {
      familyRef.current = nextFamily;
      modeRef.current = nextMode;
      presetIdRef.current = nextPresetId;
      palettesRef.current = nextPalettes;
      customThemesRef.current = nextCustomThemes;
      isInternalNotifyRef.current = true;
      try {
        syncRuntimeColors(
          nextFamily,
          nextMode,
          nextPresetId,
          nextPalettes,
          nextCustomThemes,
          false
        );
      } finally {
        isInternalNotifyRef.current = false;
      }
      setFamily(nextFamily);
      setMode(nextMode);
      setPresetId(nextPresetId);
      setCustomPalettes(nextPalettes);
      setCustomThemes(nextCustomThemes);
    },
    []
  );

  const persistAtomicThemeState = React.useCallback(
    (
      nextFamily: ThemeFamily,
      nextMode: ThemeMode,
      nextPresetId: string | null,
      nextPalettes: CustomThemePalettes,
      nextCustomThemes: CustomThemeEntry[]
    ) => {
      const storageRef = getAppStorageSafe();
      if (storageRef && typeof storageRef.applyThemeSettingsSnapshot === 'function') {
        const existingModes =
          storageRef.buildThemeSettingsSnapshot?.()?.modes ?? {
            oled: 'dark',
            pikachu: 'dark',
            orchid: 'dark',
            rainbow: 'dark',
            custom: 'dark',
          };
        const activePreset = resolvePresetOrUserTheme(
          nextFamily,
          nextPresetId,
          nextCustomThemes
        );
        const nextModes = { ...existingModes };
        if (!activePreset) {
          nextModes[nextFamily] = nextMode;
        }
        storageRef.applyThemeSettingsSnapshot(
          {
            family: nextFamily,
            mode: nextMode,
            presetId: nextPresetId,
            modes: nextModes,
            customPalettes: nextPalettes,
            customThemes: nextCustomThemes,
          },
          false
        );
      }
    },
    []
  );

  React.useEffect(() => {
    const fresh = readInitialProviderState();
    applyAndSync(
      fresh.family,
      fresh.mode,
      fresh.presetId,
      fresh.customPalettes,
      fresh.customThemes
    );

    const unsubscribeRuntime = UnistylesRuntime.addListener((_name, _updatedTheme) => {
      if (isInternalNotifyRef.current) return;
      setFamily(currentThemeFamily);
      setMode(currentThemeMode);
      setPresetId(currentPresetId);
      setCustomPalettes({ ...currentCustomPalettes });
      setCustomThemes([...currentCustomThemes]);
      setThemeVersion((v) => v + 1);
    });

    const storageRef = getAppStorageSafe();
    const unsubscribeSettings =
      storageRef && typeof storageRef.addSettingsListener === 'function'
        ? storageRef.addSettingsListener((settings: any) => {
            const rawFamily = fromStorageFamily(settings?.themeFamily);
            const nextPalettes = readCustomPalettesFromStorage(storageRef);
            const nextCustomThemes = readCustomThemesFromStorage(storageRef);
            const validPreset = resolvePresetOrUserTheme(
              rawFamily,
              settings?.themePresetId,
              nextCustomThemes
            );
            const nextPresetId = validPreset ? validPreset.id : null;
            const nextFamily: ThemeFamily = validPreset ? 'oled' : rawFamily;
            const rawPresetIdStr =
              typeof settings?.themePresetId === 'string'
                ? settings.themePresetId.trim().toLowerCase()
                : '';
            const wasActiveThemeRemoved =
              Boolean(rawPresetIdStr) &&
              !validPreset &&
              presetIdRef.current === rawPresetIdStr;
            const nextMode: ThemeMode = validPreset
              ? validPreset.mode
              : wasActiveThemeRemoved
                ? modeRef.current
                : nextFamily === 'pikachu'
                  ? settings?.pikachuMode === 'light' ? 'light' : 'dark'
                  : nextFamily === 'orchid'
                    ? settings?.orchidMode === 'light' ? 'light' : 'dark'
                    : nextFamily === 'rainbow'
                      ? settings?.rainbowMode === 'light' ? 'light' : 'dark'
                      : nextFamily === 'custom'
                        ? settings?.customMode === 'light' ? 'light' : 'dark'
                        : settings?.themeMode === 'light' ? 'light' : 'dark';

            const palettesChanged =
              JSON.stringify(nextPalettes) !== JSON.stringify(palettesRef.current);
            const customThemesChanged =
              JSON.stringify(nextCustomThemes) !== JSON.stringify(customThemesRef.current);

            if (
              nextFamily !== familyRef.current ||
              nextMode !== modeRef.current ||
              nextPresetId !== presetIdRef.current ||
              palettesChanged ||
              customThemesChanged
            ) {
              familyRef.current = nextFamily;
              modeRef.current = nextMode;
              presetIdRef.current = nextPresetId;
              palettesRef.current = nextPalettes;
              customThemesRef.current = nextCustomThemes;
              syncRuntimeColors(
                nextFamily,
                nextMode,
                nextPresetId,
                nextPalettes,
                nextCustomThemes,
                false
              );
              setFamily((prev) => (prev === nextFamily ? prev : nextFamily));
              setPresetId((prev) => (prev === nextPresetId ? prev : nextPresetId));
              setMode((prev) => (prev === nextMode ? prev : nextMode));
              if (palettesChanged) {
                setCustomPalettes(nextPalettes);
              }
              if (customThemesChanged) {
                setCustomThemes(nextCustomThemes);
              }
            }
          })
        : () => {};

    return () => {
      unsubscribeRuntime();
      unsubscribeSettings();
    };
  }, [applyAndSync]);

  const persistPalette = React.useCallback((nextMode: ThemeMode, nextMap: Partial<ThemeColors>) => {
    const storageRef = getAppStorageSafe();
    if (storageRef && typeof storageRef.setCustomThemePalette === 'function') {
      storageRef.setCustomThemePalette(nextMode, nextMap as Record<string, string>);
    }
  }, []);

  const selectThemeFamily = React.useCallback((nextFamily: ThemeFamily) => {
    const currentFam = familyRef.current;
    const currentMd = modeRef.current;
    const currentPst = presetIdRef.current;

    // Clicking the currently active core theme (with no preset active) toggles Dark <-> Light
    if (nextFamily === currentFam && !currentPst) {
      const toggled: ThemeMode = currentMd === 'dark' ? 'light' : 'dark';
      applyAndSync(currentFam, toggled, null, palettesRef.current, customThemesRef.current);
      persistThemeSelection(currentFam, toggled, null);
      return;
    }

    const storageRef = getAppStorageSafe();
    const storedMode = readModeFromStorage(storageRef, nextFamily);
    applyAndSync(nextFamily, storedMode, null, palettesRef.current, customThemesRef.current);
    persistThemeSelection(nextFamily, storedMode, null);
  }, [applyAndSync]);

  const setThemeMode = React.useCallback((nextMode: ThemeMode) => {
    const currentFam = familyRef.current;
    const activePreset = resolvePresetOrUserTheme(
      currentFam,
      presetIdRef.current,
      customThemesRef.current
    );

    if (activePreset && activePreset.mode !== nextMode) {
      if ('pairedPresetId' in activePreset && activePreset.pairedPresetId) {
        const paired = getCustomThemePresetById(activePreset.pairedPresetId);
        if (paired && paired.mode === nextMode) {
          applyAndSync('oled', nextMode, paired.id, palettesRef.current, customThemesRef.current);
          persistThemeSelection('oled', nextMode, paired.id);
          return;
        }
      }

      // Single-mode curated preset or user custom theme: keep active theme intact (never reset to default OLED).
      return;
    }

    applyAndSync(
      currentFam,
      nextMode,
      presetIdRef.current,
      palettesRef.current,
      customThemesRef.current
    );
    persistThemeSelection(currentFam, nextMode, presetIdRef.current);
  }, [applyAndSync]);

  const selectCustomTheme = React.useCallback(
    (id: string) => {
      const entry = getUserCustomThemeById(customThemesRef.current, id);
      if (!entry) return;
      if (presetIdRef.current === entry.id && familyRef.current !== 'custom') {
        return;
      }
      applyAndSync('oled', entry.mode, entry.id, palettesRef.current, customThemesRef.current);
      persistThemeSelection('oled', entry.mode, entry.id);
    },
    [applyAndSync]
  );

  const selectPresetTheme = React.useCallback(
    (nextPresetId: string) => {
      const preset = getCustomThemePresetById(nextPresetId);
      if (preset) {
        // Clicking the already active preset toggles only if it has a paired variant; otherwise no-op.
        if (presetIdRef.current === preset.id && familyRef.current !== 'custom') {
          if (preset.pairedPresetId) {
            const toggled: ThemeMode = preset.mode === 'dark' ? 'light' : 'dark';
            setThemeMode(toggled);
          }
          return;
        }

        applyAndSync('oled', preset.mode, preset.id, palettesRef.current, customThemesRef.current);
        persistThemeSelection('oled', preset.mode, preset.id);
        return;
      }

      // Also support resolving user-created custom themes via selectPresetTheme
      selectCustomTheme(nextPresetId);
    },
    [applyAndSync, setThemeMode, selectCustomTheme]
  );

  const createCustomTheme = React.useCallback(
    (input: CreateCustomThemeInput): CustomThemeEntry | null => {
      if (customThemesRef.current.length >= MAX_CUSTOM_THEMES) {
        return null;
      }
      const cleanName = sanitizeCustomThemeName(input.name);
      if (!cleanName) {
        return null;
      }
      const targetMode: ThemeMode = input.mode === 'light' ? 'light' : 'dark';
      const baseColors: Partial<ThemeColors> = input.colors
        ? sanitizeCustomThemeColors(input.colors)
        : input.base === 'blank'
          ? targetMode === 'light'
            ? { ...DEFAULT_LIGHT_COLORS }
            : { ...DEFAULT_OLED_COLORS }
          : buildResolvedAppTheme(
              familyRef.current,
              modeRef.current,
              presetIdRef.current,
              palettesRef.current,
              customThemesRef.current
            ).colors;

      const entry = createCustomThemeEntry({
        name: cleanName,
        mode: targetMode,
        colors: baseColors,
      });

      const nextThemes = [...customThemesRef.current, entry];
      applyAndSync('oled', entry.mode, entry.id, palettesRef.current, nextThemes);
      persistAtomicThemeState('oled', entry.mode, entry.id, palettesRef.current, nextThemes);
      return entry;
    },
    [applyAndSync, persistAtomicThemeState]
  );

  const updateCustomTheme = React.useCallback(
    (id: string, patch: UpdateCustomThemePatch, options?: SetCustomTokenOptions) => {
      const current = getUserCustomThemeById(customThemesRef.current, id);
      if (!current) return;

      const base = current.mode === 'light' ? DEFAULT_LIGHT_COLORS : DEFAULT_OLED_COLORS;
      const nextName =
        patch.name !== undefined
          ? sanitizeCustomThemeName(patch.name) || current.name
          : current.name;
      const nextColors: ThemeColors = patch.colors
        ? {
            ...base,
            ...current.colors,
            ...sanitizeCustomThemeColors(patch.colors),
          }
        : current.colors;

      const updated: CustomThemeEntry = {
        ...current,
        name: nextName,
        colors: nextColors,
        updatedAt: Date.now(),
      };
      const nextThemes = customThemesRef.current.map((t) => (t.id === id ? updated : t));
      const isEditingActive = familyRef.current !== 'custom' && presetIdRef.current === id;

      if (isEditingActive) {
        applyAndSync('oled', updated.mode, updated.id, palettesRef.current, nextThemes);
      } else {
        applyAndSync(
          familyRef.current,
          modeRef.current,
          presetIdRef.current,
          palettesRef.current,
          nextThemes
        );
      }

      if (options?.commit !== false) {
        const storageRef = getAppStorageSafe();
        if (storageRef && typeof storageRef.saveCustomThemes === 'function') {
          storageRef.saveCustomThemes(nextThemes, false);
        }
      }
    },
    [applyAndSync]
  );

  const renameCustomTheme = React.useCallback(
    (id: string, name: string) => {
      const cleanName = sanitizeCustomThemeName(name);
      if (!cleanName) return;
      updateCustomTheme(id, { name: cleanName }, { commit: true });
    },
    [updateCustomTheme]
  );

  const deleteCustomTheme = React.useCallback(
    (id: string) => {
      const target = getUserCustomThemeById(customThemesRef.current, id);
      if (!target) return;
      const nextThemes = customThemesRef.current.filter((t) => t.id !== id);
      const wasActive = familyRef.current !== 'custom' && presetIdRef.current === id;
      const nextFamily: ThemeFamily = wasActive ? 'oled' : familyRef.current;
      const nextMode: ThemeMode = wasActive ? target.mode : modeRef.current;
      const nextPresetId: string | null = wasActive ? null : presetIdRef.current;

      applyAndSync(nextFamily, nextMode, nextPresetId, palettesRef.current, nextThemes);
      if (wasActive) {
        persistAtomicThemeState(nextFamily, nextMode, nextPresetId, palettesRef.current, nextThemes);
      } else {
        const storageRef = getAppStorageSafe();
        if (storageRef && typeof storageRef.saveCustomThemes === 'function') {
          storageRef.saveCustomThemes(nextThemes, false);
        }
      }
    },
    [applyAndSync, persistAtomicThemeState]
  );

  const toggleThemeMode = React.useCallback(() => {
    const toggled: ThemeMode = modeRef.current === 'dark' ? 'light' : 'dark';
    setThemeMode(toggled);
  }, [setThemeMode]);

  const setCustomToken = React.useCallback(
    (key: ThemeTokenKey, value: string, options?: SetCustomTokenOptions) => {
      const allowAlpha = Boolean(TOKEN_ALPHA_MAP.get(key));
      const currentMd = modeRef.current;
      const fallback = resolveTheme('custom', currentMd, palettesRef.current[currentMd]).colors[key];
      const normalized = normalizeColorInput(value, { allowAlpha, fallback });

      const nextMap: Partial<ThemeColors> = {
        ...palettesRef.current[currentMd],
        [key]: normalized,
      };
      const nextAll: CustomThemePalettes = {
        ...palettesRef.current,
        [currentMd]: nextMap,
      };

      const shouldCommit = options?.commit !== false;
      const switchingIntoCustom = familyRef.current !== 'custom' || presetIdRef.current !== null;

      applyAndSync('custom', currentMd, null, nextAll, customThemesRef.current);

      if (shouldCommit) {
        if (switchingIntoCustom) {
          persistAtomicThemeState('custom', currentMd, null, nextAll, customThemesRef.current);
        } else {
          persistPalette(currentMd, nextMap);
        }
      }
    },
    [applyAndSync, persistAtomicThemeState, persistPalette]
  );

  const commitCustomPalette = React.useCallback(() => {
    const currentMd = modeRef.current;
    const currentMap = palettesRef.current[currentMd];
    if (familyRef.current === 'custom') {
      persistAtomicThemeState(
        'custom',
        currentMd,
        null,
        palettesRef.current,
        customThemesRef.current
      );
    } else {
      persistPalette(currentMd, currentMap);
    }
  }, [persistAtomicThemeState, persistPalette]);

  const setCustomPalette = React.useCallback(
    (colors: Partial<ThemeColors>, targetMode?: ThemeMode) => {
      const resolvedMode = targetMode ?? modeRef.current;
      const sanitized = sanitizeCustomThemeColors(colors);
      const nextAll: CustomThemePalettes = {
        ...palettesRef.current,
        [resolvedMode]: sanitized,
      };
      applyAndSync('custom', resolvedMode, null, nextAll, customThemesRef.current);
      persistAtomicThemeState('custom', resolvedMode, null, nextAll, customThemesRef.current);
    },
    [applyAndSync, persistAtomicThemeState]
  );

  const applyCustomPreset = React.useCallback(
    (preset: CustomThemePreset) => {
      setCustomPalette(preset.colors, preset.mode);
    },
    [setCustomPalette]
  );

  const resetCustomToken = React.useCallback(
    (key: ThemeTokenKey) => {
      const currentMd = modeRef.current;
      const nextMap: Partial<ThemeColors> = { ...palettesRef.current[currentMd] };
      delete nextMap[key];

      const nextAll: CustomThemePalettes = {
        ...palettesRef.current,
        [currentMd]: nextMap,
      };
      applyAndSync(
        familyRef.current,
        currentMd,
        presetIdRef.current,
        nextAll,
        customThemesRef.current
      );
      persistPalette(currentMd, nextMap);
    },
    [applyAndSync, persistPalette]
  );

  const resetCustomPalette = React.useCallback(
    (targetMode?: ThemeMode) => {
      const resolvedMode = targetMode ?? modeRef.current;
      const nextAll: CustomThemePalettes = {
        ...palettesRef.current,
        [resolvedMode]: {},
      };
      applyAndSync(
        familyRef.current,
        modeRef.current,
        presetIdRef.current,
        nextAll,
        customThemesRef.current
      );
      const storageRef = getAppStorageSafe();
      if (storageRef && typeof storageRef.resetCustomThemePalette === 'function') {
        storageRef.resetCustomThemePalette(resolvedMode);
      }
    },
    [applyAndSync]
  );

  const cloneCurrentThemeToCustom = React.useCallback(() => {
    const currentBuilt = buildResolvedAppTheme(
      familyRef.current,
      modeRef.current,
      presetIdRef.current,
      palettesRef.current,
      customThemesRef.current
    );
    setCustomPalette({ ...currentBuilt.colors }, modeRef.current);
  }, [setCustomPalette]);

  const setCustomColor = React.useCallback(
    (hexColor: string) => {
      const currentMd = modeRef.current;
      const fallback =
        palettesRef.current[currentMd].primary ?? (currentMd === 'light' ? '#2563EB' : '#3B82F6');
      const normalized = normalizeHexColor(hexColor, fallback);
      setCustomToken('primary', normalized, { commit: true });
    },
    [setCustomToken]
  );

  const value = React.useMemo<ThemeContextValue>(
    () => ({
      theme: activeTheme,
      themeName,
      family,
      mode,
      activePresetId: presetId,
      activeThemeName,
      customColor,
      customColors: activeCustomColors,
      customPalettes,
      customThemes,
      setTheme: (name: ThemeName) => {
        if (name === 'custom') {
          selectThemeFamily('custom');
        } else {
          setThemeMode(name === 'light' ? 'light' : 'dark');
        }
      },
      updateTheme: (name: ThemeName, colors: Partial<ThemeColors>) => {
        applyThemeColors(name === 'light' ? 'light' : 'oled', colors);
      },
      selectThemeFamily,
      selectPresetTheme,
      selectCustomTheme,
      createCustomTheme,
      updateCustomTheme,
      renameCustomTheme,
      deleteCustomTheme,
      setThemeMode,
      toggleThemeMode,
      setCustomColor,
      setCustomToken,
      commitCustomPalette,
      setCustomPalette,
      applyCustomPreset,
      resetCustomToken,
      resetCustomPalette,
      cloneCurrentThemeToCustom,
    }),
    [
      activeTheme,
      themeName,
      family,
      mode,
      presetId,
      activeThemeName,
      customColor,
      activeCustomColors,
      customPalettes,
      customThemes,
      selectThemeFamily,
      selectPresetTheme,
      selectCustomTheme,
      createCustomTheme,
      updateCustomTheme,
      renameCustomTheme,
      deleteCustomTheme,
      setThemeMode,
      toggleThemeMode,
      setCustomColor,
      setCustomToken,
      commitCustomPalette,
      setCustomPalette,
      applyCustomPreset,
      resetCustomToken,
      resetCustomPalette,
      cloneCurrentThemeToCustom,
    ]
  );

  return React.createElement(ThemeContext.Provider, { value }, children);
}

export type UseThemeResult = AppTheme & {
  theme: AppTheme;
  themeName: ThemeName;
  family: ThemeFamily;
  mode: ThemeMode;
  activePresetId: string | null;
  activeThemeName: string;
  customColor: string;
  customColors: Partial<ThemeColors>;
  customPalettes: CustomThemePalettes;
  customThemes: CustomThemeEntry[];
  selectThemeFamily: (nextFamily: ThemeFamily) => void;
  selectPresetTheme: (presetId: string) => void;
  selectCustomTheme: (id: string) => void;
  createCustomTheme: (input: CreateCustomThemeInput) => CustomThemeEntry | null;
  updateCustomTheme: (
    id: string,
    patch: UpdateCustomThemePatch,
    options?: SetCustomTokenOptions
  ) => void;
  renameCustomTheme: (id: string, name: string) => void;
  deleteCustomTheme: (id: string) => void;
  setThemeMode: (nextMode: ThemeMode) => void;
  toggleThemeMode: () => void;
  setCustomColor: (hexColor: string) => void;
  setCustomToken: (key: ThemeTokenKey, value: string, options?: SetCustomTokenOptions) => void;
  commitCustomPalette: () => void;
  setCustomPalette: (colors: Partial<ThemeColors>, targetMode?: ThemeMode) => void;
  applyCustomPreset: (preset: CustomThemePreset) => void;
  resetCustomToken: (key: ThemeTokenKey) => void;
  resetCustomPalette: (targetMode?: ThemeMode) => void;
  cloneCurrentThemeToCustom: () => void;
};

export function useTheme(): UseThemeResult {
  const context = React.useContext(ThemeContext);
  const activeTheme = context?.theme || appThemes[currentThemeName] || oledTheme;
  return Object.assign({}, activeTheme, {
    theme: activeTheme,
    themeName: context?.themeName || currentThemeName,
    family: context?.family || currentThemeFamily,
    mode: context?.mode || currentThemeMode,
    activePresetId: context?.activePresetId ?? currentPresetId,
    activeThemeName:
      context?.activeThemeName ||
      resolveActiveThemeName(currentThemeFamily, currentPresetId, currentCustomThemes),
    customColor: context?.customColor || activeTheme.colors.primary,
    customColors: context?.customColors || currentCustomPalettes[currentThemeMode],
    customPalettes: context?.customPalettes || currentCustomPalettes,
    customThemes: context?.customThemes || currentCustomThemes,
    selectThemeFamily: context?.selectThemeFamily || (() => {}),
    selectPresetTheme: context?.selectPresetTheme || (() => {}),
    selectCustomTheme: context?.selectCustomTheme || (() => {}),
    createCustomTheme: context?.createCustomTheme || (() => null),
    updateCustomTheme: context?.updateCustomTheme || (() => {}),
    renameCustomTheme: context?.renameCustomTheme || (() => {}),
    deleteCustomTheme: context?.deleteCustomTheme || (() => {}),
    setThemeMode: context?.setThemeMode || (() => {}),
    toggleThemeMode: context?.toggleThemeMode || (() => {}),
    setCustomColor: context?.setCustomColor || (() => {}),
    setCustomToken: context?.setCustomToken || (() => {}),
    commitCustomPalette: context?.commitCustomPalette || (() => {}),
    setCustomPalette: context?.setCustomPalette || (() => {}),
    applyCustomPreset: context?.applyCustomPreset || (() => {}),
    resetCustomToken: context?.resetCustomToken || (() => {}),
    resetCustomPalette: context?.resetCustomPalette || (() => {}),
    cloneCurrentThemeToCustom: context?.cloneCurrentThemeToCustom || (() => {}),
  });
}

export function useUnistyles(): { theme: AppTheme; rt: typeof UnistylesRuntime } {
  const theme = useTheme();
  return {
    theme,
    rt: UnistylesRuntime,
  };
}

export function withUnistyles<P extends object>(Component: React.ComponentType<P>): React.ComponentType<P> {
  return Component;
}

export const mq = {
  only: {
    width: (val: number) => val,
    height: (val: number) => val,
  },
  width: (val: number) => val,
  height: (val: number) => val,
};

export const ColorScheme = {
  Dark: 'dark',
  Light: 'light',
  Unspecified: 'unspecified',
} as const;

export const Orientation = {
  Portrait: 'portrait',
  Landscape: 'landscape',
} as const;

export const StatusBarStyle = {
  Light: 'light',
  Dark: 'dark',
} as const;

export const UnistyleDependency = {
  Theme: 1,
  ThemeName: 2,
  AdaptiveThemes: 3,
  Breakpoints: 4,
  Breakpoint: 5,
  ColorScheme: 6,
  Dimensions: 7,
  Orientation: 8,
  ContentSizeCategory: 9,
  Insets: 10,
  StatusBar: 11,
  NavigationBar: 12,
} as const;

export const Display: React.FC<{ children?: React.ReactNode; [key: string]: any }> = ({ children }) =>
  React.createElement(React.Fragment, null, children);
export const Hide: React.FC<{ children?: React.ReactNode; [key: string]: any }> = () => null;
export const ScopedTheme: React.FC<{ children?: React.ReactNode; [key: string]: any }> = ({ children }) =>
  React.createElement(React.Fragment, null, children);

export function useStyles<T extends Record<string, any>>(
  stylesheet?: T | ((theme: AppTheme, rt: typeof UnistylesRuntime) => T)
): {
  styles: T;
  theme: AppTheme;
  breakpoint: string;
} {
  const theme = useTheme();
  const styles = React.useMemo(() => {
    if (!stylesheet) return {} as T;
    const builder =
      (stylesheet as any)?.__builder || (typeof stylesheet === 'function' ? stylesheet : null);
    if (builder) {
      return RNStyleSheet.create(builder(theme, UnistylesRuntime));
    }
    return RNStyleSheet.create(stylesheet as any);
  }, [theme, stylesheet]);

  return { styles, theme, breakpoint: 'sm' };
}

export default {
  StyleSheet,
  UnistylesRuntime,
  createStyleSheet,
  useStyles,
  useUnistyles,
  withUnistyles,
  useTheme,
  ThemeProvider,
  ThemeContext,
  mq,
  ColorScheme,
  Orientation,
  StatusBarStyle,
  UnistyleDependency,
  Display,
  Hide,
  ScopedTheme,
  oledTheme,
  darkTheme,
  lightTheme,
  customTheme,
  breakpoints,
  appThemes,
  MATERIAL_YOU_PALETTES,
  THEME_PALETTES,
  PIKACHU_DARK_COLORS,
  PIKACHU_LIGHT_COLORS,
  ORCHID_DARK_COLORS,
  ORCHID_LIGHT_COLORS,
  RAINBOW_DARK_COLORS,
  RAINBOW_LIGHT_COLORS,
  DEFAULT_OLED_COLORS,
  DEFAULT_DARK_COLORS,
  DEFAULT_LIGHT_COLORS,
  applyThemeColors,
  resetThemeToDefaults,
  applyCustomColors,
  getContrastTextColor,
  normalizeHexColor,
  sanitizeCustomThemeColors,
  resolveTheme,
  FONT_MONO,
  applyPikachuTheme,
  applyOrchidTheme,
  applyRainbowTheme,
  applyThemeFamily,
  initThemeFromStorage,
};
