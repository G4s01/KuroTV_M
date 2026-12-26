import { normalizePlayerTapDelayMs } from '../storage/schema';
import {
  APP_THEME_FAMILIES,
  normalizeConfirmSingleEpisodeDownload,
  normalizeMalSettings,
  normalizeNotificationSettings,
  normalizeThemeSettings,
  sanitizeCustomThemeColors,
  sanitizeCustomThemes,
  type AnimeItem,
  type AppThemeFamily,
  type AppThemeMode,
  type ContinueWatchingItem,
  type WatchHistoryItem,
  type WatchProgressItem,
  type SearchHistoryItem,
  type LocalStorageState,
  type RemotePullResponse,
  type MergeResult,
  type NotificationSettings,
  type ThemeSettings,
} from './types';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function normalizeTombstoneKey(type: string, key: string): string {
  return `${type}:${String(key ?? '').trim().toLowerCase()}`;
}

/**
 * Merges two ThemeSettings snapshots deterministically (base <- incoming):
 * - `customPalettes`: preserves `dark` if only `light` is provided (and vice versa), while propagating explicit `{ dark: {} }` resets.
 * - `modes`: merges per family cleanly (supporting legacy `'default'` alias -> `'oled'`).
 * - `customThemes`: if omitted/`undefined` in incoming, preserves base themes; if present as an array (including `[]`), adopts sanitized incoming themes so deletions propagate cleanly.
 */
export function mergeThemeSettings(localRaw: unknown, remoteRaw: unknown): ThemeSettings {
  const hasLocal = isPlainObject(localRaw);
  const hasRemote = isPlainObject(remoteRaw);
  if (!hasLocal && hasRemote) {
    return normalizeThemeSettings(remoteRaw);
  }
  const localNorm = normalizeThemeSettings(localRaw);
  if (!hasRemote) {
    return localNorm;
  }

  const remoteObj = remoteRaw as Record<string, unknown>;
  const hasFamily = 'family' in remoteObj && remoteObj.family !== undefined;
  const hasPresetId = 'presetId' in remoteObj && remoteObj.presetId !== undefined;
  const hasMode = 'mode' in remoteObj && remoteObj.mode !== undefined;

  const mergedModes: Record<AppThemeFamily, AppThemeMode> = { ...localNorm.modes };
  if (isPlainObject(remoteObj.modes)) {
    for (const key of APP_THEME_FAMILIES) {
      const val = remoteObj.modes[key];
      if (val === 'dark' || val === 'light') {
        mergedModes[key] = val;
      } else if (
        key === 'oled' &&
        (remoteObj.modes.default === 'dark' || remoteObj.modes.default === 'light')
      ) {
        mergedModes.oled = remoteObj.modes.default;
      }
    }
  }

  const mergedPalettes = {
    dark: { ...localNorm.customPalettes.dark },
    light: { ...localNorm.customPalettes.light },
  };
  if (isPlainObject(remoteObj.customPalettes)) {
    if ('dark' in remoteObj.customPalettes && remoteObj.customPalettes.dark !== undefined) {
      mergedPalettes.dark = sanitizeCustomThemeColors(remoteObj.customPalettes.dark);
    }
    if ('light' in remoteObj.customPalettes && remoteObj.customPalettes.light !== undefined) {
      mergedPalettes.light = sanitizeCustomThemeColors(remoteObj.customPalettes.light);
    }
  }

  const mergedCustomThemes =
    'customThemes' in remoteObj && remoteObj.customThemes !== undefined
      ? sanitizeCustomThemes(remoteObj.customThemes)
      : localNorm.customThemes;

  return normalizeThemeSettings({
    family: hasFamily ? remoteObj.family : localNorm.family,
    mode: hasMode ? remoteObj.mode : localNorm.mode,
    presetId: hasPresetId
      ? remoteObj.presetId
      : hasFamily && remoteObj.family === 'custom'
        ? null
        : localNorm.presetId,
    modes: mergedModes,
    customPalettes: mergedPalettes,
    customThemes: mergedCustomThemes,
  });
}

/**
 * Merges two NotificationSettings snapshots deterministically while strictly preserving `false` booleans.
 */
