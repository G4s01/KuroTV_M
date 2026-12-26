export type EpisodeCheckIntervalMinutes = 15 | 30 | 60 | 180 | 360 | 720 | 1440;
export type UpdateCheckIntervalMinutes = 60 | 360 | 720 | 1440 | 4320 | 10080;

export const EPISODE_CHECK_INTERVAL_VALUES: readonly EpisodeCheckIntervalMinutes[] = [
  15, 30, 60, 180, 360, 720, 1440,
];

export const UPDATE_CHECK_INTERVAL_VALUES: readonly UpdateCheckIntervalMinutes[] = [
  60, 360, 720, 1440, 4320, 10080,
];

export interface NotificationSettings {
  /** Master switch for all notifications and background checks */
  enabled: boolean;
  /** Notify when a new episode is released for anime being watched */
  episodesEnabled: boolean;
  /** Also check ongoing anime in favorites (not only Continue Watching) */
  includeFavorites: boolean;
  /** Background/periodic check interval for new episodes (minutes) */
  episodeCheckIntervalMinutes: EpisodeCheckIntervalMinutes;
  /** Notify when a new app update (OTA APK) is available */
  updatesEnabled: boolean;
  /** Background/periodic check interval for app updates (minutes) */
  updateCheckIntervalMinutes: UpdateCheckIntervalMinutes;
}

export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  enabled: true,
  episodesEnabled: true,
  includeFavorites: false,
  episodeCheckIntervalMinutes: 60,
  updatesEnabled: true,
  updateCheckIntervalMinutes: 720,
};

export interface EpisodeCheckSummary {
  checkedCount: number;
  foundCount: number;
  notifiedCount: number;
  error?: string;
  at: number;
}

export interface UpdateCheckSummary {
  isUpdateAvailable: boolean;
  version?: string;
  versionCode?: number;
  notified: boolean;
  error?: string;
  at: number;
}

export interface NotificationRuntimeState {
  lastEpisodeCheckAt: number;
  lastUpdateCheckAt: number;
  /** Map animeId -> highest episode number already notified */
  notifiedEpisodes: Record<string, number>;
  /** Highest app versionCode already notified */
  lastNotifiedUpdateVersionCode: number;
  lastEpisodeCheckResult?: EpisodeCheckSummary;
  lastUpdateCheckResult?: UpdateCheckSummary;
}

export const DEFAULT_NOTIFICATION_STATE: NotificationRuntimeState = {
  lastEpisodeCheckAt: 0,
  lastUpdateCheckAt: 0,
  notifiedEpisodes: {},
  lastNotifiedUpdateVersionCode: 0,
};

export type NotificationPermissionState = 'granted' | 'denied' | 'undetermined' | 'unavailable';

export interface NotificationPermissionInfo {
  status: NotificationPermissionState;
  canAskAgain: boolean;
  granted: boolean;
}

export const NOTIFICATION_CHANNELS = {
  EPISODES: 'episodes',
  UPDATES: 'updates',
} as const;

export const NOTIFICATION_BACKGROUND_TASK_NAME = 'kurotv-periodic-notifications-check';

export type NotificationPayloadData =
  | {
      type: 'episode';
      animeId: string;
      episodeNumber: number;
      episodeId?: string;
      title?: string;
    }
  | {
      type: 'update';
      version: string;
      versionCode: number;
    }
  | {
      type: 'test';
    };

export function normalizeEpisodeCheckInterval(value: unknown): EpisodeCheckIntervalMinutes {
  if (typeof value === 'number' && Number.isFinite(value)) {
    for (const candidate of EPISODE_CHECK_INTERVAL_VALUES) {
      if (candidate === value) return candidate;
    }
  }
  return DEFAULT_NOTIFICATION_SETTINGS.episodeCheckIntervalMinutes;
}

export function normalizeUpdateCheckInterval(value: unknown): UpdateCheckIntervalMinutes {
  if (typeof value === 'number' && Number.isFinite(value)) {
    for (const candidate of UPDATE_CHECK_INTERVAL_VALUES) {
      if (candidate === value) return candidate;
    }
  }
  return DEFAULT_NOTIFICATION_SETTINGS.updateCheckIntervalMinutes;
}

export function normalizeNotificationSettings(raw: unknown): NotificationSettings {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_NOTIFICATION_SETTINGS };
  }
  const obj = raw as Record<string, unknown>;
  return {
    enabled: typeof obj.enabled === 'boolean' ? obj.enabled : DEFAULT_NOTIFICATION_SETTINGS.enabled,
    episodesEnabled:
      typeof obj.episodesEnabled === 'boolean'
        ? obj.episodesEnabled
        : DEFAULT_NOTIFICATION_SETTINGS.episodesEnabled,
    includeFavorites:
      typeof obj.includeFavorites === 'boolean'
        ? obj.includeFavorites
        : DEFAULT_NOTIFICATION_SETTINGS.includeFavorites,
    episodeCheckIntervalMinutes: normalizeEpisodeCheckInterval(obj.episodeCheckIntervalMinutes),
    updatesEnabled:
      typeof obj.updatesEnabled === 'boolean'
        ? obj.updatesEnabled
        : DEFAULT_NOTIFICATION_SETTINGS.updatesEnabled,
    updateCheckIntervalMinutes: normalizeUpdateCheckInterval(obj.updateCheckIntervalMinutes),
  };
}

export function formatIntervalShort(minutes: number): string {
  if (minutes < 60) return `${minutes}M`;
  if (minutes < 1440) {
    const hours = Math.round(minutes / 60);
    return `${hours}H`;
  }
  const days = Math.round(minutes / 1440);
  return `${days}GG`;
}

export function formatIntervalLabel(minutes: number): string {
  if (minutes < 60) return `${minutes} MINUTI`;
  if (minutes === 60) return '1 ORA';
  if (minutes < 1440) return `${Math.round(minutes / 60)} ORE`;
  if (minutes === 1440) return '24 ORE';
  return `${Math.round(minutes / 1440)} GIORNI`;
}

/**
 * Computes the minimum background task scheduling interval (in minutes)
 * required to satisfy the enabled notification checks (never below Android's 15m floor).
 */
export function computeBackgroundMinimumIntervalMinutes(
  settings: NotificationSettings
): number | null {
  if (!settings.enabled) return null;
  const activeIntervals: number[] = [];
  if (settings.episodesEnabled) {
    activeIntervals.push(settings.episodeCheckIntervalMinutes);
  }
  if (settings.updatesEnabled) {
    activeIntervals.push(settings.updateCheckIntervalMinutes);
  }
  if (activeIntervals.length === 0) return null;
  return Math.max(15, Math.min(...activeIntervals));
}
