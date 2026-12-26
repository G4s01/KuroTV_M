import { MMKV } from 'react-native-mmkv';
import type { AnimeItem } from '@/types/anime';
import type { AnimeHomePage, SchedulePageData } from '@/types/scraper';
import { DEFAULT_ANISKIP_SETTINGS } from '@/types/aniskip';
import { DEFAULT_TLD, scraperConfig } from '../scraper/config';
import {
  normalizeThemeSettings,
  sanitizeCustomThemeColors,
  sanitizeCustomThemes,
  type AppThemeFamily,
  type AppThemeMode,
  type CustomThemeEntry,
  type ThemeSettings,
} from '../../theme/customPresets';
import {
  DEFAULT_PLAYER_TAP_DELAY_MS,
  DEFAULT_SETTINGS,
  PLAYER_TAP_DELAY_VALUES,
  StorageKeys,
  hasReachedEpisodeCompletionThreshold,
  matchesHistoryTarget,
  normalizeEndingThresholdSeconds,
  normalizePlayerTapDelayMs,
  parseWatchItemCompoundKey,
  type AniSkipMode,
  type AniSkipSettings,
  type AppSettings,
  type ContinueWatchingItem,
  type CustomMode,
  type EndingThreshold,
  type HistoryRetentionDays,
  type NavBarMode,
  type OrchidMode,
  type PikachuMode,
  type PlayerTapDelayMs,
  type PreferredQuality,
  type RainbowMode,
  type SaveProgressPayload,
  type SearchHistoryItem,
  type SearchMode,
  type ThemeFamily,
  type ThemeMode,
  type WatchHistoryDeleteTarget,
  type WatchHistoryItem,
  type WatchProgressItem,
} from './schema';

export { DEFAULT_ANISKIP_SETTINGS };


export interface StorageAdapter {
  getString(key: string): string | undefined;
  set(key: string, value: string | number | boolean): void;
  getNumber(key: string): number | undefined;
  getBoolean(key: string): boolean | undefined;
  remove(key: string): void;
  clearAll(): void;
  getAllKeys(): string[];
  contains(key: string): boolean;
}

class InMemoryStorage implements StorageAdapter {
  private map = new Map<string, string | number | boolean>();

  getString(key: string): string | undefined {
    const val = this.map.get(key);
    return typeof val === 'string' ? val : undefined;
  }
  set(key: string, value: string | number | boolean): void {
    this.map.set(key, value);
  }
  getNumber(key: string): number | undefined {
    const val = this.map.get(key);
    return typeof val === 'number' ? val : undefined;
  }
  getBoolean(key: string): boolean | undefined {
    const val = this.map.get(key);
    return typeof val === 'boolean' ? val : undefined;
  }
  remove(key: string): void {
    this.map.delete(key);
  }
  clearAll(): void {
    this.map.clear();
  }
  getAllKeys(): string[] {
    return Array.from(this.map.keys());
  }
  contains(key: string): boolean {
    return this.map.has(key);
  }
}

class MMKVStorageAdapter implements StorageAdapter {
  private mmkv: MMKV;

  constructor(mmkv: MMKV) {
    this.mmkv = mmkv;
  }

  getString(key: string): string | undefined {
    return this.mmkv.getString(key);
  }
  set(key: string, value: string | number | boolean): void {
    this.mmkv.set(key, value);
  }
  getNumber(key: string): number | undefined {
    return this.mmkv.getNumber(key);
  }
  getBoolean(key: string): boolean | undefined {
    return this.mmkv.getBoolean(key);
  }
  remove(key: string): void {
    this.mmkv.delete(key);
  }
  clearAll(): void {
    this.mmkv.clearAll();
  }
  getAllKeys(): string[] {
    return this.mmkv.getAllKeys();
  }
  contains(key: string): boolean {
    return this.mmkv.contains(key);
  }
}

function initStorage(): StorageAdapter {
  try {
    const instance = new MMKV({ id: 'kurotv-storage' });
    return new MMKVStorageAdapter(instance);
  } catch (err) {
    // Non-native or testing fallback
    console.warn('[AppStorage] MMKV init failed, falling back to InMemoryStorage:', err);
    return new InMemoryStorage();
  }
}

export const storage = initStorage();

export {
  DEFAULT_PLAYER_TAP_DELAY_MS,
  DEFAULT_SETTINGS,
  PLAYER_TAP_DELAY_VALUES,
  StorageKeys,
  hasReachedEpisodeCompletionThreshold,
  normalizeEndingThresholdSeconds,
  normalizePlayerTapDelayMs,
  parseWatchItemCompoundKey,
  type AniSkipMode,
  type AniSkipSettings,
  type AppSettings,
  type ContinueWatchingItem,
  type CustomMode,
  type EndingThreshold,
  type HistoryRetentionDays,
  type NavBarMode,
  type OrchidMode,
  type PikachuMode,
  type PlayerTapDelayMs,
  type PreferredQuality,
  type RainbowMode,
  type SaveProgressPayload,
  type SearchHistoryItem,
  type SearchMode,
  type ThemeFamily,
  type ThemeMode,
  type WatchHistoryDeleteTarget,
  type WatchHistoryItem,
  type WatchProgressItem,
};

function normalizeCustomDomainUrl(domainOrUrl: string): string | null {
  const trimmed = domainOrUrl.trim().replace(/\/+$/, '');
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed.replace(/^https?:\/\//i, (scheme) => scheme.toLowerCase());
  }
  return `https://${trimmed}`;
}

function areJsonValuesEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a === 'number' && typeof b === 'number' && Number.isNaN(a) && Number.isNaN(b)) {
    return true;
  }
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!areJsonValuesEqual(a[i], b[i])) return false;
    }
    return true;
  }
  const objA = a as Record<string, unknown>;
  const objB = b as Record<string, unknown>;
  const keysA = Object.keys(objA).filter((k) => objA[k] !== undefined);
  const keysB = Object.keys(objB).filter((k) => objB[k] !== undefined);
  if (keysA.length !== keysB.length) return false;
  for (const k of keysA) {
    if (!Object.prototype.hasOwnProperty.call(objB, k)) return false;
    if (!areJsonValuesEqual(objA[k], objB[k])) return false;
  }
  return true;
}

function removeWatchHistoryTargets(targets: WatchHistoryDeleteTarget[]): {
  removedCount: number;
  modified: boolean;
} {
  const validTargets = targets.filter((t) => Boolean(t?.animeId));
  if (validTargets.length === 0) return { removedCount: 0, modified: false };

  let modified = false;
  let removedCount = 0;

  // Continue Watching is independent from Watch History: never delete or downgrade
  // Continue Watching entries, and protect progress for active Continue Watching episodes.
  const activeContinueKeys = new Set(
    AppStorage.getContinueWatching().map((c) => `${c.animeId}:${c.episodeNumber}`)
  );
  const deletionsToRecord: Array<{ type: string; key: string }> = [];
  const matchedEpisodeTargets: Array<{ animeId: string; episodeNumber: number }> = [];

  // 1. Remove matching entries from watch history in a single pass
  const rawHistory = AppStorage.getObject<WatchHistoryItem[]>(StorageKeys.WATCH_HISTORY);
  if (Array.isArray(rawHistory)) {
    const filtered = rawHistory.filter((item) => {
      const isTarget = validTargets.some((target) => matchesHistoryTarget(item, target));
      if (isTarget) {
        const epKey = `${item.animeId}:${item.episodeNumber}`;
        deletionsToRecord.push({ type: 'watch_history', key: epKey });
        if (!activeContinueKeys.has(epKey)) {
          deletionsToRecord.push({ type: 'watch_progress', key: epKey });
          matchedEpisodeTargets.push({
            animeId: item.animeId,
            episodeNumber: item.episodeNumber,
          });
        }
      }
      return !isTarget;
    });
    removedCount = rawHistory.length - filtered.length;
    if (removedCount > 0) {
      modified = true;
      AppStorage.setObject(StorageKeys.WATCH_HISTORY, filtered);
    }
  }

  // 2. Remove episode progress key(s) unless protected by active Continue Watching
  const wildcardAnimeIds = new Set<string>();
  for (const matched of matchedEpisodeTargets) {
    const progressKey = `${StorageKeys.WATCH_PROGRESS_PREFIX}${matched.animeId}.${matched.episodeNumber}`;
    if (storage.contains(progressKey)) {
      storage.remove(progressKey);
      modified = true;
    }
  }
  for (const target of validTargets) {
    if (target.episodeNumber !== undefined) {
      const epKey = `${target.animeId}:${target.episodeNumber}`;
      deletionsToRecord.push({ type: 'watch_history', key: epKey });
      if (!activeContinueKeys.has(epKey)) {
        deletionsToRecord.push({ type: 'watch_progress', key: epKey });
        const progressKey = `${StorageKeys.WATCH_PROGRESS_PREFIX}${target.animeId}.${target.episodeNumber}`;
        if (storage.contains(progressKey)) {
          storage.remove(progressKey);
          modified = true;
        }
      }
    } else if (!target.episodeId) {
      wildcardAnimeIds.add(target.animeId);
    }
  }

  if (wildcardAnimeIds.size > 0) {
    const allKeys = storage.getAllKeys();
    for (const k of allKeys) {
      if (!k.startsWith(StorageKeys.WATCH_PROGRESS_PREFIX)) continue;
      const progItem = AppStorage.getObject<WatchProgressItem>(k);
      const matchedAnimeId = progItem?.animeId
        ? wildcardAnimeIds.has(progItem.animeId)
          ? progItem.animeId
          : undefined
        : Array.from(wildcardAnimeIds).find((id) =>
            k.startsWith(`${StorageKeys.WATCH_PROGRESS_PREFIX}${id}.`)
          );
      if (!matchedAnimeId) continue;

      const epNumStr =
        progItem?.episodeNumber !== undefined
          ? String(progItem.episodeNumber)
          : k.slice(`${StorageKeys.WATCH_PROGRESS_PREFIX}${matchedAnimeId}.`.length);
      const epKey = `${matchedAnimeId}:${epNumStr}`;
      if (activeContinueKeys.has(epKey)) {
        continue;
      }
      if (epNumStr) {
        deletionsToRecord.push({ type: 'watch_progress', key: epKey });
        deletionsToRecord.push({ type: 'watch_history', key: epKey });
      }
      storage.remove(k);
      modified = true;
    }
  }

  if (deletionsToRecord.length > 0) {
    AppStorage.recordSyncDeletions(deletionsToRecord);
  }

  if (modified) {
    notifySettingsListeners(AppStorage.getSettings());
  }

  return { removedCount, modified };
}

export type SettingsListener = (settings: AppSettings) => void;
const settingsListeners = new Set<SettingsListener>();

function notifySettingsListeners(settings: AppSettings): void {
  for (const listener of settingsListeners) {
    try {
      listener(settings);
    } catch {
      // Ignore listener errors safely
    }
  }
}

export type StorageMutationListener = (type: string, key?: string) => void;
const mutationListeners = new Set<StorageMutationListener>();

function notifyMutationListeners(type: string, key?: string): void {
  for (const listener of mutationListeners) {
    try {
      listener(type, key);
    } catch {
      // Ignore listener errors safely
    }
  }
}

const THEME_SETTING_KEYS = [
  'themeMode',
  'themeFamily',
  'themePresetId',
  'pikachuMode',
  'orchidMode',
  'rainbowMode',
  'customMode',
] as const;

function toStorageThemeFamily(family: AppThemeFamily): ThemeFamily {
  return family === 'oled' ? 'default' : family;
}

function fromStorageThemeFamily(family: string | undefined): AppThemeFamily {
  if (family === 'pikachu' || family === 'orchid' || family === 'rainbow' || family === 'custom') {
    return family;
  }
  return 'oled';
}

function writeCustomThemePaletteToStorage(mode: CustomMode, colors: Record<string, string>): void {
  const key =
    mode === 'light'
      ? StorageKeys.CUSTOM_COLORS_CUSTOM_LIGHT
      : StorageKeys.CUSTOM_COLORS_CUSTOM_DARK;
  if (Object.keys(colors).length === 0) {
    AppStorage.remove(key);
    if (mode === 'dark') {
      AppStorage.remove(StorageKeys.CUSTOM_COLORS_CUSTOM);
    }
    return;
  }
  AppStorage.setObject(key, colors);
  if (mode === 'dark' && colors.primary) {
    AppStorage.setObject(StorageKeys.CUSTOM_COLORS_CUSTOM, { primary: colors.primary });
  } else if (mode === 'dark') {
    AppStorage.remove(StorageKeys.CUSTOM_COLORS_CUSTOM);
  }
}