export function mergeNotificationSettings(
  localRaw: unknown,
  remoteRaw: unknown
): NotificationSettings {
  const hasLocal = isPlainObject(localRaw);
  const hasRemote = isPlainObject(remoteRaw);
  if (!hasLocal && hasRemote) {
    return normalizeNotificationSettings(remoteRaw);
  }
  const localNorm = normalizeNotificationSettings(localRaw);
  if (!hasRemote) {
    return localNorm;
  }

  const remoteObj = remoteRaw as Record<string, unknown>;
  const combined: Record<string, unknown> = { ...localNorm };
  for (const key of [
    'enabled',
    'episodesEnabled',
    'includeFavorites',
    'episodeCheckIntervalMinutes',
    'updatesEnabled',
    'updateCheckIntervalMinutes',
  ] as const) {
    if (key in remoteObj && remoteObj[key] !== undefined) {
      combined[key] = remoteObj[key];
    }
  }
  return normalizeNotificationSettings(combined);
}

/**
 * Pure, deterministic function that merges local MMKV state with server pull deltas.
 * - Deletes local items matching remote tombstones
 * - Applies Last-Write-Wins (LWW) based on updatedAt
 * - Enforces timeline progress safeguard for watch progress and continue watching
 * - Prevents continue watching episode regression when local has higher episode number
 * - Consults tombstones for search history to purge deleted queries
 * - Preserves newer metadata based on timestamp order
 * - Propagates isCaughtUp ('IN PARI') flag
 */
