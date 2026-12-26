import { AppStorage } from '../storage/app-storage';
import { AnimeWorldScraper } from '../scraper';
import { UpdaterService, UpdateStore } from '../updater';
import { NotificationsService, type EpisodeNotificationInput } from './notifications-service';
import {
  DEFAULT_NOTIFICATION_STATE,
  normalizeNotificationSettings,
  type EpisodeCheckSummary,
  type NotificationRuntimeState,
  type NotificationSettings,
  type UpdateCheckSummary,
} from './types';

const CONCURRENCY_LIMIT = 4;

interface ExtendedRuntimeState extends NotificationRuntimeState {
  /**
   * Baseline highest known episode for ongoing favorites so enabling "includeFavorites"
   * never fires false alerts for old episodes already released before the first check.
   */
  knownFavoriteMaxEpisodes?: Record<string, number>;
}

const stateListeners = new Set<() => void>();

function notifyStateListeners(): void {
  for (const listener of stateListeners) {
    try {
      listener();
    } catch {
      // Safe listener catch
    }
  }
}

export function subscribeNotificationState(listener: () => void): () => void {
  stateListeners.add(listener);
  return () => {
    stateListeners.delete(listener);
  };
}

export function readNotificationSettings(): NotificationSettings {
  return normalizeNotificationSettings(
    AppStorage.getNotificationSettingsRaw() as Partial<NotificationSettings> | null
  );
}

export function writeNotificationSettings(
  partial: Partial<NotificationSettings>,
  isRemoteSync = false
): NotificationSettings {
  const current = readNotificationSettings();
  const next = normalizeNotificationSettings({ ...current, ...partial });
  AppStorage.setNotificationSettingsRaw(next as unknown as Record<string, unknown>);
  if (!isRemoteSync) {
    AppStorage.recordSyncMutation('sharedSettings', { notificationSettings: next });
  }
  return next;
}

export function readNotificationState(): NotificationRuntimeState {
  const raw = AppStorage.getNotificationStateRaw() as Partial<ExtendedRuntimeState> | null;
  if (!raw || typeof raw !== 'object') {
    return {
      ...DEFAULT_NOTIFICATION_STATE,
      notifiedEpisodes: {},
    };
  }
  return {
    lastEpisodeCheckAt:
      typeof raw.lastEpisodeCheckAt === 'number' && Number.isFinite(raw.lastEpisodeCheckAt)
        ? raw.lastEpisodeCheckAt
        : 0,
    lastUpdateCheckAt:
      typeof raw.lastUpdateCheckAt === 'number' && Number.isFinite(raw.lastUpdateCheckAt)
        ? raw.lastUpdateCheckAt
        : 0,
    notifiedEpisodes:
      raw.notifiedEpisodes && typeof raw.notifiedEpisodes === 'object'
        ? { ...raw.notifiedEpisodes }
        : {},
    lastNotifiedUpdateVersionCode:
      typeof raw.lastNotifiedUpdateVersionCode === 'number' &&
      Number.isFinite(raw.lastNotifiedUpdateVersionCode)
        ? raw.lastNotifiedUpdateVersionCode
        : 0,
    lastEpisodeCheckResult: raw.lastEpisodeCheckResult,
    lastUpdateCheckResult: raw.lastUpdateCheckResult,
  };
}

function readExtendedState(): ExtendedRuntimeState {
  const base = readNotificationState();
  const raw = AppStorage.getNotificationStateRaw() as Partial<ExtendedRuntimeState> | null;
  return {
    ...base,
    knownFavoriteMaxEpisodes:
      raw?.knownFavoriteMaxEpisodes && typeof raw.knownFavoriteMaxEpisodes === 'object'
        ? { ...raw.knownFavoriteMaxEpisodes }
        : {},
  };
}

function writeExtendedState(state: ExtendedRuntimeState): void {
  AppStorage.setNotificationStateRaw(state as unknown as Record<string, unknown>);
  notifyStateListeners();
}

export function clearNotificationRuntimeHistory(): void {
  writeExtendedState({
    ...DEFAULT_NOTIFICATION_STATE,
    notifiedEpisodes: {},
    knownFavoriteMaxEpisodes: {},
  });
}

