import { AppStorage, StorageKeys } from '../storage/app-storage';
import { KuroSyncClient, KuroSyncHttpError } from './client';
import { mergeLocalAndRemote } from './merge';
import { getDeviceName } from './device-info';
import {
  parseKuroSyncDeepLink,
  type ParsedKuroSyncDeepLink,
} from './deep-link';
import {
  applyRemoteMalAuthRecordForScope,
  clearSyncedMalProfileData,
  getActiveMalProfileScope,
  getMalAuthSyncRecordForScope,
  getMalSettings,
  notifyMalSettingsListeners,
  saveMalSettings,
} from '../mal/config';
import { MalAuthService } from '../mal/auth';
import { MalSyncService } from '../mal/sync';
import { NotificationStore, readNotificationSettings } from '../notifications';
import { DownloadService } from '../downloads';
import {
  normalizeConfirmSingleEpisodeDownload,
  normalizeMalSettings,
  normalizeNotificationSettings,
  normalizeThemeSettings,
  type DeltaPushRequest,
  type LocalStorageState,
  type ProfileItem,
  type CreateProfileRequest,
  type UpdateProfileRequest,
  type DeviceType,
  type DeviceItem,
  type UpdateDeviceRequest,
  type RevokeWebSessionsRequest,
  type WatchProgressItem,
  type AnimeItem,
  type ContinueWatchingItem,
  type WatchHistoryItem,
} from './types';
import type { SaveProgressPayload } from '../storage/app-storage';

export const DEFAULT_SYNC_SERVER_URL = '';
export const KUROSYNC_GITHUB_REPO_URL = 'https://github.com/G4s01/KuroTV_S';

export type SyncErrorKind = 'auth' | 'proxy_blocked' | 'network' | null;

export interface SyncStatus {
  isConnected: boolean;
  isPaused: boolean;
  isSyncing: boolean;
  serverUrl: string;
  profileName: string;
  profileId: string;
  lastSyncTime: number | null;
  lastError: string | null;
  lastErrorKind: SyncErrorKind;
  isErrorDismissed: boolean;
  isAutoSyncSuppressed: boolean;
  pendingCount: number;
}

function extractSyncErrorDetails(
  err?: unknown,
  status?: number,
  meta?: { isProxyBlock?: boolean; isHtmlResponse?: boolean }
): {
  message: string;
  status?: number;
  isProxyBlock: boolean;
  isHtmlResponse: boolean;
} {
  const message =
    typeof err === 'string'
      ? err
      : err && typeof err === 'object' && 'message' in err
        ? String((err as any).message || '')
        : '';
  const effectiveStatus =
    typeof status === 'number'
      ? status
      : err && typeof err === 'object' && typeof (err as any).status === 'number'
        ? (err as any).status
        : undefined;
  const isProxyBlock = Boolean(
    meta?.isProxyBlock ||
      (err &&
        typeof err === 'object' &&
        ((err as any).isProxyBlock || err instanceof KuroSyncHttpError && err.isProxyBlock))
  );
  const isHtmlResponse = Boolean(
    meta?.isHtmlResponse ||
      (err &&
        typeof err === 'object' &&
        ((err as any).isHtmlResponse || err instanceof KuroSyncHttpError && err.isHtmlResponse))
  );
  return {
    message,
    status: effectiveStatus,
    isProxyBlock,
    isHtmlResponse,
  };
}

export function isSyncProxyBlockError(
  err?: unknown,
  status?: number,
  meta?: { isProxyBlock?: boolean; isHtmlResponse?: boolean }
): boolean {
  const info = extractSyncErrorDetails(err, status, meta);
  if (info.isProxyBlock || info.isHtmlResponse) return true;
  if (info.status === 403) return true;
  if (!info.message) return false;
  return /cloudflare|error code:\s*1020|attention required|you have been blocked|accesso bloccato|connessione al server rifiutata|\b403\b|\bforbidden\b/i.test(
    info.message
  );
}

export function isSyncAuthError(
  err?: unknown,
  status?: number,
  meta?: { isProxyBlock?: boolean; isHtmlResponse?: boolean }
): boolean {
  const info = extractSyncErrorDetails(err, status, meta);
  // Cloudflare, reverse proxy, HTML blocks, and HTTP 403 must never trigger destructive token logout
  if (info.isProxyBlock || info.isHtmlResponse) return false;
  if (info.status === 403) return false;
  if (isSyncProxyBlockError(err, info.status, meta)) return false;
  if (info.status === 401) return true;
  if (!info.message) return false;
  const lower = info.message.toLowerCase();
  return (
    lower.includes('401') ||
    lower.includes('unauthorized') ||
    lower.includes('token non valido') ||
    lower.includes('token non autorizzato') ||
    lower.includes('invalid or revoked token') ||
    lower.includes('sessione scaduta')
  );
}

export function classifySyncError(
  err?: unknown,
  status?: number,
  meta?: { isProxyBlock?: boolean; isHtmlResponse?: boolean }
): SyncErrorKind {
  if (isSyncProxyBlockError(err, status, meta)) return 'proxy_blocked';
  if (isSyncAuthError(err, status, meta)) return 'auth';
  return 'network';
}

export { parseKuroSyncDeepLink, type ParsedKuroSyncDeepLink };