export function mergeLocalAndRemote(
  local: LocalStorageState,
  remote: RemotePullResponse,
  localDeletions?: Array<{ type: string; key: string; deletedAt?: number }>,
  localPendingMutations?: Record<string, any>,
  knownTombstones?: Array<{ type: string; key: string; deletedAt?: number }>
): MergeResult {
  const tombstoneMap = new Map<string, number>();
  const recordTombstone = (type: string, key: string, deletedAt: unknown): void => {
    if (!type || !key) return;
    if (typeof deletedAt !== 'number' || !Number.isFinite(deletedAt)) return;
    const normKey = normalizeTombstoneKey(type, key);
    const prev = tombstoneMap.get(normKey);
    tombstoneMap.set(normKey, prev === undefined ? deletedAt : Math.max(prev, deletedAt));
  };
  const getTombstone = (type: string, key: string): number | undefined => {
    return tombstoneMap.get(normalizeTombstoneKey(type, key));
  };

  for (const t of knownTombstones || []) {
    if (t?.type && t?.key) {
      recordTombstone(t.type, t.key, t.deletedAt ?? 0);
    }
  }
  for (const t of remote.tombstones || []) {
    if (t?.type && t?.key) {
      recordTombstone(t.type, t.key, t.deletedAt);
    }
  }
  for (const d of localDeletions || []) {
    if (!d?.type || !d?.key) continue;
    const delTime =
      typeof d.deletedAt === 'number' && Number.isFinite(d.deletedAt) && d.deletedAt > 0
        ? d.deletedAt
        : Date.now();
    recordTombstone(d.type, d.key, delTime);
  }

  let appliedDeletions = 0;
  let appliedUpserts = 0;

  // --------------------------------------------------------------------------
  // 1. Favorites: purge tombstones, then merge LWW
  // --------------------------------------------------------------------------
  const favMap = new Map<string, AnimeItem>();
  for (const item of local.favorites || []) {
    const tomb = getTombstone('favorite', item.id);
    if (tomb !== undefined && (item.updatedAt || 0) <= tomb) {
      appliedDeletions++;
    } else {
      favMap.set(item.id, { ...item });
    }
  }

  for (const item of remote.deltas?.favorites || []) {
    const tomb = getTombstone('favorite', item.id);
    if (tomb !== undefined && (item.updatedAt || 0) <= tomb) {
      continue;
    }
    const existing = favMap.get(item.id);
    if (!existing || (item.updatedAt || 0) >= (existing.updatedAt || 0)) {
      favMap.set(item.id, { ...item });
      appliedUpserts++;
    }
  }

  // --------------------------------------------------------------------------
  // 2. Continue Watching: purge tombstones, merge LWW + timeline safeguard + isCaughtUp
  // --------------------------------------------------------------------------
  const cwMap = new Map<string, ContinueWatchingItem>();
  for (const item of local.continueWatching || []) {
    const tomb = getTombstone('continue_watching', item.animeId);
    if (tomb !== undefined && (item.updatedAt || 0) <= tomb) {
      appliedDeletions++;
    } else {
      cwMap.set(item.animeId, { ...item });
    }
  }

  for (const item of remote.deltas?.continueWatching || []) {
    const tomb = getTombstone('continue_watching', item.animeId);
    if (tomb !== undefined && (item.updatedAt || 0) <= tomb) {
      continue;
    }
    const existing = cwMap.get(item.animeId);
    if (!existing) {
      cwMap.set(item.animeId, { ...item });
      appliedUpserts++;
    } else {
      const localAhead = existing.episodeNumber > item.episodeNumber;
      const remoteAhead = item.episodeNumber > existing.episodeNumber;

      let merged: ContinueWatchingItem;

      if (localAhead) {
        // Local is ahead in episode number! Do NOT regress to older episode.
        merged = {
          ...item,
          ...existing,
          episodeNumber: existing.episodeNumber,
          episodeId: existing.episodeId,
          dataId: existing.dataId,
          serverId: existing.serverId,
          position: existing.position,
          percentage: existing.percentage,
          totalEpisodes: existing.totalEpisodes || item.totalEpisodes,
          // Maintain local's isCaughtUp state (not remote's older episode caught-up flag)
          isCaughtUp: existing.isCaughtUp,
          updatedAt: Math.max(existing.updatedAt || 0, item.updatedAt || 0),
        };
      } else if (remoteAhead) {
        // Remote is ahead in episode number! Adopt newer episode.
        merged = {
          ...existing,
          ...item,
          episodeNumber: item.episodeNumber,
          episodeId: item.episodeId,
          dataId: item.dataId,
          serverId: item.serverId,
          position: item.position,
          percentage: item.percentage,
          totalEpisodes: item.totalEpisodes || existing.totalEpisodes,
          isCaughtUp: item.isCaughtUp !== undefined ? item.isCaughtUp : existing.isCaughtUp,
          updatedAt: Math.max(existing.updatedAt || 0, item.updatedAt || 0),
        };
      } else {
        // Same episode: apply timeline progress safeguard & timestamp metadata order
        const base =
          (item.updatedAt || 0) >= (existing.updatedAt || 0)
            ? { ...existing, ...item }
            : { ...item, ...existing };

        const maxPos = Math.max(existing.position, item.position);
        const maxPct = Math.max(existing.percentage, item.percentage);

        merged = {
          ...base,
          position: maxPos,
          percentage: maxPct,
          isCaughtUp: item.isCaughtUp !== undefined ? item.isCaughtUp : existing.isCaughtUp,
          updatedAt: Math.max(existing.updatedAt || 0, item.updatedAt || 0),
        };
      }

      cwMap.set(item.animeId, merged);
      appliedUpserts++;
    }
  }

  // --------------------------------------------------------------------------
  // 3. Watch History
  // --------------------------------------------------------------------------
  const whMap = new Map<string, WatchHistoryItem>();
  for (const item of local.watchHistory || []) {
    const key = `${item.animeId}:${item.episodeNumber}`;
    const tomb = getTombstone('watch_history', key);
    if (tomb !== undefined && (item.updatedAt || 0) <= tomb) {
      appliedDeletions++;
    } else {
      whMap.set(key, { ...item });
    }
  }

  for (const item of remote.deltas?.watchHistory || []) {
    const key = `${item.animeId}:${item.episodeNumber}`;
    const tomb = getTombstone('watch_history', key);
    if (tomb !== undefined && (item.updatedAt || 0) <= tomb) {
      continue;
    }
    const existing = whMap.get(key);
    if (!existing || (item.updatedAt || 0) >= (existing.updatedAt || 0)) {
      whMap.set(key, {
        ...item,
        isCompleted: existing?.isCompleted || item.isCompleted,
      });
      appliedUpserts++;
    }
  }

  // --------------------------------------------------------------------------
  // 4. Watch Progress: timeline progress safeguard & metadata timestamp order
  // --------------------------------------------------------------------------
  const wpMap = new Map<string, WatchProgressItem>();
  for (const item of local.watchProgress || []) {
    const key = `${item.animeId}:${item.episodeNumber}`;
    const tomb = getTombstone('watch_progress', key);
    if (tomb !== undefined && (item.updatedAt || 0) <= tomb) {
      appliedDeletions++;
    } else {
      wpMap.set(key, { ...item });
    }
  }

  for (const item of remote.deltas?.watchProgress || []) {
    const key = `${item.animeId}:${item.episodeNumber}`;
    const tomb = getTombstone('watch_progress', key);
    if (tomb !== undefined && (item.updatedAt || 0) <= tomb) {
      continue;
    }
    const existing = wpMap.get(key);
    if (!existing) {
      wpMap.set(key, { ...item });
      appliedUpserts++;
    } else {
      // Respect metadata timestamp order so newer local metadata is not clobbered by stale remote metadata
      const base =
        (item.updatedAt || 0) >= (existing.updatedAt || 0)
          ? { ...existing, ...item }
          : { ...item, ...existing };

      const merged: WatchProgressItem = {
        ...base,
        currentTime: Math.max(existing.currentTime, item.currentTime),
        percentage: Math.max(existing.percentage, item.percentage),
        isCompleted: existing.isCompleted || item.isCompleted,
        updatedAt: Math.max(existing.updatedAt || 0, item.updatedAt || 0),
      };
      wpMap.set(key, merged);
      appliedUpserts++;
    }
  }

  // --------------------------------------------------------------------------
  // 5. Shared Settings (priority: local -> remote -> localPendingMutations.sharedSettings)
  // --------------------------------------------------------------------------
  const localShared = isPlainObject(local.sharedSettings) ? local.sharedSettings : undefined;
  const remoteShared = isPlainObject(remote.deltas?.sharedSettings)
    ? remote.deltas.sharedSettings
    : undefined;
  const pendingShared = isPlainObject(localPendingMutations?.sharedSettings)
    ? localPendingMutations.sharedSettings
    : undefined;

  const sharedSettings: Record<string, any> = {};
  for (const source of [localShared, remoteShared, pendingShared]) {
    if (!source) continue;
    for (const [key, value] of Object.entries(source)) {
      if (value !== undefined) {
        sharedSettings[key] = value;
      }
    }
  }
  if ('playerTapDelayMs' in sharedSettings && sharedSettings.playerTapDelayMs !== undefined) {
    sharedSettings.playerTapDelayMs = normalizePlayerTapDelayMs(sharedSettings.playerTapDelayMs);
  }
  if (
    'malSettings' in sharedSettings &&
    sharedSettings.malSettings !== undefined &&
    sharedSettings.malSettings !== null
  ) {
    sharedSettings.malSettings = normalizeMalSettings(sharedSettings.malSettings);
  }

  // Merge themeSettings without fabricating the key on legacy payloads
  const hasLocalTheme = isPlainObject(localShared?.themeSettings);
  const hasRemoteTheme = isPlainObject(remoteShared?.themeSettings);
  const hasPendingTheme = isPlainObject(pendingShared?.themeSettings);
  if (hasLocalTheme || hasRemoteTheme || hasPendingTheme) {
    let mergedTheme: unknown =
      hasLocalTheme || hasRemoteTheme
        ? mergeThemeSettings(localShared?.themeSettings, remoteShared?.themeSettings)
        : undefined;
    if (hasPendingTheme) {
      mergedTheme = mergeThemeSettings(mergedTheme, pendingShared?.themeSettings);
    }
    sharedSettings.themeSettings = normalizeThemeSettings(mergedTheme);
  } else if ('themeSettings' in sharedSettings && !isPlainObject(sharedSettings.themeSettings)) {
    delete sharedSettings.themeSettings;
  }

  // Merge notificationSettings without fabricating the key on legacy payloads
  const hasLocalNotif = isPlainObject(localShared?.notificationSettings);
  const hasRemoteNotif = isPlainObject(remoteShared?.notificationSettings);
  const hasPendingNotif = isPlainObject(pendingShared?.notificationSettings);
  if (hasLocalNotif || hasRemoteNotif || hasPendingNotif) {
    let mergedNotif: unknown =
      hasLocalNotif || hasRemoteNotif
        ? mergeNotificationSettings(
            localShared?.notificationSettings,
            remoteShared?.notificationSettings
          )
        : undefined;
    if (hasPendingNotif) {
      mergedNotif = mergeNotificationSettings(mergedNotif, pendingShared?.notificationSettings);
    }
    sharedSettings.notificationSettings = normalizeNotificationSettings(mergedNotif);
  } else if (
    'notificationSettings' in sharedSettings &&
    !isPlainObject(sharedSettings.notificationSettings)
  ) {
    delete sharedSettings.notificationSettings;
  }

  // Normalize confirmSingleEpisodeDownload preserving explicit `false` (never fabricate when absent)
  if (
    'confirmSingleEpisodeDownload' in sharedSettings &&
    sharedSettings.confirmSingleEpisodeDownload !== undefined
  ) {
    sharedSettings.confirmSingleEpisodeDownload = normalizeConfirmSingleEpisodeDownload(
      sharedSettings.confirmSingleEpisodeDownload
    );
  }

  // --------------------------------------------------------------------------
  // 6. Search History: tombstone dominance & timestamp ordering
  // --------------------------------------------------------------------------
  const searchHistoryMap = new Map<string, SearchHistoryItem>();
  for (const s of local.searchHistory || []) {
    const queryKey = s.query.trim().toLowerCase();
    const tomb = getTombstone('search_history', s.query);
    if (tomb !== undefined && (s.timestamp || 0) <= tomb) {
      appliedDeletions++;
    } else {
      searchHistoryMap.set(queryKey, { ...s });
    }
  }

  for (const s of remote.deltas?.searchHistory || []) {
    const queryKey = s.query.trim().toLowerCase();
    const tomb = getTombstone('search_history', s.query);
    if (tomb !== undefined && (s.timestamp || 0) <= tomb) {
      continue;
    }
    const existing = searchHistoryMap.get(queryKey);
    if (!existing || s.timestamp >= existing.timestamp) {
      searchHistoryMap.set(queryKey, { ...s });
      appliedUpserts++;
    }
  }

  const sortedFavorites = Array.from(favMap.values()).sort(
    (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)
  );
  const sortedContinueWatching = Array.from(cwMap.values()).sort(
    (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)
  );
  const sortedWatchHistory = Array.from(whMap.values()).sort(
    (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)
  );
  const sortedSearchHistory = Array.from(searchHistoryMap.values()).sort(
    (a, b) => (b.timestamp || 0) - (a.timestamp || 0)
  );

  // --------------------------------------------------------------------------
  // 7. MAL Auth Credentials (per-profile LWW + 'mal_auth' tombstone dominance)
  // --------------------------------------------------------------------------
  const malTombTimes = [
    getTombstone('mal_auth', 'default'),
    getTombstone('mal_auth', 'malAuth'),
  ].filter((t): t is number => typeof t === 'number');
  const malAuthTomb = malTombTimes.length > 0 ? Math.max(...malTombTimes) : undefined;

  let mergedMalAuth = local.malAuth ? { ...local.malAuth } : null;
  if (mergedMalAuth && malAuthTomb !== undefined && (mergedMalAuth.updatedAt || 0) <= malAuthTomb) {
    mergedMalAuth = null;
    appliedDeletions++;
  }

  const remoteMalAuth = remote.deltas?.malAuth ?? null;
  if (remoteMalAuth && remoteMalAuth.accessToken && remoteMalAuth.refreshToken) {
    const isSupersededByTomb =
      malAuthTomb !== undefined && (remoteMalAuth.updatedAt || 0) <= malAuthTomb;
    if (!isSupersededByTomb) {
      if (!mergedMalAuth || (remoteMalAuth.updatedAt || 0) >= (mergedMalAuth.updatedAt || 0)) {
        mergedMalAuth = { ...remoteMalAuth };
        appliedUpserts++;
      }
    }
  }

  return {
    state: {
      favorites: sortedFavorites,
      continueWatching: sortedContinueWatching,
      watchHistory: sortedWatchHistory,
      watchProgress: Array.from(wpMap.values()),
      sharedSettings,
      searchHistory: sortedSearchHistory,
      ...(mergedMalAuth !== null ||
      local.malAuth !== undefined ||
      remote.deltas?.malAuth !== undefined ||
      malAuthTomb !== undefined
        ? { malAuth: mergedMalAuth }
        : {}),
    },
    appliedDeletions,
    appliedUpserts,
  };
}
