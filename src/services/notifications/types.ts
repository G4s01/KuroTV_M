import type { NotificationSettings } from '@kurotv/common/sync';

export {
  DEFAULT_NOTIFICATION_SETTINGS,
  EPISODE_CHECK_INTERVAL_VALUES,
  UPDATE_CHECK_INTERVAL_VALUES,
  formatIntervalLabel,
  formatIntervalShort,
  normalizeEpisodeCheckInterval,
  normalizeNotificationSettings,
  normalizeUpdateCheckInterval,
} from '@kurotv/common/sync';

export type {
  EpisodeCheckIntervalMinutes,
  NotificationSettings,
  UpdateCheckIntervalMinutes,
} from '@kurotv/common/sync';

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