export function isCheckDue(lastCheckAt: number, intervalMinutes: number, now = Date.now()): boolean {
  if (!Number.isFinite(lastCheckAt) || lastCheckAt <= 0) return true;
  const intervalMs = Math.max(15, intervalMinutes) * 60 * 1000;
  // Allow a tiny 10s grace margin so WorkManager wakeups slightly before the exact minute still run
  return now - lastCheckAt >= intervalMs - 10_000;
}

function isSeriesOngoing(detail: {
  status?: string;
  state?: string;
  totalEpisodes?: number | string;
}): boolean {
  const statusStr = (detail.status || detail.state || '').toLowerCase();
  const totalStr = String(detail.totalEpisodes || '').trim();
  return totalStr.includes('?') || statusStr.includes('in corso') || statusStr.includes('ongoing');
}

async function runWithConcurrency<T>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<void>
): Promise<void> {
  for (let i = 0; i < items.length; i += limit) {
    const chunk = items.slice(i, i + limit);
    await Promise.allSettled(chunk.map((item) => worker(item)));
  }
}

export interface RunEpisodeCheckOptions {
  force?: boolean;
  notify?: boolean;
  now?: number;
}

export interface RunEpisodeCheckResult {
  skipped: boolean;
  summary: EpisodeCheckSummary;
  newEpisodes: EpisodeNotificationInput[];
}

let inFlightEpisodeCheck: Promise<RunEpisodeCheckResult> | null = null;

export function runEpisodeNotificationCheck(
  options: RunEpisodeCheckOptions = {}
): Promise<RunEpisodeCheckResult> {
  if (inFlightEpisodeCheck) {
    return inFlightEpisodeCheck;
  }
  const runPromise = executeEpisodeNotificationCheck(options).finally(() => {
    if (inFlightEpisodeCheck === runPromise) {
      inFlightEpisodeCheck = null;
    }
  });
  inFlightEpisodeCheck = runPromise;
  return runPromise;
}

