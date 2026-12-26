import * as WebBrowser from 'expo-web-browser';
import { AppStorage, StorageKeys } from '../../src/services/storage/app-storage';
import {
  MalAuthService,
  MalClient,
  MalSyncService,
  getMalScopedKey,
  setMalScraperAdapterForTest,
} from '../../src/services/mal';
import { SyncManager } from '../../src/services/sync/sync-manager';
import type { AnimeDetail } from '../../src/types';

export const TEST_CLIENT_ID = 'testclientid1234567890abcdef1234';

export function resetMalTestEnvironment(): void {
  MalAuthService.setHttpClientForTest(null);
  MalClient.setAxiosInstanceForTest(null);
  setMalScraperAdapterForTest(null);
  if (typeof (WebBrowser as any).setMockOpenAuthSessionHandler === 'function') {
    (WebBrowser as any).setMockOpenAuthSessionHandler(null);
  }
  MalSyncService.clearSessionAutoSyncCacheForTest();
  MalAuthService.logout();
  SyncManager.cancelAutoSync();
  SyncManager.stopPeriodicSync();

  AppStorage.remove(StorageKeys.SYNC_SERVER_URL);
  AppStorage.remove('sync.server_url_backup');
  AppStorage.remove(StorageKeys.SYNC_DEVICE_TOKEN);
  AppStorage.remove(StorageKeys.SYNC_DEVICE_ID);
  AppStorage.remove(StorageKeys.SYNC_PROFILE_ID);
  AppStorage.remove(StorageKeys.SYNC_PROFILE_NAME);
  AppStorage.remove(StorageKeys.SYNC_IS_ENABLED);
  AppStorage.remove(StorageKeys.SYNC_LAST_TIMESTAMP);
  AppStorage.remove('sync.last_timestamp.prof-1');
  AppStorage.remove('sync.last_timestamp.prof-2');
  AppStorage.remove('sync.last_timestamp.prof-sync');
  AppStorage.remove(StorageKeys.SYNC_SERVER_SUPPORTS_MAL_AUTH);
  AppStorage.clearKnownTombstones();

  for (const scope of ['local', 'prof-1', 'prof-2', 'prof-sync']) {
    AppStorage.remove(getMalScopedKey(StorageKeys.MAL_CLIENT_ID, scope));
    AppStorage.remove(getMalScopedKey(StorageKeys.MAL_SETTINGS, scope));
    AppStorage.remove(getMalScopedKey(StorageKeys.MAL_IGNORED_ANIME_IDS, scope));
    AppStorage.remove(getMalScopedKey(StorageKeys.MAL_WATCHED_HIGHWATER, scope));
    AppStorage.remove(getMalScopedKey(StorageKeys.MAL_PENDING_UPDATES, scope));
    AppStorage.remove(getMalScopedKey(StorageKeys.MAL_LIST_CACHE, scope));
    AppStorage.remove(getMalScopedKey(StorageKeys.MAL_LAST_SYNC_TIME, scope));
    AppStorage.remove(getMalScopedKey(StorageKeys.MAL_OAUTH_PENDING, scope));
    AppStorage.remove(getMalScopedKey(StorageKeys.MAL_AUTH_SESSION, scope));
    if (scope !== 'local') {
      AppStorage.remove(`${StorageKeys.MAL_ID_MAP}.byMalId.p.${scope}`);
    }
  }
  AppStorage.remove(StorageKeys.MAL_ID_MAP);

  AppStorage.remove(StorageKeys.CONTINUE_WATCHING);
  AppStorage.clearWatchHistory();
  AppStorage.clearKnownTombstones();
  AppStorage.setObject(StorageKeys.FAVORITES, []);
  AppStorage.remove(StorageKeys.SYNC_PENDING_MUTATIONS);
  AppStorage.remove(StorageKeys.SYNC_PENDING_DELETIONS);
  MalAuthService.handleSyncScopeChanged();
  MalSyncService.handleSyncScopeChanged();
}

export function makeFakeMalEntry(overrides: {
  malId: number;
  title: string;
  status?: 'watching' | 'plan_to_watch' | 'completed' | 'on_hold' | 'dropped';
  watchedEpisodes?: number;
  numEpisodes?: number;
  mediaStatus?: string;
  score?: number;
}) {
  return {
    malId: overrides.malId,
    title: overrides.title,
    status: overrides.status ?? 'watching',
    watchedEpisodes: overrides.watchedEpisodes ?? 0,
    numEpisodes: overrides.numEpisodes ?? 0,
    mediaStatus: overrides.mediaStatus,
    score: overrides.score ?? 0,
  };
}

export function makeFakeDetail(overrides: Partial<AnimeDetail> & { id: string; title: string }): AnimeDetail {
  return {
    id: overrides.id,
    title: overrides.title,
    image: overrides.image || 'https://example.com/poster.jpg',
    thumbnail: overrides.thumbnail || 'https://example.com/poster.jpg',
    description: overrides.description || '',
    genres: overrides.genres || [],
    link: overrides.link || `https://example.com/play/${overrides.id}`,
    episodes: overrides.episodes || [],
    malId: overrides.malId,
    anilistId: overrides.anilistId,
    totalEpisodes: overrides.totalEpisodes,
    status: overrides.status,
    state: overrides.state,
    audio: overrides.audio,
  };
}

