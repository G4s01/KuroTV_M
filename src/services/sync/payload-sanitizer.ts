import {
  normalizeConfirmSingleEpisodeDownload,
  normalizeMalSettings,
  normalizeNotificationSettings,
  normalizeThemeSettings,
  type DeltaPushRequest,
} from './types';

export const EXCLUDED_SHARED_SETTING_KEYS = new Set([
  'player.brightness',
  'navBarMode',
  'customDirectoryUri',
  'wifiOnly',
  'NOTIFICATION_STATE',
  'batteryPromptSilenced',
  'lastEpisodeCheckAt',
  'lastUpdateCheckAt',
  'notifiedEpisodes',
  'lastNotifiedUpdateVersionCode',
]);

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function sanitizePushPayloadPure(
  payload: DeltaPushRequest,
  includeMalAuth: boolean
): DeltaPushRequest {
  const sanitized: DeltaPushRequest = { ...payload };

  if (includeMalAuth && sanitized.malAuth) {
    const ma = sanitized.malAuth;
    if (ma.clientId && ma.accessToken && ma.refreshToken) {
      sanitized.malAuth = {
        profileId: ma.profileId,
        clientId: ma.clientId.trim(),
        accessToken: ma.accessToken,
        refreshToken: ma.refreshToken,
        expiresAt: typeof ma.expiresAt === 'number' ? ma.expiresAt : 0,
        tokenType: ma.tokenType || 'Bearer',
        username: ma.username,
        userId: ma.userId,
        picture: ma.picture,
        updatedAt: typeof ma.updatedAt === 'number' && ma.updatedAt > 0 ? ma.updatedAt : Date.now(),
      };
    } else {
      delete sanitized.malAuth;
    }
  } else {
    delete sanitized.malAuth;
  }

  if (Array.isArray(sanitized.favorites)) {
    sanitized.favorites = sanitized.favorites.map((f) => ({
      ...f,
      title: f.title || 'Anime',
      thumbnail: f.thumbnail || '',
      link: f.link || '',
      genres: Array.isArray(f.genres) ? f.genres : [],
      updatedAt: f.updatedAt || Date.now(),
    }));
  }

  if (Array.isArray(sanitized.continueWatching)) {
    sanitized.continueWatching = sanitized.continueWatching.map((c) => ({
      ...c,
      title: c.title || 'Anime',
      thumbnail: c.thumbnail || '',
      episodeId: c.episodeId || '',
      episodeNumber: typeof c.episodeNumber === 'number' ? c.episodeNumber : 1,
      position: typeof c.position === 'number' ? c.position : 0,
      duration: typeof c.duration === 'number' ? c.duration : 0,
      percentage: typeof c.percentage === 'number' ? c.percentage : 0,
      isCaughtUp: Boolean(c.isCaughtUp),
      updatedAt: c.updatedAt || Date.now(),
    }));
  }

  if (Array.isArray(sanitized.watchHistory)) {
    sanitized.watchHistory = sanitized.watchHistory.map((h) => ({
      ...h,
      title: h.title || 'Anime',
      thumbnail: h.thumbnail || '',
      episodeId: h.episodeId || '',
      episodeNumber: typeof h.episodeNumber === 'number' ? h.episodeNumber : 1,
      position: typeof h.position === 'number' ? h.position : 0,
      duration: typeof h.duration === 'number' ? h.duration : 0,
      progressPercent: typeof h.progressPercent === 'number' ? h.progressPercent : 0,
      isCompleted: Boolean(h.isCompleted),
      updatedAt: h.updatedAt || Date.now(),
    }));
  }

  if (Array.isArray(sanitized.watchProgress)) {
    sanitized.watchProgress = sanitized.watchProgress.map((p) => ({
      ...p,
      animeTitle: p.animeTitle || 'Anime',
      thumbnail: p.thumbnail || '',
      episodeId: p.episodeId || '',
      episodeNumber: typeof p.episodeNumber === 'number' ? p.episodeNumber : 1,
      currentTime: typeof p.currentTime === 'number' ? p.currentTime : 0,
      duration: typeof p.duration === 'number' ? p.duration : 0,
      percentage: typeof p.percentage === 'number' ? p.percentage : 0,
      isCompleted: Boolean(p.isCompleted),
      updatedAt: p.updatedAt || Date.now(),
    }));
  }

  if (Array.isArray(sanitized.searchHistory)) {
    sanitized.searchHistory = sanitized.searchHistory
      .filter((s) => s && typeof s.query === 'string' && s.query.trim().length > 0)
      .map((s) => ({
        query: s.query.trim(),
        timestamp: typeof s.timestamp === 'number' && s.timestamp > 0 ? s.timestamp : Date.now(),
      }));
  }

  if (isPlainObject(sanitized.sharedSettings)) {
    const nextSharedSettings: Record<string, any> = {};
    for (const [key, value] of Object.entries(sanitized.sharedSettings)) {
      if (EXCLUDED_SHARED_SETTING_KEYS.has(key) || value === undefined) {
        continue;
      }
      nextSharedSettings[key] = value;
    }
    if ('malSettings' in nextSharedSettings) {
      if (isPlainObject(nextSharedSettings.malSettings)) {
        nextSharedSettings.malSettings = normalizeMalSettings(nextSharedSettings.malSettings);
      } else {
        delete nextSharedSettings.malSettings;
      }
    }
    if ('themeSettings' in nextSharedSettings) {
      if (isPlainObject(nextSharedSettings.themeSettings)) {
        nextSharedSettings.themeSettings = normalizeThemeSettings(nextSharedSettings.themeSettings);
      } else {
        delete nextSharedSettings.themeSettings;
      }
    }
    if ('notificationSettings' in nextSharedSettings) {
      if (isPlainObject(nextSharedSettings.notificationSettings)) {
        nextSharedSettings.notificationSettings = normalizeNotificationSettings(
          nextSharedSettings.notificationSettings
        );
      } else {
        delete nextSharedSettings.notificationSettings;
      }
    }
    if ('confirmSingleEpisodeDownload' in nextSharedSettings) {
      nextSharedSettings.confirmSingleEpisodeDownload = normalizeConfirmSingleEpisodeDownload(
        nextSharedSettings.confirmSingleEpisodeDownload
      );
    }
    sanitized.sharedSettings = nextSharedSettings;
  }

  if (Array.isArray(sanitized.deletions)) {
    const validTypes = new Set([
      'favorite',
      'continue_watching',
      'watch_history',
      'watch_progress',
      'shared_settings',
      'search_history',
    ]);
    if (includeMalAuth) {
      validTypes.add('mal_auth');
    }
    sanitized.deletions = sanitized.deletions
      .filter((d) => d && typeof d.key === 'string' && validTypes.has(d.type))
      .map((d) => ({
        type: d.type,
        key: d.key,
        deletedAt: typeof d.deletedAt === 'number' && d.deletedAt > 0 ? d.deletedAt : Date.now(),
      }));
  }

  return sanitized;
}