async function executeEpisodeNotificationCheck(
  options: RunEpisodeCheckOptions = {}
): Promise<RunEpisodeCheckResult> {
  const now = options.now ?? Date.now();
  const force = Boolean(options.force);
  const shouldNotify = options.notify !== false;

  const settings = readNotificationSettings();
  const state = readExtendedState();

  if (!force && (!settings.enabled || !settings.episodesEnabled)) {
    return {
      skipped: true,
      summary: state.lastEpisodeCheckResult || {
        checkedCount: 0,
        foundCount: 0,
        notifiedCount: 0,
        at: state.lastEpisodeCheckAt,
      },
      newEpisodes: [],
    };
  }

  if (!force && !isCheckDue(state.lastEpisodeCheckAt, settings.episodeCheckIntervalMinutes, now)) {
    return {
      skipped: true,
      summary: state.lastEpisodeCheckResult || {
        checkedCount: 0,
        foundCount: 0,
        notifiedCount: 0,
        at: state.lastEpisodeCheckAt,
      },
      newEpisodes: [],
    };
  }

  const continueList = AppStorage.getContinueWatching();
  const caughtUpItems = continueList.filter((item) => item.isCaughtUp);
  const caughtUpIds = new Set(caughtUpItems.map((item) => item.animeId));

  const favoriteCandidates = settings.includeFavorites
    ? AppStorage.getFavorites().filter((fav) => !caughtUpIds.has(fav.id))
    : [];

  const notifiedEpisodes: Record<string, number> = { ...state.notifiedEpisodes };
  const knownFavoriteMax: Record<string, number> = { ...(state.knownFavoriteMaxEpisodes || {}) };
  const newEpisodes: EpisodeNotificationInput[] = [];

  let checkedCount = 0;
  let errorCount = 0;
  let lastError: string | undefined;

  // 1. Check caught-up Continue Watching series
  await runWithConcurrency(caughtUpItems, CONCURRENCY_LIMIT, async (item) => {
    checkedCount += 1;
    try {
      const detail = await AnimeWorldScraper.getAnimeDetail(item.animeId);
      if (!detail) {
        AppStorage.markContinueWatchingChecked(item.animeId);
        return;
      }

      const episodes = detail.episodes || [];
      const newerEpisodes = episodes.filter((e) => e.number > item.episodeNumber);

      if (newerEpisodes.length > 0) {
        // Sort ascending to advance Continue Watching to the immediate next episode
        const sorted = [...newerEpisodes].sort((a, b) => a.number - b.number);
        const nextEp = sorted[0];
        const latestEp = sorted[sorted.length - 1];

        AppStorage.updateContinueWatchingEpisode(
          item.animeId,
          { id: nextEp.id, number: nextEp.number, dataId: nextEp.dataId },
          detail.totalEpisodes
        );

        const prevNotified = notifiedEpisodes[item.animeId] ?? 0;
        if (latestEp.number > prevNotified) {
          notifiedEpisodes[item.animeId] = latestEp.number;
          newEpisodes.push({
            animeId: item.animeId,
            title: item.title || detail.title,
            episodeNumber: latestEp.number,
            episodeId: latestEp.id,
          });
        }
        return;
      }

      const ongoing = isSeriesOngoing(detail);
      const totalStr = String(detail.totalEpisodes || '').trim();
      if (!ongoing && totalStr && !totalStr.includes('?')) {
        const totalNum = parseInt(totalStr, 10);
        if (!isNaN(totalNum) && item.episodeNumber >= totalNum) {
          AppStorage.removeContinueWatching(item.animeId);
          return;
        }
      }

      if (detail.totalEpisodes && detail.totalEpisodes !== item.totalEpisodes) {
        AppStorage.updateContinueWatchingEpisode(
          item.animeId,
          { id: item.episodeId, number: item.episodeNumber, dataId: item.dataId },
          detail.totalEpisodes
        );
      } else {
        AppStorage.markContinueWatchingChecked(item.animeId);
      }
    } catch (err: any) {
      errorCount += 1;
      lastError = err?.message || 'Errore di rete';
    }
  });

  // 2. Optionally check Favorites for newly released episodes (baseline-seeded to avoid false alerts)
  await runWithConcurrency(favoriteCandidates, CONCURRENCY_LIMIT, async (fav) => {
    checkedCount += 1;
    try {
      const detail = await AnimeWorldScraper.getAnimeDetail(fav.id);
      if (!detail || !detail.episodes || detail.episodes.length === 0) return;

      const maxEp = detail.episodes.reduce((acc, e) => (e.number > acc ? e.number : acc), 0);
      if (maxEp <= 0) return;

      const prevBaseline = knownFavoriteMax[fav.id];
      knownFavoriteMax[fav.id] = Math.max(prevBaseline ?? 0, maxEp);

      if (prevBaseline === undefined) {
        // First time observing this favorite: seed baseline silently without spamming
        return;
      }

      if (maxEp > prevBaseline && isSeriesOngoing(detail)) {
        const prevNotified = notifiedEpisodes[fav.id] ?? 0;
        if (maxEp > prevNotified) {
          const epObj = detail.episodes.find((e) => e.number === maxEp);
          notifiedEpisodes[fav.id] = maxEp;
          newEpisodes.push({
            animeId: fav.id,
            title: fav.title || detail.title,
            episodeNumber: maxEp,
            episodeId: epObj?.id,
          });
        }
      }
    } catch (err: any) {
      errorCount += 1;
      lastError = err?.message || 'Errore di rete';
    }
  });

  let notifiedCount = 0;
  if (shouldNotify && settings.enabled && settings.episodesEnabled && newEpisodes.length > 0) {
    notifiedCount = await NotificationsService.sendNewEpisodesBatch(newEpisodes);
  }

  const summary: EpisodeCheckSummary = {
    checkedCount,
    foundCount: newEpisodes.length,
    notifiedCount,
    error: checkedCount > 0 && errorCount === checkedCount ? lastError : undefined,
    at: now,
  };

  writeExtendedState({
    ...state,
    lastEpisodeCheckAt: now,
    notifiedEpisodes,
    knownFavoriteMaxEpisodes: knownFavoriteMax,
    lastEpisodeCheckResult: summary,
  });

  return {
    skipped: false,
    summary,
    newEpisodes,
  };
}