const EXCLUDED_SHARED_SETTING_KEYS = new Set([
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

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function applyMergedSharedSettings(
  mergedSharedSettings: Record<string, any> | undefined,
  options: {
    scopeId: string;
    notifyMalIfMissing?: boolean;
  }
): void {
  let appliedRemoteMalSettings = false;
  if (mergedSharedSettings && Object.keys(mergedSharedSettings).length > 0) {
    const {
      malSettings: mergedMalSettings,
      themeSettings: mergedThemeSettings,
      notificationSettings: mergedNotificationSettings,
      confirmSingleEpisodeDownload: mergedConfirmSingleEpisodeDownload,
      ...rawAppSharedSettings
    } = mergedSharedSettings;

    const appSharedSettings: Record<string, any> = {};
    for (const [key, value] of Object.entries(rawAppSharedSettings)) {
      if (!EXCLUDED_SHARED_SETTING_KEYS.has(key) && value !== undefined) {
        appSharedSettings[key] = value;
      }
    }
    if (Object.keys(appSharedSettings).length > 0) {
      AppStorage.saveSettings(appSharedSettings, true);
    }

    if (isPlainObject(mergedThemeSettings)) {
      AppStorage.applyThemeSettingsSnapshot(mergedThemeSettings, true);
    }

    if (isPlainObject(mergedNotificationSettings)) {
      NotificationStore.applyRemoteSettings(mergedNotificationSettings);
    }

    if (mergedConfirmSingleEpisodeDownload !== undefined) {
      DownloadService.applyRemoteConfirmSingleEpisodeDownload(
        normalizeConfirmSingleEpisodeDownload(mergedConfirmSingleEpisodeDownload)
      );
    }

    if (options.scopeId !== 'local' && isPlainObject(mergedMalSettings)) {
      saveMalSettings(mergedMalSettings, options.scopeId, true);
      appliedRemoteMalSettings = true;
    }
  }

  if (options.notifyMalIfMissing && !appliedRemoteMalSettings) {
    notifyMalSettingsListeners(getMalSettings(options.scopeId));
  }
}

export function sanitizePushPayload(
  payload: DeltaPushRequest,
  includeMalAuth = AppStorage.getSyncServerSupportsMalAuth()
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

class SyncManagerClass {
  private client: KuroSyncClient;
  private isSyncing = false;
  private lastError: string | null = null;
  private lastErrorKind: SyncErrorKind = null;
  private isErrorDismissed = false;
  private isAutoSyncSuppressed = false;
  private lastSwitchStatus: number | undefined = undefined;
  private lastSwitchErrorKind: SyncErrorKind = null;
  private listeners = new Set<(status: SyncStatus) => void>();
  private lastKnownServerUrl = '';

  // Auto-sync debouncing & periodic poll
  private autoSyncTimer: ReturnType<typeof setTimeout> | null = null;
  private periodicSyncTimer: ReturnType<typeof setInterval> | null = null;

  // Playback debounce tracking (45-60s)
  private lastPlaybackPushTime = 0;
  private lastPlaybackPos = 0;
  private pendingPlaybackPayload: (SaveProgressPayload & {
    currentTime: number;
    duration: number;
    isCompleted?: boolean;
  }) | null = null;

  constructor() {
    let serverUrl = (AppStorage.getString(StorageKeys.SYNC_SERVER_URL) || '').trim();
    if (!serverUrl) {
      serverUrl = (AppStorage.getString('sync.server_url_backup') || DEFAULT_SYNC_SERVER_URL).trim();
      if (serverUrl) {
        AppStorage.setString(StorageKeys.SYNC_SERVER_URL, serverUrl);
      }
    }
    const deviceToken = AppStorage.getString(StorageKeys.SYNC_DEVICE_TOKEN);

    if (serverUrl) {
      this.lastKnownServerUrl = serverUrl;
      AppStorage.setString('sync.server_url_backup', serverUrl);
    }

    this.client = new KuroSyncClient({
      baseUrl: serverUrl,
      deviceToken: deviceToken || undefined,
    });

    // Auto-sync on local storage mutations (Favorites, History, Searches, AniSkip, Settings)
    AppStorage.addMutationListener((type) => {
      // Playback progress mutations are debounced 45-60s during video playback
      if (type === 'watchProgress') return;
      if (
        this.pendingPlaybackPayload !== null &&
        (type === 'watchHistory' || type === 'continueWatching')
      ) {
        return;
      }
      if (this.isConnected() && this.isBackgroundSyncSuppressed()) {
        this.notify();
        return;
      }
      this.scheduleAutoSync(1500);
    });
  }

  scheduleAutoSync(delayMs = 1500): void {
    if (!this.isConnected() || this.isBackgroundSyncSuppressed()) return;
    if (this.autoSyncTimer) {
      clearTimeout(this.autoSyncTimer);
    }
    this.autoSyncTimer = setTimeout(() => {
      this.autoSyncTimer = null;
      if (this.isConnected() && !this.isBackgroundSyncSuppressed() && !this.isSyncing) {
        this.pushPending(false).catch(() => {});
      }
    }, delayMs);
  }

  cancelAutoSync(): void {
    if (this.autoSyncTimer) {
      clearTimeout(this.autoSyncTimer);
      this.autoSyncTimer = null;
    }
  }

  startPeriodicSync(intervalMs = 60000): void {
    this.stopPeriodicSync();
    if (!this.isConnected() || this.isBackgroundSyncSuppressed()) return;
    this.periodicSyncTimer = setInterval(() => {
      if (this.isConnected() && !this.isBackgroundSyncSuppressed() && !this.isSyncing) {
        this.pullDelta().catch(() => {});
      }
    }, intervalMs);
  }

  stopPeriodicSync(): void {
    if (this.periodicSyncTimer) {
      clearInterval(this.periodicSyncTimer);
      this.periodicSyncTimer = null;
    }
  }

  isPaused(): boolean {
    return AppStorage.isSyncPaused();
  }

  isBackgroundSyncSuppressed(): boolean {
    return this.isPaused() || this.isAutoSyncSuppressed;
  }

  setPaused(paused: boolean): void {
    const next = Boolean(paused);
    AppStorage.setSyncPaused(next);
    if (next) {
      this.cancelAutoSync();
      this.stopPeriodicSync();
      this.isErrorDismissed = true;
      this.notify();
      return;
    }

    this.isAutoSyncSuppressed = false;
    this.isErrorDismissed = false;
    this.lastError = null;
    this.lastErrorKind = null;
    this.notify();

    if (this.isConnected()) {
      this.performFullSync(undefined, false, { manual: true })
        .then((res) => {
          if (res.ok) {
            this.startPeriodicSync(60000);
          }
        })
        .catch(() => {});
    }
  }

  dismissError(): void {
    this.isErrorDismissed = true;
    if (this.lastErrorKind === 'proxy_blocked' || this.lastErrorKind === 'network') {
      this.isAutoSyncSuppressed = true;
      this.cancelAutoSync();
      this.stopPeriodicSync();
    }
    this.notify();
  }

  private persistServerUrl(url: string): void {
    const cleanUrl = url.trim().replace(/\/+$/, '');
    if (!cleanUrl) return;
    this.lastKnownServerUrl = cleanUrl;
    this.client.setBaseUrl(cleanUrl);
    AppStorage.setString(StorageKeys.SYNC_SERVER_URL, cleanUrl);
    AppStorage.setString('sync.server_url_backup', cleanUrl);
  }

  private ensureClientConfigured(): void {
    let serverUrl = (AppStorage.getString(StorageKeys.SYNC_SERVER_URL) || '').trim();
    if (!serverUrl) {
      serverUrl = (AppStorage.getString('sync.server_url_backup') || '').trim();
      if (serverUrl) {
        AppStorage.setString(StorageKeys.SYNC_SERVER_URL, serverUrl);
      }
    }
    if (!serverUrl && this.lastKnownServerUrl) {
      serverUrl = this.lastKnownServerUrl;
      AppStorage.setString(StorageKeys.SYNC_SERVER_URL, serverUrl);
      AppStorage.setString('sync.server_url_backup', serverUrl);
    }
    if (!serverUrl && this.client.getBaseUrl()) {
      serverUrl = this.client.getBaseUrl();
      AppStorage.setString(StorageKeys.SYNC_SERVER_URL, serverUrl);
      AppStorage.setString('sync.server_url_backup', serverUrl);
    }

    if (serverUrl) {
      this.lastKnownServerUrl = serverUrl;
      if (this.client.getBaseUrl() !== serverUrl) {
        this.client.setBaseUrl(serverUrl);
      }
    }

    const token = AppStorage.getString(StorageKeys.SYNC_DEVICE_TOKEN)?.trim();
    if (token && this.client.getDeviceToken() !== token) {
      this.client.setDeviceToken(token);
    }
  }

  private notify(): void {
    const currentStatus = this.getStatus();
    for (const listener of this.listeners) {
      try {
        listener(currentStatus);
      } catch {
        // Safe listener catch
      }
    }
  }

  addSyncListener(listener: (status: SyncStatus) => void): () => void {
    this.listeners.add(listener);
    // Call immediately with current state
    try {
      listener(this.getStatus());
    } catch {
      // Safe fallback
    }
    return () => {
      this.listeners.delete(listener);
    };
  }

  getStatus(): SyncStatus {
    this.ensureClientConfigured();
    const deviceToken = AppStorage.getString(StorageKeys.SYNC_DEVICE_TOKEN);
    const serverUrl =
      (AppStorage.getString(StorageKeys.SYNC_SERVER_URL) ||
      this.lastKnownServerUrl ||
      this.client.getBaseUrl() ||
      DEFAULT_SYNC_SERVER_URL).trim();
    const profileName = AppStorage.getString(StorageKeys.SYNC_PROFILE_NAME) || 'Principale';
    const profileId = AppStorage.getString(StorageKeys.SYNC_PROFILE_ID) || '';
    const lastSyncTime = AppStorage.getNumber(StorageKeys.SYNC_LAST_TIME) || null;

    const pendingDeletions = AppStorage.getPendingSyncDeletions();
    const pendingMutations = AppStorage.getPendingSyncMutations();
    let pendingCount = pendingDeletions.length;
    for (const key of Object.keys(pendingMutations)) {
      const val = pendingMutations[key];
      if (Array.isArray(val)) pendingCount += val.length;
      else if (val && typeof val === 'object') pendingCount += 1;
    }

    const isConnected = Boolean(
      deviceToken &&
      deviceToken.trim().length > 0 &&
      serverUrl &&
      serverUrl.length > 0
    );

    const isPaused = this.isPaused();

    return {
      isConnected,
      isPaused,
      isSyncing: this.isSyncing,
      serverUrl,
      profileName,
      profileId,
      lastSyncTime,
      lastError: this.lastError,
      lastErrorKind: this.lastErrorKind,
      isErrorDismissed: this.isErrorDismissed,
      isAutoSyncSuppressed: this.isAutoSyncSuppressed,
      pendingCount,
    };
  }

  isConnected(): boolean {
    this.ensureClientConfigured();
    const token = AppStorage.getString(StorageKeys.SYNC_DEVICE_TOKEN);
    const serverUrl =
      AppStorage.getString(StorageKeys.SYNC_SERVER_URL) ||
      this.lastKnownServerUrl ||
      this.client.getBaseUrl();
    return Boolean(
      token &&
      token.trim().length > 0 &&
      serverUrl &&
      serverUrl.trim().length > 0
    );
  }

  getServerUrl(): string {
    this.ensureClientConfigured();
    return (
      AppStorage.getString(StorageKeys.SYNC_SERVER_URL) ||
      this.lastKnownServerUrl ||
      this.client.getBaseUrl() ||
      DEFAULT_SYNC_SERVER_URL
    ).trim();
  }

  getClient(): KuroSyncClient {
    this.ensureClientConfigured();
    return this.client;
  }

  // --------------------------------------------------------------------------
  // Profile-Scoped Sync Cursor Management
  // --------------------------------------------------------------------------

  getLastSyncTimestamp(profileId?: string): number {
    const targetId = profileId || AppStorage.getString(StorageKeys.SYNC_PROFILE_ID) || '';
    return AppStorage.getProfileLastSyncTimestamp(targetId);
  }

  setLastSyncTimestamp(timestamp: number, profileId?: string): void {
    const targetId = profileId || AppStorage.getString(StorageKeys.SYNC_PROFILE_ID) || '';
    AppStorage.setProfileLastSyncTimestamp(targetId, timestamp);
  }

  resetLastSyncTimestamp(profileId?: string): void {
    const targetId = profileId || AppStorage.getString(StorageKeys.SYNC_PROFILE_ID) || '';
    AppStorage.clearProfileLastSyncTimestamp(targetId);
  }

  // --------------------------------------------------------------------------
  // Connection Methods
  // --------------------------------------------------------------------------

  /**
   * Prepares connection from a scanned QR code or deep link.
   * Exchanges the ephemeral QR token for a device token and fetches available profiles
   * so the user can select their profile (Netflix-style) before initial sync.
   */
  async prepareQrConnection(deepLinkOrRaw: string): Promise<{
    ok: boolean;
    isExpiredQr?: boolean;
    message?: string;
    serverUrl?: string;
    deviceToken?: string;
    deviceId?: string;
    currentProfileId?: string;
    profiles?: ProfileItem[];
  }> {
    const raw = deepLinkOrRaw?.trim();
    if (!raw) {
      return { ok: false, message: 'Codice QR o link mancante' };
    }

    const parsed = parseKuroSyncDeepLink(raw);
    let serverUrl: string | undefined;
    let rawToken: string | undefined;
    let explicitProfileId: string | undefined;

    if (parsed && (parsed.token || parsed.url)) {
      serverUrl =
        parsed.url ||
        AppStorage.getString(StorageKeys.SYNC_SERVER_URL) ||
        this.lastKnownServerUrl ||
        this.client.getBaseUrl() ||
        DEFAULT_SYNC_SERVER_URL;
      rawToken = parsed.token;
      explicitProfileId = parsed.profile;
    } else {
      serverUrl =
        AppStorage.getString(StorageKeys.SYNC_SERVER_URL) ||
        this.lastKnownServerUrl ||
        this.client.getBaseUrl() ||
        DEFAULT_SYNC_SERVER_URL;
      rawToken = raw;
    }

    if (!serverUrl || !serverUrl.trim()) {
      return { ok: false, message: 'URL del server KuroSync mancante nel QR code' };
    }
    if (!rawToken || !rawToken.trim()) {
      return { ok: false, message: 'Token non valido nel QR code' };
    }

    const cleanUrl = serverUrl.trim().replace(/\/+$/, '');
    this.persistServerUrl(cleanUrl);

    const isExplicitQr = rawToken.trim().startsWith('qr_');

    try {
      this.isSyncing = true;
      this.lastError = null;
      this.notify();

      let finalToken = rawToken.trim();
      let activeDeviceId: string | undefined;
      let activeProfileId = explicitProfileId;

      try {
        const exchangeRes = await this.client.exchangeToken({
          token: finalToken,
          deviceName: getDeviceName(),
          deviceType: 'mobile',
          platform: 'android',
        });
        if (exchangeRes.ok && exchangeRes.deviceToken) {
          finalToken = exchangeRes.deviceToken;
          activeDeviceId = exchangeRes.deviceId;
          this.client.setDeviceToken(finalToken);
          if (exchangeRes.profileId) {
            activeProfileId = exchangeRes.profileId;
          }
        }
      } catch (err: any) {
        const status = err?.status;
        const msg = String(err?.message || '').toLowerCase();
        const isExpiredOrConsumed =
          status === 410 ||
          msg.includes('410') ||
          msg.includes('scaduto') ||
          msg.includes('expired') ||
          msg.includes('già utilizzato') ||
          msg.includes('already consumed') ||
          (status === 404 && isExplicitQr);

        if (isExpiredOrConsumed) {
          this.isSyncing = false;
          this.lastError =
            'Il codice QR è scaduto o è già stato utilizzato. Generane uno nuovo dalla console Web.';
          this.notify();
          return {
            ok: false,
            isExpiredQr: true,
            message: this.lastError,
          };
        }

        if (isExplicitQr) {
          this.isSyncing = false;
          this.lastError = err?.message || 'Scambio token QR fallito';
          this.notify();
          return {
            ok: false,
            message: this.lastError || undefined,
          };
        }
        // Direct device token fallback
        this.client.setDeviceToken(finalToken);
      }

      // Fetch profile list from server using authenticated device token
      let profiles: ProfileItem[] = [];
      try {
        profiles = await this.client.listProfiles();
      } catch {
        // Fallback
      }

      if (profiles.length === 0) {
        profiles = [{ id: activeProfileId || 'default', name: 'Principale', avatarColor: '#E50914' }];
      }

      this.isSyncing = false;
      this.notify();

      return {
        ok: true,
        serverUrl: cleanUrl,
        deviceToken: finalToken,
        deviceId: activeDeviceId,
        currentProfileId: activeProfileId,
        profiles,
      };
    } catch (err: any) {
      this.ensureClientConfigured();
      this.isSyncing = false;
      this.lastError = err?.message || 'Errore durante la scansione QR';
      this.notify();
      return { ok: false, message: this.lastError || undefined };
    }
  }

  /**
   * Finalizes QR connection after the user selects their profile from the Netflix-style picker.
   */
  async completeQrConnection(params: {
    serverUrl: string;
    deviceToken: string;
    deviceId?: string;
    profileId: string;
    profileName?: string;
  }): Promise<{ ok: boolean; message?: string }> {
    const { serverUrl, deviceToken, deviceId, profileId, profileName } = params;
    const cleanUrl = serverUrl?.trim().replace(/\/+$/, '');
    if (!cleanUrl || !deviceToken || !profileId) {
      return { ok: false, message: 'Parametri di connessione non validi' };
    }

    this.persistServerUrl(cleanUrl);
    this.client.setDeviceToken(deviceToken);

    try {
      this.isSyncing = true;
      this.lastError = null;
      this.notify();

      let activeName = profileName || 'Principale';
      try {
        const switchRes = await this.client.switchProfile(profileId);
        if (switchRes.profile?.name) {
          activeName = switchRes.profile.name;
        }
      } catch {
        // Non-blocking: profile may already be active or single-profile instance
      }

      AppStorage.setString(StorageKeys.SYNC_SERVER_URL, cleanUrl);
      AppStorage.setString(StorageKeys.SYNC_DEVICE_TOKEN, deviceToken);
      if (deviceId) {
        AppStorage.setString(StorageKeys.SYNC_DEVICE_ID, deviceId);
      }
      AppStorage.setString(StorageKeys.SYNC_PROFILE_ID, profileId);
      AppStorage.setString(StorageKeys.SYNC_PROFILE_NAME, activeName);
      AppStorage.setBoolean(StorageKeys.SYNC_IS_ENABLED, true);
      AppStorage.setSyncPaused(false);
      this.isAutoSyncSuppressed = false;
      this.isErrorDismissed = false;
      this.lastErrorKind = null;
      this.resetLastSyncTimestamp(profileId);
      MalAuthService.handleSyncScopeChanged();
      MalSyncService.handleSyncScopeChanged();

      // Trigger initial full sync
      const syncRes = await this.performFullSync(0, true, { manual: true });
      if (!syncRes.ok && (syncRes.errorKind === 'auth' || isSyncAuthError(syncRes.error, syncRes.status))) {
        AppStorage.remove(StorageKeys.SYNC_DEVICE_TOKEN);
        AppStorage.remove(StorageKeys.SYNC_DEVICE_ID);
        AppStorage.remove(StorageKeys.SYNC_PROFILE_ID);
        AppStorage.remove(StorageKeys.SYNC_PROFILE_NAME);
        AppStorage.setBoolean(StorageKeys.SYNC_IS_ENABLED, false);
        this.client.setDeviceToken(undefined);
        MalAuthService.handleSyncScopeChanged();
        MalSyncService.handleSyncScopeChanged();
        this.isSyncing = false;
        this.lastError = syncRes.error || 'Autenticazione fallita';
        this.lastErrorKind = 'auth';
        this.notify();
        return { ok: false, message: this.lastError };
      }

      this.isSyncing = false;
      this.notify();
      return { ok: true };
    } catch (err: any) {
      this.ensureClientConfigured();
      this.isSyncing = false;
      this.lastError = err?.message || 'Finalizzazione connessione fallita';
      this.notify();
      return { ok: false, message: this.lastError || undefined };
    }
  }

  async connectFromDeepLink(deepLink: string): Promise<{ ok: boolean; isExpiredQr?: boolean; message?: string }> {
    const parsed = parseKuroSyncDeepLink(deepLink);
    if (!parsed || !parsed.token) {
      return { ok: false, message: 'URL o token non validi nel deep-link di KuroSync' };
    }

    const serverUrl =
      parsed.url ||
      AppStorage.getString(StorageKeys.SYNC_SERVER_URL) ||
      this.lastKnownServerUrl ||
      this.client.getBaseUrl() ||
      DEFAULT_SYNC_SERVER_URL;
    if (!serverUrl || !serverUrl.trim()) {
      return { ok: false, message: 'URL del server KuroSync mancante nel link o QR' };
    }
    const rawToken = parsed.token;
    const profileId = parsed.profile;

    return this.connectWithToken(serverUrl, rawToken, profileId);
  }

  async connectWithToken(
    serverUrl: string,
    token: string,
    profileId?: string,
    profileName?: string
  ): Promise<{ ok: boolean; isExpiredQr?: boolean; message?: string }> {
    if (!token || !token.trim()) {
      return { ok: false, message: 'Token non valido o vuoto' };
    }

    const cleanUrl = serverUrl.trim().replace(/\/+$/, '');
    if (!cleanUrl) {
      return { ok: false, message: 'URL del server KuroSync non specificato' };
    }
    this.persistServerUrl(cleanUrl);
    this.client.setDeviceToken(token.trim());

    try {
      this.isSyncing = true;
      this.lastError = null;
      this.notify();

      // Attempt token exchange to register as a separate mobile device
      let finalToken = token.trim();
      let activeDeviceId: string | undefined;
      let activeProfileId = profileId;
      let activeProfileName = profileName;

      const isExplicitQr = finalToken.startsWith('qr_');

      try {
        const exchangeRes = await this.client.exchangeToken({
          token: finalToken,
          deviceName: getDeviceName(),
          deviceType: 'mobile',
          platform: 'android',
        });
        if (exchangeRes.ok && exchangeRes.deviceToken) {
          finalToken = exchangeRes.deviceToken;
          activeDeviceId = exchangeRes.deviceId;
          this.client.setDeviceToken(finalToken);
          if (exchangeRes.profileId) {
            activeProfileId = exchangeRes.profileId;
          }
        }
      } catch (err: any) {
        const status = err?.status;
        const msg = String(err?.message || '').toLowerCase();
        const isExpiredOrConsumed =
          status === 410 ||
          msg.includes('410') ||
          msg.includes('scaduto') ||
          msg.includes('expired') ||
          msg.includes('già utilizzato') ||
          msg.includes('already consumed') ||
          (status === 404 && isExplicitQr);

        if (isExpiredOrConsumed) {
          this.isSyncing = false;
          this.lastError =
            'Il codice QR è scaduto o è già stato utilizzato. Generane uno nuovo dalla console Web.';
          this.notify();
          return {
            ok: false,
            isExpiredQr: true,
            message: this.lastError,
          };
        }

        // If this was an explicit QR token and exchange failed, do not proceed as direct device token
        if (isExplicitQr) {
          this.isSyncing = false;
          this.lastError = err?.message || 'Scambio token QR fallito';
          this.notify();
          return {
            ok: false,
            message: this.lastError || undefined,
          };
        }
        // If exchange fails for other reasons and not a qr_ token, it may already be a direct deviceToken. Keep it.
      }

      // Fetch profile list to verify and retrieve profile name
      let profiles: ProfileItem[] = [];
      try {
        profiles = await this.client.listProfiles();
      } catch {
        // Non-blocking
      }

      if (profiles.length > 0) {
        if (activeProfileId) {
          const match = profiles.find((p) => p.id === activeProfileId);
          if (match) activeProfileName = match.name;
        } else {
          activeProfileId = profiles[0].id;
          activeProfileName = profiles[0].name;
        }
      }

      AppStorage.setString(StorageKeys.SYNC_SERVER_URL, cleanUrl);
      AppStorage.setString(StorageKeys.SYNC_DEVICE_TOKEN, finalToken);
      if (activeDeviceId) AppStorage.setString(StorageKeys.SYNC_DEVICE_ID, activeDeviceId);
      if (activeProfileId) AppStorage.setString(StorageKeys.SYNC_PROFILE_ID, activeProfileId);
      if (activeProfileName) AppStorage.setString(StorageKeys.SYNC_PROFILE_NAME, activeProfileName);
      AppStorage.setBoolean(StorageKeys.SYNC_IS_ENABLED, true);
      AppStorage.setSyncPaused(false);
      this.isAutoSyncSuppressed = false;
      this.isErrorDismissed = false;
      this.lastErrorKind = null;
      this.resetLastSyncTimestamp(activeProfileId);
      MalAuthService.handleSyncScopeChanged();
      MalSyncService.handleSyncScopeChanged();

      // Trigger initial full sync
      const syncRes = await this.performFullSync(0, true, { manual: true });
      if (!syncRes.ok && (syncRes.errorKind === 'auth' || isSyncAuthError(syncRes.error, syncRes.status))) {
        AppStorage.remove(StorageKeys.SYNC_DEVICE_TOKEN);
        AppStorage.remove(StorageKeys.SYNC_DEVICE_ID);
        AppStorage.remove(StorageKeys.SYNC_PROFILE_ID);
        AppStorage.remove(StorageKeys.SYNC_PROFILE_NAME);
        AppStorage.setBoolean(StorageKeys.SYNC_IS_ENABLED, false);
        this.client.setDeviceToken(undefined);
        MalAuthService.handleSyncScopeChanged();
        MalSyncService.handleSyncScopeChanged();
        this.isSyncing = false;
        this.lastError = syncRes.error || 'Autenticazione fallita';
        this.lastErrorKind = 'auth';
        this.notify();
        return { ok: false, message: this.lastError };
      }

      this.isSyncing = false;
      this.notify();
      return { ok: true };
    } catch (err: any) {
      this.isSyncing = false;
      this.lastError = err?.message || 'Connessione al server fallita';
      this.notify();
      return { ok: false, message: this.lastError || undefined };
    }
  }

  /**
   * Retrieves profiles for Netflix-style profile selector prior to login
   */
  async listProfilesWithPassword(serverUrl: string, password: string): Promise<ProfileItem[]> {
    const cleanUrl = serverUrl.trim().replace(/\/+$/, '');
    if (!cleanUrl) {
      throw new Error("L'URL del server KuroSync è richiesto");
    }
    if (!password || !password.trim()) {
      throw new Error('La master password è richiesta');
    }
    this.persistServerUrl(cleanUrl);
    return this.client.listProfilesWithPassword(password.trim());
  }

  /**
   * Performs direct device login with a selected profile ID (Netflix-style flow)
   */
  async loginDeviceWithProfile(params: {
    serverUrl: string;
    password: string;
    profileId: string;
    profileName?: string;
  }): Promise<{ ok: boolean; message?: string }> {
    const { serverUrl, password, profileId, profileName } = params;
    const cleanUrl = serverUrl.trim().replace(/\/+$/, '');
    if (!cleanUrl) {
      return { ok: false, message: "L'URL del server KuroSync è richiesto" };
    }
    if (!password || !password.trim()) {
      return { ok: false, message: 'La master password è richiesta' };
    }
    if (!profileId) {
      return { ok: false, message: 'Il profilo è richiesto' };
    }

    this.persistServerUrl(cleanUrl);
    this.client.setDeviceToken(undefined);

    try {
      this.isSyncing = true;
      this.lastError = null;
      this.notify();

      const loginRes = await this.client.loginDevice({
        password: password.trim(),
        profileId,
        deviceName: getDeviceName(),
        deviceType: 'mobile',
        platform: 'android',
      });

      const token = loginRes.deviceToken;
      if (!token) {
        throw new Error('Nessun token restituito dal server');
      }

      const activeProfileId = loginRes.profile?.id || profileId;
      const activeProfileName = loginRes.profile?.name || profileName || 'Principale';

      AppStorage.setString(StorageKeys.SYNC_SERVER_URL, cleanUrl);
      AppStorage.setString(StorageKeys.SYNC_DEVICE_TOKEN, token);
      if (loginRes.deviceId) {
        AppStorage.setString(StorageKeys.SYNC_DEVICE_ID, loginRes.deviceId);
      }
      AppStorage.setString(StorageKeys.SYNC_PROFILE_ID, activeProfileId);
      AppStorage.setString(StorageKeys.SYNC_PROFILE_NAME, activeProfileName);
      AppStorage.setBoolean(StorageKeys.SYNC_IS_ENABLED, true);
      AppStorage.setSyncPaused(false);
      this.isAutoSyncSuppressed = false;
      this.isErrorDismissed = false;
      this.lastErrorKind = null;
      this.resetLastSyncTimestamp(activeProfileId);
      MalAuthService.handleSyncScopeChanged();
      MalSyncService.handleSyncScopeChanged();

      this.client.setDeviceToken(token);

      // Initial full sync with pullDelta(0)
      const syncRes = await this.performFullSync(0, true, { manual: true });
      if (!syncRes.ok && (syncRes.errorKind === 'auth' || isSyncAuthError(syncRes.error, syncRes.status))) {
        AppStorage.remove(StorageKeys.SYNC_DEVICE_TOKEN);
        AppStorage.remove(StorageKeys.SYNC_DEVICE_ID);
        AppStorage.remove(StorageKeys.SYNC_PROFILE_ID);
        AppStorage.remove(StorageKeys.SYNC_PROFILE_NAME);
        AppStorage.setBoolean(StorageKeys.SYNC_IS_ENABLED, false);
        this.client.setDeviceToken(undefined);
        MalAuthService.handleSyncScopeChanged();
        MalSyncService.handleSyncScopeChanged();
        this.isSyncing = false;
        this.lastError = syncRes.error || 'Autenticazione fallita';
        this.lastErrorKind = 'auth';
        this.notify();
        return { ok: false, message: this.lastError };
      }

      this.isSyncing = false;
      this.notify();
      return { ok: true };
    } catch (err: any) {
      this.isSyncing = false;
      this.lastError = err?.message || 'Autenticazione fallita';
      this.notify();
      return { ok: false, message: this.lastError || undefined };
    }
  }

  async connectWithPassword(
    serverUrl: string,
    password: string,
    profileId?: string
  ): Promise<{ ok: boolean; profile?: any; message?: string }> {
    if (!password || !password.trim()) {
      return { ok: false, message: 'La master password è richiesta' };
    }

    const cleanUrl = serverUrl.trim().replace(/\/+$/, '');
    if (!cleanUrl) {
      return { ok: false, message: "L'URL del server KuroSync è richiesto" };
    }
    this.persistServerUrl(cleanUrl);
    this.client.setDeviceToken(undefined);

    try {
      this.isSyncing = true;
      this.lastError = null;
      this.notify();

      let targetProfileId = profileId;
      let targetProfileName = 'Principale';

      // If no profileId was specified, fetch profiles first
      if (!targetProfileId) {
        try {
          const profiles = await this.client.listProfilesWithPassword(password.trim());
          if (profiles && profiles.length > 0) {
            targetProfileId = profiles[0].id;
            targetProfileName = profiles[0].name;
          }
        } catch {
          // Fallback if endpoint not supported
        }
      }

      let loginRes: any;
      if (targetProfileId) {
        loginRes = await this.client.loginDevice({
          password: password.trim(),
          profileId: targetProfileId,
          deviceName: getDeviceName(),
          deviceType: 'mobile',
          platform: 'android',
        });
      } else {
        loginRes = await this.client.loginWithPassword(password.trim());
      }

      const token = loginRes.deviceToken || loginRes.token;
      if (!token) {
        throw new Error('Nessun token restituito dal server');
      }

      const activeProfileId = loginRes.profile?.id || loginRes.profileId || targetProfileId;
      const activeProfileName = loginRes.profile?.name || targetProfileName;

      AppStorage.setString(StorageKeys.SYNC_SERVER_URL, cleanUrl);
      AppStorage.setString(StorageKeys.SYNC_DEVICE_TOKEN, token);
      if (loginRes.deviceId) AppStorage.setString(StorageKeys.SYNC_DEVICE_ID, loginRes.deviceId);
      if (activeProfileId) AppStorage.setString(StorageKeys.SYNC_PROFILE_ID, activeProfileId);
      if (activeProfileName) AppStorage.setString(StorageKeys.SYNC_PROFILE_NAME, activeProfileName);
      AppStorage.setBoolean(StorageKeys.SYNC_IS_ENABLED, true);
      AppStorage.setSyncPaused(false);
      this.isAutoSyncSuppressed = false;
      this.isErrorDismissed = false;
      this.lastErrorKind = null;
      this.resetLastSyncTimestamp(activeProfileId);
      MalAuthService.handleSyncScopeChanged();
      MalSyncService.handleSyncScopeChanged();

      this.client.setDeviceToken(token);

      // Initial full sync
      const syncRes = await this.performFullSync(0, true, { manual: true });
      if (!syncRes.ok && (syncRes.errorKind === 'auth' || isSyncAuthError(syncRes.error, syncRes.status))) {
        AppStorage.remove(StorageKeys.SYNC_DEVICE_TOKEN);
        AppStorage.remove(StorageKeys.SYNC_DEVICE_ID);
        AppStorage.remove(StorageKeys.SYNC_PROFILE_ID);
        AppStorage.remove(StorageKeys.SYNC_PROFILE_NAME);
        AppStorage.setBoolean(StorageKeys.SYNC_IS_ENABLED, false);
        this.client.setDeviceToken(undefined);
        MalAuthService.handleSyncScopeChanged();
        MalSyncService.handleSyncScopeChanged();
        this.isSyncing = false;
        this.lastError = syncRes.error || 'Autenticazione fallita';
        this.lastErrorKind = 'auth';
        this.notify();
        return { ok: false, message: this.lastError };
      }

      this.isSyncing = false;
      this.notify();
      return { ok: true, profile: loginRes.profile };
    } catch (err: any) {
      this.isSyncing = false;
      this.lastError = err?.message || 'Autenticazione fallita';
      this.notify();
      return { ok: false, message: this.lastError || undefined };
    }
  }

  async disconnect(): Promise<void> {
    try {
      this.ensureClientConfigured();
      if (this.client.getDeviceToken()) {
        await this.client.logout();
      }
    } catch {
      // Invalida credenziali locali anche se offline o token già revocato
    } finally {
      const disconnectingProfileId = AppStorage.getString(StorageKeys.SYNC_PROFILE_ID)?.trim();
      if (disconnectingProfileId) {
        clearSyncedMalProfileData(disconnectingProfileId);
      }
      this.cancelAutoSync();
      this.stopPeriodicSync();
      AppStorage.remove(StorageKeys.SYNC_DEVICE_TOKEN);
      AppStorage.remove(StorageKeys.SYNC_DEVICE_ID);
      AppStorage.remove(StorageKeys.SYNC_PROFILE_ID);
      AppStorage.remove(StorageKeys.SYNC_PROFILE_NAME);
      this.resetLastSyncTimestamp();
      AppStorage.clearKnownTombstones();
      AppStorage.remove(StorageKeys.SYNC_LAST_TIME);
      AppStorage.remove(StorageKeys.SYNC_IS_ENABLED);
      AppStorage.remove(StorageKeys.SYNC_IS_PAUSED);
      AppStorage.remove('sync.master_password');
      AppStorage.clearPendingSyncMutations();
      AppStorage.clearPendingSyncDeletions();

      this.client.setDeviceToken(undefined);
      this.lastError = null;
      this.lastErrorKind = null;
      this.isErrorDismissed = false;
      this.isAutoSyncSuppressed = false;
      this.isSyncing = false;
      MalAuthService.handleSyncScopeChanged();
      MalSyncService.handleSyncScopeChanged();
      this.notify();
    }
  }

  // --------------------------------------------------------------------------
  // Profile Management
  // --------------------------------------------------------------------------

  async listProfiles(): Promise<ProfileItem[]> {
    if (!this.isConnected()) return [];
    this.ensureClientConfigured();
    return this.client.listProfiles();
  }

  /**
   * Retrieves profiles with automated retries and visual feedback.
   * Logs out only on genuine KuroTV_S authentication failures (401 JSON),
   * never on Cloudflare/proxy blocks (403/HTML) or offline errors.
   */
  async listProfilesWithRetries(
    maxRetries = 2,
    onRetry?: (attempt: number, maxRetries: number, error: string) => void
  ): Promise<{
    ok: boolean;
    profiles: ProfileItem[];
    error?: string;
    wasLoggedOut?: boolean;
    isProxyBlocked?: boolean;
    errorKind?: SyncErrorKind;
  }> {
    if (!this.isConnected()) {
      return { ok: false, profiles: [], error: 'KuroSync non collegato' };
    }

    this.ensureClientConfigured();

    let lastError = '';
    let lastStatus: number | undefined;
    let lastErrorKind: SyncErrorKind = 'network';
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      if (attempt > 0) {
        if (onRetry) {
          onRetry(attempt, maxRetries, lastError);
        }
        this.lastError = `Tentativo ${attempt}/${maxRetries}: ${lastError}`;
        this.lastErrorKind = lastErrorKind;
        this.isErrorDismissed = false;
        this.notify();
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
      try {
        const profiles = await this.client.listProfiles();
        this.lastError = null;
        this.lastErrorKind = null;
        this.isErrorDismissed = false;
        this.isAutoSyncSuppressed = false;
        this.notify();
        return { ok: true, profiles };
      } catch (err: any) {
        lastError = err?.message || 'Impossibile recuperare i profili';
        lastStatus = err?.status;
        lastErrorKind = classifySyncError(err, lastStatus);
        if (lastErrorKind === 'auth' || lastErrorKind === 'proxy_blocked') {
          break;
        }
      }
    }

    if (lastErrorKind === 'proxy_blocked') {
      this.isAutoSyncSuppressed = true;
      this.cancelAutoSync();
      this.stopPeriodicSync();
      this.lastError = lastError;
      this.lastErrorKind = 'proxy_blocked';
      this.isErrorDismissed = false;
      this.notify();
      return {
        ok: false,
        profiles: [],
        error: lastError,
        wasLoggedOut: false,
        isProxyBlocked: true,
        errorKind: 'proxy_blocked',
      };
    }

    if (lastErrorKind === 'auth') {
      await this.disconnect();
      return {
        ok: false,
        profiles: [],
        error: lastError || 'Sessione o token KuroSync non autorizzati',
        wasLoggedOut: true,
        isProxyBlocked: false,
        errorKind: 'auth',
      };
    }

    this.lastError = lastError || 'Connessione a KuroSync fallita dopo diversi tentativi';
    this.lastErrorKind = 'network';
    this.isErrorDismissed = false;
    this.notify();

    return {
      ok: false,
      profiles: [],
      error: this.lastError,
      wasLoggedOut: false,
      isProxyBlocked: false,
      errorKind: 'network',
    };
  }

  async switchProfile(profileId: string, profileName?: string): Promise<boolean> {
    if (!this.isConnected() || !profileId) return false;

    this.ensureClientConfigured();

    try {
      this.isSyncing = true;
      this.lastError = null;
      this.lastErrorKind = null;
      this.isErrorDismissed = false;
      this.lastSwitchStatus = undefined;
      this.lastSwitchErrorKind = null;
      this.notify();

      this.cancelAutoSync();

      // Best-effort flush of pending changes for the previous profile before switching
      if (this.pendingPlaybackPayload) {
        this.commitPlaybackPayload();
      }
      const prevPendingDeletions = AppStorage.getPendingSyncDeletions();
      const prevPendingMutations = AppStorage.getPendingSyncMutations();
      if (prevPendingDeletions.length > 0 || Object.keys(prevPendingMutations).length > 0) {
        try {
          const prevSupportsMalAuth = AppStorage.getSyncServerSupportsMalAuth();
          const preSwitchPayload = sanitizePushPayload(
            {
              ...prevPendingMutations,
              deletions: prevPendingDeletions,
            },
            prevSupportsMalAuth
          );
          if (
            Array.isArray(prevPendingMutations.searchHistory) ||
            prevPendingDeletions.some((d) => d.type === 'search_history')
          ) {
            preSwitchPayload.searchHistory = AppStorage.getSearchHistory();
          }
          const hasPreSwitchData = Boolean(
            (preSwitchPayload.favorites && preSwitchPayload.favorites.length > 0) ||
              (preSwitchPayload.continueWatching && preSwitchPayload.continueWatching.length > 0) ||
              (preSwitchPayload.watchHistory && preSwitchPayload.watchHistory.length > 0) ||
              (preSwitchPayload.watchProgress && preSwitchPayload.watchProgress.length > 0) ||
              (preSwitchPayload.sharedSettings && Object.keys(preSwitchPayload.sharedSettings).length > 0) ||
              (preSwitchPayload.searchHistory && preSwitchPayload.searchHistory.length > 0) ||
              preSwitchPayload.malAuth ||
              (preSwitchPayload.deletions && preSwitchPayload.deletions.length > 0)
          );
          if (hasPreSwitchData) {
            await this.client.pushDelta(preSwitchPayload);
            AppStorage.removePendingSyncDeletions(preSwitchPayload.deletions || []);
            AppStorage.removePendingSyncMutations(preSwitchPayload);
          }
        } catch {
          // Non-blocking: continue switching profile safely
        }
      }

      // 1. Switch device binding on backend (POST /api/auth/switch-profile)
      const switchRes = await this.client.switchProfile(profileId);
      const activeName = profileName || switchRes.profile?.name || 'Profilo';

      // 2. Perform complete pull (since = 0) to load fresh state for the new profile
      // Safe order: pull BEFORE clearing/mutating local MMKV state so that network failures do not corrupt data
      const pullRes = await this.client.pullDelta(0);
      const serverSupportsMalAuth = Boolean(pullRes?.deltas && 'malAuth' in pullRes.deltas);
      AppStorage.setSyncServerSupportsMalAuth(serverSupportsMalAuth);

      const existingTargetMalAuth = serverSupportsMalAuth
        ? getMalAuthSyncRecordForScope(profileId)
        : undefined;

      // 3. Clear pending mutations, deletions and known tombstones from previous profile
      AppStorage.clearPendingSyncMutations();
      AppStorage.clearPendingSyncDeletions();
      AppStorage.clearKnownTombstones();
      if (Array.isArray(pullRes.tombstones) && pullRes.tombstones.length > 0) {
        AppStorage.recordKnownTombstones(pullRes.tombstones);
      }

      // 4. Update local MMKV storage profile binding
      AppStorage.setString(StorageKeys.SYNC_PROFILE_ID, profileId);
      AppStorage.setString(StorageKeys.SYNC_PROFILE_NAME, activeName);

      // 5. Merge into an empty local state so only the new profile's items exist
      const emptyLocalState: LocalStorageState = {
        favorites: [],
        continueWatching: [],
        watchHistory: [],
        watchProgress: [],
        sharedSettings: {},
        searchHistory: [],
        ...(serverSupportsMalAuth ? { malAuth: existingTargetMalAuth } : {}),
      };
      const { state: mergedState } = mergeLocalAndRemote(emptyLocalState, pullRes);

      // 6. Save newly active profile's library to MMKV
      AppStorage.setObject(StorageKeys.FAVORITES, mergedState.favorites);
      AppStorage.setObject(StorageKeys.CONTINUE_WATCHING, mergedState.continueWatching);
      AppStorage.setObject(StorageKeys.WATCH_HISTORY, mergedState.watchHistory.slice(0, 100));

      // Clear previous watch progress entries and save new ones
      const oldProgress = AppStorage.getAllWatchProgress();
      for (const op of oldProgress) {
        AppStorage.remove(`${StorageKeys.WATCH_PROGRESS_PREFIX}${op.animeId}.${op.episodeNumber}`);
      }
      for (const p of mergedState.watchProgress) {
        AppStorage.setObject(`${StorageKeys.WATCH_PROGRESS_PREFIX}${p.animeId}.${p.episodeNumber}`, p);
      }

      AppStorage.setObject(StorageKeys.SEARCH_HISTORY, mergedState.searchHistory.slice(0, 50));
      applyMergedSharedSettings(mergedState.sharedSettings, {
        scopeId: profileId,
        notifyMalIfMissing: true,
      });
      if (serverSupportsMalAuth) {
        applyRemoteMalAuthRecordForScope(profileId, mergedState.malAuth ?? null, { notify: false });
      }

      this.setLastSyncTimestamp(pullRes.serverTime, profileId);
      AppStorage.setNumber(StorageKeys.SYNC_LAST_TIME, Date.now());
      AppStorage.notifyStorageChanged();
      MalAuthService.handleSyncScopeChanged();
      MalSyncService.handleSyncScopeChanged();

      this.isSyncing = false;
      this.lastError = null;
      this.lastErrorKind = null;
      this.isErrorDismissed = false;
      this.isAutoSyncSuppressed = false;
      this.notify();
      return true;
    } catch (err: any) {
      this.isSyncing = false;
      this.lastSwitchStatus = typeof err?.status === 'number' ? err.status : undefined;
      this.lastSwitchErrorKind = classifySyncError(err, this.lastSwitchStatus);
      this.lastError = err?.message || 'Cambio profilo fallito';
      this.lastErrorKind = this.lastSwitchErrorKind;
      this.isErrorDismissed = false;
      if (this.lastSwitchErrorKind === 'proxy_blocked') {
        this.isAutoSyncSuppressed = true;
        this.cancelAutoSync();
        this.stopPeriodicSync();
      }
      this.notify();
      return false;
    }
  }

  /**
   * Switches profile with automated retries and visual feedback.
   * Logs out only on genuine KuroTV_S authentication errors (401 JSON),
   * preserving local credentials on Cloudflare/proxy blocks (403/HTML) and offline/500 failures.
   */
  async switchProfileWithRetries(
    profileId: string,
    profileName?: string,
    maxRetries = 2,
    onRetry?: (attempt: number, maxRetries: number, error: string) => void
  ): Promise<{
    ok: boolean;
    error?: string;
    wasLoggedOut?: boolean;
    isProxyBlocked?: boolean;
    errorKind?: SyncErrorKind;
  }> {
    if (!this.isConnected() || !profileId) {
      return { ok: false, error: 'KuroSync non collegato o profilo non valido' };
    }

    let lastError = '';
    let lastStatus: number | undefined;
    let lastErrorKind: SyncErrorKind = 'network';
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      if (attempt > 0) {
        if (onRetry) {
          onRetry(attempt, maxRetries, lastError);
        }
        this.lastError = `Tentativo ${attempt}/${maxRetries}: ${lastError}`;
        this.lastErrorKind = lastErrorKind;
        this.isErrorDismissed = false;
        this.notify();
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
      const success = await this.switchProfile(profileId, profileName);
      if (success) {
        return { ok: true };
      }
      lastError = this.getStatus().lastError || 'Passaggio al profilo fallito';
      lastStatus = this.lastSwitchStatus;
      lastErrorKind = this.lastSwitchErrorKind || classifySyncError(lastError, lastStatus);
      if (lastErrorKind === 'auth' || lastErrorKind === 'proxy_blocked') {
        break;
      }
    }

    if (lastErrorKind === 'proxy_blocked') {
      return {
        ok: false,
        error: lastError,
        wasLoggedOut: false,
        isProxyBlocked: true,
        errorKind: 'proxy_blocked',
      };
    }

    if (lastErrorKind === 'auth') {
      await this.disconnect();
      return {
        ok: false,
        error: lastError || 'Sessione o token KuroSync non autorizzati',
        wasLoggedOut: true,
        isProxyBlocked: false,
        errorKind: 'auth',
      };
    }

    return {
      ok: false,
      error: lastError || 'Passaggio al profilo fallito dopo diversi tentativi',
      wasLoggedOut: false,
      isProxyBlocked: false,
      errorKind: 'network',
    };
  }

  private async handleAuthenticatedMutationError(
    err: any,
    fallbackMessage: string,
    allowLogout = true
  ): Promise<{
    error: string;
    status?: number;
    errorKind: SyncErrorKind;
    isProxyBlocked: boolean;
    wasLoggedOut: boolean;
  }> {
    const status = typeof err?.status === 'number' ? err.status : undefined;
    const error = err?.message || fallbackMessage;
    const errorKind = classifySyncError(err, status);
    if (errorKind === 'proxy_blocked') {
      this.isAutoSyncSuppressed = true;
      this.cancelAutoSync();
      this.stopPeriodicSync();
      this.lastError = error;
      this.lastErrorKind = 'proxy_blocked';
      this.isErrorDismissed = false;
      this.notify();
      return { error, status, errorKind, isProxyBlocked: true, wasLoggedOut: false };
    }
    if (allowLogout && errorKind === 'auth') {
      await this.disconnect();
      return { error, status, errorKind, isProxyBlocked: false, wasLoggedOut: true };
    }
    return { error, status, errorKind, isProxyBlocked: false, wasLoggedOut: false };
  }

  async createProfile(
    req: CreateProfileRequest,
    options?: { serverUrl?: string; deviceToken?: string }
  ): Promise<{
    ok: boolean;
    profile?: ProfileItem;
    error?: string;
    status?: number;
    wasLoggedOut?: boolean;
    isProxyBlocked?: boolean;
    errorKind?: SyncErrorKind;
  }> {
    const trimmedName = (req.name || '').trim();
    if (!trimmedName) {
      return { ok: false, error: 'Inserisci un nome per il profilo' };
    }

    const explicitToken = options?.deviceToken?.trim();
    if (explicitToken) {
      if (options?.serverUrl?.trim()) {
        this.client.setBaseUrl(options.serverUrl.trim().replace(/\/+$/, ''));
      }
      this.client.setDeviceToken(explicitToken);
    } else {
      if (!this.isConnected()) {
        return { ok: false, error: 'KuroSync non collegato' };
      }
      this.ensureClientConfigured();
    }

    try {
      const res = await this.client.createProfile({
        name: trimmedName,
        ...(req.avatarColor ? { avatarColor: req.avatarColor } : {}),
      });
      this.lastError = null;
      this.lastErrorKind = null;
      this.isErrorDismissed = false;
      this.notify();
      return { ok: true, profile: res.profile };
    } catch (err: any) {
      const handled = await this.handleAuthenticatedMutationError(
        err,
        'Impossibile creare il profilo',
        !explicitToken
      );
      this.lastError = handled.error;
      this.lastErrorKind = handled.errorKind;
      this.isErrorDismissed = false;
      this.notify();
      return { ok: false, ...handled };
    }
  }

  async createProfileAndSwitch(
    req: CreateProfileRequest,
    maxRetries = 2,
    onRetry?: (attempt: number, maxRetries: number, error: string) => void
  ): Promise<{
    ok: boolean;
    profile?: ProfileItem;
    error?: string;
    wasLoggedOut?: boolean;
    isProxyBlocked?: boolean;
    errorKind?: SyncErrorKind;
  }> {
    const createRes = await this.createProfile(req);
    if (!createRes.ok || !createRes.profile) {
      return {
        ok: false,
        error: createRes.error || 'Impossibile creare il profilo',
        wasLoggedOut: createRes.wasLoggedOut,
        isProxyBlocked: createRes.isProxyBlocked,
        errorKind: createRes.errorKind,
      };
    }

    const switchRes = await this.switchProfileWithRetries(
      createRes.profile.id,
      createRes.profile.name,
      maxRetries,
      onRetry
    );
    if (!switchRes.ok) {
      return {
        ok: false,
        profile: createRes.profile,
        error: switchRes.error || 'Profilo creato ma passaggio non riuscito',
        wasLoggedOut: switchRes.wasLoggedOut,
        isProxyBlocked: switchRes.isProxyBlocked,
        errorKind: switchRes.errorKind,
      };
    }

    return {
      ok: true,
      profile: createRes.profile,
    };
  }

  async updateProfile(
    id: string,
    req: UpdateProfileRequest
  ): Promise<{
    ok: boolean;
    profile?: ProfileItem;
    error?: string;
    status?: number;
    wasLoggedOut?: boolean;
  }> {
    if (!this.isConnected() || !id) {
      return { ok: false, error: 'KuroSync non collegato o profilo non valido' };
    }
    this.ensureClientConfigured();

    try {
      const res = await this.client.updateProfile(id, req);
      if (res.profile && AppStorage.getString(StorageKeys.SYNC_PROFILE_ID) === res.profile.id) {
        AppStorage.setString(StorageKeys.SYNC_PROFILE_NAME, res.profile.name);
        this.notify();
      }
      return { ok: true, profile: res.profile };
    } catch (err: any) {
      const handled = await this.handleAuthenticatedMutationError(
        err,
        'Impossibile aggiornare il profilo'
      );
      return { ok: false, ...handled };
    }
  }

  async deleteProfile(id: string): Promise<{
    ok: boolean;
    deletedId?: string;
    error?: string;
    status?: number;
    wasLoggedOut?: boolean;
  }> {
    if (!this.isConnected() || !id) {
      return { ok: false, error: 'KuroSync non collegato o profilo non valido' };
    }
    this.ensureClientConfigured();

    try {
      const res = await this.client.deleteProfile(id);
      return { ok: true, deletedId: res.deletedId };
    } catch (err: any) {
      const handled = await this.handleAuthenticatedMutationError(
        err,
        'Impossibile eliminare il profilo'
      );
      return { ok: false, ...handled };
    }
  }

  // --------------------------------------------------------------------------
  // Connected Devices & Web Sessions Management
  // --------------------------------------------------------------------------

  getCurrentDeviceId(): string {
    return (AppStorage.getString(StorageKeys.SYNC_DEVICE_ID) || '').trim();
  }

  async listDevices(options?: {
    profileId?: string;
    deviceType?: DeviceType;
  }): Promise<{
    ok: boolean;
    devices: DeviceItem[];
    currentDeviceId?: string;
    error?: string;
    status?: number;
    wasLoggedOut?: boolean;
  }> {
    if (!this.isConnected()) {
      return { ok: false, devices: [], error: 'KuroSync non collegato' };
    }
    this.ensureClientConfigured();

    try {
      const res = await this.client.listDevices(options);
      const devices = Array.isArray(res.devices) ? res.devices : [];
      const resolvedCurrentId =
        res.currentDeviceId || devices.find((d) => d.is_current)?.id || this.getCurrentDeviceId();
      if (resolvedCurrentId) {
        AppStorage.setString(StorageKeys.SYNC_DEVICE_ID, resolvedCurrentId);
      }
      return {
        ok: true,
        devices,
        currentDeviceId: resolvedCurrentId || undefined,
      };
    } catch (err: any) {
      const handled = await this.handleAuthenticatedMutationError(
        err,
        'Impossibile recuperare i dispositivi'
      );
      return { ok: false, devices: [], ...handled };
    }
  }

  async updateDevice(
    id: string,
    req: UpdateDeviceRequest
  ): Promise<{
    ok: boolean;
    device?: DeviceItem;
    error?: string;
    status?: number;
    wasLoggedOut?: boolean;
  }> {
    if (!this.isConnected() || !id) {
      return { ok: false, error: 'KuroSync non collegato o dispositivo non valido' };
    }
    this.ensureClientConfigured();

    try {
      const res = await this.client.updateDevice(id, req);
      return { ok: true, device: res.device };
    } catch (err: any) {
      const handled = await this.handleAuthenticatedMutationError(
        err,
        'Impossibile aggiornare il dispositivo'
      );
      return { ok: false, ...handled };
    }
  }

  async revokeDevice(id: string): Promise<{
    ok: boolean;
    revokedId?: string;
    revokedAt?: number;
    deletedId?: string;
    purged?: boolean;
    error?: string;
    status?: number;
    wasLoggedOut?: boolean;
  }> {
    if (!this.isConnected() || !id) {
      return { ok: false, error: 'KuroSync non collegato o dispositivo non valido' };
    }
    this.ensureClientConfigured();

    try {
      const res = await this.client.revokeDevice(id);
      return {
        ok: true,
        revokedId: res.revokedId,
        revokedAt: res.revokedAt,
        deletedId: res.deletedId,
        purged: res.purged,
      };
    } catch (err: any) {
      const handled = await this.handleAuthenticatedMutationError(
        err,
        'Impossibile disconnettere il dispositivo'
      );
      return { ok: false, ...handled };
    }
  }

  async deleteDevicePermanently(id: string): Promise<{
    ok: boolean;
    deletedId?: string;
    purged?: boolean;
    error?: string;
    status?: number;
    wasLoggedOut?: boolean;
  }> {
    if (!this.isConnected() || !id) {
      return { ok: false, error: 'KuroSync non collegato o dispositivo non valido' };
    }
    this.ensureClientConfigured();

    try {
      const res = await this.client.deleteDevicePermanently(id);
      return { ok: true, deletedId: res.deletedId, purged: res.purged };
    } catch (err: any) {
      const handled = await this.handleAuthenticatedMutationError(
        err,
        'Impossibile eliminare definitivamente il dispositivo'
      );
      return { ok: false, ...handled };
    }
  }

  async purgeRevokedDevices(options?: {
    profileId?: string;
    deviceType?: DeviceType;
  }): Promise<{
    ok: boolean;
    purgedCount: number;
    error?: string;
    status?: number;
    wasLoggedOut?: boolean;
  }> {
    if (!this.isConnected()) {
      return { ok: false, purgedCount: 0, error: 'KuroSync non collegato' };
    }
    this.ensureClientConfigured();

    try {
      const res = await this.client.purgeRevokedDevices(options);
      return {
        ok: true,
        purgedCount: typeof res.purgedCount === 'number' ? res.purgedCount : 0,
      };
    } catch (err: any) {
      const handled = await this.handleAuthenticatedMutationError(
        err,
        'Impossibile rimuovere i dispositivi disconnessi'
      );
      return { ok: false, purgedCount: 0, ...handled };
    }
  }

  async revokeWebSessions(req?: RevokeWebSessionsRequest): Promise<{
    ok: boolean;
    revokedCount: number;
    revokedAt?: number;
    error?: string;
    status?: number;
    wasLoggedOut?: boolean;
  }> {
    if (!this.isConnected()) {
      return { ok: false, revokedCount: 0, error: 'KuroSync non collegato' };
    }
    this.ensureClientConfigured();

    try {
      const res = await this.client.revokeWebSessions(req);
      return {
        ok: true,
        revokedCount: typeof res.revokedCount === 'number' ? res.revokedCount : 0,
        revokedAt: res.revokedAt,
      };
    } catch (err: any) {
      const handled = await this.handleAuthenticatedMutationError(
        err,
        'Impossibile disconnettere le sessioni web'
      );
      return { ok: false, revokedCount: 0, ...handled };
    }
  }

  // --------------------------------------------------------------------------
  // TV Simple-Login Pairing Approval
  // --------------------------------------------------------------------------

  async approveTvPairing(
    code: string,
    profileId?: string,
    deviceLabel?: string
  ): Promise<{ ok: boolean; deviceId?: string; message?: string }> {
    if (!this.isConnected()) {
      return { ok: false, message: 'Collega prima KuroSync sullo smartphone' };
    }

    this.ensureClientConfigured();

    let cleanCode = (code || '').trim().toUpperCase();
    // If the user pasted a verify URL like https://server/pair?code=K7X9P2
    if (code && (code.startsWith('http://') || code.startsWith('https://'))) {
      try {
        const parsed = new URL(code);
        if (parsed.origin && !this.client.getBaseUrl()) {
          this.persistServerUrl(parsed.origin);
        }
      } catch {
        // ignore
      }
    }
    if (cleanCode.includes('CODE=')) {
      const match = cleanCode.match(/CODE=([A-Z0-9]+)/i);
      if (match && match[1]) cleanCode = match[1].toUpperCase();
    }

    if (!cleanCode || cleanCode.length < 4) {
      return { ok: false, message: 'Codice di accoppiamento TV non valido' };
    }

    const currentProfileId =
      profileId || AppStorage.getString(StorageKeys.SYNC_PROFILE_ID) || 'prof-1';

    try {
      this.isSyncing = true;
      this.notify();

      const res = await this.client.approveTvPairing({
        code: cleanCode,
        profileId: currentProfileId,
        deviceLabel: deviceLabel || 'Android TV',
      });

      this.isSyncing = false;
      this.notify();
      return { ok: true, deviceId: res.deviceId };
    } catch (err: any) {
      this.isSyncing = false;
      const message = err?.message || 'Autorizzazione TV fallita';
      this.lastError = message;
      this.notify();
      return { ok: false, message };
    }
  }

  // --------------------------------------------------------------------------
  // Synchronization Core (Pull + Merge + Push)
  // --------------------------------------------------------------------------

  async performFullSync(
    forcedSince?: number,
    allowNestedSync = false,
    options?: { manual?: boolean }
  ): Promise<{
    ok: boolean;
    upserts: number;
    deletions: number;
    error?: string;
    status?: number;
    errorKind?: SyncErrorKind;
    isProxyBlocked?: boolean;
    isAuthError?: boolean;
    skipped?: boolean;
  }> {
    if (!this.isConnected()) {
      return { ok: false, upserts: 0, deletions: 0, error: 'KuroSync non collegato' };
    }

    if (!options?.manual && this.isPaused()) {
      return { ok: false, upserts: 0, deletions: 0, skipped: true };
    }

    if (!options?.manual && !allowNestedSync && this.isAutoSyncSuppressed) {
      return { ok: false, upserts: 0, deletions: 0, skipped: true };
    }

    if (options?.manual) {
      this.isAutoSyncSuppressed = false;
      this.isErrorDismissed = false;
    }

    this.ensureClientConfigured();

    if (this.isSyncing && !allowNestedSync) {
      return { ok: true, upserts: 0, deletions: 0 };
    }

    try {
      this.isSyncing = true;
      this.lastError = null;
      this.lastErrorKind = null;
      this.isErrorDismissed = false;
      this.notify();

      if (this.pendingPlaybackPayload) {
        this.commitPlaybackPayload();
      }

      const since =
        forcedSince !== undefined
          ? forcedSince
          : this.getLastSyncTimestamp();

      // 1. Pull deltas from server
      const remotePull = await this.client.pullDelta(since);
      const serverSupportsMalAuth = Boolean(remotePull?.deltas && 'malAuth' in remotePull.deltas);
      AppStorage.setSyncServerSupportsMalAuth(serverSupportsMalAuth);

      // Record incoming remote tombstones and prune superseded local mutations
      if (Array.isArray(remotePull.tombstones) && remotePull.tombstones.length > 0) {
        AppStorage.recordKnownTombstones(remotePull.tombstones);
        AppStorage.prunePendingMutationsAgainstTombstones(remotePull.tombstones);
      }

      // 2. Read local MMKV state
      const settings = AppStorage.getSettings();
      const aniSkip = AppStorage.getAniSkipSettings();
      const activeScopeId = getActiveMalProfileScope();
      const sharedSettings: Record<string, any> = {
        aniSkipSettings: aniSkip,
        endingThresholdSeconds: settings.endingThresholdSeconds,
        preferredQuality: settings.preferredQuality,
        autoplayNext: settings.autoplayNext,
        defaultServer: settings.defaultServer,
        tld: settings.tld,
        customDomain: settings.customDomain,
        historyRetentionDays: settings.historyRetentionDays,
        searchHistoryRetentionDays: settings.searchHistoryRetentionDays,
        playerTapDelayMs: settings.playerTapDelayMs,
        themeSettings: AppStorage.getThemeSettingsSnapshot(),
        notificationSettings: readNotificationSettings(),
        confirmSingleEpisodeDownload: DownloadService.getSettings().confirmSingleEpisodeDownload,
      };
      if (activeScopeId !== 'local') {
        sharedSettings.malSettings = getMalSettings(activeScopeId);
      }

      const localMalAuth = serverSupportsMalAuth
        ? getMalAuthSyncRecordForScope(activeScopeId)
        : undefined;

      const localState: LocalStorageState = {
        favorites: AppStorage.getFavorites(),
        continueWatching: AppStorage.getContinueWatching(),
        watchHistory: AppStorage.getWatchHistory(),
        watchProgress: AppStorage.getAllWatchProgress(),
        sharedSettings,
        searchHistory: AppStorage.getSearchHistory(),
        ...(serverSupportsMalAuth ? { malAuth: localMalAuth } : {}),
      };

      // 3. Merge local and remote
      const pendingDeletionsBeforeMerge = AppStorage.getPendingSyncDeletions();
      const pendingMutationsBeforeMerge = AppStorage.getPendingSyncMutations();
      const knownTombstones = AppStorage.getKnownTombstones();

      const { state: mergedState, appliedDeletions, appliedUpserts } = mergeLocalAndRemote(
        localState,
        remotePull,
        pendingDeletionsBeforeMerge,
        pendingMutationsBeforeMerge,
        knownTombstones
      );

      // 4. Save merged results atomically back to MMKV
      AppStorage.setObject(StorageKeys.FAVORITES, mergedState.favorites);
      AppStorage.setObject(StorageKeys.CONTINUE_WATCHING, mergedState.continueWatching);
      AppStorage.setObject(StorageKeys.WATCH_HISTORY, mergedState.watchHistory.slice(0, 100));

      // Purge deleted watch progress and save updated progress
      for (const t of remotePull.tombstones || []) {
        if (t.type === 'watch_progress') {
          const parts = t.key.split(':');
          if (parts.length === 2) {
            AppStorage.remove(`${StorageKeys.WATCH_PROGRESS_PREFIX}${parts[0]}.${parts[1]}`);
          }
        }
      }
      for (const p of mergedState.watchProgress) {
        AppStorage.setObject(`${StorageKeys.WATCH_PROGRESS_PREFIX}${p.animeId}.${p.episodeNumber}`, p);
      }

      AppStorage.setObject(StorageKeys.SEARCH_HISTORY, mergedState.searchHistory.slice(0, 50));

      applyMergedSharedSettings(mergedState.sharedSettings, {
        scopeId: activeScopeId,
      });
      if (serverSupportsMalAuth && activeScopeId !== 'local') {
        const malAuthChanged = applyRemoteMalAuthRecordForScope(
          activeScopeId,
          mergedState.malAuth ?? null,
          { notify: false }
        );
        if (malAuthChanged) {
          MalAuthService.handleSyncScopeChanged();
        }
      }
      AppStorage.notifyStorageChanged();

      // 5. Gather and push pending local changes
      const pendingDeletions = AppStorage.getPendingSyncDeletions();
      const pendingMutations = AppStorage.getPendingSyncMutations();

      const hasPending =
        pendingDeletions.length > 0 || Object.keys(pendingMutations).length > 0;

      // If initial bootstrap (since === 0), also push current local data to populate the profile
      let pushPayload: DeltaPushRequest;
      if (since === 0) {
        const shouldBootstrapPushMalAuth = Boolean(
          serverSupportsMalAuth &&
            mergedState.malAuth &&
            (!remotePull.deltas?.malAuth ||
              (mergedState.malAuth.updatedAt || 0) > (remotePull.deltas.malAuth.updatedAt || 0) ||
              Boolean(pendingMutations.malAuth))
        );
        pushPayload = sanitizePushPayload(
          {
            favorites: mergedState.favorites,
            continueWatching: mergedState.continueWatching,
            watchHistory: mergedState.watchHistory,
            watchProgress: mergedState.watchProgress,
            sharedSettings: mergedState.sharedSettings,
            searchHistory: mergedState.searchHistory,
            ...(shouldBootstrapPushMalAuth ? { malAuth: mergedState.malAuth } : {}),
            deletions: pendingDeletions,
          },
          serverSupportsMalAuth
        );
      } else if (hasPending) {
        const hasSearchChanges =
          Array.isArray(pendingMutations.searchHistory) ||
          pendingDeletions.some((d) => d.type === 'search_history');

        pushPayload = sanitizePushPayload(
          {
            ...pendingMutations,
            deletions: pendingDeletions,
          },
          serverSupportsMalAuth
        );
        if (hasSearchChanges) {
          pushPayload.searchHistory = mergedState.searchHistory;
        }
      } else {
        pushPayload = {};
      }

      const hasSanitizedPushData = Boolean(
        (pushPayload.favorites && pushPayload.favorites.length > 0) ||
          (pushPayload.continueWatching && pushPayload.continueWatching.length > 0) ||
          (pushPayload.watchHistory && pushPayload.watchHistory.length > 0) ||
          (pushPayload.watchProgress && pushPayload.watchProgress.length > 0) ||
          (pushPayload.sharedSettings && Object.keys(pushPayload.sharedSettings).length > 0) ||
          (pushPayload.searchHistory && pushPayload.searchHistory.length > 0) ||
          pushPayload.malAuth ||
          (pushPayload.deletions && pushPayload.deletions.length > 0)
      );

      let newServerTime = remotePull.serverTime;
      if (since === 0 || hasSanitizedPushData) {
        const pushRes = await this.client.pushDelta(pushPayload);
        if (pushRes.serverTime) {
          newServerTime = pushRes.serverTime;
        }
        AppStorage.removePendingSyncDeletions(pushPayload.deletions || []);
        AppStorage.removePendingSyncMutations(pushPayload);
      }

      this.setLastSyncTimestamp(newServerTime);
      AppStorage.setNumber(StorageKeys.SYNC_LAST_TIME, Date.now());

      this.isSyncing = false;
      this.lastError = null;
      this.lastErrorKind = null;
      this.isErrorDismissed = false;
      this.isAutoSyncSuppressed = false;
      this.notify();

      return {
        ok: true,
        upserts: appliedUpserts,
        deletions: appliedDeletions,
      };
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : undefined;
      const errorKind = classifySyncError(err, status);
      this.isSyncing = false;
      this.lastError = err?.message || 'Sincronizzazione fallita';
      this.lastErrorKind = errorKind;
      this.isErrorDismissed = false;
      if (errorKind === 'proxy_blocked') {
        this.isAutoSyncSuppressed = true;
        this.cancelAutoSync();
        this.stopPeriodicSync();
      }
      this.notify();
      return {
        ok: false,
        upserts: 0,
        deletions: 0,
        error: this.lastError || undefined,
        status,
        errorKind,
        isProxyBlocked: errorKind === 'proxy_blocked',
        isAuthError: errorKind === 'auth',
      };
    }
  }

  /**
   * Performs full synchronization with retries and visual feedback.
   * Logs out only on genuine KuroTV_S authentication failures (401 JSON);
   * fails fast without logout on Cloudflare/proxy blocks (403/HTML) and preserves local queue.
   */
  async performFullSyncWithRetries(
    maxRetries = 2,
    onRetry?: (attempt: number, maxRetries: number, error: string) => void,
    options?: { manual?: boolean }
  ): Promise<{
    ok: boolean;
    upserts: number;
    deletions: number;
    error?: string;
    wasLoggedOut?: boolean;
    isProxyBlocked?: boolean;
    errorKind?: SyncErrorKind;
    skipped?: boolean;
  }> {
    if (!this.isConnected()) {
      return { ok: false, upserts: 0, deletions: 0, error: 'KuroSync non collegato' };
    }

    if (!options?.manual && this.isBackgroundSyncSuppressed()) {
      return { ok: false, upserts: 0, deletions: 0, skipped: true, wasLoggedOut: false };
    }

    let syncRes = await this.performFullSync(undefined, false, options);
    if (syncRes.ok) {
      return syncRes;
    }

    let lastError = syncRes.error || 'Errore di sincronizzazione';
    let lastStatus: number | undefined = syncRes.status;
    let errorKind: SyncErrorKind = syncRes.errorKind || classifySyncError(lastError, lastStatus);

    // Do not waste retries or disconnect on Cloudflare / proxy / firewall blocks
    if (errorKind === 'proxy_blocked') {
      return {
        ok: false,
        upserts: 0,
        deletions: 0,
        error: lastError,
        wasLoggedOut: false,
        isProxyBlocked: true,
        errorKind: 'proxy_blocked',
      };
    }

    // If initial sync failed due to genuine KuroTV_S authentication / revoked token, disconnect immediately
    if (errorKind === 'auth') {
      await this.disconnect();
      return {
        ok: false,
        upserts: 0,
        deletions: 0,
        error: lastError,
        wasLoggedOut: true,
        isProxyBlocked: false,
        errorKind: 'auth',
      };
    }

    // If initial sync failed due to network / transient error, retry up to maxRetries times with visual feedback and delay
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      if (onRetry) {
        onRetry(attempt, maxRetries, lastError);
      }
      this.lastError = `Tentativo ${attempt}/${maxRetries}: ${lastError}`;
      this.lastErrorKind = errorKind;
      this.isErrorDismissed = false;
      this.notify();

      // Short delay between retries for network / server settling
      await new Promise((resolve) => setTimeout(resolve, 1200));

      syncRes = await this.performFullSync(undefined, false, { manual: true });
      if (syncRes.ok) {
        return syncRes;
      }
      lastError = syncRes.error || lastError;
      lastStatus = syncRes.status;
      errorKind = syncRes.errorKind || classifySyncError(lastError, lastStatus);

      if (errorKind === 'proxy_blocked') {
        return {
          ok: false,
          upserts: 0,
          deletions: 0,
          error: lastError,
          wasLoggedOut: false,
          isProxyBlocked: true,
          errorKind: 'proxy_blocked',
        };
      }

      if (errorKind === 'auth') {
        await this.disconnect();
        return {
          ok: false,
          upserts: 0,
          deletions: 0,
          error: lastError,
          wasLoggedOut: true,
          isProxyBlocked: false,
          errorKind: 'auth',
        };
      }
    }

    // After all retries failed due to network / offline / 500 error, preserve local credentials and token!
    return {
      ok: false,
      upserts: 0,
      deletions: 0,
      error: lastError || 'Impossibile connettersi a KuroSync dopo diversi tentativi',
      wasLoggedOut: false,
      isProxyBlocked: false,
      errorKind: 'network',
    };
  }

  private lastPullDeltaTime = 0;

  async pullDelta(options?: { manual?: boolean }): Promise<{
    ok: boolean;
    upserts: number;
    deletions: number;
    error?: string;
    skipped?: boolean;
  }> {
    if (!options?.manual && this.isBackgroundSyncSuppressed()) {
      return { ok: false, upserts: 0, deletions: 0, skipped: true };
    }
    this.lastPullDeltaTime = Date.now();
    return this.performFullSync(undefined, false, options);
  }

  async pullDeltaIfNeeded(
    minIntervalMs = 15000
  ): Promise<{ ok: boolean; upserts: number; deletions: number; error?: string; skipped?: boolean }> {
    if (!this.isConnected()) {
      return { ok: false, upserts: 0, deletions: 0, error: 'Non collegato' };
    }
    if (this.isBackgroundSyncSuppressed()) {
      return { ok: true, upserts: 0, deletions: 0, skipped: true };
    }
    const now = Date.now();
    if (now - this.lastPullDeltaTime < minIntervalMs) {
      return { ok: true, upserts: 0, deletions: 0 };
    }
    return this.pullDelta();
  }

  private commitPlaybackPayload(): void {
    if (!this.pendingPlaybackPayload) return;

    const p = this.pendingPlaybackPayload;
    this.pendingPlaybackPayload = null;
    this.lastPlaybackPushTime = Date.now();
    this.lastPlaybackPos = p.currentTime;

    const now = Date.now();
    const isCompleted = Boolean(
      p.isCompleted || (p.duration > 0 && p.currentTime / p.duration >= 0.9)
    );
    const percentage =
      p.duration > 0 ? Math.min(100, Math.round((p.currentTime / p.duration) * 100)) : 0;

    const watchProgressItem: WatchProgressItem = {
      animeId: p.animeId,
      animeTitle: p.animeTitle || p.title || 'Anime',
      thumbnail: p.thumbnail || '',
      episodeId: p.episodeId || '',
      episodeNumber: p.episodeNumber,
      totalEpisodes: p.totalEpisodes,
      currentTime: p.currentTime,
      duration: p.duration,
      percentage,
      isCompleted,
      updatedAt: now,
      dataId: p.dataId,
      serverId: p.serverId,
    };
    AppStorage.recordSyncMutation('watchProgress', watchProgressItem);

    if (AppStorage.isHistoryEnabled()) {
      const historyItem: WatchHistoryItem = {
        animeId: p.animeId,
        title: p.animeTitle || p.title || 'Anime',
        thumbnail: p.thumbnail || '',
        episodeId: p.episodeId || '',
        episodeNumber: p.episodeNumber,
        position: p.currentTime,
        duration: p.duration,
        progressPercent: percentage,
        isCompleted,
        updatedAt: now,
        dataId: p.dataId,
        serverId: p.serverId,
      };
      AppStorage.recordSyncMutation('watchHistory', historyItem);
    }

    const isConcluded = Boolean(isCompleted && !p.nextEpisode && !p.isOngoing);
    if (isConcluded) {
      AppStorage.recordSyncDeletion('continue_watching', p.animeId);
    } else {
      const currentCw = AppStorage.getContinueWatching().find((c) => c.animeId === p.animeId);
      if (currentCw) {
        AppStorage.recordSyncMutation('continueWatching', currentCw);
      }
    }
  }

  async pushPending(
    force = false,
    options?: { manual?: boolean }
  ): Promise<{
    ok: boolean;
    error?: string;
    skipped?: boolean;
    errorKind?: SyncErrorKind;
    isProxyBlocked?: boolean;
  }> {
    this.cancelAutoSync();
    this.ensureClientConfigured();
    if (!this.isConnected()) return { ok: false, error: 'Non collegato' };

    // Atomically commit any pending playback progress into pending mutations even when paused/suppressed
    if (this.pendingPlaybackPayload) {
      this.commitPlaybackPayload();
    }

    if (!options?.manual && this.isBackgroundSyncSuppressed()) {
      this.notify();
      return { ok: true, skipped: true };
    }

    if (this.isSyncing) return { ok: true };

    const pendingDeletions = AppStorage.getPendingSyncDeletions();
    const pendingMutations = AppStorage.getPendingSyncMutations();

    if (!force && pendingDeletions.length === 0 && Object.keys(pendingMutations).length === 0) {
      return { ok: true };
    }

    try {
      this.isSyncing = true;
      this.notify();

      const hasSearchChanges =
        Array.isArray(pendingMutations.searchHistory) ||
        pendingDeletions.some((d) => d.type === 'search_history');

      const serverSupportsMalAuth = AppStorage.getSyncServerSupportsMalAuth();
      const pushPayload: DeltaPushRequest = sanitizePushPayload(
        {
          ...pendingMutations,
          deletions: pendingDeletions,
        },
        serverSupportsMalAuth
      );

      if (hasSearchChanges) {
        pushPayload.searchHistory = AppStorage.getSearchHistory();
      }

      const hasSanitizedContent = Boolean(
        (pushPayload.favorites && pushPayload.favorites.length > 0) ||
          (pushPayload.continueWatching && pushPayload.continueWatching.length > 0) ||
          (pushPayload.watchHistory && pushPayload.watchHistory.length > 0) ||
          (pushPayload.watchProgress && pushPayload.watchProgress.length > 0) ||
          (pushPayload.sharedSettings && Object.keys(pushPayload.sharedSettings).length > 0) ||
          (pushPayload.searchHistory && pushPayload.searchHistory.length > 0) ||
          pushPayload.malAuth ||
          (pushPayload.deletions && pushPayload.deletions.length > 0)
      );

      if (!force && !hasSanitizedContent) {
        return { ok: true };
      }

      await this.client.pushDelta(pushPayload);

      AppStorage.removePendingSyncDeletions(pushPayload.deletions || []);
      AppStorage.removePendingSyncMutations(pushPayload);
      AppStorage.setNumber(StorageKeys.SYNC_LAST_TIME, Date.now());
      this.lastError = null;
      this.lastErrorKind = null;
      this.isErrorDismissed = false;
      this.isAutoSyncSuppressed = false;
      return { ok: true };
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : undefined;
      const errorKind = classifySyncError(err, status);
      this.lastError = err?.message || 'Invio modifiche fallito';
      this.lastErrorKind = errorKind;
      this.isErrorDismissed = false;
      if (errorKind === 'proxy_blocked') {
        this.isAutoSyncSuppressed = true;
        this.cancelAutoSync();
        this.stopPeriodicSync();
      }
      return {
        ok: false,
        error: err?.message,
        errorKind,
        isProxyBlocked: errorKind === 'proxy_blocked',
      };
    } finally {
      this.isSyncing = false;
      this.notify();
    }
  }

  // --------------------------------------------------------------------------
  // Playback Debouncing (45-60s) & Immediate Flush
  // --------------------------------------------------------------------------

  async recordPlaybackProgress(
    payload: SaveProgressPayload & {
      currentTime: number;
      duration: number;
      isCompleted?: boolean;
    },
    immediate = false
  ): Promise<void> {
    if (!this.isConnected()) return;

    this.pendingPlaybackPayload = payload;
    const now = Date.now();
    const pos = payload.currentTime;

    if (this.lastPlaybackPushTime === 0) {
      this.lastPlaybackPushTime = now;
      this.lastPlaybackPos = pos;
    }

    const posChanged = Math.abs(pos - this.lastPlaybackPos) >= 2;
    const timeSinceLastPush = now - this.lastPlaybackPushTime;

    if (immediate || payload.isCompleted || (posChanged && timeSinceLastPush >= 45000)) {
      await this.flushPlaybackProgress();
    }
  }

  async flushPlaybackProgress(): Promise<void> {
    if (!this.isConnected() || !this.pendingPlaybackPayload) return;
    this.commitPlaybackPayload();
    await this.pushPending(true);
  }
}

export const SyncManager = new SyncManagerClass();