export const AppStorage = {
  addSettingsListener: (listener: SettingsListener): (() => void) => {
    settingsListeners.add(listener);
    return () => {
      settingsListeners.delete(listener);
    };
  },

  addMutationListener: (listener: StorageMutationListener): (() => void) => {
    mutationListeners.add(listener);
    return () => {
      mutationListeners.delete(listener);
    };
  },

  isHistoryEnabled: (): boolean => {
    return AppStorage.getHistoryRetentionDays() !== -1;
  },

  getString: (key: string): string | undefined => {
    return storage.getString(key);
  },

  setString: (key: string, value: string): void => {
    storage.set(key, value);
  },

  getNumber: (key: string): number | undefined => {
    return storage.getNumber(key);
  },

  setNumber: (key: string, value: number): void => {
    storage.set(key, value);
  },

  getBoolean: (key: string, defaultValue = false): boolean => {
    return storage.getBoolean(key) ?? defaultValue;
  },

  setBoolean: (key: string, value: boolean): void => {
    storage.set(key, value);
  },

  getObject: <T>(key: string): T | null => {
    const raw = storage.getString(key);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  },

  setObject: <T>(key: string, value: T): void => {
    try {
      storage.set(key, JSON.stringify(value));
    } catch (err) {
      console.warn(`[AppStorage] Failed to serialize object for key "${key}":`, err);
    }
  },

  remove: (key: string): void => {
    storage.remove(key);
  },

  clearAll: (): void => {
    storage.clearAll();
  },

  // ----------------------------------------------------
  // Settings
  // ----------------------------------------------------
  getSettings: (): AppSettings => {
    const saved = AppStorage.getObject<Partial<AppSettings>>(StorageKeys.APP_SETTINGS);
    const themeMode =
      (AppStorage.getString(StorageKeys.THEME_MODE) as ThemeMode | undefined) ||
      saved?.themeMode ||
      DEFAULT_SETTINGS.themeMode;
    const customColors = AppStorage.getCustomColors();
    const aniSkipSettings = AppStorage.getAniSkipSettings();
    const playerTapDelayMs =
      saved?.playerTapDelayMs !== undefined
        ? normalizePlayerTapDelayMs(saved.playerTapDelayMs)
        : DEFAULT_PLAYER_TAP_DELAY_MS;

    return {
      ...DEFAULT_SETTINGS,
      ...saved,
      themeMode,
      aniSkipSettings,
      playerTapDelayMs,
      ...(Object.keys(customColors).length > 0 ? { customColors } : {}),
    };
  },

  saveSettings: (partial: Partial<AppSettings>, isRemoteSync = false): AppSettings => {
    const current = AppStorage.getSettings();
    const normalizedPartial: Partial<AppSettings> = { ...partial };
    if (normalizedPartial.playerTapDelayMs !== undefined) {
      normalizedPartial.playerTapDelayMs = normalizePlayerTapDelayMs(
        normalizedPartial.playerTapDelayMs
      );
    }
    if ('customDomain' in normalizedPartial && normalizedPartial.customDomain === undefined) {
      delete normalizedPartial.customDomain;
    }
    if ('tld' in normalizedPartial && normalizedPartial.tld === undefined) {
      delete normalizedPartial.tld;
    }
    const updated: AppSettings = {
      ...current,
      ...normalizedPartial,
    };
    const cleanProvidedTld =
      typeof normalizedPartial.tld === 'string'
        ? normalizedPartial.tld.trim().replace(/^\.+/, '').toLowerCase()
        : '';
    if (typeof normalizedPartial.tld === 'string' && !cleanProvidedTld) {
      updated.tld = current.tld;
    }
    AppStorage.setObject(StorageKeys.APP_SETTINGS, updated);

    if (normalizedPartial.themeMode) {
      AppStorage.setString(StorageKeys.THEME_MODE, normalizedPartial.themeMode);
    }
    if (normalizedPartial.themePresetId === '') {
      delete updated.themePresetId;
      AppStorage.remove(StorageKeys.THEME_PRESET_ID);
      AppStorage.setObject(StorageKeys.APP_SETTINGS, updated);
    } else if (typeof normalizedPartial.themePresetId === 'string') {
      AppStorage.setString(StorageKeys.THEME_PRESET_ID, normalizedPartial.themePresetId);
    }
    if (normalizedPartial.customColors) {
      AppStorage.setObject(StorageKeys.CUSTOM_THEME_COLORS, normalizedPartial.customColors);
    }
    let normalizedCustomDomainForSync: string | undefined;
    let normalizedTldForSync: string | undefined;
    let omitTldFromSync = false;
    if (typeof normalizedPartial.customDomain === 'string') {
      const fullUrl = normalizeCustomDomainUrl(normalizedPartial.customDomain);
      if (fullUrl) {
        scraperConfig.setBaseUrl(fullUrl);
        updated.customDomain = fullUrl;
        updated.tld = cleanProvidedTld || scraperConfig.getTld() || DEFAULT_TLD;
        normalizedCustomDomainForSync = fullUrl;
        if (cleanProvidedTld) {
          normalizedTldForSync = cleanProvidedTld;
        } else if (typeof normalizedPartial.tld === 'string') {
          omitTldFromSync = true;
        }
      } else {
        delete updated.customDomain;
        const nextTld = cleanProvidedTld || DEFAULT_TLD;
        scraperConfig.setTld(nextTld);
        updated.tld = nextTld;
        normalizedCustomDomainForSync = '';
        normalizedTldForSync = nextTld;
      }
      AppStorage.setObject(StorageKeys.APP_SETTINGS, updated);
    } else if (cleanProvidedTld) {
      AppStorage.setTld(cleanProvidedTld);
      delete updated.customDomain;
      updated.tld = cleanProvidedTld;
      normalizedTldForSync = cleanProvidedTld;
      if (current.customDomain) {
        normalizedCustomDomainForSync = '';
      }
    } else if (typeof normalizedPartial.tld === 'string') {
      omitTldFromSync = true;
    }
    if (normalizedPartial.historyRetentionDays !== undefined) {
      AppStorage.cleanupExpiredHistory(normalizedPartial.historyRetentionDays);
    }
    if (normalizedPartial.searchHistoryRetentionDays !== undefined) {
      AppStorage.cleanupExpiredSearchHistory(normalizedPartial.searchHistoryRetentionDays);
    }
    if (normalizedPartial.aniSkipSettings) {
      AppStorage.saveAniSkipSettings(normalizedPartial.aniSkipSettings, isRemoteSync);
    }

    if (!isRemoteSync) {
      const sharedKeys = [
        'endingThresholdSeconds',
        'preferredQuality',
        'autoplayNext',
        'defaultServer',
        'tld',
        'customDomain',
        'historyRetentionDays',
        'searchHistoryRetentionDays',
        'playerTapDelayMs',
      ] as const;

      const sharedMutation: Record<string, any> = {};
      let hasShared = false;
      for (const k of sharedKeys) {
        if (k === 'tld' && omitTldFromSync) continue;
        if (normalizedPartial[k] !== undefined) {
          sharedMutation[k] = normalizedPartial[k];
          hasShared = true;
        }
      }
      if (normalizedCustomDomainForSync !== undefined) {
        sharedMutation.customDomain = normalizedCustomDomainForSync;
        hasShared = true;
      }
      if (normalizedTldForSync !== undefined) {
        sharedMutation.tld = normalizedTldForSync;
        hasShared = true;
      }

      const hasThemeField = THEME_SETTING_KEYS.some((k) => normalizedPartial[k] !== undefined);
      if (hasThemeField) {
        sharedMutation.themeSettings = AppStorage.buildThemeSettingsSnapshot();
        hasShared = true;
      }

      if (hasShared) {
        AppStorage.recordSyncMutation('sharedSettings', sharedMutation);
      }
    }

    notifySettingsListeners(updated);
    return updated;
  },

  getCustomColors: (themeMode: 'oled' | 'light' | 'custom' = 'oled'): Record<string, string> => {
    if (themeMode === 'custom') {
      return AppStorage.getObject<Record<string, string>>(StorageKeys.CUSTOM_COLORS_CUSTOM) || {};
    }
    const key = themeMode === 'light' ? StorageKeys.CUSTOM_COLORS_LIGHT : StorageKeys.CUSTOM_COLORS_OLED;
    const direct = AppStorage.getObject<Record<string, string>>(key);
    if (direct && Object.keys(direct).length > 0) return direct;
    if (themeMode === 'oled') {
      return AppStorage.getObject<Record<string, string>>(StorageKeys.CUSTOM_THEME_COLORS) || {};
    }
    return {};
  },

  setCustomColor: (
    themeModeOrColorKey: 'oled' | 'light' | 'custom' | string,
    colorKeyOrHex: string,
    maybeHex?: string,
  ): Record<string, string> => {
    let mode: 'oled' | 'light' | 'custom' = 'oled';
    let key: string;
    let hex: string;

    if (maybeHex !== undefined) {
      mode = (themeModeOrColorKey as 'oled' | 'light' | 'custom') || 'oled';
      key = colorKeyOrHex;
      hex = maybeHex;
    } else {
      key = themeModeOrColorKey;
      hex = colorKeyOrHex;
    }

    const current = AppStorage.getCustomColors(mode);
    const updated = { ...current, [key]: hex };
    const storageKey =
      mode === 'custom'
        ? StorageKeys.CUSTOM_COLORS_CUSTOM
        : mode === 'light'
          ? StorageKeys.CUSTOM_COLORS_LIGHT
          : StorageKeys.CUSTOM_COLORS_OLED;
    AppStorage.setObject(storageKey, updated);
    if (mode === 'oled') {
      AppStorage.setObject(StorageKeys.CUSTOM_THEME_COLORS, updated);
    }
    return updated;
  },

  setCustomColors: (
    themeModeOrColors: 'oled' | 'light' | 'custom' | Record<string, string>,
    maybeColors?: Record<string, string>,
  ): Record<string, string> => {
    let mode: 'oled' | 'light' | 'custom' = 'oled';
    let colors: Record<string, string>;

    if (typeof themeModeOrColors === 'string') {
      mode = themeModeOrColors;
      colors = maybeColors || {};
    } else {
      colors = themeModeOrColors;
    }

    const current = AppStorage.getCustomColors(mode);
    const updated = { ...current, ...colors };
    const storageKey =
      mode === 'custom'
        ? StorageKeys.CUSTOM_COLORS_CUSTOM
        : mode === 'light'
          ? StorageKeys.CUSTOM_COLORS_LIGHT
          : StorageKeys.CUSTOM_COLORS_OLED;
    AppStorage.setObject(storageKey, updated);
    if (mode === 'oled') {
      AppStorage.setObject(StorageKeys.CUSTOM_THEME_COLORS, updated);
    }
    return updated;
  },

  resetCustomColors: (themeMode: 'oled' | 'light' | 'custom' = 'oled'): void => {
    const storageKey =
      themeMode === 'custom'
        ? StorageKeys.CUSTOM_COLORS_CUSTOM
        : themeMode === 'light'
          ? StorageKeys.CUSTOM_COLORS_LIGHT
          : StorageKeys.CUSTOM_COLORS_OLED;
    AppStorage.remove(storageKey);
    if (themeMode === 'custom') {
      AppStorage.remove(StorageKeys.CUSTOM_COLORS_CUSTOM_DARK);
      AppStorage.remove(StorageKeys.CUSTOM_COLORS_CUSTOM_LIGHT);
    }
    if (themeMode === 'oled') {
      AppStorage.remove(StorageKeys.CUSTOM_THEME_COLORS);
      const saved = AppStorage.getObject<Partial<AppSettings>>(StorageKeys.APP_SETTINGS);
      if (saved?.customColors) {
        delete saved.customColors;
        AppStorage.setObject(StorageKeys.APP_SETTINGS, saved);
      }
    }
  },

  getCustomThemePalette: (mode: CustomMode): Record<string, string> => {
    const key =
      mode === 'light'
        ? StorageKeys.CUSTOM_COLORS_CUSTOM_LIGHT
        : StorageKeys.CUSTOM_COLORS_CUSTOM_DARK;
    const direct = AppStorage.getObject<Record<string, string>>(key);
    if (direct && typeof direct === 'object' && !Array.isArray(direct)) {
      return direct;
    }
    // Backward-compatible migration fallback from legacy flat custom map (dark mode only)
    if (mode === 'dark') {
      const legacy = AppStorage.getObject<Record<string, string>>(StorageKeys.CUSTOM_COLORS_CUSTOM);
      if (legacy && typeof legacy === 'object' && !Array.isArray(legacy)) {
        return legacy;
      }
    }
    return {};
  },

  setCustomThemePalette: (
    mode: CustomMode,
    colors: Record<string, string>,
    isRemoteSync = false
  ): void => {
    const sanitized = sanitizeCustomThemeColors(colors) as Record<string, string>;
    writeCustomThemePaletteToStorage(mode, sanitized);
    if (!isRemoteSync) {
      AppStorage.recordSyncMutation('sharedSettings', {
        themeSettings: AppStorage.buildThemeSettingsSnapshot(),
      });
    }
    notifySettingsListeners(AppStorage.getSettings());
  },

  resetCustomThemePalette: (mode: CustomMode, isRemoteSync = false): void => {
    writeCustomThemePaletteToStorage(mode, {});
    if (!isRemoteSync) {
      AppStorage.recordSyncMutation('sharedSettings', {
        themeSettings: AppStorage.buildThemeSettingsSnapshot(),
      });
    }
    notifySettingsListeners(AppStorage.getSettings());
  },

  getCustomThemes: (): CustomThemeEntry[] => {
    const raw = AppStorage.getObject<unknown>(StorageKeys.CUSTOM_THEMES);
    return sanitizeCustomThemes(raw);
  },

  saveCustomThemes: (
    themes: CustomThemeEntry[],
    isRemoteSync = false
  ): CustomThemeEntry[] => {
    const sanitized = sanitizeCustomThemes(themes);
    if (sanitized.length === 0) {
      AppStorage.remove(StorageKeys.CUSTOM_THEMES);
    } else {
      AppStorage.setObject(StorageKeys.CUSTOM_THEMES, sanitized);
    }
    if (!isRemoteSync) {
      AppStorage.recordSyncMutation('sharedSettings', {
        themeSettings: AppStorage.buildThemeSettingsSnapshot(),
      });
    }
    notifySettingsListeners(AppStorage.getSettings());
    return sanitized;
  },

  buildThemeSettingsSnapshot: (): ThemeSettings => {
    const settings = AppStorage.getSettings();
    const family = fromStorageThemeFamily(settings.themeFamily);
    const modes: Record<AppThemeFamily, AppThemeMode> = {
      oled: settings.themeMode === 'light' ? 'light' : 'dark',
      pikachu: settings.pikachuMode === 'light' ? 'light' : 'dark',
      orchid: settings.orchidMode === 'light' ? 'light' : 'dark',
      rainbow: settings.rainbowMode === 'light' ? 'light' : 'dark',
      custom: settings.customMode === 'light' ? 'light' : 'dark',
    };
    const presetId = AppStorage.getThemePresetId() ?? null;
    const mode: AppThemeMode = modes[family];
    const customPalettes = {
      dark: sanitizeCustomThemeColors(AppStorage.getCustomThemePalette('dark')),
      light: sanitizeCustomThemeColors(AppStorage.getCustomThemePalette('light')),
    };
    const customThemes = AppStorage.getCustomThemes();
    return normalizeThemeSettings({
      family,
      mode,
      presetId,
      modes,
      customPalettes,
      customThemes,
    });
  },

  getThemeSettingsSnapshot: (): ThemeSettings => {
    return AppStorage.buildThemeSettingsSnapshot();
  },

  applyThemeSettingsSnapshot: (raw: unknown, isRemoteSync = true): ThemeSettings => {
    const normalized = normalizeThemeSettings(raw);

    // Persist user-created custom themes first so listeners immediately resolve active presetId
    if (normalized.customThemes.length === 0) {
      AppStorage.remove(StorageKeys.CUSTOM_THEMES);
    } else {
      AppStorage.setObject(StorageKeys.CUSTOM_THEMES, normalized.customThemes);
    }

    // Persist dual-mode custom palettes cleanly (including explicit `{}` resets)
    writeCustomThemePaletteToStorage('dark', normalized.customPalettes.dark as Record<string, string>);
    writeCustomThemePaletteToStorage('light', normalized.customPalettes.light as Record<string, string>);

    const current = AppStorage.getSettings();
    const storageOledMode: ThemeMode = normalized.modes.oled === 'light' ? 'light' : 'oled';
    const updated: AppSettings = {
      ...current,
      themeFamily: toStorageThemeFamily(normalized.family),
      themeMode: storageOledMode,
      pikachuMode: normalized.modes.pikachu,
      orchidMode: normalized.modes.orchid,
      rainbowMode: normalized.modes.rainbow,
      customMode: normalized.modes.custom,
    };

    if (normalized.presetId) {
      updated.themePresetId = normalized.presetId;
      AppStorage.setString(StorageKeys.THEME_PRESET_ID, normalized.presetId);
    } else {
      delete updated.themePresetId;
      AppStorage.remove(StorageKeys.THEME_PRESET_ID);
    }

    AppStorage.setString(StorageKeys.THEME_MODE, storageOledMode);
    AppStorage.setObject(StorageKeys.APP_SETTINGS, updated);

    if (!isRemoteSync) {
      AppStorage.recordSyncMutation('sharedSettings', {
        themeSettings: normalized,
      });
    }

    notifySettingsListeners(AppStorage.getSettings());
    return normalized;
  },

  getHistoryRetentionDays: (): HistoryRetentionDays => {
    return AppStorage.getSettings().historyRetentionDays ?? 90;
  },

  setHistoryRetentionDays: (days: HistoryRetentionDays): void => {
    AppStorage.saveSettings({ historyRetentionDays: days });
    AppStorage.cleanupExpiredHistory(days);
  },

  getEndingThreshold: (): EndingThreshold => {
    return AppStorage.getSettings().endingThresholdSeconds;
  },

  setEndingThreshold: (threshold: EndingThreshold): void => {
    AppStorage.saveSettings({ endingThresholdSeconds: threshold });
  },

  getPreferredQuality: (): PreferredQuality => {
    return AppStorage.getSettings().preferredQuality;
  },

  setPreferredQuality: (quality: PreferredQuality): void => {
    AppStorage.saveSettings({ preferredQuality: quality });
  },

  getTld: (): string => {
    const settings = AppStorage.getSettings();
    return settings.tld || scraperConfig.getTld();
  },

  setTld: (newTld: string): void => {
    const cleanTld = newTld.trim().replace(/^\.+/, '').toLowerCase();
    if (cleanTld) {
      scraperConfig.setTld(cleanTld);
      const settings = AppStorage.getSettings();
      const updated = {
        ...settings,
        tld: cleanTld,
      };
      delete updated.customDomain;
      AppStorage.setObject(StorageKeys.APP_SETTINGS, updated);
    }
  },

  getUpdateManifestUrl: (): string | undefined => {
    return AppStorage.getString(StorageKeys.UPDATE_MANIFEST_URL);
  },

  setUpdateManifestUrl: (url: string): void => {
    AppStorage.setString(StorageKeys.UPDATE_MANIFEST_URL, url.trim());
  },

  getCustomDomain: (): string | undefined => {
    return AppStorage.getSettings().customDomain;
  },

  setCustomDomain: (domainOrUrl: string, isRemoteSync = false): void => {
    const fullUrl = normalizeCustomDomainUrl(domainOrUrl);
    if (!fullUrl) return;
    scraperConfig.setBaseUrl(fullUrl);
    const nextTld = scraperConfig.getTld() || DEFAULT_TLD;
    const settings = AppStorage.getSettings();
    const updated: AppSettings = {
      ...settings,
      customDomain: fullUrl,
      tld: nextTld,
    };
    AppStorage.setObject(StorageKeys.APP_SETTINGS, updated);
    if (!isRemoteSync) {
      AppStorage.recordSyncMutation('sharedSettings', {
        customDomain: fullUrl,
        tld: nextTld,
      });
    }
    notifySettingsListeners(updated);
  },

  removeCustomDomain: (isRemoteSync = false): void => {
    const settings = AppStorage.getSettings();
    const updated: AppSettings = { ...settings };
    delete updated.customDomain;
    updated.tld = DEFAULT_TLD;
    scraperConfig.setTld(DEFAULT_TLD);
    AppStorage.setObject(StorageKeys.APP_SETTINGS, updated);
    if (!isRemoteSync) {
      AppStorage.recordSyncMutation('sharedSettings', {
        customDomain: '',
        tld: DEFAULT_TLD,
      });
    }
    notifySettingsListeners(updated);
  },

  getThemeFamily: (): ThemeFamily => {
    return AppStorage.getSettings().themeFamily || 'default';
  },

  setThemeFamily: (family: ThemeFamily): void => {
    AppStorage.saveSettings({ themeFamily: family });
  },

  getThemeMode: (): ThemeMode => {
    return AppStorage.getSettings().themeMode || 'oled';
  },

  setThemeMode: (mode: ThemeMode): void => {
    AppStorage.saveSettings({ themeMode: mode });
  },

  getPikachuMode: (): PikachuMode => {
    return AppStorage.getSettings().pikachuMode || 'dark';
  },

  setPikachuMode: (mode: PikachuMode): void => {
    AppStorage.saveSettings({ pikachuMode: mode });
  },

  getOrchidMode: (): OrchidMode => {
    return AppStorage.getSettings().orchidMode || 'dark';
  },

  setOrchidMode: (mode: OrchidMode): void => {
    AppStorage.saveSettings({ orchidMode: mode });
  },

  getRainbowMode: (): RainbowMode => {
    return AppStorage.getSettings().rainbowMode || 'dark';
  },

  setRainbowMode: (mode: RainbowMode): void => {
    AppStorage.saveSettings({ rainbowMode: mode });
  },

  getCustomMode: (): CustomMode => {
    return AppStorage.getSettings().customMode === 'light' ? 'light' : 'dark';
  },

  setCustomMode: (mode: CustomMode): void => {
    AppStorage.saveSettings({ customMode: mode });
  },

  getThemePresetId: (): string | undefined => {
    const raw =
      AppStorage.getSettings().themePresetId || AppStorage.getString(StorageKeys.THEME_PRESET_ID);
    return raw && raw.trim().length > 0 ? raw.trim() : undefined;
  },

  setThemePresetId: (presetId: string | null): void => {
    AppStorage.saveSettings({ themePresetId: presetId ? presetId.trim() : '' });
  },

  getSearchMode: (): SearchMode => {
    return AppStorage.getSettings().searchMode ?? 'auto';
  },

  setSearchMode: (mode: SearchMode): void => {
    AppStorage.saveSettings({ searchMode: mode });
  },

  getSearchDebounceMs: (): number => {
    return AppStorage.getSettings().searchDebounceMs ?? 800;
  },

  setSearchDebounceMs: (ms: number): void => {
    AppStorage.saveSettings({ searchDebounceMs: ms });
  },

  getSearchMinChars: (): number => {
    return AppStorage.getSettings().searchMinChars ?? 3;
  },

  setSearchMinChars: (chars: number): void => {
    AppStorage.saveSettings({ searchMinChars: chars });
  },

  // ----------------------------------------------------
  // AniSkip Settings
  // ----------------------------------------------------
  getAniSkipSettings: (): AniSkipSettings => {
    const saved = AppStorage.getObject<Partial<AniSkipSettings>>(StorageKeys.ANISKIP_SETTINGS);
    return {
      ...DEFAULT_ANISKIP_SETTINGS,
      ...saved,
      buttonDuration:
        typeof saved?.buttonDuration === 'number'
          ? saved.buttonDuration
          : DEFAULT_ANISKIP_SETTINGS.buttonDuration,
    };
  },

  saveAniSkipSettings: (partial: Partial<AniSkipSettings>, isRemoteSync = false): AniSkipSettings => {
    const current = AppStorage.getAniSkipSettings();
    const updated: AniSkipSettings = {
      ...current,
      ...partial,
    };
    AppStorage.setObject(StorageKeys.ANISKIP_SETTINGS, updated);
    if (!isRemoteSync) {
      AppStorage.recordSyncMutation('sharedSettings', { aniSkipSettings: updated });
    }
    notifySettingsListeners(AppStorage.getSettings());
    return updated;
  },

  setAniSkipSettings: (partial: Partial<AniSkipSettings>): AniSkipSettings => {
    return AppStorage.saveAniSkipSettings(partial);
  },

  // ----------------------------------------------------
  // System Navigation Bar Settings
  // ----------------------------------------------------
  getNavBarMode: (): NavBarMode => {
    return AppStorage.getSettings().navBarMode ?? 'visible';
  },

  setNavBarMode: (mode: NavBarMode): void => {
    AppStorage.saveSettings({ navBarMode: mode });
  },

  // ----------------------------------------------------
  // Player Tap Delay Preference (synced via sharedSettings)
  // ----------------------------------------------------
  getPlayerTapDelayMs: (): PlayerTapDelayMs => {
    return normalizePlayerTapDelayMs(AppStorage.getSettings().playerTapDelayMs);
  },

  setPlayerTapDelayMs: (delayMs: PlayerTapDelayMs): PlayerTapDelayMs => {
    const normalized = normalizePlayerTapDelayMs(delayMs);
    AppStorage.saveSettings({ playerTapDelayMs: normalized });
    return normalized;
  },

  // ----------------------------------------------------
  // Player Brightness Preference (local per-device, never synced)
  // ----------------------------------------------------
  getPlayerBrightness: (): number => {
    const saved = storage.getNumber(StorageKeys.PLAYER_BRIGHTNESS);
    if (typeof saved !== 'number' || !Number.isFinite(saved) || saved < 0) {
      return -1;
    }
    return Math.max(0.005, Math.min(1, saved));
  },

  setPlayerBrightness: (brightness: number): number => {
    const normalized =
      typeof brightness === 'number' && Number.isFinite(brightness) && brightness >= 0
        ? Math.max(0.005, Math.min(1, brightness))
        : -1;
    storage.set(StorageKeys.PLAYER_BRIGHTNESS, normalized);
    return normalized;
  },

  // ----------------------------------------------------
  // Battery Optimization Prompt Preference (local per-device, never synced)
  // ----------------------------------------------------
  isBatteryPromptSilenced: (): boolean => {
    return storage.getBoolean(StorageKeys.BATTERY_PROMPT_SILENCED) ?? false;
  },

  setBatteryPromptSilenced: (silenced: boolean): void => {
    storage.set(StorageKeys.BATTERY_PROMPT_SILENCED, Boolean(silenced));
    notifySettingsListeners(AppStorage.getSettings());
  },

  // ----------------------------------------------------
  // Notification Settings (synced) & Runtime State (local per-device, never synced)
  // ----------------------------------------------------
  getNotificationSettingsRaw: (): Record<string, unknown> | null => {
    return AppStorage.getObject<Record<string, unknown>>(StorageKeys.NOTIFICATION_SETTINGS);
  },

  setNotificationSettingsRaw: (settings: Record<string, unknown>): void => {
    AppStorage.setObject(StorageKeys.NOTIFICATION_SETTINGS, settings);
    notifySettingsListeners(AppStorage.getSettings());
  },

  getNotificationStateRaw: (): Record<string, unknown> | null => {
    return AppStorage.getObject<Record<string, unknown>>(StorageKeys.NOTIFICATION_STATE);
  },

  setNotificationStateRaw: (state: Record<string, unknown>): void => {
    AppStorage.setObject(StorageKeys.NOTIFICATION_STATE, state);
  },

  // ----------------------------------------------------
  // Favorites
  // ----------------------------------------------------
  getFavorites: (): AnimeItem[] => {
    const data = AppStorage.getObject<unknown>(StorageKeys.FAVORITES);
    return Array.isArray(data) ? (data as AnimeItem[]) : [];
  },

  isFavorite: (animeId: string): boolean => {
    if (!animeId) return false;
    const favorites = AppStorage.getFavorites();
    return favorites.some((fav) => fav.id === animeId);
  },

  toggleFavorite: (item: AnimeItem): boolean => {
    if (!item?.id) return false;
    const favorites = AppStorage.getFavorites();
    const existingIndex = favorites.findIndex((fav) => fav.id === item.id);
    if (existingIndex >= 0) {
      favorites.splice(existingIndex, 1);
      AppStorage.setObject(StorageKeys.FAVORITES, favorites);
      AppStorage.recordSyncDeletion('favorite', item.id);
      notifySettingsListeners(AppStorage.getSettings());
      return false;
    } else {
      const withTimestamp: AnimeItem = {
        ...item,
        updatedAt: Date.now(),
      };
      favorites.unshift(withTimestamp);
      AppStorage.setObject(StorageKeys.FAVORITES, favorites);
      AppStorage.recordSyncMutation('favorites', withTimestamp);
      notifySettingsListeners(AppStorage.getSettings());
      return true;
    }
  },

  removeFavorite: (animeId: string): void => {
    if (!animeId) return;
    const favorites = AppStorage.getFavorites().filter((fav) => fav.id !== animeId);
    AppStorage.setObject(StorageKeys.FAVORITES, favorites);
    AppStorage.recordSyncDeletion('favorite', animeId);
    notifySettingsListeners(AppStorage.getSettings());
  },

  removeFavorites: (animeIds: string[]): number => {
    if (!Array.isArray(animeIds) || animeIds.length === 0) return 0;
    const idSet = new Set(animeIds.filter(Boolean));
    if (idSet.size === 0) return 0;
    const favorites = AppStorage.getFavorites();
    const remaining = favorites.filter((fav) => !idSet.has(fav.id));
    const removed = favorites.length - remaining.length;
    if (removed > 0) {
      AppStorage.setObject(StorageKeys.FAVORITES, remaining);
      const deletions = Array.from(idSet).map((id) => ({
        type: 'favorite',
        key: id,
      }));
      AppStorage.recordSyncDeletions(deletions);
      notifySettingsListeners(AppStorage.getSettings());
    }
    return removed;
  },

  // ----------------------------------------------------
  // Watch Progress & History & Continue Watching
  // ----------------------------------------------------
  cleanupExpiredHistory: (customRetentionDays?: number): number => {
    const retentionDays =
      customRetentionDays !== undefined
        ? customRetentionDays
        : AppStorage.getHistoryRetentionDays();

    // 0 means keep forever (no auto-deletion), -1 disables history logging/display only
    if (retentionDays <= 0) return 0;

    const cutoffTime = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
    let removedCount = 0;

    // Clean watch history only; Continue Watching and active playback progress remain independent
    const history = AppStorage.getObject<WatchHistoryItem[]>(StorageKeys.WATCH_HISTORY);
    if (Array.isArray(history)) {
      const validHistory = history.filter((item) => {
        const itemTime = item.updatedAt || 0;
        return itemTime >= cutoffTime;
      });
      if (validHistory.length !== history.length) {
        removedCount += history.length - validHistory.length;
        AppStorage.setObject(StorageKeys.WATCH_HISTORY, validHistory);
      }
    }

    return removedCount;
  },

  /**
   * Prunes old watch progress entries to prevent unbounded MMKV growth.
   * - Retains all items in active "Continue Watching"
   * - Deletes completed episodes older than retentionDays (default 60 days)
   * - If total progress keys still exceed maxItems, removes the oldest completed entries (LRU)
   */
  pruneOldProgress: (maxItems = 200, retentionDays = 60): number => {
    const continueWatching = AppStorage.getContinueWatching();
    const activeAnimeIds = new Set(continueWatching.map((c) => c.animeId));

    const cutoffTime = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
    const allKeys = storage.getAllKeys();
    const progressKeys = allKeys.filter((k) => k.startsWith(StorageKeys.WATCH_PROGRESS_PREFIX));

    let removedCount = 0;
    const remainingEntries: { key: string; item: WatchProgressItem }[] = [];

    for (const key of progressKeys) {
      const item = AppStorage.getObject<WatchProgressItem>(key);
      if (!item) {
        storage.remove(key);
        removedCount++;
        continue;
      }

      const isCurrentContinue = activeAnimeIds.has(item.animeId);
      // If completed and older than retention period, and not active in continue watching: remove
      if (!isCurrentContinue && item.isCompleted && (item.updatedAt || 0) < cutoffTime) {
        storage.remove(key);
        removedCount++;
        continue;
      }

      remainingEntries.push({ key, item });
    }

    // If still over maxItems, remove oldest completed entries first, then oldest non-active entries
    if (remainingEntries.length > maxItems) {
      const prunable = remainingEntries.filter((entry) => !activeAnimeIds.has(entry.item.animeId));
      prunable.sort((a, b) => {
        if (a.item.isCompleted && !b.item.isCompleted) return -1;
        if (!a.item.isCompleted && b.item.isCompleted) return 1;
        return (a.item.updatedAt || 0) - (b.item.updatedAt || 0);
      });

      const excess = remainingEntries.length - maxItems;
      const toRemove = prunable.slice(0, excess);
      for (const entry of toRemove) {
        storage.remove(entry.key);
        removedCount++;
      }
    }

    return removedCount;
  },

  getWatchHistory: (): WatchHistoryItem[] => {
    const retentionDays = AppStorage.getHistoryRetentionDays();
    if (retentionDays === -1) return [];
    const data = AppStorage.getObject<unknown>(StorageKeys.WATCH_HISTORY);
    const history = Array.isArray(data) ? (data as WatchHistoryItem[]) : [];
    if (retentionDays === 0) return history;
    const cutoffTime = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
    return history.filter((item) => (item.updatedAt || 0) >= cutoffTime);
  },

  getContinueWatching: (): ContinueWatchingItem[] => {
    const saved = AppStorage.getObject<unknown>(StorageKeys.CONTINUE_WATCHING);
    return Array.isArray(saved) ? (saved as ContinueWatchingItem[]) : [];
  },

  removeContinueWatching: (animeId: string): void => {
    if (!animeId) return;
    const current = AppStorage.getContinueWatching().filter((c) => c.animeId !== animeId);
    AppStorage.setObject(StorageKeys.CONTINUE_WATCHING, current);
    AppStorage.recordSyncDeletion('continue_watching', animeId);
    notifySettingsListeners(AppStorage.getSettings());
  },

  updateContinueWatchingEpisode: (
    animeId: string,
    newEpisode: { id: string; number: number; dataId?: string },
    totalEpisodes?: number | string
  ): boolean => {
    if (!animeId || !newEpisode?.number) return false;
    const rawContinue = AppStorage.getObject<ContinueWatchingItem[]>(StorageKeys.CONTINUE_WATCHING);
    if (!Array.isArray(rawContinue)) return false;

    const targetIdx = rawContinue.findIndex((c) => c.animeId === animeId);
    if (targetIdx === -1) return false;

    const item = rawContinue[targetIdx];
    if (newEpisode.number > item.episodeNumber) {
      const updatedItem: ContinueWatchingItem = {
        ...item,
        episodeId: newEpisode.id,
        episodeNumber: newEpisode.number,
        dataId: newEpisode.dataId || item.dataId,
        totalEpisodes: totalEpisodes ?? item.totalEpisodes,
        position: 0,
        duration: 0,
        percentage: 0,
        isCaughtUp: false,
        updatedAt: Date.now(),
        lastCheckedAt: Date.now(),
      };
      rawContinue.splice(targetIdx, 1);
      rawContinue.unshift(updatedItem);
      AppStorage.setObject(StorageKeys.CONTINUE_WATCHING, rawContinue.slice(0, 50));
      AppStorage.recordSyncMutation('continueWatching', updatedItem);
      notifySettingsListeners(AppStorage.getSettings());
      return true;
    } else if (totalEpisodes && item.totalEpisodes !== totalEpisodes) {
      item.totalEpisodes = totalEpisodes;
      item.lastCheckedAt = Date.now();
      AppStorage.setObject(StorageKeys.CONTINUE_WATCHING, rawContinue);
      AppStorage.recordSyncMutation('continueWatching', item);
      notifySettingsListeners(AppStorage.getSettings());
      return true;
    }
    return false;
  },

  markContinueWatchingChecked: (animeId: string): void => {
    if (!animeId) return;
    const rawContinue = AppStorage.getObject<ContinueWatchingItem[]>(StorageKeys.CONTINUE_WATCHING);
    if (!Array.isArray(rawContinue)) return;
    const item = rawContinue.find((c) => c.animeId === animeId);
    if (item) {
      item.lastCheckedAt = Date.now();
      AppStorage.setObject(StorageKeys.CONTINUE_WATCHING, rawContinue);
    }
  },

  getWatchProgress: (animeId: string, episodeNumber: number): WatchProgressItem | undefined => {
    if (!animeId) return undefined;

    const progressKey = `${StorageKeys.WATCH_PROGRESS_PREFIX}${animeId}.${episodeNumber}`;
    const direct = AppStorage.getObject<WatchProgressItem>(progressKey);
    if (direct) {
      return direct;
    }

    // Fallback to searching watch history (already respects history retention / OFF state)
    const history = AppStorage.getWatchHistory();
    const match = history.find(
      (h) => h.animeId === animeId && h.episodeNumber === episodeNumber,
    );
    if (match) {
      return {
        animeId: match.animeId,
        animeTitle: match.title,
        thumbnail: match.thumbnail,
        episodeId: match.episodeId,
        episodeNumber: match.episodeNumber,
        currentTime: match.position,
        duration: match.duration,
        percentage: match.progressPercent,
        isCompleted: Boolean(match.isCompleted || match.progressPercent >= 90),
        updatedAt: match.updatedAt,
        dataId: match.dataId,
        serverId: match.serverId,
      };
    }

    // Fallback to continue watching (e.g. synced from another device without direct progress key)
    const cwMatch = AppStorage.getContinueWatching().find(
      (c) => c.animeId === animeId && c.episodeNumber === episodeNumber,
    );
    if (cwMatch) {
      return {
        animeId: cwMatch.animeId,
        animeTitle: cwMatch.title,
        thumbnail: cwMatch.thumbnail,
        episodeId: cwMatch.episodeId,
        episodeNumber: cwMatch.episodeNumber,
        totalEpisodes: cwMatch.totalEpisodes,
        currentTime: cwMatch.position,
        duration: cwMatch.duration,
        percentage: cwMatch.percentage,
        isCompleted: Boolean(cwMatch.percentage >= 90 || cwMatch.isCaughtUp),
        updatedAt: cwMatch.updatedAt,
        dataId: cwMatch.dataId,
        serverId: cwMatch.serverId,
      };
    }
    return undefined;
  },

  getLatestAnimeProgress: (animeId: string): WatchProgressItem | undefined => {
    if (!animeId) return undefined;
    const continueItem = AppStorage.getContinueWatching().find((c) => c.animeId === animeId);
    if (continueItem) {
      return {
        animeId: continueItem.animeId,
        animeTitle: continueItem.title,
        thumbnail: continueItem.thumbnail,
        episodeId: continueItem.episodeId,
        episodeNumber: continueItem.episodeNumber,
        totalEpisodes: continueItem.totalEpisodes,
        currentTime: continueItem.position,
        duration: continueItem.duration,
        percentage: continueItem.percentage,
        isCompleted: Boolean(continueItem.percentage >= 90 || continueItem.isCaughtUp),
        updatedAt: continueItem.updatedAt,
        dataId: continueItem.dataId,
        serverId: continueItem.serverId,
      };
    }
    const historyItem = AppStorage.getWatchHistory().find((h) => h.animeId === animeId);
    if (historyItem) {
      return {
        animeId: historyItem.animeId,
        animeTitle: historyItem.title,
        thumbnail: historyItem.thumbnail,
        episodeId: historyItem.episodeId,
        episodeNumber: historyItem.episodeNumber,
        currentTime: historyItem.position,
        duration: historyItem.duration,
        percentage: historyItem.progressPercent,
        isCompleted: Boolean(historyItem.isCompleted || historyItem.progressPercent >= 90),
        updatedAt: historyItem.updatedAt,
        dataId: historyItem.dataId,
        serverId: historyItem.serverId,
      };
    }
    return undefined;
  },

  saveWatchProgress: (payload: SaveProgressPayload): WatchProgressItem | null => {
    if (!payload?.animeId) return null;
    const historyEnabled = AppStorage.isHistoryEnabled();

    const currentTime = Math.max(0, payload.currentTime ?? payload.position ?? 0);
    const duration = Math.max(0, payload.duration || 0);
    const percentage = duration > 0 ? Math.min(100, Math.round((currentTime / duration) * 100)) : 0;
    const existing = AppStorage.getWatchProgress(payload.animeId, payload.episodeNumber);
    const isCompleted = Boolean(
      existing?.isCompleted ||
        hasReachedEpisodeCompletionThreshold(
          currentTime,
          duration,
          AppStorage.getEndingThreshold()
        )
    );
    const animeTitle = payload.animeTitle || payload.title || existing?.animeTitle || 'Anime';
    const thumbnail = payload.thumbnail || existing?.thumbnail || '';
    const updatedAt = Date.now();
    const dataId = payload.dataId || existing?.dataId;
    const serverId = payload.serverId || existing?.serverId;

    const progressItem: WatchProgressItem = {
      animeId: payload.animeId,
      animeTitle,
      thumbnail,
      episodeId: payload.episodeId || existing?.episodeId || '',
      episodeNumber: payload.episodeNumber,
      totalEpisodes: payload.totalEpisodes || existing?.totalEpisodes,
      currentTime,
      duration,
      percentage,
      isCompleted,
      updatedAt,
      dataId,
      serverId,
    };

    // 1. Save specific episode progress (independent of Watch History toggle)
    const progressKey = `${StorageKeys.WATCH_PROGRESS_PREFIX}${payload.animeId}.${payload.episodeNumber}`;
    AppStorage.setObject(progressKey, progressItem);

    // 1b. Update compact MAL watched highwater register (local-only, immune to 60-day progress pruning)
    if (
      progressItem.isCompleted &&
      Number.isInteger(progressItem.episodeNumber) &&
      progressItem.episodeNumber > 0
    ) {
      AppStorage.recordMalWatchedHighwater(payload.animeId, progressItem.episodeNumber);
    }

    // 2. Update watch history ONLY when Watch History is enabled
    let historyItem: WatchHistoryItem | null = null;
    if (historyEnabled) {
      const rawHistory = AppStorage.getObject<WatchHistoryItem[]>(StorageKeys.WATCH_HISTORY);
      const history = Array.isArray(rawHistory) ? rawHistory : [];
      const filteredHistory = history.filter(
        (h) => !(h.animeId === payload.animeId && h.episodeNumber === payload.episodeNumber),
      );
      historyItem = {
        animeId: payload.animeId,
        title: animeTitle,
        thumbnail,
        episodeId: payload.episodeId,
        episodeNumber: payload.episodeNumber,
        position: currentTime,
        duration,
        progressPercent: percentage,
        updatedAt,
        isCompleted,
        dataId,
        serverId,
      };
      filteredHistory.unshift(historyItem);
      AppStorage.setObject(StorageKeys.WATCH_HISTORY, filteredHistory.slice(0, 100));
    }

    // 3. Update continue watching (always active & independent from Watch History)
    const rawContinue = AppStorage.getObject<ContinueWatchingItem[]>(StorageKeys.CONTINUE_WATCHING);
    const continueList = Array.isArray(rawContinue)
      ? rawContinue.filter((c) => c.animeId !== payload.animeId)
      : [];

    const totalStr = String(payload.totalEpisodes || existing?.totalEpisodes || '').trim();
    const isOngoing = totalStr.includes('?') || Boolean(payload.isOngoing);

    if (isCompleted) {
      if (payload.nextEpisode && payload.nextEpisode.number) {
        // Advance to next episode starting at 0%
        const nextContinueItem: ContinueWatchingItem = {
          animeId: payload.animeId,
          title: animeTitle,
          thumbnail,
          episodeId: payload.nextEpisode.id,
          episodeNumber: payload.nextEpisode.number,
          totalEpisodes: payload.totalEpisodes,
          position: 0,
          duration: 0,
          percentage: 0,
          updatedAt,
          dataId: payload.nextEpisode.dataId,
          serverId,
          isCaughtUp: false,
        };
        continueList.unshift(nextContinueItem);
      } else {
        // No next episode available in current list.
        // Check if the anime is ongoing (unknown total '?' or explicit isOngoing flag)
        if (isOngoing) {
          const caughtUpItem: ContinueWatchingItem = {
            animeId: payload.animeId,
            title: animeTitle,
            thumbnail,
            episodeId: payload.episodeId || existing?.episodeId || '',
            episodeNumber: payload.episodeNumber,
            totalEpisodes: payload.totalEpisodes || existing?.totalEpisodes,
            position: currentTime,
            duration,
            percentage: 100,
            updatedAt,
            dataId,
            serverId,
            isCaughtUp: true,
            lastCheckedAt: Date.now(),
          };
          continueList.unshift(caughtUpItem);
        }
        // If not ongoing (series concluded), keep it removed from continue watching
      }
    } else {
      const continueItem: ContinueWatchingItem = {
        animeId: payload.animeId,
        title: animeTitle,
        thumbnail,
        episodeId: payload.episodeId,
        episodeNumber: payload.episodeNumber,
        totalEpisodes: payload.totalEpisodes,
        position: currentTime,
        duration,
        percentage,
        updatedAt,
        dataId,
        serverId,
        isCaughtUp: false,
      };
      continueList.unshift(continueItem);
    }
    AppStorage.setObject(StorageKeys.CONTINUE_WATCHING, continueList.slice(0, 50));

    AppStorage.recordSyncMutation('watchProgress', progressItem);
    if (historyItem) {
      AppStorage.recordSyncMutation('watchHistory', historyItem);
    }

    const isConcluded = Boolean(isCompleted && !payload.nextEpisode && !isOngoing);
    if (isConcluded) {
      AppStorage.recordSyncDeletion('continue_watching', payload.animeId);
    } else {
      const currentCw = continueList.find((c) => c.animeId === payload.animeId);
      if (currentCw) {
        AppStorage.recordSyncMutation('continueWatching', currentCw);
      }
    }

    notifySettingsListeners(AppStorage.getSettings());

    return progressItem;
  },

  clearWatchHistory: (): void => {
    const rawHistory = AppStorage.getObject<WatchHistoryItem[]>(StorageKeys.WATCH_HISTORY) || [];
    const continueList = AppStorage.getContinueWatching();
    const activeContinueAnimeIds = new Set(continueList.map((c) => c.animeId));

    const deletions: Array<{ type: string; key: string }> = [];
    for (const item of rawHistory) {
      deletions.push({ type: 'watch_history', key: `${item.animeId}:${item.episodeNumber}` });
      if (!activeContinueAnimeIds.has(item.animeId)) {
        deletions.push({ type: 'watch_progress', key: `${item.animeId}:${item.episodeNumber}` });
      }
    }

    // Remove episode-level progress keys only for series not currently in Continue Watching
    const allKeys = storage.getAllKeys();
    for (const key of allKeys) {
      if (!key.startsWith(StorageKeys.WATCH_PROGRESS_PREFIX)) continue;
      const progItem = AppStorage.getObject<WatchProgressItem>(key);
      if (!progItem?.animeId) {
        storage.remove(key);
        continue;
      }
      if (!activeContinueAnimeIds.has(progItem.animeId)) {
        deletions.push({
          type: 'watch_progress',
          key: `${progItem.animeId}:${progItem.episodeNumber}`,
        });
        storage.remove(key);
      }
    }

    if (deletions.length > 0) {
      AppStorage.recordSyncDeletions(deletions);
    }
    AppStorage.remove(StorageKeys.WATCH_HISTORY);
    notifySettingsListeners(AppStorage.getSettings());
  },

  removeWatchHistoryItem: (animeId: string, episodeId?: string, episodeNumber?: number): boolean => {
    if (!animeId) return false;
    return removeWatchHistoryTargets([{ animeId, episodeId, episodeNumber }]).modified;
  },

  removeWatchHistoryItems: (targets: WatchHistoryDeleteTarget[]): number => {
    if (!Array.isArray(targets) || targets.length === 0) return 0;
    return removeWatchHistoryTargets(targets).removedCount;
  },


  // ----------------------------------------------------
  // Search History
  // ----------------------------------------------------
  isSearchHistoryEnabled: (): boolean => {
    return AppStorage.getSearchHistoryRetentionDays() !== -1;
  },

  getSearchHistoryRetentionDays: (): HistoryRetentionDays => {
    return AppStorage.getSettings().searchHistoryRetentionDays ?? 90;
  },

  setSearchHistoryRetentionDays: (days: HistoryRetentionDays): void => {
    AppStorage.saveSettings({ searchHistoryRetentionDays: days });
    AppStorage.cleanupExpiredSearchHistory(days);
  },

  getSearchHistory: (): SearchHistoryItem[] => {
    const retentionDays = AppStorage.getSearchHistoryRetentionDays();
    if (retentionDays === -1) return [];
    const data = AppStorage.getObject<unknown>(StorageKeys.SEARCH_HISTORY);
    const history = Array.isArray(data) ? (data as SearchHistoryItem[]) : [];
    if (history.length === 0) return [];

    const cutoffTime = retentionDays > 0 ? Date.now() - retentionDays * 24 * 60 * 60 * 1000 : 0;
    const validHistory =
      retentionDays > 0 ? history.filter((item) => (item.timestamp || 0) >= cutoffTime) : history;

    // Deduplicate and filter out incomplete prefix fragments so only the most complete queries are returned
    const result: SearchHistoryItem[] = [];
    for (let i = 0; i < validHistory.length; i++) {
      const item = validHistory[i];
      const itemLower = item.query.trim().toLowerCase();
      const hasMoreComplete = validHistory.some((other, j) => {
        if (i === j) return false;
        const otherLower = other.query.trim().toLowerCase();
        return otherLower.startsWith(itemLower) && otherLower.length > itemLower.length;
      });
      if (!hasMoreComplete) {
        result.push(item);
      }
    }
    return result;
  },

  addSearchHistory: (query: string): void => {
    if (!AppStorage.isSearchHistoryEnabled()) return;
    const clean = query.trim();
    if (!clean || clean.length < 2) return;

    const cleanLower = clean.toLowerCase();
    const current = AppStorage.getSearchHistory();

    // Filter out exact matches and any incomplete prefixes of the new query
    // (e.g. if new query is "ONE PIECE", remove "ONE", "ONE P", etc.)
    const prefixDeletions: Array<{ type: string; key: string }> = [];
    const filtered = current.filter((item) => {
      const itemLower = item.query.trim().toLowerCase();
      if (itemLower === cleanLower) return false;
      if (cleanLower.startsWith(itemLower) && cleanLower.length > itemLower.length) {
        prefixDeletions.push({ type: 'search_history', key: item.query.trim() });
        return false;
      }
      return true;
    });

    if (prefixDeletions.length > 0) {
      AppStorage.recordSyncDeletions(prefixDeletions);
    }

    const newItem: SearchHistoryItem = {
      query: clean,
      timestamp: Date.now(),
    };
    filtered.unshift(newItem);

    const maxItems = 50;
    AppStorage.setObject(StorageKeys.SEARCH_HISTORY, filtered.slice(0, maxItems));
    AppStorage.recordSyncMutation('searchHistory', newItem);
    notifySettingsListeners(AppStorage.getSettings());
  },

  removeSearchHistoryItem: (query: string): void => {
    if (!query) return;
    const clean = query.trim().toLowerCase();
    const current = AppStorage.getSearchHistory();
    const filtered = current.filter(
      (item) => item.query.trim().toLowerCase() !== clean,
    );
    AppStorage.setObject(StorageKeys.SEARCH_HISTORY, filtered);
    AppStorage.recordSyncDeletion('search_history', query.trim());
    notifySettingsListeners(AppStorage.getSettings());
  },

  clearSearchHistory: (): void => {
    const current = AppStorage.getSearchHistory();
    const deletions = current.map((item) => ({
      type: 'search_history',
      key: item.query.trim(),
    }));
    if (deletions.length > 0) {
      AppStorage.recordSyncDeletions(deletions);
    }
    AppStorage.remove(StorageKeys.SEARCH_HISTORY);
    notifySettingsListeners(AppStorage.getSettings());
  },

  cleanupExpiredSearchHistory: (customRetentionDays?: number): number => {
    const retentionDays =
      customRetentionDays !== undefined
        ? customRetentionDays
        : AppStorage.getSearchHistoryRetentionDays();

    if (retentionDays === -1) {
      AppStorage.clearSearchHistory();
      return 0;
    }

    const current = AppStorage.getSearchHistory();
    const stored = AppStorage.getObject<SearchHistoryItem[]>(StorageKeys.SEARCH_HISTORY);
    const initialCount = Array.isArray(stored) ? stored.length : 0;

    AppStorage.setObject(StorageKeys.SEARCH_HISTORY, current);
    return Math.max(0, initialCount - current.length);
  },

  // ----------------------------------------------------
  // Home & Schedule Data Cache
  // ----------------------------------------------------
  getHomeData: (): AnimeHomePage | null => {
    return AppStorage.getObject<AnimeHomePage>(StorageKeys.HOME_DATA);
  },

  saveHomeData: (data: AnimeHomePage): void => {
    if (!data) return;
    AppStorage.setObject(StorageKeys.HOME_DATA, data);
  },

  getScheduleData: (): SchedulePageData | null => {
    return AppStorage.getObject<SchedulePageData>(StorageKeys.SCHEDULE_DATA);
  },

  saveScheduleData: (data: SchedulePageData): void => {
    if (!data) return;
    AppStorage.setObject(StorageKeys.SCHEDULE_DATA, data);
  },

  // ----------------------------------------------------
  // Sync Bridge & Deletion Tombstones
  // ----------------------------------------------------
  recordSyncDeletions: (
    items: Array<{ type: string; key: string; deletedAt?: number }>
  ): void => {
    if (!Array.isArray(items) || items.length === 0) return;
    try {
      const now = Date.now();
      const existing =
        AppStorage.getObject<Array<{ type: string; key: string; deletedAt: number }>>(
          StorageKeys.SYNC_PENDING_DELETIONS
        ) || [];

      const map = new Map<string, { type: string; key: string; deletedAt: number }>();
      for (const d of existing) {
        map.set(`${d.type}:${d.key}`, d);
      }
      for (const item of items) {
        if (!item?.type || !item?.key) continue;
        const mapKey = `${item.type}:${item.key}`;
        const delTime =
          typeof item.deletedAt === 'number' && Number.isFinite(item.deletedAt)
            ? item.deletedAt
            : now;
        const prev = map.get(mapKey);
        map.set(mapKey, {
          type: item.type,
          key: item.key,
          deletedAt: prev ? Math.max(prev.deletedAt || 0, delTime) : delTime,
        });
      }
      const updated = Array.from(map.values()).slice(-200);
      AppStorage.setObject(StorageKeys.SYNC_PENDING_DELETIONS, updated);
      AppStorage.recordKnownTombstones(items);

      // Reconcile pending mutations: remove any pending mutations for deleted items
      const pendingMutations =
        AppStorage.getObject<Record<string, any>>(StorageKeys.SYNC_PENDING_MUTATIONS);
      if (pendingMutations && typeof pendingMutations === 'object') {
        let mutModified = false;
        for (const item of items) {
          if (item.type === 'favorite' && Array.isArray(pendingMutations.favorites)) {
            const before = pendingMutations.favorites.length;
            pendingMutations.favorites = pendingMutations.favorites.filter((f: any) => f.id !== item.key);
            if (pendingMutations.favorites.length !== before) mutModified = true;
          } else if (item.type === 'continue_watching' && Array.isArray(pendingMutations.continueWatching)) {
            const before = pendingMutations.continueWatching.length;
            pendingMutations.continueWatching = pendingMutations.continueWatching.filter((c: any) => c.animeId !== item.key);
            if (pendingMutations.continueWatching.length !== before) mutModified = true;
          } else if (item.type === 'watch_history' || item.type === 'watch_progress') {
            const { animeId, episodeNumber: epNum } = parseWatchItemCompoundKey(item.key);
            const targetProp = item.type === 'watch_history' ? 'watchHistory' : 'watchProgress';
            if (Array.isArray(pendingMutations[targetProp])) {
              const before = pendingMutations[targetProp].length;
              pendingMutations[targetProp] = pendingMutations[targetProp].filter(
                (p: any) => !(p.animeId === animeId && (epNum === undefined || p.episodeNumber === epNum))
              );
              if (pendingMutations[targetProp].length !== before) mutModified = true;
            }
          } else if (item.type === 'search_history' && Array.isArray(pendingMutations.searchHistory)) {
            const before = pendingMutations.searchHistory.length;
            const targetQuery = item.key.trim().toLowerCase();
            pendingMutations.searchHistory = pendingMutations.searchHistory.filter(
              (s: any) => (s.query || '').trim().toLowerCase() !== targetQuery
            );
            if (pendingMutations.searchHistory.length !== before) mutModified = true;
          } else if (item.type === 'mal_auth' && pendingMutations.malAuth !== undefined) {
            const delTime = item.deletedAt || now;
            if (delTime >= (pendingMutations.malAuth?.updatedAt || 0)) {
              delete pendingMutations.malAuth;
              mutModified = true;
            }
          }
        }
        if (mutModified) {
          AppStorage.setObject(StorageKeys.SYNC_PENDING_MUTATIONS, pendingMutations);
        }
      }

      for (const item of items) {
        if (item?.type) notifyMutationListeners(item.type, item.key);
      }
    } catch (err) {
      console.warn('[AppStorage] recordSyncDeletions failed:', err);
    }
  },

  recordSyncDeletion: (type: string, key: string, deletedAt = Date.now()): void => {
    if (!type || !key) return;
    AppStorage.recordSyncDeletions([{ type, key, deletedAt }]);
  },

  getPendingSyncDeletions: (): Array<{ type: string; key: string; deletedAt?: number }> => {
    const data = AppStorage.getObject<Array<{ type: string; key: string; deletedAt?: number }>>(
      StorageKeys.SYNC_PENDING_DELETIONS
    );
    return Array.isArray(data) ? data : [];
  },

  clearPendingSyncDeletions: (): void => {
    AppStorage.remove(StorageKeys.SYNC_PENDING_DELETIONS);
  },

  removePendingSyncDeletions: (
    processedDeletions: Array<{ type: string; key: string; deletedAt?: number }>
  ): void => {
    if (!Array.isArray(processedDeletions) || processedDeletions.length === 0) return;
    try {
      const current = AppStorage.getPendingSyncDeletions();
      if (current.length === 0) return;

      const isMalAuthVariantKey = (k: string): boolean => {
        const lower = (k || '').trim().toLowerCase();
        return lower === 'default' || lower === 'malauth';
      };

      const remaining = current.filter((d) => {
        const matched = processedDeletions.find((p) => {
          if (p.type !== d.type) return false;
          if (d.type === 'mal_auth' && isMalAuthVariantKey(d.key) && isMalAuthVariantKey(p.key)) {
            return true;
          }
          return p.key === d.key;
        });
        if (!matched) return true;
        if (typeof matched.deletedAt === 'number' && typeof d.deletedAt === 'number') {
          return d.deletedAt > matched.deletedAt;
        }
        return false;
      });

      if (remaining.length === 0) {
        AppStorage.remove(StorageKeys.SYNC_PENDING_DELETIONS);
      } else {
        AppStorage.setObject(StorageKeys.SYNC_PENDING_DELETIONS, remaining);
      }
    } catch {
      // Safe fallback
    }
  },

  // ----------------------------------------------------
  // Known Tombstones Cache (Anti-Resurrection)
  // ----------------------------------------------------
  getKnownTombstones: (): Array<{ type: string; key: string; deletedAt: number }> => {
    const data = AppStorage.getObject<Array<{ type: string; key: string; deletedAt: number }>>(
      StorageKeys.SYNC_KNOWN_TOMBSTONES
    );
    return Array.isArray(data) ? data : [];
  },

  recordKnownTombstones: (
    tombstones: Array<{ type: string; key: string; deletedAt?: number }>
  ): void => {
    if (!Array.isArray(tombstones) || tombstones.length === 0) return;
    try {
      const current = AppStorage.getKnownTombstones();
      const tombMap = new Map<string, number>();
      for (const t of current) {
        if (t?.type && t?.key) {
          const normKey = `${t.type}:${t.key.trim().toLowerCase()}`;
          const time = typeof t.deletedAt === 'number' && Number.isFinite(t.deletedAt) ? t.deletedAt : 0;
          const prev = tombMap.get(normKey);
          tombMap.set(normKey, prev === undefined ? time : Math.max(prev, time));
        }
      }
      for (const t of tombstones) {
        if (!t?.type || !t?.key) continue;
        const time =
          typeof t.deletedAt === 'number' && Number.isFinite(t.deletedAt) && t.deletedAt > 0
            ? t.deletedAt
            : Date.now();
        const k = `${t.type}:${t.key.trim().toLowerCase()}`;
        const existing = tombMap.get(k);
        tombMap.set(k, existing === undefined ? time : Math.max(existing, time));
      }
      const updated = Array.from(tombMap.entries())
        .map(([compoundKey, deletedAt]) => {
          const colonIdx = compoundKey.indexOf(':');
          return {
            type: compoundKey.slice(0, colonIdx),
            key: compoundKey.slice(colonIdx + 1),
            deletedAt,
          };
        })
        .sort((a, b) => b.deletedAt - a.deletedAt)
        .slice(0, 500);

      AppStorage.setObject(StorageKeys.SYNC_KNOWN_TOMBSTONES, updated);
    } catch {
      // Safe fallback
    }
  },

  removeKnownTombstone: (type: string, key: string): void => {
    if (!type || !key) return;
    try {
      const current = AppStorage.getKnownTombstones();
      if (current.length === 0) return;
      const target = `${type}:${key.trim().toLowerCase()}`;
      const filtered = current.filter((t) => `${t.type}:${t.key.trim().toLowerCase()}` !== target);
      if (filtered.length === 0) {
        AppStorage.remove(StorageKeys.SYNC_KNOWN_TOMBSTONES);
      } else if (filtered.length !== current.length) {
        AppStorage.setObject(StorageKeys.SYNC_KNOWN_TOMBSTONES, filtered);
      }
    } catch {
      // Safe fallback
    }
  },

  clearKnownTombstones: (): void => {
    AppStorage.remove(StorageKeys.SYNC_KNOWN_TOMBSTONES);
  },

  prunePendingMutationsAgainstTombstones: (
    tombstones: Array<{ type: string; key: string; deletedAt?: number }>
  ): void => {
    if (!Array.isArray(tombstones) || tombstones.length === 0) return;
    try {
      const current = AppStorage.getPendingSyncMutations();
      if (Object.keys(current).length === 0) return;
      const tombMap = new Map<string, number>();
      for (const t of tombstones) {
        if (!t?.type || !t?.key) continue;
        const normKey = `${t.type}:${t.key.trim().toLowerCase()}`;
        const delTime =
          typeof t.deletedAt === 'number' && Number.isFinite(t.deletedAt) && t.deletedAt > 0
            ? t.deletedAt
            : Date.now();
        const prev = tombMap.get(normKey);
        tombMap.set(normKey, prev === undefined ? delTime : Math.max(prev, delTime));
      }

      let changed = false;
      if (Array.isArray(current.favorites)) {
        const filtered = current.favorites.filter((f: any) => {
          const t = tombMap.get(`favorite:${String(f.id ?? '').trim().toLowerCase()}`);
          return t === undefined || (f.updatedAt || 0) > t;
        });
        if (filtered.length !== current.favorites.length) {
          changed = true;
          if (filtered.length > 0) current.favorites = filtered;
          else delete current.favorites;
        }
      }

      if (Array.isArray(current.continueWatching)) {
        const filtered = current.continueWatching.filter((c: any) => {
          const t = tombMap.get(`continue_watching:${String(c.animeId ?? '').trim().toLowerCase()}`);
          return t === undefined || (c.updatedAt || 0) > t;
        });
        if (filtered.length !== current.continueWatching.length) {
          changed = true;
          if (filtered.length > 0) current.continueWatching = filtered;
          else delete current.continueWatching;
        }
      }

      if (Array.isArray(current.watchHistory)) {
        const filtered = current.watchHistory.filter((h: any) => {
          const t = tombMap.get(`watch_history:${String(h.animeId ?? '').trim().toLowerCase()}:${h.episodeNumber}`);
          return t === undefined || (h.updatedAt || 0) > t;
        });
        if (filtered.length !== current.watchHistory.length) {
          changed = true;
          if (filtered.length > 0) current.watchHistory = filtered;
          else delete current.watchHistory;
        }
      }

      if (Array.isArray(current.watchProgress)) {
        const filtered = current.watchProgress.filter((p: any) => {
          const t = tombMap.get(`watch_progress:${String(p.animeId ?? '').trim().toLowerCase()}:${p.episodeNumber}`);
          return t === undefined || (p.updatedAt || 0) > t;
        });
        if (filtered.length !== current.watchProgress.length) {
          changed = true;
          if (filtered.length > 0) current.watchProgress = filtered;
          else delete current.watchProgress;
        }
      }

      if (Array.isArray(current.searchHistory)) {
        const filtered = current.searchHistory.filter((s: any) => {
          const q = (s.query || '').trim().toLowerCase();
          const t = tombMap.get(`search_history:${q}`);
          return t === undefined || (s.timestamp || 0) > t;
        });
        if (filtered.length !== current.searchHistory.length) {
          changed = true;
          if (filtered.length > 0) current.searchHistory = filtered;
          else delete current.searchHistory;
        }
      }

      if (current.malAuth && typeof current.malAuth === 'object') {
        const malTombs = [
          tombMap.get('mal_auth:default'),
          tombMap.get('mal_auth:malauth'),
        ].filter((val): val is number => typeof val === 'number');
        const t = malTombs.length > 0 ? Math.max(...malTombs) : undefined;
        if (t !== undefined && (current.malAuth.updatedAt || 0) <= t) {
          delete current.malAuth;
          changed = true;
        }
      }

      if (changed) {
        if (Object.keys(current).length === 0) {
          AppStorage.remove(StorageKeys.SYNC_PENDING_MUTATIONS);
        } else {
          AppStorage.setObject(StorageKeys.SYNC_PENDING_MUTATIONS, current);
        }
      }
    } catch {
      // Safe fallback
    }
  },

  // ----------------------------------------------------
  // Profile-Scoped Sync Timestamps
  // ----------------------------------------------------
  getProfileLastSyncTimestamp: (profileId: string): number => {
    if (!profileId) return AppStorage.getNumber(StorageKeys.SYNC_LAST_TIMESTAMP) || 0;
    const profileSpecific = AppStorage.getNumber(`sync.last_timestamp.${profileId}`);
    if (typeof profileSpecific === 'number' && profileSpecific >= 0) {
      return profileSpecific;
    }
    return 0;
  },

  setProfileLastSyncTimestamp: (profileId: string, timestamp: number): void => {
    if (profileId) {
      AppStorage.setNumber(`sync.last_timestamp.${profileId}`, timestamp);
    }
    AppStorage.setNumber(StorageKeys.SYNC_LAST_TIMESTAMP, timestamp);
  },

  clearProfileLastSyncTimestamp: (profileId?: string): void => {
    if (profileId) {
      AppStorage.remove(`sync.last_timestamp.${profileId}`);
    } else {
      AppStorage.remove(StorageKeys.SYNC_LAST_TIMESTAMP);
    }
    AppStorage.setNumber(StorageKeys.SYNC_LAST_TIMESTAMP, 0);
  },

  recordSyncMutation: (
    type:
      | 'favorites'
      | 'continueWatching'
      | 'watchHistory'
      | 'watchProgress'
      | 'searchHistory'
      | 'sharedSettings'
      | 'malAuth',
    item: any
  ): void => {
    if (!type || !item) return;
    try {
      let tombType: string | null = null;
      let tombKey: string | null = null;
      if (type === 'favorites') {
        tombType = 'favorite';
        tombKey = String(item.id);
      } else if (type === 'continueWatching') {
        tombType = 'continue_watching';
        tombKey = String(item.animeId);
      } else if (type === 'watchHistory') {
        tombType = 'watch_history';
        tombKey = `${item.animeId}:${item.episodeNumber}`;
      } else if (type === 'watchProgress') {
        tombType = 'watch_progress';
        tombKey = `${item.animeId}:${item.episodeNumber}`;
      } else if (type === 'searchHistory') {
        tombType = 'search_history';
        tombKey = (item.query || '').trim();
      } else if (type === 'malAuth') {
        tombType = 'mal_auth';
        tombKey = 'default';
      }

      if (tombType && tombKey) {
        const hasExplicitTime =
          typeof item.updatedAt === 'number' || typeof item.timestamp === 'number';
        const itemTime =
          typeof item.updatedAt === 'number'
            ? item.updatedAt
            : typeof item.timestamp === 'number'
            ? item.timestamp
            : Date.now();
        const isMatchingTombKey = (typeCandidate: string, keyCandidate: string): boolean => {
          if (typeCandidate !== tombType) return false;
          const lowerCandidate = (keyCandidate || '').trim().toLowerCase();
          if (tombType === 'mal_auth') {
            return lowerCandidate === 'default' || lowerCandidate === 'malauth';
          }
          return lowerCandidate === tombKey!.trim().toLowerCase();
        };

        const knownTombs = AppStorage.getKnownTombstones();
        const matchingTombs = knownTombs.filter((t) => isMatchingTombKey(t.type, t.key));
        const maxTombDeletedAt =
          matchingTombs.length > 0
            ? Math.max(...matchingTombs.map((t) => t.deletedAt || 0))
            : undefined;

        // Tombstone dominance: if item has an explicit past timestamp <= existing tombstone, ignore it
        if (maxTombDeletedAt !== undefined && hasExplicitTime && itemTime <= maxTombDeletedAt) {
          return;
        }

        // Legitimate re-addition: mutation has no past timestamp or is newer than tombstone
        if (matchingTombs.length > 0) {
          if (tombType === 'mal_auth') {
            AppStorage.removeKnownTombstone('mal_auth', 'default');
            AppStorage.removeKnownTombstone('mal_auth', 'malAuth');
          } else {
            AppStorage.removeKnownTombstone(tombType, tombKey);
          }
        }

        const existingDeletions =
          AppStorage.getObject<Array<{ type: string; key: string; deletedAt: number }>>(
            StorageKeys.SYNC_PENDING_DELETIONS
          );
        if (Array.isArray(existingDeletions) && existingDeletions.length > 0) {
          const filteredTombstones = existingDeletions.filter(
            (d) => !isMatchingTombKey(d.type, d.key)
          );
          if (filteredTombstones.length !== existingDeletions.length) {
            AppStorage.setObject(StorageKeys.SYNC_PENDING_DELETIONS, filteredTombstones);
          }
        }
      }

      const pending =
        AppStorage.getObject<Record<string, any>>(StorageKeys.SYNC_PENDING_MUTATIONS) || {};
      if (type === 'sharedSettings') {
        pending.sharedSettings = { ...(pending.sharedSettings || {}), ...item };
      } else if (type === 'malAuth') {
        pending.malAuth = item;
      } else {
        const list = Array.isArray(pending[type]) ? [...pending[type]] : [];
        if (type === 'favorites') {
          const idx = list.findIndex((x) => x.id === item.id);
          if (idx >= 0) list[idx] = item;
          else list.push(item);
        } else if (type === 'continueWatching') {
          const idx = list.findIndex((x) => x.animeId === item.animeId);
          if (idx >= 0) list[idx] = item;
          else list.push(item);
        } else if (type === 'watchHistory' || type === 'watchProgress') {
          const idx = list.findIndex(
            (x) => x.animeId === item.animeId && x.episodeNumber === item.episodeNumber
          );
          if (idx >= 0) list[idx] = item;
          else list.push(item);
        } else if (type === 'searchHistory') {
          const normQuery = (item.query || '').trim().toLowerCase();
          const idx = list.findIndex(
            (x) => (x.query || '').trim().toLowerCase() === normQuery
          );
          if (idx >= 0) list[idx] = item;
          else list.push(item);
        }
        pending[type] = list.slice(-100);
      }
      AppStorage.setObject(StorageKeys.SYNC_PENDING_MUTATIONS, pending);
      notifyMutationListeners(type);
    } catch {
      // Safe fallback
    }
  },

  notifyStorageChanged: (): void => {
    notifySettingsListeners(AppStorage.getSettings());
  },

  getPendingSyncMutations: (): Record<string, any> => {
    const data = AppStorage.getObject<Record<string, any>>(StorageKeys.SYNC_PENDING_MUTATIONS);
    return data && typeof data === 'object' ? data : {};
  },

  clearPendingSyncMutations: (): void => {
    AppStorage.remove(StorageKeys.SYNC_PENDING_MUTATIONS);
  },

  removePendingSyncMutations: (processed: Record<string, any>): void => {
    if (!processed || typeof processed !== 'object') return;
    try {
      const current = AppStorage.getPendingSyncMutations();
      if (Object.keys(current).length === 0) return;

      if (Array.isArray(processed.favorites) && Array.isArray(current.favorites)) {
        const procMap = new Map(processed.favorites.map((f: any) => [f.id, f.updatedAt || 0]));
        current.favorites = current.favorites.filter((f: any) => {
          const procTime = procMap.get(f.id);
          return procTime === undefined || (f.updatedAt || 0) > procTime;
        });
        if (current.favorites.length === 0) delete current.favorites;
      }

      if (Array.isArray(processed.continueWatching) && Array.isArray(current.continueWatching)) {
        const procMap = new Map(
          processed.continueWatching.map((c: any) => [c.animeId, c.updatedAt || 0])
        );
        current.continueWatching = current.continueWatching.filter((c: any) => {
          const procTime = procMap.get(c.animeId);
          return procTime === undefined || (c.updatedAt || 0) > procTime;
        });
        if (current.continueWatching.length === 0) delete current.continueWatching;
      }

      if (Array.isArray(processed.watchHistory) && Array.isArray(current.watchHistory)) {
        const procMap = new Map(
          processed.watchHistory.map((h: any) => [
            `${h.animeId}:${h.episodeNumber}`,
            h.updatedAt || 0,
          ])
        );
        current.watchHistory = current.watchHistory.filter((h: any) => {
          const procTime = procMap.get(`${h.animeId}:${h.episodeNumber}`);
          return procTime === undefined || (h.updatedAt || 0) > procTime;
        });
        if (current.watchHistory.length === 0) delete current.watchHistory;
      }

      if (Array.isArray(processed.watchProgress) && Array.isArray(current.watchProgress)) {
        const procMap = new Map(
          processed.watchProgress.map((p: any) => [
            `${p.animeId}:${p.episodeNumber}`,
            p.updatedAt || 0,
          ])
        );
        current.watchProgress = current.watchProgress.filter((p: any) => {
          const procTime = procMap.get(`${p.animeId}:${p.episodeNumber}`);
          return procTime === undefined || (p.updatedAt || 0) > procTime;
        });
        if (current.watchProgress.length === 0) delete current.watchProgress;
      }

      if (Array.isArray(processed.searchHistory) && Array.isArray(current.searchHistory)) {
        const procMap = new Map<string, number>();
        for (const s of processed.searchHistory) {
          const key = (typeof s?.query === 'string' ? s.query : '').trim().toLowerCase();
          if (!key) continue;
          const ts =
            typeof s?.timestamp === 'number' && Number.isFinite(s.timestamp) ? s.timestamp : 0;
          const prev = procMap.get(key);
          procMap.set(key, prev === undefined ? ts : Math.max(prev, ts));
        }
        current.searchHistory = current.searchHistory.filter((s: any) => {
          const key = (typeof s?.query === 'string' ? s.query : '').trim().toLowerCase();
          if (!key) return false;
          const procTime = procMap.get(key);
          if (procTime === undefined) return true;
          const curTime =
            typeof s?.timestamp === 'number' && Number.isFinite(s.timestamp) ? s.timestamp : 0;
          return curTime > procTime;
        });
        if (current.searchHistory.length === 0) delete current.searchHistory;
      }

      if (processed.sharedSettings && current.sharedSettings) {
        for (const k of Object.keys(processed.sharedSettings)) {
          if (
            Object.prototype.hasOwnProperty.call(current.sharedSettings, k) &&
            areJsonValuesEqual(current.sharedSettings[k], processed.sharedSettings[k])
          ) {
            delete current.sharedSettings[k];
          }
        }
        if (Object.keys(current.sharedSettings).length === 0) {
          delete current.sharedSettings;
        }
      }

      if (processed.malAuth && current.malAuth) {
        if ((current.malAuth.updatedAt || 0) <= (processed.malAuth.updatedAt || 0)) {
          delete current.malAuth;
        }
      }

      if (Object.keys(current).length === 0) {
        AppStorage.remove(StorageKeys.SYNC_PENDING_MUTATIONS);
      } else {
        AppStorage.setObject(StorageKeys.SYNC_PENDING_MUTATIONS, current);
      }
    } catch (err) {
      console.warn('[AppStorage] removePendingSyncMutations failed:', err);
    }
  },

  getAllWatchProgress: (): WatchProgressItem[] => {
    const allKeys = storage.getAllKeys();
    const items: WatchProgressItem[] = [];
    for (const key of allKeys) {
      if (key.startsWith(StorageKeys.WATCH_PROGRESS_PREFIX)) {
        const item = AppStorage.getObject<WatchProgressItem>(key);
        if (item && item.animeId) {
          items.push(item);
        }
      }
    }
    return items;
  },

  // ----------------------------------------------------
  // MAL Profile Scoping & Watched Highwater
  // ----------------------------------------------------
  getActiveMalScopeId: (): string => {
    const token = AppStorage.getString(StorageKeys.SYNC_DEVICE_TOKEN)?.trim();
    const serverUrl = (
      AppStorage.getString(StorageKeys.SYNC_SERVER_URL) ||
      AppStorage.getString('sync.server_url_backup')
    )?.trim();
    const profileId = AppStorage.getString(StorageKeys.SYNC_PROFILE_ID)?.trim();
    if (token && serverUrl && profileId) {
      return profileId;
    }
    return 'local';
  },

  getMalScopedStorageKey: (baseKey: string, scopeId?: string): string => {
    const resolvedScope = (scopeId ?? AppStorage.getActiveMalScopeId()).trim() || 'local';
    if (resolvedScope === 'local') {
      return baseKey;
    }
    return `${baseKey}.p.${resolvedScope}`;
  },

  getSyncServerSupportsMalAuth: (serverUrl?: string): boolean => {
    const normalized = (
      serverUrl ||
      AppStorage.getString(StorageKeys.SYNC_SERVER_URL) ||
      AppStorage.getString('sync.server_url_backup') ||
      ''
    )
      .trim()
      .replace(/\/+$/, '');
    if (!normalized) return false;
    const raw = AppStorage.getObject<Record<string, boolean>>(
      StorageKeys.SYNC_SERVER_SUPPORTS_MAL_AUTH
    );
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      return Boolean(raw[normalized]);
    }
    return false;
  },

  setSyncServerSupportsMalAuth: (supported: boolean, serverUrl?: string): void => {
    const normalized = (
      serverUrl ||
      AppStorage.getString(StorageKeys.SYNC_SERVER_URL) ||
      AppStorage.getString('sync.server_url_backup') ||
      ''
    )
      .trim()
      .replace(/\/+$/, '');
    if (!normalized) return;
    const raw = AppStorage.getObject<Record<string, boolean>>(
      StorageKeys.SYNC_SERVER_SUPPORTS_MAL_AUTH
    );
    const next = raw && typeof raw === 'object' && !Array.isArray(raw) ? { ...raw } : {};
    if (next[normalized] === supported) return;
    next[normalized] = supported;
    AppStorage.setObject(StorageKeys.SYNC_SERVER_SUPPORTS_MAL_AUTH, next);
  },

  isSyncPaused: (): boolean => {
    return Boolean(AppStorage.getBoolean(StorageKeys.SYNC_IS_PAUSED));
  },

  setSyncPaused: (paused: boolean): void => {
    AppStorage.setBoolean(StorageKeys.SYNC_IS_PAUSED, Boolean(paused));
  },

  getMalWatchedHighwater: (scopeId?: string): Record<string, number> => {
    const key = AppStorage.getMalScopedStorageKey(StorageKeys.MAL_WATCHED_HIGHWATER, scopeId);
    const raw = AppStorage.getObject<Record<string, unknown>>(key);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return {};
    }
    const clean: Record<string, number> = {};
    for (const [animeId, val] of Object.entries(raw)) {
      if (animeId && typeof val === 'number' && Number.isInteger(val) && val > 0) {
        clean[animeId] = val;
      }
    }
    return clean;
  },

  getMalWatchedHighwaterForAnime: (animeId: string, scopeId?: string): number => {
    if (!animeId) return 0;
    const map = AppStorage.getMalWatchedHighwater(scopeId);
    return map[animeId] || 0;
  },

  recordMalWatchedHighwater: (animeId: string, episodeNumber: number, scopeId?: string): void => {
    if (!animeId || !Number.isInteger(episodeNumber) || episodeNumber <= 0) return;
    const current = AppStorage.getMalWatchedHighwater(scopeId);
    const prev = current[animeId] || 0;
    if (episodeNumber > prev) {
      current[animeId] = episodeNumber;
      const key = AppStorage.getMalScopedStorageKey(StorageKeys.MAL_WATCHED_HIGHWATER, scopeId);
      AppStorage.setObject(key, current);
    }
  },

  clearMalWatchedHighwater: (scopeId?: string): void => {
    const key = AppStorage.getMalScopedStorageKey(StorageKeys.MAL_WATCHED_HIGHWATER, scopeId);
    AppStorage.remove(key);
  },

  removeMalWatchedProgressAbove: (
    animeId: string,
    maxKeepEpisode = 0,
    scopeId?: string
  ): boolean => {
    if (!animeId) return false;
    const keepEp =
      typeof maxKeepEpisode === 'number' && Number.isFinite(maxKeepEpisode) && maxKeepEpisode > 0
        ? Math.floor(maxKeepEpisode)
        : 0;
    let modified = false;
    const deletionsToRecord: Array<{ type: string; key: string }> = [];

    // 1. Update or remove Continue Watching if it reflects watched progress above keepEp
    const rawContinue = AppStorage.getContinueWatching();
    const cwItem = rawContinue.find((c) => c.animeId === animeId);
    if (cwItem) {
      const shouldRemoveCw =
        keepEp <= 0 ||
        (cwItem.isCaughtUp === true && cwItem.episodeNumber > keepEp) ||
        cwItem.episodeNumber > keepEp + 1;
      if (shouldRemoveCw) {
        const filteredCw = rawContinue.filter((c) => c.animeId !== animeId);
        AppStorage.setObject(StorageKeys.CONTINUE_WATCHING, filteredCw);
        deletionsToRecord.push({ type: 'continue_watching', key: animeId });
        modified = true;
      }
    }

    // 2. Remove watch_progress keys for episodes above keepEp
    const prefix = `${StorageKeys.WATCH_PROGRESS_PREFIX}${animeId}.`;
    for (const key of storage.getAllKeys()) {
      if (!key.startsWith(prefix)) continue;
      const progItem = AppStorage.getObject<WatchProgressItem>(key);
      const epNum =
        typeof progItem?.episodeNumber === 'number'
          ? progItem.episodeNumber
          : Number(key.slice(prefix.length));
      if (!Number.isFinite(epNum) || epNum <= keepEp) continue;
      const isCompletedProg = Boolean(
        progItem?.isCompleted || (typeof progItem?.percentage === 'number' && progItem.percentage >= 90)
      );
      if (keepEp === 0 || isCompletedProg) {
        storage.remove(key);
        deletionsToRecord.push({ type: 'watch_progress', key: `${animeId}:${epNum}` });
        modified = true;
      }
    }

    // 3. Remove watch_history items for episodes above keepEp
    const rawHistory = AppStorage.getObject<WatchHistoryItem[]>(StorageKeys.WATCH_HISTORY);
    if (Array.isArray(rawHistory)) {
      const filteredHistory = rawHistory.filter((item) => {
        if (item.animeId !== animeId) return true;
        if (item.episodeNumber <= keepEp) return true;
        const isCompletedHist = Boolean(
          item.isCompleted || (typeof item.progressPercent === 'number' && item.progressPercent >= 90)
        );
        if (keepEp === 0 || isCompletedHist) {
          deletionsToRecord.push({ type: 'watch_history', key: `${animeId}:${item.episodeNumber}` });
          modified = true;
          return false;
        }
        return true;
      });
      if (filteredHistory.length !== rawHistory.length) {
        AppStorage.setObject(StorageKeys.WATCH_HISTORY, filteredHistory);
      }
    }

    // 4. Lower or clear MAL watched highwater for this anime
    const hwKey = AppStorage.getMalScopedStorageKey(StorageKeys.MAL_WATCHED_HIGHWATER, scopeId);
    const highwater = AppStorage.getObject<Record<string, unknown>>(hwKey);
    if (highwater && typeof highwater === 'object' && !Array.isArray(highwater)) {
      const currentVal = typeof highwater[animeId] === 'number' ? (highwater[animeId] as number) : 0;
      if (keepEp <= 0 && animeId in highwater) {
        const nextHw = { ...highwater };
        delete nextHw[animeId];
        if (Object.keys(nextHw).length === 0) {
          AppStorage.remove(hwKey);
        } else {
          AppStorage.setObject(hwKey, nextHw);
        }
        modified = true;
      } else if (keepEp > 0 && currentVal > keepEp) {
        AppStorage.setObject(hwKey, { ...highwater, [animeId]: keepEp });
        modified = true;
      }
    }

    if (deletionsToRecord.length > 0) {
      AppStorage.recordSyncDeletions(deletionsToRecord);
    }

    if (modified) {
      notifySettingsListeners(AppStorage.getSettings());
    }

    return modified;
  },

  clearCache: (): void => {
    const allKeys = storage.getAllKeys();
    for (const key of allKeys) {
      if (
        key.startsWith('cache.') ||
        key.startsWith('scraper.') ||
        key.startsWith('kitsu.')
      ) {
        storage.remove(key);
      }
    }
  },
};

// Sincronizza scraperConfig all'avvio dell'applicazione con i valori persistiti
try {
  const initialSettings = AppStorage.getSettings();
  if (initialSettings.customDomain) {
    scraperConfig.setBaseUrl(initialSettings.customDomain);
  } else if (initialSettings.tld) {
    scraperConfig.setTld(initialSettings.tld);
  }
} catch {
  // Ignora in ambienti headless o di test dove lo storage non è ancora configurato
}