export interface RunUpdateCheckOptions {
  force?: boolean;
  notify?: boolean;
  now?: number;
}

export interface RunUpdateCheckResult {
  skipped: boolean;
  summary: UpdateCheckSummary;
}

export async function runUpdateNotificationCheck(
  options: RunUpdateCheckOptions = {}
): Promise<RunUpdateCheckResult> {
  const now = options.now ?? Date.now();
  const force = Boolean(options.force);
  const shouldNotify = options.notify !== false;

  const settings = readNotificationSettings();
  const state = readExtendedState();

  if (!force && (!settings.enabled || !settings.updatesEnabled)) {
    return {
      skipped: true,
      summary: state.lastUpdateCheckResult || {
        isUpdateAvailable: false,
        notified: false,
        at: state.lastUpdateCheckAt,
      },
    };
  }

  if (!force && !isCheckDue(state.lastUpdateCheckAt, settings.updateCheckIntervalMinutes, now)) {
    return {
      skipped: true,
      summary: state.lastUpdateCheckResult || {
        isUpdateAvailable: false,
        notified: false,
        at: state.lastUpdateCheckAt,
      },
    };
  }

  let notified = false;
  let lastNotifiedUpdateVersionCode = state.lastNotifiedUpdateVersionCode;
  let summary: UpdateCheckSummary;

  try {
    const result = await UpdaterService.checkForUpdates();
    if (result.error) {
      summary = {
        isUpdateAvailable: false,
        notified: false,
        error: result.error,
        at: now,
      };
    } else if (result.isUpdateAvailable && result.manifest) {
      UpdateStore.setPendingUpdate(result);
      const versionCode = result.manifest.versionCode;
      const shouldSend =
        shouldNotify &&
        settings.enabled &&
        settings.updatesEnabled &&
        (force || versionCode > lastNotifiedUpdateVersionCode);

      if (shouldSend) {
        const id = await NotificationsService.sendUpdateNotification({
          version: result.manifest.version,
          versionCode,
          releaseNotes: result.manifest.releaseNotes,
        });
        if (id) {
          notified = true;
          lastNotifiedUpdateVersionCode = Math.max(lastNotifiedUpdateVersionCode, versionCode);
        }
      }

      summary = {
        isUpdateAvailable: true,
        version: result.manifest.version,
        versionCode,
        notified,
        at: now,
      };
    } else {
      summary = {
        isUpdateAvailable: false,
        notified: false,
        at: now,
      };
    }
  } catch (err: any) {
    summary = {
      isUpdateAvailable: false,
      notified: false,
      error: err?.message || 'Errore verifica aggiornamenti',
      at: now,
    };
  }

  writeExtendedState({
    ...state,
    lastUpdateCheckAt: now,
    lastNotifiedUpdateVersionCode,
    lastUpdateCheckResult: summary,
  });

  return {
    skipped: false,
    summary,
  };
}

export async function runPeriodicNotificationCheck(options: { force?: boolean } = {}): Promise<{
  episodes: RunEpisodeCheckResult;
  updates: RunUpdateCheckResult;
}> {
  const episodes = await runEpisodeNotificationCheck({ force: options.force, notify: true });
  const updates = await runUpdateNotificationCheck({ force: options.force, notify: true });
  return { episodes, updates };
}

/**
 * Helper to avoid spamming episode alerts when the user discovers a new episode
 * inside the app itself (e.g. from Home passive sync or manual refresh).
 */
export function markEpisodeAlreadyNotified(animeId: string, episodeNumber: number): void {
  if (!animeId || !Number.isFinite(episodeNumber) || episodeNumber <= 0) return;
  const state = readExtendedState();
  const prev = state.notifiedEpisodes[animeId] ?? 0;
  if (episodeNumber > prev) {
    writeExtendedState({
      ...state,
      notifiedEpisodes: {
        ...state.notifiedEpisodes,
        [animeId]: episodeNumber,
      },
    });
  }
}
