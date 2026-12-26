import type { AniSkipSettings, AniSkipMode } from '@/types/aniskip';
import { DEFAULT_ANISKIP_SETTINGS } from '@/types/aniskip';

export type { AniSkipSettings, AniSkipMode };

export type NavBarMode = 'auto-hide' | 'visible';

export const StorageKeys = {
  THEME_MODE: 'settings.themeMode',
  APP_SETTINGS: 'settings.appSettings',
  CUSTOM_THEME_COLORS: 'settings.customColors',
  CUSTOM_COLORS_OLED: 'settings.customColors.oled',
  CUSTOM_COLORS_LIGHT: 'settings.customColors.light',
  CUSTOM_COLORS_CUSTOM: 'settings.customColors.custom',
  CUSTOM_COLORS_CUSTOM_DARK: 'settings.customColors.custom.dark',
  CUSTOM_COLORS_CUSTOM_LIGHT: 'settings.customColors.custom.light',
  FAVORITES: 'user.favorites',
  WATCH_HISTORY: 'user.history',
  WATCH_PROGRESS_PREFIX: 'user.progress.',
  CONTINUE_WATCHING: 'user.continueWatching',
  ANILIST_TOKEN: 'auth.anilistToken',
  AUTOPLAY_NEXT: 'player.autoplayNext',
  DEFAULT_SERVER: 'player.defaultServer',
  PLAYER_BRIGHTNESS: 'player.brightness',
  BATTERY_PROMPT_SILENCED: 'settings.batteryPromptSilenced',
  NOTIFICATION_SETTINGS: 'settings.notificationSettings',
  NOTIFICATION_STATE: 'notifications.state',
  UPDATE_MANIFEST_URL: 'settings.updateManifestUrl',
  THEME_FAMILY: 'settings.themeFamily',
  THEME_PRESET_ID: 'settings.themePresetId',
  CUSTOM_THEMES: 'settings.customThemes',
  PIKACHU_MODE: 'settings.pikachuMode',
  ORCHID_MODE: 'settings.orchidMode',
  RAINBOW_MODE: 'settings.rainbowMode',
  CUSTOM_MODE: 'settings.customMode',
  CUSTOM_DOMAIN: 'settings.customDomain',
  HOME_DATA: 'cache.homeData',
  SCHEDULE_DATA: 'cache.scheduleData',
  ANISKIP_SETTINGS: 'settings.aniSkipSettings',
  SEARCH_HISTORY: 'user.searchHistory',
  SYNC_SERVER_URL: 'sync.server_url',
  SYNC_DEVICE_TOKEN: 'sync.device_token',
  SYNC_DEVICE_ID: 'sync.device_id',
  SYNC_PROFILE_ID: 'sync.profile_id',
  SYNC_PROFILE_NAME: 'sync.profile_name',
  SYNC_LAST_TIMESTAMP: 'sync.last_timestamp',
  SYNC_LAST_TIME: 'sync.last_sync_time',
  SYNC_PENDING_MUTATIONS: 'sync.pending_mutations',
  SYNC_PENDING_DELETIONS: 'sync.pending_deletions',
  SYNC_IS_ENABLED: 'sync.is_enabled',
  SYNC_IS_PAUSED: 'sync.is_paused',
  SYNC_KNOWN_TOMBSTONES: 'sync.known_tombstones',
  SYNC_SERVER_SUPPORTS_MAL_AUTH: 'sync.server_supports_mal_auth',
  MAL_CLIENT_ID: 'mal.clientId',
  MAL_AUTH_SESSION: 'mal.authSession',
  MAL_OAUTH_PENDING: 'mal.oauthPending',
  MAL_SETTINGS: 'mal.settings',
  MAL_ID_MAP: 'mal.idMap',
  MAL_WATCHED_HIGHWATER: 'mal.watchedHighwater',
  MAL_PENDING_UPDATES: 'mal.pendingUpdates',
  MAL_LIST_CACHE: 'mal.listCache',
  MAL_LAST_SYNC_TIME: 'mal.lastSyncTime',
  MAL_IGNORED_ANIME_IDS: 'mal.ignoredAnimeIds',
} as const;

export type ThemeMode = 'oled' | 'light' | 'custom';
export type ThemeFamily = 'default' | 'pikachu' | 'orchid' | 'rainbow' | 'custom';
export type PikachuMode = 'dark' | 'light';
export type OrchidMode = 'dark' | 'light';
export type RainbowMode = 'dark' | 'light';
export type CustomMode = 'dark' | 'light';
export type EndingThreshold = 90 | 60 | 30 | 0;
export type PreferredQuality = 'auto' | '1080p' | '720p' | '480p' | '360p';
export type HistoryRetentionDays = -1 | 0 | 30 | 60 | 90 | 180;
export type SearchMode = 'auto' | 'manual';
export type PlayerTapDelayMs = 0 | 100 | 150 | 200 | 250;

export const PLAYER_TAP_DELAY_VALUES: readonly PlayerTapDelayMs[] = [0, 100, 150, 200, 250];
export const DEFAULT_PLAYER_TAP_DELAY_MS: PlayerTapDelayMs = 200;

export function normalizePlayerTapDelayMs(value: unknown): PlayerTapDelayMs {
  const numeric =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && /^(0|100|150|200|250)$/.test(value.trim())
        ? Number(value.trim())
        : NaN;

  if (Number.isFinite(numeric)) {
    for (const candidate of PLAYER_TAP_DELAY_VALUES) {
      if (candidate === numeric) return candidate === 0 ? 0 : candidate;
    }
  }
  return DEFAULT_PLAYER_TAP_DELAY_MS;
}

export function normalizeEndingThresholdSeconds(raw: unknown): number {
  return typeof raw === 'number' && Number.isFinite(raw) && raw >= 0 ? raw : 90;
}

export function hasReachedEpisodeCompletionThreshold(
  currentTime: number,
  duration: number,
  endingThresholdRaw: unknown
): boolean {
  if (duration <= 0) return false;
  const pct = Math.min(100, Math.round((currentTime / duration) * 100));
  if (pct >= 90 || currentTime / duration >= 0.9) return true;
  const threshold = normalizeEndingThresholdSeconds(endingThresholdRaw);
  return threshold > 0 && duration - currentTime <= threshold && currentTime > 30;
}

export function parseWatchItemCompoundKey(key: string): {
  animeId: string;
  episodeNumber?: number;
} {
  const lastColonIdx = key.lastIndexOf(':');
  if (lastColonIdx > 0) {
    const suffix = key.slice(lastColonIdx + 1).trim();
    if (/^\d+(?:\.\d+)?$/.test(suffix)) {
      const parsed = Number(suffix);
      if (Number.isFinite(parsed)) {
        return {
          animeId: key.slice(0, lastColonIdx),
          episodeNumber: parsed,
        };
      }
    }
  }
  return { animeId: key };
}

export interface AppSettings {
  themeMode: ThemeMode;
  themeFamily?: ThemeFamily;
  themePresetId?: string;
  pikachuMode?: PikachuMode;
  orchidMode?: OrchidMode;
  rainbowMode?: RainbowMode;
  customMode?: CustomMode;
  customColors?: Record<string, string>;
  endingThresholdSeconds: EndingThreshold;
  preferredQuality: PreferredQuality;
  tld: string;
  customDomain?: string;
  autoplayNext: boolean;
  defaultServer: string;
  historyRetentionDays: HistoryRetentionDays;
  searchHistoryRetentionDays?: HistoryRetentionDays;
  searchMode: SearchMode;
  searchDebounceMs: number;
  searchMinChars: number;
  aniSkipSettings?: AniSkipSettings;
  navBarMode?: NavBarMode;
  playerTapDelayMs?: PlayerTapDelayMs;
}

export const DEFAULT_SETTINGS: AppSettings = {
  themeMode: 'oled',
  themeFamily: 'default',
  pikachuMode: 'dark',
  orchidMode: 'dark',
  rainbowMode: 'dark',
  customMode: 'dark',
  endingThresholdSeconds: 90,
  preferredQuality: 'auto',
  tld: 'so',
  autoplayNext: true,
  defaultServer: '9',
  historyRetentionDays: 90,
  searchHistoryRetentionDays: 90,
  searchMode: 'auto',
  searchDebounceMs: 800,
  searchMinChars: 3,
  aniSkipSettings: DEFAULT_ANISKIP_SETTINGS,
  navBarMode: 'visible',
  playerTapDelayMs: DEFAULT_PLAYER_TAP_DELAY_MS,
};

export interface SearchHistoryItem {
  query: string;
  timestamp: number;
}

export interface WatchProgressItem {
  animeId: string;
  animeTitle: string;
  thumbnail: string;
  episodeId: string;
  episodeNumber: number;
  totalEpisodes?: number | string;
  currentTime: number;
  duration: number;
  percentage: number;
  isCompleted: boolean;
  updatedAt: number;
  dataId?: string;
  serverId?: string;
}

export interface WatchHistoryItem {
  animeId: string;
  title: string;
  thumbnail: string;
  episodeId: string;
  episodeNumber: number;
  position: number;
  duration: number;
  progressPercent: number;
  updatedAt: number;
  isCompleted?: boolean;
  dataId?: string;
  serverId?: string;
}

export interface ContinueWatchingItem {
  animeId: string;
  title: string;
  thumbnail: string;
  episodeId: string;
  episodeNumber: number;
  totalEpisodes?: number | string;
  position: number;
  duration: number;
  percentage: number;
  updatedAt: number;
  dataId?: string;
  serverId?: string;
  isCaughtUp?: boolean;
  lastCheckedAt?: number;
}

export interface SaveProgressPayload {
  animeId: string;
  animeTitle?: string;
  title?: string;
  thumbnail?: string;
  episodeId: string;
  episodeNumber: number;
  totalEpisodes?: number | string;
  currentTime?: number;
  position?: number;
  duration: number;
  dataId?: string;
  serverId?: string;
  nextEpisode?: {
    id: string;
    number: number;
    dataId?: string;
  };
  isOngoing?: boolean;
}

export interface WatchHistoryDeleteTarget {
  animeId: string;
  episodeId?: string;
  episodeNumber?: number;
}

export function matchesHistoryTarget(
  item: { animeId: string; episodeId?: string; episodeNumber?: number },
  target: WatchHistoryDeleteTarget
): boolean {
  if (!target.animeId || item.animeId !== target.animeId) return false;
  if (target.episodeId && item.episodeId === target.episodeId) return true;
  if (target.episodeNumber !== undefined && item.episodeNumber === target.episodeNumber) return true;
  if (!target.episodeId && target.episodeNumber === undefined) return true;
  return false;
}
