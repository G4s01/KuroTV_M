import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import {
  compareSemver,
  isUpdateAvailable,
  validateManifest,
  getManifestUrl,
  getDeviceSupportedAbis,
  selectApkForDevice,
  DEFAULT_MANIFEST_URL,
} from '../../src/services/updater/updater-service';
import {
  oledTheme,
  darkTheme,
  lightTheme,
  breakpoints,
  applyPikachuTheme,
  applyOrchidTheme,
  applyRainbowTheme,
  applyThemeFamily,
  resetThemeToDefaults,
  StyleSheet,
  UnistylesRuntime,
  ThemeProvider,
  useTheme,
  useUnistyles,
  useStyles,
  mq,
  ColorScheme,
  Orientation,
} from '../../src/theme/unistyles';
import {
  AppStorage,
  StorageKeys,
  DEFAULT_PLAYER_TAP_DELAY_MS,
  PLAYER_TAP_DELAY_VALUES,
  hasReachedEpisodeCompletionThreshold,
  normalizePlayerTapDelayMs,
  parseWatchItemCompoundKey,
} from '../../src/services/storage/index';
import { scraperConfig } from '../../src/services/scraper/config';
import { ProviderRegistry } from '../../src/services/scraper/registry';
import {
  PlayerHeader,
  PlayerTimeline,
  PlayerFooter,
  PlayerEpisodesCarouselSheet,
  PlayerInfoSheet,
  formatTime,
  formatDeltaTime,
  getAniSkipChapterBadge,
  computeTimelineChapters,
  findChapterAtTime,
  resolvePlayingChangeState,
  resolveStatusChangeState,
  syncPlayerSnapshot,
  evaluatePlaybackStall,
  STALL_BUFFERING_THRESHOLD_MS,
  STALL_SOFT_KICK_THRESHOLD_MS,
  STALL_MANUAL_RELOAD_THRESHOLD_MS,
  STALL_AUTO_RELOAD_THRESHOLD_MS,
  computeVerticalGestureTravelRange,
  computeSystemVolumeGesture,
  computeWindowBrightnessGesture,
  DOUBLE_TAP_WINDOW_MS,
  CENTER_PLAY_BUTTON_SIZE,
  CENTER_PLAY_EXCLUSION_WIDTH,
  resolveTapSide,
  resolveTapZone,
  resolvePlayerTapAction,
  resolveOverlayBackgroundTapAction,
} from '../../src/components/player/index';
import {
  AnimeHeaderBackdrop,
  AnimeSynopsis,
  AnimeInfoTable,
  AnimeControlsBar,
  resolveAnimePlayTarget,
  findEpisodeByDeepLinkToken,
} from '../../src/components/anime/index';
import {
  HistorySlider,
  UpdateModal,
  BatteryOptimizationModal,
  AniSkipSlider,
  AniSkipDurationSlider,
  ANISKIP_DURATION_STEPS,
  PlayerTapDelaySlider,
  PLAYER_TAP_DELAY_STEPS,
  formatAniSkipAutoDescription,
  formatAniSkipManualDescription,
} from '../../src/components/index';
import { UpdateStore, usePendingUpdate } from '../../src/services/updater/index';
import { BatteryService, BatteryStore } from '../../src/services/battery/index';
import { parseDetailPage } from '../../src/services/scraper/parsers/detail.parser';
import { CURRENT_CHANGELOG, formatChangelog } from '../../src/constants/changelog';
import { computeResponsiveLayout } from '../../src/hooks/useResponsiveLayout';
import {
  ENDING_COINCIDE_END_THRESHOLD_SECONDS,
  isEndingSkipType,
  doesEndingCoincideWithEnd,
  computeAniSkipOverlayState,
} from '../../src/services/aniskip/index';
import type { AniSkipResult, AniSkipSettings } from '../../src/types/index';
import type { LocalStorageState, RemotePullResponse } from '../../src/services/sync/index';
import {
  SyncManager,
  DEFAULT_SYNC_SERVER_URL,
  KUROSYNC_GITHUB_REPO_URL,
  isAnimeWorldDeepLink,
  parseAnimeWorldDeepLink,
  parseKuroSyncDeepLink,
  isKuroSyncActionDeepLink,
  resolveSystemDeepLinkPath,
  KuroSyncClient,
  mergeLocalAndRemote,
  getDeviceName,
  getDeviceMetadata,
} from '../../src/services/sync/index';
import { redirectSystemPath } from '../../app/+native-intent';
import {
  BatterySettingsCard,
  SyncSettingsCard,
  SyncDevicesCard,
  groupAndSortDevices,
  computeDeviceSummaryCounts,
  getOtherActiveDevices,
  SyncConnectModal,
  AuthorizeTvModal,
  SyncProfileModal,
  ProfileColorPicker,
  PROFILE_AVATAR_COLORS,
  QrScannerModal,
} from '../../src/components/settings/index';
import { getContrastTextColor } from '../../src/theme/colorUtils';

export async function runKuroSyncCoreTests(): Promise<void> {
  // -----------------------------------------------------------------------------
  // 25. Verifica Sincronizzazione Self-Hosted KuroSync (KuroTV_S, MMKV Storage Bridge, Debounce & TV Pairing)
  // -----------------------------------------------------------------------------
  console.log('\n[25/25] Verifica Sincronizzazione Self-Hosted KuroSync (KuroTV_S, MMKV Storage Bridge, Debounce & TV Pairing)...');

  // 1. Deep-link URL scheme parsing (kurosync://connect?url=...&token=...&profile=...)
  const validDeepLink = 'kurosync://connect?url=' + encodeURIComponent('https://my-sync.workers.dev') + '&token=' + encodeURIComponent('token-abc-123') + '&profile=' + encodeURIComponent('prof-primary');
  const parsedLink = parseKuroSyncDeepLink(validDeepLink);
  assert(parsedLink !== null, 'Il parser deep-link deve riconoscere kurosync://');
  assert.strictEqual(parsedLink?.url, 'https://my-sync.workers.dev', 'URL del server estratto correttamente');
  assert.strictEqual(parsedLink?.token, 'token-abc-123', 'Token estratto correttamente');
  assert.strictEqual(parsedLink?.profile, 'prof-primary', 'Profilo estratto correttamente');

  const noProfileLink = 'kurosync://connect?url=' + encodeURIComponent('https://my-sync.workers.dev') + '&token=' + encodeURIComponent('tok-xyz');
  const parsedNoProfile = parseKuroSyncDeepLink(noProfileLink);
  assert(parsedNoProfile !== null);
  assert.strictEqual(parsedNoProfile?.token, 'tok-xyz');
  assert.strictEqual(parsedNoProfile?.profile, undefined);

  const invalidLink = 'https://google.com/search?q=kurotv';
  assert.strictEqual(parseKuroSyncDeepLink(invalidLink), null, 'Link non inerenti devono restituire null');

  const tvPairSchemeLink = 'kurosync://pair?code=K7X9P2';
  const parsedTvScheme = parseKuroSyncDeepLink(tvPairSchemeLink);
  assert(parsedTvScheme !== null, 'Il parser deep-link deve riconoscere kurosync://pair');
  assert.strictEqual(parsedTvScheme?.code, 'K7X9P2', 'Codice TV K7X9P2 estratto da kurosync://pair');

  const tvPairWebLink = 'https://my-sync.workers.dev/pair?code=ABC123';
  const parsedTvWeb = parseKuroSyncDeepLink(tvPairWebLink);
  assert(parsedTvWeb !== null, 'Il parser deep-link deve riconoscere link web /pair?code=');
  assert.strictEqual(parsedTvWeb?.code, 'ABC123', 'Codice TV ABC123 estratto da link web');
  assert.strictEqual(parsedTvWeb?.url, 'https://my-sync.workers.dev', 'URL estratto da origin di link web /pair');

  const webConsoleLink = 'https://my-sync.workers.dev/connect?token=xyz';
  const parsedWebConsole = parseKuroSyncDeepLink(webConsoleLink);
  assert(parsedWebConsole !== null, 'Il parser deep-link deve riconoscere link web console /connect?token=');
  assert.strictEqual(parsedWebConsole?.url, 'https://my-sync.workers.dev', 'URL del server estratto da origin del link web console');
  assert.strictEqual(parsedWebConsole?.token, 'xyz', 'Token estratto dal link web console');

  const jsonQrPayload = JSON.stringify({ url: 'https://my-sync.workers.dev', token: 'json-token-999', profile: 'prof-2' });
  const parsedJson = parseKuroSyncDeepLink(jsonQrPayload);
  assert(parsedJson !== null, 'Il parser deep-link deve supportare codici QR in formato JSON');
  assert.strictEqual(parsedJson?.url, 'https://my-sync.workers.dev');
  assert.strictEqual(parsedJson?.token, 'json-token-999');
  assert.strictEqual(parsedJson?.profile, 'prof-2');

  const jsonTvCode = JSON.stringify({ code: 'TVCODE' });
  const parsedJsonTv = parseKuroSyncDeepLink(jsonTvCode);
  assert(parsedJsonTv !== null);
  assert.strictEqual(parsedJsonTv?.code, 'TVCODE');

  // 2. Pure Merge Engine Tests (mergeLocalAndRemote)
  // Case A: Tombstone Dominance for Favorites and Continue Watching
  const localFavItem = {
    id: 'fav-anime-1',
    title: 'Demon Slayer',
    thumbnail: 'https://example.com/thumb.jpg',
    genres: ['Action'],
    link: '/anime/fav-anime-1',
    updatedAt: 1000,
  };
  const localCwItem = {
    animeId: 'cw-anime-1',
    title: 'Demon Slayer',
    thumbnail: 'https://example.com/thumb.jpg',
    episodeId: 'ep-10',
    episodeNumber: 10,
    position: 300,
    duration: 1400,
    percentage: 21,
    updatedAt: 1000,
    isCaughtUp: false,
  };

  const mergeTombstoneResult = mergeLocalAndRemote(
    {
      favorites: [localFavItem],
      continueWatching: [localCwItem],
      watchHistory: [],
      watchProgress: [],
      sharedSettings: {},
      searchHistory: [{ query: 'NARUTO', timestamp: 1000 }],
    },
    {
      serverTime: 2000,
      deltas: {
        favorites: [],
        continueWatching: [],
        watchHistory: [],
        watchProgress: [],
        sharedSettings: {},
        searchHistory: [],
      },
      tombstones: [
        { type: 'favorite', key: 'fav-anime-1', deletedAt: 1500 },
        { type: 'continue_watching', key: 'cw-anime-1', deletedAt: 1500 },
        { type: 'search_history', key: 'NARUTO', deletedAt: 1500 },
      ],
    }
  );
  assert.strictEqual(mergeTombstoneResult.state.favorites.length, 0, 'Il preferito con tombstone deve essere eliminato');
  assert.strictEqual(mergeTombstoneResult.state.continueWatching.length, 0, 'Il continue watching con tombstone deve essere eliminato');
  assert.strictEqual(mergeTombstoneResult.state.searchHistory.length, 0, 'La ricerca con tombstone deve essere eliminata');
  assert(mergeTombstoneResult.appliedDeletions >= 3, 'Tombstones applicati con successo');

  // Case B: Continue Watching Episode Regression Prevention (Local Ahead)
  const localAheadCw = {
    animeId: 'anime-ahead-1',
    title: 'One Piece',
    thumbnail: 'https://example.com/op.jpg',
    episodeId: 'ep-13',
    episodeNumber: 13,
    position: 120,
    duration: 1440,
    percentage: 8,
    updatedAt: 2000,
    isCaughtUp: false,
  };
  const remoteBehindCw = {
    animeId: 'anime-ahead-1',
    title: 'One Piece',
    thumbnail: 'https://example.com/op.jpg',
    episodeId: 'ep-12',
    episodeNumber: 12,
    position: 1400,
    duration: 1440,
    percentage: 97,
    updatedAt: 2500,
    isCaughtUp: true, // Stale isCaughtUp from older episode
  };

  const mergeRegressionResult = mergeLocalAndRemote(
    {
      favorites: [],
      continueWatching: [localAheadCw],
      watchHistory: [],
      watchProgress: [],
      sharedSettings: {},
      searchHistory: [],
    },
    {
      serverTime: 3000,
      deltas: {
        favorites: [],
        continueWatching: [remoteBehindCw],
        watchHistory: [],
        watchProgress: [],
        sharedSettings: {},
        searchHistory: [],
      },
      tombstones: [],
    }
  );
  assert.strictEqual(mergeRegressionResult.state.continueWatching.length, 1);
  const mergedCwAhead = mergeRegressionResult.state.continueWatching[0];
  assert.strictEqual(mergedCwAhead.episodeNumber, 13, 'Non deve regredire all episodio 12 remoto');
  assert.strictEqual(mergedCwAhead.isCaughtUp, false, 'Non deve ereditare isCaughtUp dall episodio 12 obsoleto');

  // Case C: Continue Watching Advance Progression (Remote Ahead)
  const localBehindCw = { ...localAheadCw, episodeNumber: 13, isCaughtUp: false };
  const remoteAheadCw = {
    ...localAheadCw,
    episodeId: 'ep-14',
    episodeNumber: 14,
    position: 0,
    percentage: 0,
    updatedAt: 3000,
    isCaughtUp: true,
  };

  const mergeAdvanceResult = mergeLocalAndRemote(
    {
      favorites: [],
      continueWatching: [localBehindCw],
      watchHistory: [],
      watchProgress: [],
      sharedSettings: {},
      searchHistory: [],
    },
    {
      serverTime: 4000,
      deltas: {
        favorites: [],
        continueWatching: [remoteAheadCw],
        watchHistory: [],
        watchProgress: [],
        sharedSettings: {},
        searchHistory: [],
      },
      tombstones: [],
    }
  );
  const mergedCwAdvance = mergeAdvanceResult.state.continueWatching[0];
  assert.strictEqual(mergedCwAdvance.episodeNumber, 14, 'Deve avanzare all episodio 14 remoto');
  assert.strictEqual(mergedCwAdvance.isCaughtUp, true, 'Deve ereditare lo stato IN PARI dall episodio 14');

  // Case D: Timeline Progress Safeguard (Same Episode: Max Position & Percentage)
  const localEp1Progress = {
    animeId: 'anime-safeguard-1',
    animeTitle: 'Solo Leveling',
    thumbnail: '',
    episodeId: 'ep-1',
    episodeNumber: 1,
    currentTime: 500,
    duration: 1440,
    percentage: 35,
    isCompleted: false,
    updatedAt: 2000,
  };
  const remoteEp1Progress = {
    animeId: 'anime-safeguard-1',
    animeTitle: 'Solo Leveling',
    thumbnail: '',
    episodeId: 'ep-1',
    episodeNumber: 1,
    currentTime: 300,
    duration: 1440,
    percentage: 21,
    isCompleted: false,
    updatedAt: 2500, // Newer timestamp but smaller progress!
  };

  const mergeProgressResult = mergeLocalAndRemote(
    {
      favorites: [],
      continueWatching: [],
      watchHistory: [],
      watchProgress: [localEp1Progress],
      sharedSettings: {},
      searchHistory: [],
    },
    {
      serverTime: 3000,
      deltas: {
        favorites: [],
        continueWatching: [],
        watchHistory: [],
        watchProgress: [remoteEp1Progress],
        sharedSettings: {},
        searchHistory: [],
      },
      tombstones: [],
    }
  );
  const mergedProgress = mergeProgressResult.state.watchProgress[0];
  assert.strictEqual(mergedProgress.currentTime, 500, 'Timeline Progress Safeguard: deve preservare la posizione maggiore');
  assert.strictEqual(mergedProgress.percentage, 35, 'Timeline Progress Safeguard: deve preservare la percentuale maggiore');

  // Case E: Merge Sorting Order (Newest updatedAt / timestamp First)
  const olderCw = { ...localCwItem, animeId: 'older-cw', updatedAt: 1000 };
  const newerRemoteCw = { ...localCwItem, animeId: 'newer-cw', updatedAt: 5000 };
  const mergeSortResult = mergeLocalAndRemote(
    {
      favorites: [
        { ...localFavItem, id: 'fav-old', updatedAt: 1000 },
      ],
      continueWatching: [olderCw],
      watchHistory: [
        { animeId: 'a1', episodeNumber: 1, episodeId: 'e1', title: 'A', thumbnail: '', position: 0, duration: 100, progressPercent: 0, isCompleted: false, updatedAt: 1000 },
      ],
      watchProgress: [],
      sharedSettings: {},
      searchHistory: [{ query: 'OLD_SEARCH', timestamp: 1000 }],
    },
    {
      serverTime: 6000,
      deltas: {
        favorites: [
          { ...localFavItem, id: 'fav-new', updatedAt: 5000 },
        ],
        continueWatching: [newerRemoteCw],
        watchHistory: [
          { animeId: 'a2', episodeNumber: 1, episodeId: 'e2', title: 'B', thumbnail: '', position: 0, duration: 100, progressPercent: 0, isCompleted: false, updatedAt: 5000 },
        ],
        watchProgress: [],
        sharedSettings: {},
        searchHistory: [{ query: 'NEW_SEARCH', timestamp: 5000 }],
      },
      tombstones: [],
    }
  );
  assert.strictEqual(mergeSortResult.state.continueWatching[0].animeId, 'newer-cw', 'Continue watching deve essere ordinato con il più recente in testa');
  assert.strictEqual(mergeSortResult.state.watchHistory[0].animeId, 'a2', 'Watch history deve essere ordinata con il più recente in testa');
  assert.strictEqual(mergeSortResult.state.favorites[0].id, 'fav-new', 'Favorites deve essere ordinato con il più recente in testa');
  assert.strictEqual(mergeSortResult.state.searchHistory[0].query, 'NEW_SEARCH', 'Search history deve essere ordinata con la più recente in testa');

  // 3. Storage Bridge with MMKV (app-storage.ts)
  AppStorage.clearPendingSyncDeletions();
  AppStorage.clearPendingSyncMutations();
  assert.strictEqual(AppStorage.getPendingSyncDeletions().length, 0);

  // Test tombstone generation on favorite removal
  const testSyncAnime = {
    id: 'sync-anime-fav',
    title: 'Bleach',
    thumbnail: 'https://example.com/bleach.jpg',
    genres: ['Action'],
    link: '/anime/bleach',
  };
  AppStorage.toggleFavorite(testSyncAnime); // Added
  const mutationsAfterFavAdd = AppStorage.getPendingSyncMutations();
  assert(Array.isArray(mutationsAfterFavAdd.favorites), 'Aggiunta ai preferiti deve accodare una mutation');
  assert(mutationsAfterFavAdd.favorites.some((f: any) => f.id === 'sync-anime-fav'));

  AppStorage.toggleFavorite(testSyncAnime); // Removed
  const deletionsAfterFavRemove = AppStorage.getPendingSyncDeletions();
  assert(deletionsAfterFavRemove.some((d) => d.type === 'favorite' && d.key === 'sync-anime-fav'), 'Rimozione dai preferiti deve generare tombstone favorite');

  // Test tombstone generation on continue watching removal
  AppStorage.removeContinueWatching('anime-cw-del');
  const deletionsAfterCw = AppStorage.getPendingSyncDeletions();
  assert(deletionsAfterCw.some((d) => d.type === 'continue_watching' && d.key === 'anime-cw-del'), 'Rimozione da continue watching deve generare tombstone continue_watching');

  // Test tombstone generation on watch history removal
  AppStorage.removeWatchHistoryItem('anime-hist-del', 'ep-5', 5);
  const deletionsAfterHist = AppStorage.getPendingSyncDeletions();
  assert(deletionsAfterHist.some((d) => d.type === 'watch_history' && d.key === 'anime-hist-del:5'), 'Rimozione cronologia deve generare tombstone watch_history');
  assert(deletionsAfterHist.some((d) => d.type === 'watch_progress' && d.key === 'anime-hist-del:5'), 'Rimozione cronologia deve generare tombstone watch_progress');

  // Test tombstone generation on search history removal
  AppStorage.removeSearchHistoryItem('ATTACK ON TITAN');
  const deletionsAfterSearch = AppStorage.getPendingSyncDeletions();
  assert(deletionsAfterSearch.some((d) => d.type === 'search_history' && d.key === 'ATTACK ON TITAN'), 'Rimozione ricerca deve generare tombstone search_history');

  // Test progress saving and mutation queuing
  AppStorage.saveWatchProgress({
    animeId: 'sync-progress-anime',
    animeTitle: 'Frieren',
    episodeId: 'ep-1',
    episodeNumber: 1,
    currentTime: 100,
    duration: 1400,
  });
  const mutationsAfterProgress = AppStorage.getPendingSyncMutations();
  assert(Array.isArray(mutationsAfterProgress.watchProgress), 'Salvataggio progresso deve accodare watchProgress');
  assert(mutationsAfterProgress.watchProgress.some((wp: any) => wp.animeId === 'sync-progress-anime'));

  const allWatchProgress = AppStorage.getAllWatchProgress();
  assert(allWatchProgress.some((wp) => wp.animeId === 'sync-progress-anime'), 'getAllWatchProgress deve recuperare gli elementi da user.progress.*');

  // Test queue reconciliation: re-adding favorite clears deletion tombstone
  AppStorage.clearPendingSyncDeletions();
  AppStorage.clearPendingSyncMutations();
  AppStorage.recordSyncDeletion('favorite', 're-add-anime');
  assert.strictEqual(AppStorage.getPendingSyncDeletions().length, 1);
  AppStorage.recordSyncMutation('favorites', { id: 're-add-anime', title: 'ReAdd', thumbnail: '', genres: [], link: '' });
  assert.strictEqual(AppStorage.getPendingSyncDeletions().length, 0, 'La ri-aggiunta deve cancellare il tombstone pendente');
  assert.strictEqual(AppStorage.getPendingSyncMutations().favorites.length, 1, 'La ri-aggiunta deve accodare la mutation');

  // Test queue reconciliation: deleting item clears pending mutation
  AppStorage.recordSyncDeletion('favorite', 're-add-anime');
  assert.strictEqual(AppStorage.getPendingSyncDeletions().length, 1, 'Cancellazione deve accodare tombstone');
  assert.strictEqual((AppStorage.getPendingSyncMutations().favorites || []).length, 0, 'Cancellazione deve rimuovere la mutation pendente');

  // Test wildcard history deletion generates watch_progress tombstones for non-ContinueWatching episodes
  AppStorage.saveWatchProgress({
    animeId: 'wildcard-test-anime',
    animeTitle: 'Wildcard Title',
    episodeId: 'ep-1',
    episodeNumber: 1,
    currentTime: 50,
    duration: 1400,
  });
  AppStorage.saveWatchProgress({
    animeId: 'wildcard-test-anime',
    animeTitle: 'Wildcard Title',
    episodeId: 'ep-2',
    episodeNumber: 2,
    currentTime: 80,
    duration: 1400,
  });
  AppStorage.clearPendingSyncDeletions();
  AppStorage.removeWatchHistoryItem('wildcard-test-anime'); // Wildcard removal while Ep 2 is in Continue Watching
  const wildcardDelsWhileCw = AppStorage.getPendingSyncDeletions();
  assert(wildcardDelsWhileCw.some((d) => d.type === 'watch_progress' && d.key === 'wildcard-test-anime:1'), 'Wildcard deletion deve generare tombstone progress per ep 1');
  assert(!wildcardDelsWhileCw.some((d) => d.type === 'continue_watching' && d.key === 'wildcard-test-anime'), 'Wildcard history deletion NON deve rimuovere continue_watching');
  assert(AppStorage.getContinueWatching().some((c) => c.animeId === 'wildcard-test-anime' && c.episodeNumber === 2), 'Continue Watching Ep 2 deve rimanere intatto');

  AppStorage.removeContinueWatching('wildcard-test-anime');
  AppStorage.clearPendingSyncDeletions();
  AppStorage.removeWatchHistoryItem('wildcard-test-anime'); // Wildcard removal when no longer in Continue Watching
  const wildcardDels = AppStorage.getPendingSyncDeletions();
  assert(wildcardDels.some((d) => d.type === 'watch_progress' && d.key === 'wildcard-test-anime:2'), 'Wildcard deletion fuori da Continue Watching deve generare tombstone progress per ep 2');

  // 4. KuroSyncClient SDK Methods Verification with Mock Fetch
  const mockClient = new KuroSyncClient({
    baseUrl: 'https://my-sync.workers.dev',
    deviceToken: 'mock-token-123',
  });
  assert.strictEqual(mockClient.getBaseUrl(), 'https://my-sync.workers.dev');
  assert.strictEqual(mockClient.getDeviceToken(), 'mock-token-123');

  const originalFetch = globalThis.fetch;
  let lastFetchUrl = '';
  let lastFetchOptions: any = null;

  // Mock globalThis.fetch for SDK methods
  (globalThis as any).fetch = async (url: string, options: any) => {
    lastFetchUrl = url;
    lastFetchOptions = options;
    if (url.includes('/api/health')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ ok: true, initialized: true, version: '1.0.0' }),
      } as any;
    }
    if (url.includes('/api/pair/approve')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ ok: true, deviceId: 'tv-device-uuid-999' }),
      } as any;
    }
    if (url.includes('/api/sync/pull')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          serverTime: 1234567890,
          deltas: {
            favorites: [],
            continueWatching: [],
            watchHistory: [],
            watchProgress: [],
            sharedSettings: {},
            searchHistory: [],
          },
          tombstones: [],
        }),
      } as any;
    }
    if (url.includes('/api/sync/push')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ ok: true, serverTime: 1234567895, appliedCount: 1 }),
      } as any;
    }
    if (url.includes('/api/profiles')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          profiles: [
            { id: 'prof-1', name: 'Principale', avatar_color: '#E50914' },
            { id: 'prof-2', name: 'Salotto TV', avatar_color: '#3B82F6' },
          ],
        }),
      } as any;
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({ ok: true }),
    } as any;
  };

  // 4.1 Check Health
  const healthRes = await mockClient.checkHealth();
  assert.strictEqual(healthRes.ok, true, 'checkHealth deve restituire ok');
  assert(lastFetchUrl.endsWith('/api/health'));

  // 4.2 TV Pairing Approval
  const pairRes = await mockClient.approveTvPairing({
    code: 'K7X9P2',
    profileId: 'prof-1',
    deviceLabel: 'Living Room TV',
  });
  assert.strictEqual(pairRes.ok, true, 'approveTvPairing deve restituire ok');
  assert(lastFetchUrl.endsWith('/api/pair/approve'));
  assert.strictEqual(lastFetchOptions.headers['Authorization'], 'Bearer mock-token-123');
  const pairBody = JSON.parse(lastFetchOptions.body);
  assert.strictEqual(pairBody.code, 'K7X9P2');
  assert.strictEqual(pairBody.profileId, 'prof-1');

  // 4.3 List Profiles
  const profilesList = await mockClient.listProfiles();
  assert.strictEqual(profilesList.length, 2, 'listProfiles deve restituire i 2 profili');
  assert.strictEqual(profilesList[0].name, 'Principale');

  // 5. TV Pairing in SyncManager (Supporto sia codice che URL completa del QR)
  AppStorage.setString(StorageKeys.SYNC_SERVER_URL, 'https://my-sync.workers.dev');
  AppStorage.setString(StorageKeys.SYNC_DEVICE_TOKEN, 'test-sync-token');
  AppStorage.setString(StorageKeys.SYNC_PROFILE_ID, 'prof-1');
  const tvApprovalRaw = await SyncManager.approveTvPairing('K7X9P2', 'prof-1');
  assert.strictEqual(tvApprovalRaw.ok, true, 'Approvazione con codice raw deve riuscire');

  const tvApprovalUrl = await SyncManager.approveTvPairing('https://my-sync.workers.dev/pair?code=K7X9P2', 'prof-1');
  assert.strictEqual(tvApprovalUrl.ok, true, 'Approvazione con URL QR deve estrarre il codice e riuscire');

  // 6. Playback Debounce (45-60s) & Immediate Flush
  let pushCount = 0;
  const originalPushDelta = (SyncManager as any).client.pushDelta.bind((SyncManager as any).client);
  (SyncManager as any).client.pushDelta = async (delta: any) => {
    pushCount++;
    return { ok: true, serverTime: Date.now(), appliedCount: 1 };
  };

  // Initial playback update (sets baseline)
  await SyncManager.recordPlaybackProgress({
    animeId: 'anime-debounce-test',
    episodeId: 'ep-1',
    episodeNumber: 1,
    currentTime: 10,
    duration: 1400,
    isCompleted: false,
  });
  assert.strictEqual(pushCount, 0, 'Il primo tick non deve invocare push immediato se non trascorso 45s');

  // Tick 4s later (normal playback tick): must be debounced, NO push!
  await SyncManager.recordPlaybackProgress({
    animeId: 'anime-debounce-test',
    episodeId: 'ep-1',
    episodeNumber: 1,
    currentTime: 14,
    duration: 1400,
    isCompleted: false,
  });
  assert.strictEqual(pushCount, 0, 'Tick di avanzamento normale (4s) deve essere debounced a 45-60s per rispettare i limiti D1');

  // Immediate flush on Pause / Unmount / Completion
  await SyncManager.recordPlaybackProgress(
    {
      animeId: 'anime-debounce-test',
      episodeId: 'ep-1',
      episodeNumber: 1,
      currentTime: 14,
      duration: 1400,
      isCompleted: false,
    },
    true // Immediate!
  );
  assert.strictEqual(pushCount, 1, 'Invocazione con immediate=true (pausa o uscita) deve forzare il flush istantaneo');

  // Immediate flush on completion (>= 90%)
  await SyncManager.recordPlaybackProgress({
    animeId: 'anime-debounce-test',
    episodeId: 'ep-1',
    episodeNumber: 1,
    currentTime: 1300,
    duration: 1400,
    isCompleted: true, // Completed!
  });
  assert.strictEqual(pushCount, 2, 'Raggiungimento della soglia di fine episodio (isCompleted) deve forzare il flush istantaneo');

  // Test atomic push: pushPending with pending playback payload must invoke pushDelta exactly once
  pushCount = 0;
  await SyncManager.recordPlaybackProgress({
    animeId: 'atomic-push-test',
    episodeId: 'ep-1',
    episodeNumber: 1,
    currentTime: 50,
    duration: 1400,
    isCompleted: false,
  });
  assert.strictEqual(pushCount, 0);
  await SyncManager.pushPending(true);
  assert.strictEqual(pushCount, 1, 'pushPending con payload in sospeso deve eseguire ESATTAMENTE un solo pushDelta atomico');

  // Restore original fetch and pushDelta
  (SyncManager as any).client.pushDelta = originalPushDelta;
  globalThis.fetch = originalFetch;

  // Clean up test token in storage
  AppStorage.remove(StorageKeys.SYNC_DEVICE_TOKEN);
  AppStorage.remove(StorageKeys.SYNC_SERVER_URL);

  // 7. Verify UI Components Export & AGENTS.md Compliance
  assert(
    typeof SyncSettingsCard === 'function' || typeof SyncSettingsCard === 'object',
    'SyncSettingsCard deve essere un componente React valido'
  );
  assert(
    typeof SyncConnectModal === 'function' || typeof SyncConnectModal === 'object',
    'SyncConnectModal deve essere un componente React valido'
  );
  assert(
    typeof AuthorizeTvModal === 'function' || typeof AuthorizeTvModal === 'object',
    'AuthorizeTvModal deve essere un componente React valido'
  );
  assert(
    typeof SyncProfileModal === 'function' || typeof SyncProfileModal === 'object',
    'SyncProfileModal deve essere un componente React valido'
  );
  assert(
    typeof QrScannerModal === 'function' || typeof QrScannerModal === 'object',
    'QrScannerModal deve essere un componente React valido'
  );

  const appJsonRaw = fs.readFileSync(path.resolve(process.cwd(), 'app.json'), 'utf-8');
  const appJson = JSON.parse(appJsonRaw);
  const cameraPlugin = appJson.expo.plugins.find((p: any) => Array.isArray(p) && p[0] === 'expo-camera');
  assert(cameraPlugin, 'Plugin expo-camera configurato in app.json');
  assert.strictEqual(cameraPlugin[1].recordAudioAndroid, false, 'recordAudioAndroid deve essere false per non richiedere il microfono');
  assert(!appJson.expo.android.permissions.includes('android.permission.RECORD_AUDIO'), 'RECORD_AUDIO non deve essere nei permessi Android');

  const qrScannerSource = fs.readFileSync(path.resolve(process.cwd(), 'src/components/settings/QrScannerModal.tsx'), 'utf-8');
  assert(qrScannerSource.includes('onMountError'), 'QrScannerModal deve gestire onMountError per prevenire blocchi hardware');
  assert(qrScannerSource.includes('openSettings'), 'QrScannerModal deve offrire openSettings quando il permesso è bloccato');

  // Verify NO hardcoded personal URL exists and generic placeholder / empty default is used
  assert.strictEqual(DEFAULT_SYNC_SERVER_URL, '', 'DEFAULT_SYNC_SERVER_URL non deve esporre l\'istanza privata');
  assert.strictEqual(KUROSYNC_GITHUB_REPO_URL, 'https://github.com/G4s01/KuroTV_S', 'KUROSYNC_GITHUB_REPO_URL deve puntare al repo ufficiale');

  const settingsCardSource = fs.readFileSync(path.resolve(process.cwd(), 'src/components/settings/SyncSettingsCard.tsx'), 'utf-8');
  assert(settingsCardSource.includes('KUROSYNC_GITHUB_REPO_URL'), 'SyncSettingsCard deve collegare il repository GitHub di KuroTV_S');
  assert(settingsCardSource.includes('Linking.openURL'), 'SyncSettingsCard deve aprire il link GitHub con Linking.openURL');

  const connectModalSource = fs.readFileSync(path.resolve(process.cwd(), 'src/components/settings/SyncConnectModal.tsx'), 'utf-8');
  assert(connectModalSource.includes('QrScannerModal'), 'SyncConnectModal deve integrare QrScannerModal');
  assert(connectModalSource.includes('SCANSIONA CON FOTOCAMERA'), 'SyncConnectModal deve offrire il pulsante per scansionare con fotocamera');
  assert(connectModalSource.includes('tuo-kurotv-s'), 'SyncConnectModal deve usare un placeholder generico es. tuo-kurotv-s');
  assert(!connectModalSource.includes('kurotv-s.g4s01.workers.dev'), 'SyncConnectModal non deve contenere URL personale hardcoded');

  const authorizeTvSource = fs.readFileSync(path.resolve(process.cwd(), 'src/components/settings/AuthorizeTvModal.tsx'), 'utf-8');
  assert(authorizeTvSource.includes('QrScannerModal'), 'AuthorizeTvModal deve integrare QrScannerModal');
  assert(authorizeTvSource.includes('SCANSIONA QR DELLA TV'), 'AuthorizeTvModal deve offrire il pulsante scanner fotocamera');

  const settingsSyncCheckSource = fs.existsSync(path.resolve(process.cwd(), 'app/settings/sync.tsx'))
    ? fs.readFileSync(path.resolve(process.cwd(), 'app/settings/sync.tsx'), 'utf-8')
    : fs.readFileSync(path.resolve(process.cwd(), 'app/(tabs)/settings.tsx'), 'utf-8');
  assert(settingsSyncCheckSource.includes('<SyncSettingsCard'), 'settings sync deve includere SyncSettingsCard');

  const layoutSource = fs.readFileSync(path.resolve(process.cwd(), 'app/_layout.tsx'), 'utf-8');
  assert(layoutSource.includes('kurosync://'), '_layout.tsx deve gestire il deep-link kurosync://');
  assert(layoutSource.includes('SyncManager.pullDelta'), '_layout.tsx deve sincronizzare al rientro in foreground');
  assert(layoutSource.includes('SyncManager.pushPending'), '_layout.tsx deve fare push delle modifiche pendenti su background');

  const playerSource = fs.readFileSync(path.resolve(process.cwd(), 'app/player/[id].tsx'), 'utf-8');
  assert(playerSource.includes('SyncManager.recordPlaybackProgress'), 'player/[id].tsx deve inviare il progresso a SyncManager');
  assert(playerSource.includes('SyncManager.flushPlaybackProgress'), 'player/[id].tsx deve fare flush immediato del progresso su pausa o unmount');

  // Check AGENTS.md rule: NO Alert.alert in any sync component
  const syncFiles = [
    'src/services/sync/sync-manager.ts',
    'src/services/sync/client.ts',
    'src/components/settings/SyncSettingsCard.tsx',
    'src/components/settings/SyncConnectModal.tsx',
    'src/components/settings/AuthorizeTvModal.tsx',
    'src/components/settings/SyncProfileModal.tsx',
    'src/components/settings/QrScannerModal.tsx',
  ];
  for (const f of syncFiles) {
    const content = fs.readFileSync(path.resolve(process.cwd(), f), 'utf-8');
    assert(!content.includes('Alert.alert'), `Divieto Alert.alert violato in ${f}`);
    assert(!content.includes('kurotv-s.g4s01.workers.dev'), `URL personale non rimosso da ${f}`);
  }

  console.log('✓ Sincronizzazione Self-Hosted KuroSync, MMKV Storage Bridge, Debounce & TV Pairing verificati con successo.');

  // -----------------------------------------------------------------------------
  // [26/26] Verifica Integrazione Avanzata KuroSync (Nomi Dispositivo Dinamici, Netflix Profile Selector, In-App Switcher, QR 410 Gone & Revoca Token)
  // -----------------------------------------------------------------------------
  console.log('\n[26/26] Verifica Integrazione Avanzata KuroSync (Nomi Dispositivo Dinamici, Netflix Profile Selector, In-App Switcher, QR 410 Gone & Revoca Token)...');

  // 1. Dynamic Device Name detection
  const detectedDeviceName = getDeviceName();
  assert(typeof detectedDeviceName === 'string' && detectedDeviceName.length > 0, 'getDeviceName deve restituire una stringa non vuota');
  assert(detectedDeviceName.includes('Pixel') || detectedDeviceName.includes('Google') || detectedDeviceName.includes('Android'), 'getDeviceName deve rilevare il modello reale');
  assert.strictEqual(detectedDeviceName, 'Google Pixel 8 Pro', 'getDeviceName deve combinare Manufacturer e Model Android');

  const metadata = getDeviceMetadata();
  assert.strictEqual(metadata.deviceType, 'mobile', 'deviceType deve essere mobile');
  assert.strictEqual(metadata.platform, 'android', 'platform deve essere android');
  assert.strictEqual(metadata.deviceName, detectedDeviceName);

  // 1.2 Deep-Link and QR parsing flexibility (kurosync:// and kurotv:// with url= or endpoint=)
  const deepLinkWithEndpoint = parseKuroSyncDeepLink('kurotv://sync?token=qr_ephemeral123&endpoint=https%3A%2F%2Fcustom.workers.dev');
  assert(deepLinkWithEndpoint, 'parseKuroSyncDeepLink deve supportare kurotv:// con endpoint=');
  assert.strictEqual(deepLinkWithEndpoint.url, 'https://custom.workers.dev');
  assert.strictEqual(deepLinkWithEndpoint.token, 'qr_ephemeral123');

  // 2. Mock Fetch environment for advanced KuroSync flows
  let recordedRequests: { url: string; method: string; body?: any; headers?: any }[] = [];

  const advancedMockClient = new KuroSyncClient({
    baseUrl: 'https://test-sync.workers.dev',
  });

  const restoreGlobalFetch = globalThis.fetch;
  (globalThis as any).fetch = async (url: string, options: any) => {
    const reqMethod = options?.method || 'GET';
    const reqHeaders = options?.headers || {};
    const reqBody = options?.body ? JSON.parse(options.body) : null;
    recordedRequests.push({ url, method: reqMethod, headers: reqHeaders, body: reqBody });

    // 2.1 POST /api/auth/profiles (Master password pre-login profile list)
    if (url.includes('/api/auth/profiles')) {
      if (reqBody?.password === 'wrong-pass') {
        return {
          ok: false,
          status: 401,
          json: async () => ({ ok: false, error: 'Password non corretta' }),
        } as any;
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          profiles: [
            { id: 'prof-net-1', name: 'Marco', avatarColor: '#E50914' },
            { id: 'prof-net-2', name: 'Sara', avatarColor: '#00E5FF' },
          ],
        }),
      } as any;
    }

    // 2.1b GET /api/profiles (Authenticated profile list for QR flow & profile switch)
    if (url.includes('/api/profiles') && !url.includes('/api/auth/profiles')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          profiles: [
            { id: 'prof-net-1', name: 'Marco', avatarColor: '#E50914' },
            { id: 'prof-net-2', name: 'Sara', avatarColor: '#00E5FF' },
          ],
        }),
      } as any;
    }

    // 2.2 POST /api/auth/device-login (Device login with selected profile)
    if (url.includes('/api/auth/device-login')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          deviceToken: 'device-token-abc-999',
          deviceId: 'device-id-uuid-123',
          profile: {
            id: reqBody?.profileId || 'prof-net-1',
            name: reqBody?.profileId === 'prof-net-2' ? 'Sara' : 'Marco',
          },
        }),
      } as any;
    }

    // 2.3 POST /api/auth/switch-profile (In-app dynamic profile switcher)
    if (url.includes('/api/auth/switch-profile')) {
      const pId = reqBody?.profileId;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          profileId: pId,
          profile: {
            id: pId,
            name: pId === 'prof-net-2' ? 'Sara' : 'Marco',
            avatarColor: pId === 'prof-net-2' ? '#00E5FF' : '#E50914',
          },
        }),
      } as any;
    }

    // 2.4 POST /api/auth/exchange (QR single-use token exchange)
    if (url.includes('/api/auth/exchange')) {
      if (reqBody?.token === 'expired-qr-token') {
        return {
          ok: false,
          status: 410,
          json: async () => ({ ok: false, error: 'QR code expired or already consumed' }),
        } as any;
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          deviceToken: 'exchanged-token-xyz',
          deviceId: 'dev-qr-123',
          profileId: 'prof-net-1',
        }),
      } as any;
    }

    // 2.5 POST /api/auth/logout (Revoke device session)
    if (url.includes('/api/auth/logout')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ ok: true, message: 'Dispositivo disconnesso con successo' }),
      } as any;
    }

    // 2.6 GET /api/sync/pull (Delta pull)
    if (url.includes('/api/sync/pull')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          serverTime: 999999999,
          deltas: {
            favorites: [],
            continueWatching: [],
            watchHistory: [],
            watchProgress: [],
            sharedSettings: {},
            searchHistory: [],
          },
          tombstones: [],
        }),
      } as any;
    }

    // Fallback
    return {
      ok: true,
      status: 200,
      json: async () => ({ ok: true }),
    } as any;
  };

  // Test 2.1: listProfilesWithPassword
  const preLoginProfiles = await advancedMockClient.listProfilesWithPassword('correct-pass');
  assert.strictEqual(preLoginProfiles.length, 2, 'listProfilesWithPassword deve restituire i profili');
  assert.strictEqual(preLoginProfiles[0].avatarColor, '#E50914');
  assert.strictEqual(preLoginProfiles[1].name, 'Sara');
  const profilesReq = recordedRequests.find((r) => r.url.endsWith('/api/auth/profiles'));
  assert(profilesReq, 'Deve invocare /api/auth/profiles');
  assert.strictEqual(profilesReq.body.password, 'correct-pass');

  // Test 2.2: Master Password Login with Profile
  const loginRes = await SyncManager.loginDeviceWithProfile({
    serverUrl: 'https://test-sync.workers.dev',
    password: 'correct-pass',
    profileId: 'prof-net-2',
    profileName: 'Sara',
  });
  assert.strictEqual(loginRes.ok, true, 'loginDeviceWithProfile deve riuscire');
  const loginReq = recordedRequests.find((r) => r.url.endsWith('/api/auth/device-login'));
  assert(loginReq, 'loginDeviceWithProfile deve invocare POST /api/auth/device-login');
  assert.strictEqual(loginReq.body.profileId, 'prof-net-2');
  assert.strictEqual(loginReq.body.deviceName, detectedDeviceName, 'loginDevice deve inviare il modello reale del dispositivo');
  assert.strictEqual(loginReq.body.deviceType, 'mobile', 'deviceType deve essere mobile');
  assert.strictEqual(loginReq.body.platform, 'android', 'platform deve essere android');
  assert.strictEqual(AppStorage.getString(StorageKeys.SYNC_DEVICE_TOKEN), 'device-token-abc-999');
  assert.strictEqual(AppStorage.getString(StorageKeys.SYNC_DEVICE_ID), 'device-id-uuid-123', 'deviceId deve essere salvato in MMKV');
  assert.strictEqual(AppStorage.getString(StorageKeys.SYNC_PROFILE_ID), 'prof-net-2');
  assert.strictEqual(AppStorage.getString(StorageKeys.SYNC_PROFILE_NAME), 'Sara');

  // Test 3: In-App Profile Switcher
  const switchSuccess = await SyncManager.switchProfile('prof-net-1', 'Marco');
  assert.strictEqual(switchSuccess, true, 'switchProfile deve riuscire');
  const switchReq = recordedRequests.find((r) => r.url.endsWith('/api/auth/switch-profile'));
  assert(switchReq, 'Deve invocare endpoint POST /api/auth/switch-profile');
  assert.strictEqual(switchReq.body.profileId, 'prof-net-1');
  assert(recordedRequests.some((r) => r.url.includes('/api/sync/pull?since=0')), 'switchProfile deve eseguire pullDelta(0) per il nuovo profilo');
  assert.strictEqual(AppStorage.getString(StorageKeys.SYNC_PROFILE_ID), 'prof-net-1');
  assert.strictEqual(AppStorage.getString(StorageKeys.SYNC_PROFILE_NAME), 'Marco');

  // Test 3.1: Switch Profile Failure Anti-Corruption Rollback
  let failNextPull = true;
  const previousFetch = globalThis.fetch;
  (globalThis as any).fetch = async (url: string, options: any) => {
    if (url.includes('/api/sync/pull') && failNextPull) {
      failNextPull = false;
      return {
        ok: false,
        status: 500,
        json: async () => ({ ok: false, error: 'Internal Server Error' }),
      } as any;
    }
    return previousFetch(url, options);
  };

  const switchFailResult = await SyncManager.switchProfile('prof-corrupt', 'NonValido');
  assert.strictEqual(switchFailResult, false, 'switchProfile deve restituire false in caso di fallimento pull');
  assert.strictEqual(AppStorage.getString(StorageKeys.SYNC_PROFILE_ID), 'prof-net-1', 'MMKV non deve essere corrotto in caso di errore pull');
  globalThis.fetch = previousFetch;

  // Test 4: Ephemeral QR Token Exchange & 410 Gone Handling
  const expiredQrResult = await SyncManager.connectWithToken('https://test-sync.workers.dev', 'expired-qr-token');
  assert.strictEqual(expiredQrResult.ok, false, 'QR scaduto deve restituire ok=false');
  assert.strictEqual(expiredQrResult.isExpiredQr, true, 'Deve segnalare isExpiredQr=true');
  assert.strictEqual(
    expiredQrResult.message,
    'Il codice QR è scaduto o è già stato utilizzato. Generane uno nuovo dalla console Web.',
    'Messaggio per HTTP 410 deve corrispondere alle specifiche di AGENTS.md e CLIENT_INTEGRATION.md'
  );

  // Valid QR token exchange
  const validQrResult = await SyncManager.connectWithToken('https://test-sync.workers.dev', 'valid-qr-token');
  assert.strictEqual(validQrResult.ok, true, 'QR valido deve riuscire');
  const exchangeReq = recordedRequests.find((r) => r.url.endsWith('/api/auth/exchange') && r.body?.token === 'valid-qr-token');
  assert(exchangeReq, 'exchangeToken deve essere invocato');
  assert.strictEqual(exchangeReq.body.deviceName, detectedDeviceName, 'exchangeToken deve inviare il modello reale del dispositivo');
  assert.strictEqual(exchangeReq.body.deviceType, 'mobile', 'deviceType mobile su exchange');
  assert.strictEqual(exchangeReq.body.platform, 'android', 'platform android su exchange');
  assert.strictEqual(AppStorage.getString(StorageKeys.SYNC_DEVICE_TOKEN), 'exchanged-token-xyz');
  assert.strictEqual(AppStorage.getString(StorageKeys.SYNC_DEVICE_ID), 'dev-qr-123', 'deviceId deve essere salvato su token exchange');

  // Test 4.1: Ephemeral QR Token Prepare & Netflix Profile Selection
  const prepQrRes = await SyncManager.prepareQrConnection('kurotv://sync?token=valid-qr-prep&endpoint=https%3A%2F%2Ftest-sync.workers.dev');
  assert.strictEqual(prepQrRes.ok, true, 'prepareQrConnection deve riuscire');
  assert(prepQrRes.profiles && prepQrRes.profiles.length > 0, 'prepareQrConnection deve restituire i profili per la selezione Netflix');
  assert.strictEqual(prepQrRes.deviceToken, 'exchanged-token-xyz');

  // Test 4.2: Robustness edge cases for prepareQrConnection & completeQrConnection
  const emptyQrRes = await SyncManager.prepareQrConnection('');
  assert.strictEqual(emptyQrRes.ok, false, 'prepareQrConnection deve fallire con input vuoto');
  assert.strictEqual(emptyQrRes.message, 'Codice QR o link mancante');

  const expiredPrepQrRes = await SyncManager.prepareQrConnection('kurotv://sync?token=expired-qr-token&endpoint=https%3A%2F%2Ftest-sync.workers.dev');
  assert.strictEqual(expiredPrepQrRes.ok, false, 'prepareQrConnection deve fallire per QR scaduto');
  assert.strictEqual(expiredPrepQrRes.isExpiredQr, true, 'isExpiredQr deve essere true per 410');

  const invalidCompleteQrRes = await SyncManager.completeQrConnection({
    serverUrl: '',
    deviceToken: '',
    profileId: '',
  });
  assert.strictEqual(invalidCompleteQrRes.ok, false, 'completeQrConnection deve validare i parametri obbligatori');

  const completeQrRes = await SyncManager.completeQrConnection({
    serverUrl: prepQrRes.serverUrl!,
    deviceToken: prepQrRes.deviceToken!,
    deviceId: prepQrRes.deviceId,
    profileId: 'prof-net-2',
    profileName: 'Sara',
  });
  assert.strictEqual(completeQrRes.ok, true, 'completeQrConnection deve finalizzare la connessione con il profilo selezionato');
  assert.strictEqual(AppStorage.getString(StorageKeys.SYNC_PROFILE_ID), 'prof-net-2');
  assert.strictEqual(AppStorage.getString(StorageKeys.SYNC_PROFILE_NAME), 'Sara');

  // Test 5: Clean Logout & Session Revocation
  await SyncManager.disconnect();
  const logoutReq = recordedRequests.find((r) => r.url.endsWith('/api/auth/logout'));
  assert(logoutReq, 'disconnect deve invocare POST /api/auth/logout');
  assert(!AppStorage.getString(StorageKeys.SYNC_DEVICE_TOKEN), 'device_token deve essere rimosso da MMKV');
  assert(!AppStorage.getString(StorageKeys.SYNC_PROFILE_ID), 'profile_id deve essere rimosso da MMKV');
  assert(!AppStorage.getNumber(StorageKeys.SYNC_LAST_TIMESTAMP), 'last_timestamp deve essere rimosso da MMKV');
  assert.strictEqual(SyncManager.isConnected(), false, 'SyncManager non deve più risultare connesso');

  // Restore original fetch
  globalThis.fetch = restoreGlobalFetch;

  // Test 6: Verify UI Source Code Alignment
  const connectModalCode = fs.readFileSync(path.resolve(process.cwd(), 'src/components/settings/SyncConnectModal.tsx'), 'utf-8');
  assert(connectModalCode.includes('listProfilesWithPassword'), 'SyncConnectModal deve usare listProfilesWithPassword');
  assert(connectModalCode.includes('loginDeviceWithProfile'), 'SyncConnectModal deve usare loginDeviceWithProfile');
  assert(connectModalCode.includes('prepareQrConnection'), 'SyncConnectModal deve usare prepareQrConnection per lo scan QR');
  assert(connectModalCode.includes('completeQrConnection'), 'SyncConnectModal deve usare completeQrConnection dopo la scelta profilo');
  assert(!connectModalCode.includes('deepLinkInput'), 'SyncConnectModal non deve contenere campi di input per token o deep link');
  assert(connectModalCode.includes('CHI STA GUARDANDO?'), 'SyncConnectModal deve mostrare il selettore Netflix CHI STA GUARDANDO?');
  assert(connectModalCode.includes('avatarColor'), 'SyncConnectModal deve supportare avatarColor');
  assert(connectModalCode.includes('Il codice QR è scaduto o è già stato utilizzato'), 'SyncConnectModal deve mostrare messaggio esplicativo per 410');

  const profileModalCode = fs.readFileSync(path.resolve(process.cwd(), 'src/components/settings/SyncProfileModal.tsx'), 'utf-8');
  assert(profileModalCode.includes('switchProfile'), 'SyncProfileModal deve supportare switchProfile');
  assert(profileModalCode.includes('activeProfileId'), 'SyncProfileModal deve evidenziare il profilo attivo');

  const syncCardCode = fs.readFileSync(path.resolve(process.cwd(), 'src/components/settings/SyncSettingsCard.tsx'), 'utf-8');
  assert(syncCardCode.includes('setIsProfileModalOpen(true)'), 'SyncSettingsCard deve permettere di aprire il modal di cambio profilo');
  assert(syncCardCode.includes('CAMBIA'), 'SyncSettingsCard deve includere pulsante CAMBIA per il profilo');
  assert(syncCardCode.includes('syncIconBtn'), 'SyncSettingsCard deve usare syncIconBtn per la disconnessione touch-safe');
  assert((syncCardCode.match(/setIsProfileModalOpen\(true\)/g) || []).length === 1, 'SyncSettingsCard non deve avere pulsante doppio per il cambio profilo');

  const layoutCode = fs.readFileSync(path.resolve(process.cwd(), 'app/_layout.tsx'), 'utf-8');
  assert(layoutCode.includes('Il codice QR è scaduto o è già stato utilizzato'), '_layout.tsx deve mostrare alert per QR scaduto');
  assert(!layoutCode.includes('Alert.alert'), 'Divieto Alert.alert rispettato in _layout.tsx');

  console.log('✓ Integrazione Avanzata KuroSync (Nomi Dinamici, Netflix Selector, Switcher, 410 Gone & Logout) verificata con successo.');

  // -----------------------------------------------------------------------------
  // [27/27] Verifica Riorganizzazione Palinsesto in Home, Profilo Rapido Tab Bar & Persistenza Indistruttibile SYNC_SERVER_URL
  // -----------------------------------------------------------------------------
  console.log('\n[27/27] Verifica Riorganizzazione Palinsesto in Home, Profilo Rapido Tab Bar & Persistenza Indistruttibile SYNC_SERVER_URL...');

  // 1. HomeAppBar Palinsesto Button
  const homeHeaderCode = fs.readFileSync(path.resolve(process.cwd(), 'src/components/home/HomeSearchHeader.tsx'), 'utf-8');
  assert(homeHeaderCode.includes('onSchedulePress'), 'HomeAppBar deve accettare la prop onSchedulePress');
  assert(homeHeaderCode.includes('calendar-outline'), 'HomeAppBar deve mostrare l icona calendar-outline per il palinsesto');
  assert(homeHeaderCode.includes('scheduleButton'), 'HomeAppBar deve usare la classe scheduleButton');
  assert(homeHeaderCode.includes('accessibilityLabel="PALINSESTO"'), 'HomeAppBar deve avere accessibilityLabel PALINSESTO');

  // Check order: scheduleButton placed in between downloads and search
  const schedulePos = homeHeaderCode.indexOf('scheduleButton');
  const downloadPos = homeHeaderCode.indexOf('downloadButton');
  const searchPos = homeHeaderCode.indexOf('searchButton');
  assert(downloadPos !== -1 && schedulePos !== -1 && searchPos !== -1, 'Tutti e tre i pulsanti devono essere presenti');
  assert(
    (downloadPos < schedulePos && schedulePos < searchPos) || (searchPos < schedulePos && schedulePos < downloadPos),
    'Il pulsante palinsesto deve trovarsi in mezzo tra download e ricerca'
  );

  // 2. Home index binds onSchedulePress to navigate to /explore
  const homeScreenCode = fs.readFileSync(path.resolve(process.cwd(), 'app/(tabs)/index.tsx'), 'utf-8');
  assert(homeScreenCode.includes('onSchedulePress'), 'app/(tabs)/index.tsx deve passare onSchedulePress a HomeAppBar');
  assert(homeScreenCode.includes("navigate('/(tabs)/explore'") || homeScreenCode.includes("push('/explore'"), 'onSchedulePress deve navigare a /explore');

  // 3. Tab Bar Layout: explore hidden with href: null, profile tab between history and settings
  const tabLayoutNew = fs.readFileSync(path.resolve(process.cwd(), 'app/(tabs)/_layout.tsx'), 'utf-8');
  assert(tabLayoutNew.includes('name="profile"'), 'app/(tabs)/_layout.tsx deve dichiarare la tab profile');
  assert(tabLayoutNew.includes('person-circle'), 'tab profile deve usare l icona person-circle / person-outline');
  assert(tabLayoutNew.includes('SyncConnectModal'), 'app/(tabs)/_layout.tsx deve integrare SyncConnectModal');
  assert(tabLayoutNew.includes('SyncProfileModal'), 'app/(tabs)/_layout.tsx deve integrare SyncProfileModal');

  // Check tab ordering: profile is between history and settings
  const historyTabPos = tabLayoutNew.indexOf('name="history"');
  const profileTabPos = tabLayoutNew.indexOf('name="profile"');
  const settingsTabPos = tabLayoutNew.indexOf('name="settings"');
  assert(historyTabPos !== -1 && profileTabPos !== -1 && settingsTabPos !== -1, 'History, Profile e Settings devono essere presenti');
  assert(historyTabPos < profileTabPos && profileTabPos < settingsTabPos, 'Il tab Profilo deve trovarsi tra Cronologia e Impostazioni');

  // 4. Persistence of SYNC_SERVER_URL without deletion of g4s01.workers.dev
  const syncManagerSourceCode = fs.readFileSync(path.resolve(process.cwd(), 'src/services/sync/sync-manager.ts'), 'utf-8');
  assert(!syncManagerSourceCode.includes("savedUrl.includes('g4s01.workers.dev')"), 'sync-manager.ts non deve contenere rimozioni automatiche di g4s01.workers.dev');
  assert(!syncManagerSourceCode.includes("AppStorage.remove(StorageKeys.SYNC_SERVER_URL)"), 'sync-manager.ts non deve rimuovere SYNC_SERVER_URL nel costruttore');

  // 5. Test real storage persistence with g4s01.workers.dev
  const testPersonalUrl = 'https://kurotv-s.g4s01.workers.dev';
  AppStorage.setString(StorageKeys.SYNC_SERVER_URL, testPersonalUrl);
  assert.strictEqual(AppStorage.getString(StorageKeys.SYNC_SERVER_URL), testPersonalUrl, 'L URL deve essere salvato in MMKV');

  // Instantiate a new SyncManagerClass: it must NOT wipe the stored URL
  const FreshSyncManagerClass = (SyncManager.constructor as any);
  const freshInstance = new FreshSyncManagerClass();
  assert.strictEqual(
    AppStorage.getString(StorageKeys.SYNC_SERVER_URL),
    testPersonalUrl,
    'Il costruttore di SyncManager NON deve cancellare l URL del server KuroSync anche se contiene g4s01.workers.dev'
  );
  assert.strictEqual(
    freshInstance.getClient().getBaseUrl(),
    testPersonalUrl,
    'KuroSyncClient deve ricevere l URL persistito dallo storage'
  );

  // 6. Test prepareQrConnection saves URL immediately into MMKV
  AppStorage.remove(StorageKeys.SYNC_SERVER_URL);
  AppStorage.remove('sync.server_url_backup');
  const qrResult = await SyncManager.prepareQrConnection('kurotv://sync?endpoint=https%3A%2F%2Fpersisted-server.workers.dev&token=some-token');
  assert.strictEqual(
    AppStorage.getString(StorageKeys.SYNC_SERVER_URL),
    'https://persisted-server.workers.dev',
    'prepareQrConnection deve persistere immediatamente l URL del server in MMKV'
  );

  // 7. Test indestructible persistence & self-healing from backup key
  AppStorage.remove(StorageKeys.SYNC_SERVER_URL);
  assert.strictEqual(AppStorage.getString(StorageKeys.SYNC_SERVER_URL), undefined);
  // getStatus triggers self-healing
  const healedStatus = SyncManager.getStatus();
  assert.strictEqual(
    healedStatus.serverUrl,
    'https://persisted-server.workers.dev',
    'getStatus deve auto-ripristinare l URL del server dalla chiave di backup o dalla memoria'
  );
  assert.strictEqual(
    AppStorage.getString(StorageKeys.SYNC_SERVER_URL),
    'https://persisted-server.workers.dev',
    'La chiave MMKV deve essere auto-ripristinata dal self-healing'
  );

  // 8. Test isConnected requires BOTH token AND serverUrl
  AppStorage.setString(StorageKeys.SYNC_DEVICE_TOKEN, 'test-token');
  assert.strictEqual(SyncManager.isConnected(), true, 'Con token e URL validi isConnected deve essere true');

  // If both primary and backup URL are removed and client is reset
  AppStorage.remove(StorageKeys.SYNC_SERVER_URL);
  AppStorage.remove('sync.server_url_backup');
  const emptyUrlInstance = new FreshSyncManagerClass();
  assert.strictEqual(
    emptyUrlInstance.isConnected(),
    false,
    'isConnected NON deve essere true se l URL del server è mancante, prevenendo il crash URL non configurato'
  );

  // 9. Test parseKuroSyncDeepLink with serverUrl and baseUrl query parameters
  const deepLinkWithServerUrl = parseKuroSyncDeepLink('kurosync://connect?serverUrl=https%3A%2F%2Fmy-custom-server.com&token=tok-123');
  assert(deepLinkWithServerUrl !== null && deepLinkWithServerUrl.url === 'https://my-custom-server.com', 'parseKuroSyncDeepLink deve supportare serverUrl');
  const deepLinkWithBaseUrl = parseKuroSyncDeepLink('kurosync://connect?baseUrl=https%3A%2F%2Fbase-server.com&token=tok-456');
  assert(deepLinkWithBaseUrl !== null && deepLinkWithBaseUrl.url === 'https://base-server.com', 'parseKuroSyncDeepLink deve supportare baseUrl');

  // 10. Test ProfileScreen graceful redirect source code
  const profileScreenSource = fs.readFileSync(path.resolve(process.cwd(), 'app/(tabs)/profile.tsx'), 'utf-8');
  assert(profileScreenSource.includes("router.replace('/(tabs)')"), 'ProfileScreen deve reindirizzare alla home tab se montata direttamente');

  // 11. Test SyncConnectModal source code reloads stored URL on visible: true
  const syncModalSource = fs.readFileSync(path.resolve(process.cwd(), 'src/components/settings/SyncConnectModal.tsx'), 'utf-8');
  assert(syncModalSource.includes('AppStorage.getString(StorageKeys.SYNC_SERVER_URL)'), 'SyncConnectModal deve ripristinare il serverUrl memorizzato');
  assert(syncModalSource.includes('setServerUrl(saved)'), 'SyncConnectModal deve aggiornare lo stato serverUrl all apertura');

  // Clean up test keys
  AppStorage.remove(StorageKeys.SYNC_SERVER_URL);
  AppStorage.remove('sync.server_url_backup');
  AppStorage.remove(StorageKeys.SYNC_DEVICE_TOKEN);

  console.log('✓ Riorganizzazione Palinsesto in Home, Profilo Rapido Tab Bar & Persistenza Indistruttibile SYNC_SERVER_URL verificati con successo.');

  // -----------------------------------------------------------------------------
  // [28/28] Verifica Fix Tablet Rail (Doppio Contorno & Back Gesture), Smartphone Navbar & Palinsesto
  // -----------------------------------------------------------------------------
  console.log('\n[28/28] Verifica Fix Tablet Rail (Doppio Contorno & Back Gesture), Smartphone Navbar & Palinsesto...');

  // 1. Tablet Rail Single Border: BottomTabIcon and SettingsTabIcon must avoid wrapping in bottomTabItem on tablet
  const tabLayoutLatestCode = fs.readFileSync(path.resolve(process.cwd(), 'app/(tabs)/_layout.tsx'), 'utf-8');
  assert(tabLayoutLatestCode.includes('styles.tabletTabIconWrapper'), 'TabLayout deve definire tabletTabIconWrapper per azzerare il doppio contorno');
  assert(tabLayoutLatestCode.includes('if (isTablet)'), 'BottomTabIcon deve verificare isTablet per evitare doppio bordo');

  // 2. Navigation bar icons wrap clearance from top line
  assert(tabLayoutLatestCode.includes('paddingTop: 6'), 'tabBarStyle su smartphone deve avere paddingTop per distanziare il wrap dalla linea superiore');
  assert(tabLayoutLatestCode.includes('height: 38'), 'bottomTabItem deve avere altezza 38dp per garantire clearance confortevole');

  // 3. Profile icon matches tablet style on smartphone with initial letter & login icon when disconnected or no profile selected
  assert(tabLayoutLatestCode.includes('ProfileTabIcon'), 'TabLayout deve definire il componente ProfileTabIcon');
  assert(tabLayoutLatestCode.includes('profileAvatarInitial'), 'ProfileTabIcon deve renderizzare la lettera iniziale del profilo');
  assert(tabLayoutLatestCode.includes('profileAvatarCircle'), 'ProfileTabIcon deve renderizzare l avatar circolare come su tablet');
  assert(tabLayoutLatestCode.includes('log-in'), 'ProfileTabIcon deve mostrare l icona di login quando disconnesso o senza profilo selezionato');
  assert(
    tabLayoutLatestCode.includes('isConnected && profileInitial') &&
      tabLayoutLatestCode.includes('isConnected ?'),
    'ProfileTabIcon deve verificare connessione e profilo selezionato'
  );

  const tabletRailLatestCode = fs.readFileSync(path.resolve(process.cwd(), 'src/components/TabletNavigationRail.tsx'), 'utf-8');
  assert(tabletRailLatestCode.includes('log-in-outline'), 'TabletNavigationRail deve mostrare log-in-outline quando disconnesso');
  assert(tabletRailLatestCode.includes('hasProfile'), 'TabletNavigationRail deve verificare sia connessione che profilo selezionato per mostrare l avatar');

  // 4. Palinsesto is accessible and does not redirect away (no options.href = null runtime trigger, using display none and tabBarButton null)
  assert(tabLayoutLatestCode.includes("tabBarItemStyle: { display: 'none' }"), 'Palinsesto deve usare tabBarItemStyle display none');
  assert(tabLayoutLatestCode.includes('tabBarButton: () => null'), 'Palinsesto deve usare tabBarButton null per nascondersi dalla barra');
  assert(!tabLayoutLatestCode.match(/name="explore"[\s\S]*?href:\s*null\s*,/), 'Palinsesto non deve più passare href: null nelle options per evitare il redirect forzato v58');

  // 5. Back gesture lifecycle via useFocusEffect in Scaricati, Ricerca e Palinsesto
  const exploreLatestCode = fs.readFileSync(path.resolve(process.cwd(), 'app/(tabs)/explore.tsx'), 'utf-8');
  assert(exploreLatestCode.includes('useFocusEffect('), 'explore.tsx deve usare useFocusEffect per il tasto hardwareBackPress');

  const downloadsLatestCode = fs.readFileSync(path.resolve(process.cwd(), 'app/downloads/index.tsx'), 'utf-8');
  assert(downloadsLatestCode.includes('useFocusEffect('), 'downloads/index.tsx deve usare useFocusEffect per il tasto hardwareBackPress');
  assert(downloadsLatestCode.includes('isSheetVisibleRef'), 'downloads/index.tsx deve usare un ref sincrono per isSheetVisible');

  const indexLatestCode = fs.readFileSync(path.resolve(process.cwd(), 'app/(tabs)/index.tsx'), 'utf-8');
  assert(indexLatestCode.includes('useFocusEffect('), 'index.tsx deve usare useFocusEffect per hardwareBackPress');
  assert(indexLatestCode.includes('isFilterSheetVisibleRef'), 'index.tsx deve chiudere il foglio filtri prima di chiudere la ricerca');

  console.log('✓ Fix Tablet Rail (Doppio Contorno & Back Gesture), Smartphone Navbar & Palinsesto verificati con successo.');

  // -----------------------------------------------------------------------------
  // [29/29] Verifica Gestures Indietro Tablet & Retry Automatici KuroSync con Auto-Logout
  // -----------------------------------------------------------------------------
  console.log('\n[29/29] Verifica Gestures Indietro Tablet & Retry Automatici KuroSync con Auto-Logout...');

  // 1. Back gesture coverage across all tab screens
  const favoritesLatestCode = fs.readFileSync(path.resolve(process.cwd(), 'app/(tabs)/favorites.tsx'), 'utf-8');
  assert(favoritesLatestCode.includes("router.replace('/(tabs)')"), 'favorites.tsx deve tornare alla home quando non in selection mode');
  assert(favoritesLatestCode.includes('useFocusEffect('), 'favorites.tsx deve usare useFocusEffect per hardwareBackPress');

  const historyLatestCode = fs.readFileSync(path.resolve(process.cwd(), 'app/(tabs)/history.tsx'), 'utf-8');
  assert(historyLatestCode.includes("router.replace('/(tabs)')"), 'history.tsx deve tornare alla home quando non in selection mode');
  assert(historyLatestCode.includes('useFocusEffect('), 'history.tsx deve usare useFocusEffect per hardwareBackPress');

  const settingsLatestCode = fs.readFileSync(path.resolve(process.cwd(), 'app/(tabs)/settings.tsx'), 'utf-8');
  assert(settingsLatestCode.includes("router.replace('/(tabs)')"), 'settings.tsx deve tornare alla home alla pressione indietro');
  assert(settingsLatestCode.includes('useFocusEffect('), 'settings.tsx deve usare useFocusEffect per hardwareBackPress');

  assert(tabLayoutLatestCode.includes('backBehavior="initialRoute"'), 'TabLayout deve configurare backBehavior="initialRoute"');

  // 2. SyncManager retry methods exist
  assert(typeof (SyncManager as any).performFullSyncWithRetries === 'function', 'SyncManager deve definire performFullSyncWithRetries');
  assert(typeof (SyncManager as any).listProfilesWithRetries === 'function', 'SyncManager deve definire listProfilesWithRetries');
  assert(typeof (SyncManager as any).switchProfileWithRetries === 'function', 'SyncManager deve definire switchProfileWithRetries');

  // 3. Root Navigation startup sync & retry banner & reconnect prompt
  const rootLayoutLatestCode = fs.readFileSync(path.resolve(process.cwd(), 'app/_layout.tsx'), 'utf-8');
  assert(rootLayoutLatestCode.includes('performFullSyncWithRetries'), 'app/_layout.tsx deve usare performFullSyncWithRetries');
  assert(rootLayoutLatestCode.includes('startupSyncBanner'), 'app/_layout.tsx deve mostrare il banner di feedback durante i tentativi di sincronizzazione');
  assert(rootLayoutLatestCode.includes('connectionFailurePrompt'), 'app/_layout.tsx deve gestire connectionFailurePrompt per proporre il login');
  assert(rootLayoutLatestCode.includes('SyncConnectModal'), 'app/_layout.tsx deve includere SyncConnectModal per consentire il login immediato (QR o manuale)');

  // 4. SyncProfileModal retry feedback & onProposeLogin
  const syncProfileModalCode = fs.readFileSync(path.resolve(process.cwd(), 'src/components/settings/SyncProfileModal.tsx'), 'utf-8');
  assert(syncProfileModalCode.includes('listProfilesWithRetries'), 'SyncProfileModal deve usare listProfilesWithRetries');
  assert(syncProfileModalCode.includes('switchProfileWithRetries'), 'SyncProfileModal deve usare switchProfileWithRetries');
  assert(syncProfileModalCode.includes('onProposeLogin'), 'SyncProfileModal deve supportare la prop onProposeLogin');
  assert(syncProfileModalCode.includes('retryFeedback'), 'SyncProfileModal deve mostrare retryFeedback durante i tentativi');

  // 5. Test SyncManager.performFullSyncWithRetries behavior with failing mock fetch
  const tempToken = 'test-retry-token-123';
  AppStorage.setString(StorageKeys.SYNC_DEVICE_TOKEN, tempToken);
  AppStorage.setString(StorageKeys.SYNC_SERVER_URL, 'https://test-sync.workers.dev');

  let retryCallbackCalls: number[] = [];
  // Save current fetch
  const savedFetch = (globalThis as any).fetch;
  (globalThis as any).fetch = async (url: string) => {
    if (url.includes('/api/sync/pull')) {
      return {
        ok: false,
        status: 500,
        json: async () => ({ ok: false, error: 'Database transient error' }),
      } as any;
    }
    return { ok: true, status: 200, json: async () => ({ ok: true }) } as any;
  };

  try {
    const retrySyncRes = await SyncManager.performFullSyncWithRetries(2, (attempt, max) => {
      retryCallbackCalls.push(attempt);
    });
    assert.strictEqual(retrySyncRes.ok, false, 'performFullSyncWithRetries deve fallire se tutte le chiamate falliscono');
    assert.strictEqual(retrySyncRes.wasLoggedOut, false, 'performFullSyncWithRetries NON deve disconnettere l utente in caso di errore 500 transitorio per preservare l offline');
    assert.strictEqual(retryCallbackCalls.length, 2, 'performFullSyncWithRetries deve eseguire 2 retry (totale 3 tentativi)');
    assert.strictEqual(SyncManager.isConnected(), true, 'SyncManager deve rimanere connesso preservando le credenziali offline su errore 500');

    // Test disconnessione forzata (auto-logout) SOLO su HTTP 401/403 Unauthorized
    (globalThis as any).fetch = async (url: string) => {
      if (url.includes('/api/sync/pull')) {
        return {
          ok: false,
          status: 401,
          json: async () => ({ ok: false, error: 'Unauthorized token' }),
        } as any;
      }
      return { ok: true, status: 200, json: async () => ({ ok: true }) } as any;
    };
    const authErrRes = await SyncManager.performFullSyncWithRetries(2);
    assert.strictEqual(authErrRes.ok, false);
    assert.strictEqual(authErrRes.wasLoggedOut, true, 'performFullSyncWithRetries DEVE disconnettere l utente su HTTP 401');
    assert.strictEqual(SyncManager.isConnected(), false, 'SyncManager non deve più essere connesso dopo HTTP 401');
  } finally {
    (globalThis as any).fetch = savedFetch;
  }

  console.log('✓ Gestures Indietro Tablet & Retry Automatici KuroSync con Auto-Logout verificati con successo.');

  // -----------------------------------------------------------------------------
  // 30. Verifica Auto-Sync Reattivo, Storage Mutation Listeners, AniSkip/Search Sync & Preservazione Local Deletions
  // -----------------------------------------------------------------------------
  console.log('\n[30/30] Verifica Auto-Sync Reattivo, Storage Mutation Listeners, AniSkip/Search Sync & Preservazione Local Deletions...');

  // 1. AppStorage.addMutationListener fires on favorites, history, search, and settings
  let notifiedMutations: string[] = [];
  const unsubMut = AppStorage.addMutationListener((type) => {
    notifiedMutations.push(type);
  });

  AppStorage.saveAniSkipSettings({ mode: 'auto', buttonDuration: 25 });
  assert(notifiedMutations.includes('sharedSettings'), 'saveAniSkipSettings deve notificare i mutation listeners con sharedSettings');
  const pendingMutations1 = AppStorage.getPendingSyncMutations();
  assert(pendingMutations1.sharedSettings?.aniSkipSettings?.mode === 'auto', 'saveAniSkipSettings deve accodare aniSkipSettings in pending mutations');
  assert.strictEqual(pendingMutations1.sharedSettings?.aniSkipSettings?.buttonDuration, 25);

  // 2. Favorites addition sets fresh Date.now() timestamp and fires mutation listener
  notifiedMutations = [];
  const favTestItem = {
    id: 'fav-sync-fresh',
    title: 'Fresh Favorite',
    thumbnail: '',
    genres: [],
    link: '',
    updatedAt: 1000, // Past timestamp from scraper
  };
  AppStorage.toggleFavorite(favTestItem);
  assert(notifiedMutations.includes('favorites'), 'toggleFavorite deve notificare i mutation listeners');
  const freshFav = AppStorage.getFavorites().find((f) => f.id === 'fav-sync-fresh');
  assert(freshFav && freshFav.updatedAt && freshFav.updatedAt > 1000, 'toggleFavorite deve rinfrescare updatedAt a Date.now()');

  // 3. Search History pruned prefixes generate tombstones
  notifiedMutations = [];
  AppStorage.clearPendingSyncDeletions();
  AppStorage.addSearchHistory('SOLO');
  AppStorage.addSearchHistory('SOLO LEVELING');
  const searchTombstones = AppStorage.getPendingSyncDeletions();
  assert(searchTombstones.some((d) => d.type === 'search_history' && d.key === 'SOLO'), 'addSearchHistory deve creare tombstone per prefissi rimossi come SOLO');

  // 4. mergeLocalAndRemote preserves local pending deletions (no resurrection)
  const mergeNoResurrect = mergeLocalAndRemote(
    {
      favorites: [],
      continueWatching: [],
      watchHistory: [],
      watchProgress: [],
      sharedSettings: {},
      searchHistory: [],
    },
    {
      serverTime: 5000,
      deltas: {
        favorites: [{ id: 'deleted-fav-1', title: 'Should Not Resurrect', thumbnail: '', genres: [], link: '', updatedAt: 2000 }],
        continueWatching: [],
        watchHistory: [],
        watchProgress: [],
        sharedSettings: {},
        searchHistory: [{ query: 'DELETED_QUERY', timestamp: 2000 }],
      },
      tombstones: [], // Server has not received tombstones yet!
    },
    [
      { type: 'favorite', key: 'deleted-fav-1', deletedAt: 3000 },
      { type: 'search_history', key: 'DELETED_QUERY', deletedAt: 3000 },
    ]
  );
  assert.strictEqual(mergeNoResurrect.state.favorites.length, 0, 'mergeLocalAndRemote non deve resuscitare entità con deletion locale pendente');
  assert.strictEqual(mergeNoResurrect.state.searchHistory.length, 0, 'mergeLocalAndRemote non deve resuscitare query con deletion locale pendente');

  // 5. mergeLocalAndRemote preserves local pending sharedSettings mutations (AniSkip)
  const mergePreserveSettings = mergeLocalAndRemote(
    {
      favorites: [],
      continueWatching: [],
      watchHistory: [],
      watchProgress: [],
      sharedSettings: { aniSkipSettings: { mode: 'auto', buttonDuration: 25 } },
      searchHistory: [],
    },
    {
      serverTime: 5000,
      deltas: {
        favorites: [],
        continueWatching: [],
        watchHistory: [],
        watchProgress: [],
        sharedSettings: { aniSkipSettings: { mode: 'manual', buttonDuration: 10 } }, // Stale remote
        searchHistory: [],
      },
      tombstones: [],
    },
    [],
    {
      sharedSettings: { aniSkipSettings: { mode: 'auto', buttonDuration: 25 } },
    }
  );
  assert.strictEqual(
    (mergePreserveSettings.state.sharedSettings.aniSkipSettings as { mode?: string } | undefined)?.mode,
    'auto',
    'mergeLocalAndRemote deve preservare mutation pendente di AniSkip'
  );

  // 6. SyncManager.scheduleAutoSync & pushPending full search history
  let pushedPayload: any = null;
  AppStorage.setString(StorageKeys.SYNC_DEVICE_TOKEN, 'test-auto-sync-token');
  AppStorage.setString(StorageKeys.SYNC_SERVER_URL, 'https://test-sync.workers.dev');

  (globalThis as any).fetch = async (url: string, options: any) => {
    if (url.includes('/api/sync/push')) {
      pushedPayload = JSON.parse(options.body);
      return {
        ok: true,
        status: 200,
        json: async () => ({ ok: true, serverTime: 999999, appliedCount: 1 }),
      } as any;
    }
    return { ok: true, status: 200, json: async () => ({ ok: true }) } as any;
  };

  // Set watermark
  AppStorage.setNumber(StorageKeys.SYNC_LAST_TIMESTAMP, 12345);

  AppStorage.recordSyncMutation('searchHistory', { query: 'NEW TEST QUERY', timestamp: Date.now() });
  const initialTimestamp = AppStorage.getNumber(StorageKeys.SYNC_LAST_TIMESTAMP);
  await SyncManager.pushPending(true);

  assert(pushedPayload !== null, 'pushPending deve inviare payload al server');
  assert(Array.isArray(pushedPayload.searchHistory), 'pushPending deve inviare l array completo di searchHistory');
  assert(pushedPayload.searchHistory.some((s: any) => s.query === 'SOLO LEVELING'), 'pushPending deve includere le query precedenti da getSearchHistory()');
  assert.strictEqual(AppStorage.getNumber(StorageKeys.SYNC_LAST_TIMESTAMP), initialTimestamp, 'pushPending NON deve sovrascrivere SYNC_LAST_TIMESTAMP (preservazione watermark pull)');

  unsubMut();
  AppStorage.clearPendingSyncDeletions();
  AppStorage.clearPendingSyncMutations();
  await SyncManager.disconnect();

  console.log('✓ Auto-Sync Reattivo, Mutation Listeners, AniSkip/Search Sync & Preservazione Local Deletions verificati con successo.');

  // -----------------------------------------------------------------------------
  // 31. Verifica Riprogettazione Modulare "Impostazioni" (Hub & Spoke, 7 Sotto-pagine, Hero Card & Deep-links)
  // -----------------------------------------------------------------------------
  console.log('\n[31/31] Verifica Riprogettazione Modulare "Impostazioni" (Hub & Spoke, 7 Sotto-pagine, Hero Card & Deep-links)...');

  // 1. Hub Screen Structure and Hero Card
  const hubSource = fs.readFileSync(path.resolve(process.cwd(), 'app/(tabs)/settings.tsx'), 'utf-8');
  assert(hubSource.includes('SettingsCategoryRow'), 'Hub settings.tsx deve importare e renderizzare SettingsCategoryRow');
  assert(hubSource.includes('hubHeroCard'), 'Hub settings.tsx deve includere la Hero Card per KuroSync e profilo');
  assert(hubSource.includes('hubHeroAvatar'), 'Hub settings.tsx deve includere l avatar circolare con iniziale o icona');
  assert(hubSource.includes('hubHeroStatusDot'), 'Hub settings.tsx deve includere il pallino di stato connessione');

  // 2. Hub renders all 7 Category Rows with dynamic glanceability
  const expectedCategories = [
    'APPARENZA',
    'PLAYER',
    'SINCRONIA',
    'DOWNLOAD',
    'SORGENTE',
    'CRONOLOGIA',
    'APPLICAZIONE',
  ];
  for (const cat of expectedCategories) {
    assert(hubSource.includes(cat), `Hub settings.tsx deve contenere la riga categoria ${cat}`);
  }

  // 3. Deep link and auto-download redirection (with anti-infinite loop param clearance)
  assert(
    hubSource.includes("params.scrollTo === 'downloads'") && hubSource.includes('/settings/downloads'),
    'Hub settings.tsx deve reindirizzare verso /settings/downloads su parametro scrollTo: downloads'
  );
  assert(
    (hubSource.includes("params.scrollTo === 'update'") || hubSource.includes('isAutoDownloadRequested')) &&
    hubSource.includes('/settings/about'),
    'Hub settings.tsx deve reindirizzare verso /settings/about su parametro scrollTo: update o auto-download'
  );
  assert(
    hubSource.includes('setParams') && hubSource.includes('scrollTo: undefined'),
    'Hub settings.tsx deve azzerare il parametro scrollTo via setParams per azzerare loop infiniti al ritorno'
  );

  // 4. Zero Alert.alert in Hub and all subpages
  assert(!hubSource.includes('Alert.alert'), 'Hub settings.tsx non deve MAI usare Alert.alert');
  const settingsSubpages = [
    'app/settings/appearance.tsx',
    'app/settings/playback.tsx',
    'app/settings/sync.tsx',
    'app/settings/devices.tsx',
    'app/settings/downloads.tsx',
    'app/settings/source.tsx',
    'app/settings/history.tsx',
    'app/settings/about.tsx',
  ];
  for (const subpage of settingsSubpages) {
    const p = path.resolve(process.cwd(), subpage);
    assert(fs.existsSync(p), `La sottopagina ${subpage} deve esistere`);
    const content = fs.readFileSync(p, 'utf-8');
    assert(!content.includes('Alert.alert'), `${subpage} non deve MAI usare Alert.alert`);
    assert(content.includes('SettingsHeader'), `${subpage} deve utilizzare SettingsHeader`);
    assert(content.includes('useFocusEffect('), `${subpage} deve gestire hardwareBackPress con useFocusEffect`);
    assert(content.includes('router.back()'), `${subpage} deve consentire il ritorno indietro fluido con router.back()`);
  }

  // 5. Shared components verification
  const categoryRowSource = fs.readFileSync(path.resolve(process.cwd(), 'src/components/settings/SettingsCategoryRow.tsx'), 'utf-8');
  assert(categoryRowSource.includes('Haptics.selectionAsync'), 'SettingsCategoryRow deve fornire feedback tattile al tocco');
  assert(categoryRowSource.includes('chevron-forward'), 'SettingsCategoryRow deve mostrare la chevron destra');

  const headerComponentSource = fs.readFileSync(path.resolve(process.cwd(), 'src/components/settings/SettingsHeader.tsx'), 'utf-8');
  const settingsStylesSource = fs.readFileSync(path.resolve(process.cwd(), 'src/components/settings/settings.styles.ts'), 'utf-8');
  assert(headerComponentSource.includes('subPageBackBtn'), 'SettingsHeader deve applicare la classe subPageBackBtn');
  assert(settingsStylesSource.includes('subPageBackBtn') && settingsStylesSource.includes('minWidth: 44'), 'SettingsHeader deve garantire un touch target >= 44dp');
  assert(settingsStylesSource.includes('hubHeroActionBtn') && settingsStylesSource.includes('minHeight: 44'), 'hubHeroActionBtn deve garantire un touch target >= 44dp');
  assert(settingsStylesSource.includes('smallActionBtn') && settingsStylesSource.includes('minHeight: 44'), 'smallActionBtn deve garantire un touch target >= 44dp');
  assert(headerComponentSource.includes('arrow-back'), 'SettingsHeader deve mostrare la freccia Indietro');

  // 5b. Dynamic Contrast YIQ & Robustness
  const sourceCardSource = fs.readFileSync(path.resolve(process.cwd(), 'src/components/settings/SourceSettingsCard.tsx'), 'utf-8');
  assert(sourceCardSource.includes('getContrastTextColor'), 'SourceSettingsCard deve applicare il contrasto dinamico YIQ sul tasto Applica');

  const aboutSource = fs.readFileSync(path.resolve(process.cwd(), 'app/settings/about.tsx'), 'utf-8');
  assert(aboutSource.includes('setParams') && aboutSource.includes('autoDownload: undefined'), 'about.tsx deve azzerare autoDownload via setParams per prevenire download duplicati');

  // 6. Navigation Stack Layouts
  const settingsLayoutSource = fs.readFileSync(path.resolve(process.cwd(), 'app/settings/_layout.tsx'), 'utf-8');
  assert(settingsLayoutSource.includes("animation: 'slide_from_right'"), 'app/settings/_layout.tsx deve adottare animazione slide_from_right');

  const rootLayoutCheckSource = fs.readFileSync(path.resolve(process.cwd(), 'app/_layout.tsx'), 'utf-8');
  assert(rootLayoutCheckSource.includes('name="settings"'), 'app/_layout.tsx deve registrare la rotta settings');

  console.log('✓ Riprogettazione Modulare "Impostazioni" (Hub & Spoke, 7 Sotto-pagine, Hero Card & Deep-links) verificati con successo.');

  // -----------------------------------------------------------------------------
  // [32/32] Verifica Audit Codebase (Hardening Deep-link, Resilienza Rete, Validazione Checksum OTA, Plugin MainActivity & De-monolizzazione Home)
  // -----------------------------------------------------------------------------
  console.log('\n[32/32] Verifica Audit Codebase (Hardening Deep-link, Resilienza Rete, Validazione Checksum OTA, Plugin MainActivity & De-monolizzazione Home)...');

  // 1. isSyncAuthError & isSyncProxyBlockError validation (HTTP 403 / Cloudflare / HTML never trigger logout)
  const { isSyncAuthError, isSyncProxyBlockError, classifySyncError, KuroSyncHttpError } = await import('../../src/services/sync');
  assert.strictEqual(isSyncAuthError(null, 401), true, 'status 401 deve essere auth error');
  assert.strictEqual(isSyncAuthError(null, 403), false, 'status 403 NON deve essere auth error (es. blocco Cloudflare/Proxy)');
  assert.strictEqual(isSyncProxyBlockError(null, 403), true, 'status 403 deve essere classificato come proxy_blocked');
  assert.strictEqual(isSyncAuthError('Unauthorized token', 200), true, 'messaggio Unauthorized deve essere auth error');
  assert.strictEqual(isSyncAuthError('Forbidden access', 500), false, 'messaggio Forbidden NON deve causare auto-logout');
  assert.strictEqual(isSyncAuthError('token non valido', undefined), true, 'token non valido deve essere auth error');
  assert.strictEqual(isSyncAuthError('sessione scaduta', undefined), true, 'sessione scaduta deve essere auth error');
  assert.strictEqual(isSyncAuthError('Internal Server Error 500', 500), false, 'errore 500 generico non deve essere auth error');
  assert.strictEqual(isSyncAuthError('Network request failed', undefined), false, 'network failure non deve essere auth error');

  // 2. UpdaterService.verifyApkChecksum validation (fail-closed without native streaming verifier)
  const { UpdaterService } = await import('../../src/services/updater/updater-service');
  const sampleSha256 = '11b3d3b541cfef9c759d6766fb9eb351b8bf4102306b1bec48e18637f5e285bb';
  assert.strictEqual(await UpdaterService.verifyApkChecksum('/mock/test.apk', sampleSha256), false, 'mock path bypass deve essere rimosso (fail-closed senza verifier nativo)');
  assert.strictEqual(await UpdaterService.verifyApkChecksum('/mock/test.apk', 'any-hash'), false, 'mock path con hash non valido deve restituire false');
  assert.strictEqual(await UpdaterService.verifyApkChecksum('/test.apk', ''), true, 'expected hash vuoto deve restituire true');
  assert.strictEqual(await UpdaterService.verifyApkChecksum('/test.apk', undefined), true, 'expected hash undefined deve restituire true');
  assert.strictEqual(await UpdaterService.verifyApkChecksum('file:///data/app.apk', sampleSha256), false, 'senza verifier nativo computeFileSha256 deve fallire chiuso (false)');
  assert.strictEqual(await UpdaterService.verifyApkChecksum('file:///data/app.apk', 'bad-checksum-12345'), false, 'verifyApkChecksum deve rifiutare un formato SHA-256 non valido');

  // 3. Plugins: withAndroidBackPress.modifyMainActivity
  const { modifyMainActivity } = await import('../../plugins/withAndroidBackPress.js');
  const sampleExpoMainActivity = `package com.kurotv.mobile
  import android.os.Bundle
  import com.facebook.react.ReactActivity

  class MainActivity : ReactActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
      super.onCreate(null)
    }

    override fun invokeDefaultOnBackPressed() {
      if (Build.VERSION.SDK_INT <= Build.VERSION_CODES.R) {
        if (!moveTaskToBack(false)) {
          super.invokeDefaultOnBackPressed()
        }
        return
      }
      super.invokeDefaultOnBackPressed()
    }
  }
  `;
  const patchedMainActivity = modifyMainActivity(sampleExpoMainActivity);
  const invokeCount = (patchedMainActivity.match(/override fun invokeDefaultOnBackPressed/g) || []).length;
  assert.strictEqual(invokeCount, 1, 'modifyMainActivity non deve duplicare invokeDefaultOnBackPressed');
  assert(patchedMainActivity.includes('OnBackPressedCallback'), 'modifyMainActivity deve iniettare OnBackPressedCallback');
  assert(patchedMainActivity.includes('import android.os.Build'), 'modifyMainActivity deve garantire import Build');
  assert(patchedMainActivity.includes('import androidx.activity.OnBackPressedCallback'), 'modifyMainActivity deve garantire import OnBackPressedCallback');
  assert.strictEqual(modifyMainActivity(patchedMainActivity), patchedMainActivity, 'modifyMainActivity deve essere idempotente');

  // 4. app.json Hardening verification
  const auditAppJsonRaw = fs.readFileSync(path.resolve(process.cwd(), 'app.json'), 'utf-8');
  const auditAppJson = JSON.parse(auditAppJsonRaw);
  assert.strictEqual(auditAppJson.expo?.android?.allowBackup, false, 'app.json deve impostare android.allowBackup=false');
  assert(!auditAppJson.expo?.android?.permissions?.includes('android.permission.SYSTEM_ALERT_WINDOW'), 'SYSTEM_ALERT_WINDOW deve essere rimosso da app.json');
  assert(auditAppJson.expo?.plugins?.includes('./plugins/withAndroidBackPress.js'), 'plugins deve includere withAndroidBackPress.js');

  // 5. sanitizeFileName edge cases
  const { sanitizeFileName: sanitizeTest } = await import('../../src/services/downloads/download-service');
  assert.notStrictEqual(sanitizeTest('..'), '..', 'sanitizeFileName non deve restituire ..');
  assert.notStrictEqual(sanitizeTest('.'), '.', 'sanitizeFileName non deve restituire .');
  assert.notStrictEqual(sanitizeTest('../../etc/passwd'), '../../etc/passwd', 'sanitizeFileName deve prevenire directory traversal');
  assert.strictEqual(sanitizeTest(''), 'unknown', 'sanitizeFileName stringa vuota deve restituire unknown');
  assert.strictEqual(sanitizeTest('Attack on Titan: Final Season!'), 'Attack_on_Titan__Final_Season_', 'sanitizeFileName deve preservare nomi validi');

  // 6. Home modular components
  const homeBarrel = await import('../../src/components/home');
  assert(typeof homeBarrel.HeroBannerSection === 'object' || typeof homeBarrel.HeroBannerSection === 'function', 'HeroBannerSection deve essere esportato');
  assert(typeof homeBarrel.RecommendedCarouselSection === 'object' || typeof homeBarrel.RecommendedCarouselSection === 'function', 'RecommendedCarouselSection deve essere esportato');

  console.log('✓ Audit Codebase (Hardening Deep-link, Resilienza Rete, Validazione Checksum OTA, Plugin MainActivity & De-monolizzazione Home) verificati con successo.');

  // -----------------------------------------------------------------------------
  // [33/33] Verifica Player Fix: Orientamento Orizzontale Stabile, Download Source Error & Riprova Sbloccato
  // -----------------------------------------------------------------------------
  console.log('\n[33/33] Verifica Player Fix: Orientamento Orizzontale Stabile, Download Source Error & Riprova Sbloccato...');

  // 1. Verifica _layout.tsx: nessun lock forzato al cambio orientamento su smartphone
  const layoutSrc = fs.readFileSync(path.resolve(process.cwd(), 'app/_layout.tsx'), 'utf-8');
  assert(layoutSrc.includes('isTablet !== wasTablet'), '_layout.tsx deve mutare lock solo se lo stato tablet cambia realmente');
  assert(!layoutSrc.includes('handleOrientationPolicy();\n    const dimSub = Dimensions.addEventListener(\'change\', handleOrientationPolicy);'), '_layout.tsx non deve ri-eseguire lock su ogni rotazione');

  // 2. Verifica download-service: resolvePlayableLocalUri restituisce null se l\'episodio è in downloading/queued/paused/error
  const downloadServiceSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/services/downloads/download-service.ts'), 'utf-8');
  assert(downloadServiceSrc.includes('item && item.status !== \'completed\''), 'resolvePlayableLocalUri deve verificare che lo status non sia completed');
  assert(downloadServiceSrc.includes('return null;'), 'resolvePlayableLocalUri deve restituire null per download incompleti');

  // 3. Verifica app/player/[id].tsx: GestureDetector & osdOverlay disattivati in presenza di sourceError
  const playerSrc = fs.readFileSync(path.resolve(process.cwd(), 'app/player/[id].tsx'), 'utf-8');
  const playerOrientationHookSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/player/hooks/usePlayerOrientation.ts'),
    'utf-8'
  );
  assert(playerSrc.includes('!showControls && !sourceError && !isLoadingSource && ('), 'GestureDetector deve essere inibito in presenza di sourceError');
  assert(playerSrc.includes('showControls && Boolean(videoUrl) && !sourceError && ('), 'osdOverlay deve essere inibito in presenza di sourceError');
  assert(playerSrc.includes('errorBackBtn'), 'La schermata di errore deve offrire un pulsante indietro dedicato');
  assert(playerSrc.includes('setVideoUrl(null)'), 'loadStream deve resettare videoUrl durante il ricaricamento');
  assert(
    (playerSrc + '\n' + playerOrientationHookSrc).includes('hasNavigatedRef.current || isNavigatingToEpisode'),
    'Il cambio episodio non deve resettare l\'orientamento a verticale durante l\'unmount'
  );
  assert(playerSrc.includes('isBuffering'), 'Il player deve monitorare attivamente lo stato di buffering a metà riproduzione');
  assert(playerSrc.includes('isBufferingOrLoading'), 'isBufferingOrLoading deve includere isBuffering per mostrare l\'indicatore durante i caricamenti');

  // 4. Verifica player.styles.ts: loadingWrapper ha zIndex elevato ed errorBackBtn è definito
  const playerStylesSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/player/player.styles.ts'), 'utf-8');
  assert(playerStylesSrc.includes('zIndex: 40'), 'loadingWrapper deve avere zIndex: 40 per non essere sovrastato');
  assert(playerStylesSrc.includes('errorBackBtn: {'), 'errorBackBtn deve essere presente nei fogli di stile del player');

  console.log('✓ Player Fix: Orientamento Orizzontale Stabile, Download Source Error & Riprova Sbloccato verificati con successo.');

  // -----------------------------------------------------------------------------
  // [34/34] Verifica Sincronizzazione Avanzata: Riprendi a Guardare, Preferiti & Cronologia
  // -----------------------------------------------------------------------------
  console.log('\n[34/34] Verifica Sincronizzazione Avanzata: Riprendi a Guardare, Preferiti & Cronologia...');

  // 1. Verifica che updateContinueWatchingEpisode generi una sync mutation per continueWatching
  AppStorage.clearPendingSyncMutations();
  AppStorage.clearPendingSyncDeletions();
  AppStorage.setObject(StorageKeys.CONTINUE_WATCHING, [
    {
      animeId: 'caughtup-sync-test',
      title: 'CaughtUp Test',
      thumbnail: 'https://example.com/thumb.jpg',
      episodeId: 'ep-1',
      episodeNumber: 1,
      totalEpisodes: 12,
      position: 0,
      duration: 1400,
      percentage: 100,
      isCaughtUp: true,
      updatedAt: 1000,
    },
  ]);

  const updatedCw = AppStorage.updateContinueWatchingEpisode(
    'caughtup-sync-test',
    { id: 'ep-2', number: 2 },
    12
  );
  assert.strictEqual(updatedCw, true, 'updateContinueWatchingEpisode deve restituire true');
  const pendingAfterAdvance = AppStorage.getPendingSyncMutations();
  assert(
    Array.isArray(pendingAfterAdvance.continueWatching),
    'updateContinueWatchingEpisode deve registrare una mutation per continueWatching'
  );
  assert(
    pendingAfterAdvance.continueWatching.some(
      (c: any) => c.animeId === 'caughtup-sync-test' && c.episodeNumber === 2
    ),
    'La mutation continueWatching deve contenere il nuovo episodio avanzato'
  );

  // 2. Verifica che un anime concluso in saveWatchProgress generi tombstone continue_watching e non muti anime estranei
  AppStorage.clearPendingSyncMutations();
  AppStorage.clearPendingSyncDeletions();
  AppStorage.setObject(StorageKeys.CONTINUE_WATCHING, [
    {
      animeId: 'unrelated-anime',
      title: 'Unrelated Anime',
      thumbnail: '',
      episodeId: 'ep-1',
      episodeNumber: 1,
      totalEpisodes: 24,
      position: 500,
      duration: 1400,
      percentage: 35,
      isCaughtUp: false,
      updatedAt: 1000,
    },
    {
      animeId: 'concluded-anime',
      title: 'Concluded Anime',
      thumbnail: '',
      episodeId: 'ep-12',
      episodeNumber: 12,
      totalEpisodes: 12,
      position: 1390,
      duration: 1400,
      percentage: 99,
      isCaughtUp: false,
      updatedAt: 1000,
    },
  ]);

  AppStorage.saveWatchProgress({
    animeId: 'concluded-anime',
    animeTitle: 'Concluded Anime',
    episodeId: 'ep-12',
    episodeNumber: 12,
    totalEpisodes: 12,
    currentTime: 1400,
    duration: 1400,
    isOngoing: false, // Serie conclusa
    nextEpisode: undefined, // Nessun prossimo episodio
  });

  const delsAfterConclude = AppStorage.getPendingSyncDeletions();
  assert(
    delsAfterConclude.some((d) => d.type === 'continue_watching' && d.key === 'concluded-anime'),
    'Il completamento di una serie conclusa deve generare un tombstone continue_watching per quella serie'
  );

  const mutsAfterConclude = AppStorage.getPendingSyncMutations();
  const cwMuts = mutsAfterConclude.continueWatching || [];
  assert(
    !cwMuts.some((c: any) => c.animeId === 'unrelated-anime'),
    'Il completamento di una serie conclusa NON deve mutare arbitrariamente anime estranei in cima alla lista'
  );

  // 3. Verifica atomic acknowledgement: removePendingSyncMutations & removePendingSyncDeletions
  AppStorage.clearPendingSyncMutations();
  AppStorage.clearPendingSyncDeletions();

  AppStorage.recordSyncMutation('favorites', {
    id: 'fav-1',
    title: 'Fav 1',
    thumbnail: '',
    link: '',
    updatedAt: 100,
  });
  AppStorage.recordSyncMutation('favorites', {
    id: 'fav-2',
    title: 'Fav 2',
    thumbnail: '',
    link: '',
    updatedAt: 100,
  });
  AppStorage.recordSyncMutation('continueWatching', {
    animeId: 'cw-1',
    title: 'CW 1',
    thumbnail: '',
    episodeId: 'ep-1',
    episodeNumber: 1,
    updatedAt: 100,
  });

  // Simula arrivo completamento push per solo fav-1: fav-2 e cw-1 devono rimanere intatti
  AppStorage.removePendingSyncMutations({
    favorites: [{ id: 'fav-1', updatedAt: 100 }],
  });
  const remainingMuts = AppStorage.getPendingSyncMutations();
  assert.strictEqual(remainingMuts.favorites.length, 1, 'Solo fav-1 doveva essere rimosso');
  assert.strictEqual(remainingMuts.favorites[0].id, 'fav-2', 'fav-2 deve rimanere in coda');
  assert.strictEqual(remainingMuts.continueWatching.length, 1, 'cw-1 deve rimanere in coda');

  // Simula mutazione concorrente in-flight: fav-2 riceve update a t=200 mentre il push era per t=100
  AppStorage.recordSyncMutation('favorites', {
    id: 'fav-2',
    title: 'Fav 2 Updated In-Flight',
    thumbnail: '',
    link: '',
    updatedAt: 200,
  });
  AppStorage.removePendingSyncMutations({
    favorites: [{ id: 'fav-2', updatedAt: 100 }], // Push completato per versione vecchia a 100
  });
  const remainingAfterInFlight = AppStorage.getPendingSyncMutations();
  assert(remainingAfterInFlight.favorites && remainingAfterInFlight.favorites.length === 1, 'fav-2 con timestamp più recente (200) non deve essere cancellato');
  assert.strictEqual(remainingAfterInFlight.favorites[0].updatedAt, 200);

  // Verifica removePendingSyncDeletions
  AppStorage.recordSyncDeletion('favorite', 'del-1');
  AppStorage.recordSyncDeletion('favorite', 'del-2');
  AppStorage.removePendingSyncDeletions([{ type: 'favorite', key: 'del-1' }]);
  const remainingDels = AppStorage.getPendingSyncDeletions();
  assert.strictEqual(remainingDels.length, 1, 'del-1 deve essere rimosso e del-2 preservato');
  assert.strictEqual(remainingDels[0].key, 'del-2');

  // 4. Verifica prevenzione regressione unmount nel player
  const playerSourceCode = fs.readFileSync(path.resolve(process.cwd(), 'app/player/[id].tsx'), 'utf-8');
  assert(playerSourceCode.includes('hasNavigatedRef.current = true;'), 'player/[id].tsx deve impostare hasNavigatedRef alla navigazione');
  assert(playerSourceCode.includes('!hasNavigatedRef.current && currentAnimeIdRef.current'), 'Il cleanup di unmount non deve sovrascrivere il progresso se la navigazione è già avvenuta');
  assert(playerSourceCode.includes('currentTimeRef.current = savePos;'), 'handleNavigateToEpisode deve aggiornare currentTimeRef al valore salvato');
  assert(playerSourceCode.includes('currentTimeRef.current = finalDuration;'), 'playToEnd deve aggiornare currentTimeRef al valore finale');

  // 5. Verifica pullDeltaIfNeeded e aggancio a schermate
  assert(typeof (SyncManager as any).pullDeltaIfNeeded === 'function', 'SyncManager deve esporre pullDeltaIfNeeded');
  const homeSrc = fs.readFileSync(path.resolve(process.cwd(), 'app/(tabs)/index.tsx'), 'utf-8');
  const favSrc = fs.readFileSync(path.resolve(process.cwd(), 'app/(tabs)/favorites.tsx'), 'utf-8');
  const histSrc = fs.readFileSync(path.resolve(process.cwd(), 'app/(tabs)/history.tsx'), 'utf-8');
  assert(homeSrc.includes('SyncManager.pullDeltaIfNeeded'), 'Home index.tsx deve richiamare pullDeltaIfNeeded on focus');
  assert(favSrc.includes('SyncManager.pullDeltaIfNeeded'), 'Favorites favorites.tsx deve richiamare pullDeltaIfNeeded on focus');
  assert(histSrc.includes('SyncManager.pullDeltaIfNeeded'), 'History history.tsx deve richiamare pullDeltaIfNeeded on focus');

  // 6. Verifica fallback defaults non-null nel backend KuroTV_S
  const serverSyncSrc = fs.readFileSync(path.resolve(process.cwd(), '../KuroTV_S/src/worker/routes/sync.ts'), 'utf-8');
  assert(serverSyncSrc.includes('item.thumbnail || ""'), 'KuroTV_S deve applicare fallback non-null per thumbnail');
  assert(serverSyncSrc.includes('item.title || "Anime"'), 'KuroTV_S deve applicare fallback non-null per title');
  assert(serverSyncSrc.includes('item.episodeId || ""'), 'KuroTV_S deve applicare fallback non-null per episodeId');

  console.log('✓ Sincronizzazione Avanzata: Riprendi a Guardare, Preferiti & Cronologia verificati con successo.');

  // -----------------------------------------------------------------------------
  // 35. Verifica Allineamento Client KuroSync: Cursori di Replica, Anti-Resurrezione Tombstones & Robustezza Payload
  // -----------------------------------------------------------------------------
  console.log('\n[35/35] Verifica Allineamento Client KuroSync: Cursori di Replica, Anti-Resurrezione Tombstones & Robustezza Payload...');

  // 1. Gestione Rigorosa Cursori per Profilo
  SyncManager.resetLastSyncTimestamp('prof-scoping-1');
  SyncManager.resetLastSyncTimestamp('prof-scoping-2');
  assert.strictEqual(SyncManager.getLastSyncTimestamp('prof-scoping-1'), 0, 'Timestamp iniziale per nuovo profilo deve essere 0');
  assert.strictEqual(SyncManager.getLastSyncTimestamp('prof-scoping-2'), 0, 'Timestamp iniziale per secondo profilo deve essere 0');

  SyncManager.setLastSyncTimestamp(50000, 'prof-scoping-1');
  assert.strictEqual(SyncManager.getLastSyncTimestamp('prof-scoping-1'), 50000, 'prof-scoping-1 deve riflettere il suo watermark');
  assert.strictEqual(SyncManager.getLastSyncTimestamp('prof-scoping-2'), 0, 'prof-scoping-2 deve rimanere isolato a 0');

  SyncManager.setLastSyncTimestamp(75000, 'prof-scoping-2');
  assert.strictEqual(SyncManager.getLastSyncTimestamp('prof-scoping-2'), 75000, 'prof-scoping-2 deve salvare il suo timestamp');
  assert.strictEqual(SyncManager.getLastSyncTimestamp('prof-scoping-1'), 50000, 'prof-scoping-1 deve preservare 50000 inalterato');

  // 2. Anti-Resurrezione Tombstones & Pruning Pending Mutations
  AppStorage.clearKnownTombstones();
  AppStorage.clearPendingSyncMutations();

  AppStorage.recordKnownTombstones([
    { type: 'favorite', key: 'tomb-anime-1', deletedAt: 1000 },
    { type: 'continue_watching', key: 'tomb-anime-2', deletedAt: 1500 },
  ]);
  const knownTombs = AppStorage.getKnownTombstones();
  assert.strictEqual(knownTombs.length, 2, 'Devono essere presenti 2 tombstones noti');
  assert(knownTombs.some((t) => t.key === 'tomb-anime-1' && t.deletedAt === 1000));

  // Simula mutazioni locali pre-esistenti prima della ricezione di tombstones
  AppStorage.setObject(StorageKeys.SYNC_PENDING_MUTATIONS, {
    favorites: [
      { id: 'tomb-anime-1', title: 'Old Ghost Title', updatedAt: 800 },
      { id: 'legit-anime-3', title: 'Legit Anime', updatedAt: 2000 },
    ],
    continueWatching: [
      { animeId: 'tomb-anime-2', episodeNumber: 1, updatedAt: 1200 },
    ],
  });

  AppStorage.prunePendingMutationsAgainstTombstones(AppStorage.getKnownTombstones());
  const prunedMuts = AppStorage.getPendingSyncMutations();
  assert(
    !prunedMuts.favorites || !prunedMuts.favorites.some((f: any) => f.id === 'tomb-anime-1'),
    'tomb-anime-1 con updatedAt <= deletedAt deve essere eliminato da pending mutations'
  );
  assert(
    !prunedMuts.continueWatching || !prunedMuts.continueWatching.some((c: any) => c.animeId === 'tomb-anime-2'),
    'tomb-anime-2 con updatedAt <= deletedAt deve essere eliminato da continueWatching pending'
  );
  assert(
    prunedMuts.favorites && prunedMuts.favorites.some((f: any) => f.id === 'legit-anime-3'),
    'legit-anime-3 senza tombstone deve essere preservato intatto'
  );

  // Verifica che una chiamata a recordSyncMutation con timestamp vecchio venga scartata all'origine
  AppStorage.recordSyncMutation('favorites', { id: 'tomb-anime-1', title: 'Old Rejected', updatedAt: 700 });
  const mutsAfterOldCall = AppStorage.getPendingSyncMutations();
  assert(
    !mutsAfterOldCall.favorites || !mutsAfterOldCall.favorites.some((f: any) => f.id === 'tomb-anime-1'),
    'recordSyncMutation con updatedAt <= deletedAt deve essere scartata all origine per tombstone dominance'
  );

  // Simula ri-aggiunta legittima da parte dell utente (updatedAt > deletedAt): deve rimuovere il tombstone
  AppStorage.recordSyncMutation('favorites', { id: 'tomb-anime-1', title: 'Restored Title', updatedAt: 2500 });
  const tombsAfterRestore = AppStorage.getKnownTombstones();
  assert(
    !tombsAfterRestore.some((t) => t.key === 'tomb-anime-1'),
    'Ri-aggiunta di tomb-anime-1 deve rimuovere il tombstone corrispondente'
  );

  // 3. Verifica Merge Local & Remote con Known Tombstones
  const localStateTest: LocalStorageState = {
    favorites: [
      { id: 'fav-kept', title: 'Fav Kept', thumbnail: '', link: '', updatedAt: 500, genres: [] },
      { id: 'fav-purged', title: 'Fav Purged', thumbnail: '', link: '', updatedAt: 400, genres: [] },
    ],
    continueWatching: [],
    watchHistory: [],
    watchProgress: [],
    sharedSettings: {},
    searchHistory: [],
  };
  const remotePullTest: RemotePullResponse = {
    serverTime: 60000,
    profile: { id: 'p1', name: 'Main' },
    deltas: {
      favorites: [{ id: 'fav-kept', title: 'Fav Kept Updated', thumbnail: '', link: '', updatedAt: 800, genres: [] }],
      continueWatching: [],
      watchHistory: [],
      watchProgress: [],
      sharedSettings: {},
      searchHistory: [],
    },
    tombstones: [],
  };
  const externalKnownTombs = [{ type: 'favorite', key: 'fav-purged', deletedAt: 600 }];
  const mergeResult = mergeLocalAndRemote(
    localStateTest,
    remotePullTest,
    [],
    {},
    externalKnownTombs
  );
  assert.strictEqual(mergeResult.state.favorites.length, 1, 'Solo fav-kept deve essere presente');
  assert.strictEqual(mergeResult.state.favorites[0].id, 'fav-kept');
  assert.strictEqual(mergeResult.state.favorites[0].title, 'Fav Kept Updated', 'LWW deve adottare il titolo remoto piu recente');

  // Cleanup
  AppStorage.clearKnownTombstones();
  AppStorage.clearPendingSyncMutations();
  AppStorage.clearPendingSyncDeletions();

  console.log('✓ Allineamento Client KuroSync: Cursori di Replica, Anti-Resurrezione Tombstones & Robustezza Payload verificati con successo.');

  // =========================================================================
  // 36. Verifica Fase 1: Storage & Sync correctness (F3, F4, F7, F15, F9, F28, NEW-6)
  // =========================================================================
  console.log('\n[36/36] Verifica Fase 1: Storage & Sync correctness...');

  const savedServerUrlBeforeF1 = AppStorage.getString(StorageKeys.SYNC_SERVER_URL);
  const savedServerUrlBackupBeforeF1 = AppStorage.getString('sync.server_url_backup');
  const savedDeviceTokenBeforeF1 = AppStorage.getString(StorageKeys.SYNC_DEVICE_TOKEN);
  const savedProfileIdBeforeF1 = AppStorage.getString(StorageKeys.SYNC_PROFILE_ID);
  const savedSyncEnabledBeforeF1 = AppStorage.getBoolean(StorageKeys.SYNC_IS_ENABLED);
  const savedLastKnownServerUrlF1 = (SyncManager as any).lastKnownServerUrl;
  const savedLastSyncTsF1 = AppStorage.getNumber(StorageKeys.SYNC_LAST_TIMESTAMP);
  const savedLastSyncTimeF1 = AppStorage.getNumber(StorageKeys.SYNC_LAST_TIME);
  const savedSettingsBeforeF1 = AppStorage.getSettings();
  const savedEndingThresholdBeforeF1 = AppStorage.getEndingThreshold();
  const savedSyncClientF1 = (SyncManager as any).client;
  const savedSyncingF1 = (SyncManager as any).isSyncing;
  const savedSupportsMalRawF1 = AppStorage.getString(StorageKeys.SYNC_SERVER_SUPPORTS_MAL_AUTH);

  try {
    // --- F3: saveSettings preserva customDomain e aggiorna scraperConfig ---
    AppStorage.clearPendingSyncMutations();
    AppStorage.clearPendingSyncDeletions();
    AppStorage.clearKnownTombstones();
    AppStorage.setTld('so');

    const savedBoth = AppStorage.saveSettings({
      tld: 'ac',
      customDomain: 'https://custom.example',
    });
    assert.strictEqual(savedBoth.customDomain, 'https://custom.example', 'F3: saveSettings deve preservare customDomain quando tld è presente');
    assert.strictEqual(AppStorage.getCustomDomain(), 'https://custom.example', 'F3: MMKV deve preservare customDomain');
    assert.strictEqual(savedBoth.tld, 'ac', 'F3: saveSettings deve preservare tld esplicito');
    assert.strictEqual(scraperConfig.getBaseUrl(), 'https://custom.example', 'F3: scraperConfig deve aggiornarsi a customDomain');
    assert.strictEqual(
      AppStorage.getPendingSyncMutations().sharedSettings?.customDomain,
      'https://custom.example',
      'F3: saveSettings locale deve accodare customDomain in sharedSettings'
    );

    AppStorage.clearPendingSyncMutations();
    const savedRemoteBoth = AppStorage.saveSettings(
      { tld: 'tv', customDomain: 'https://custom-remote.example/' },
      true
    );
    assert.strictEqual(savedRemoteBoth.customDomain, 'https://custom-remote.example', 'F3: sync remoto deve normalizzare e preservare customDomain');
    assert.strictEqual(scraperConfig.getBaseUrl(), 'https://custom-remote.example', 'F3: sync remoto deve aggiornare scraperConfig.setBaseUrl');
    assert.strictEqual(
      AppStorage.getPendingSyncMutations().sharedSettings,
      undefined,
      'F3: saveSettings con isRemoteSync=true non deve generare sync loop'
    );

    AppStorage.clearPendingSyncMutations();
    const savedNoScheme = AppStorage.saveSettings({ customDomain: 'custom-noscheme.example/' });
    assert.strictEqual(savedNoScheme.customDomain, 'https://custom-noscheme.example', 'F3: saveSettings deve normalizzare customDomain privo di schema');
    assert.strictEqual(scraperConfig.getBaseUrl(), 'https://custom-noscheme.example');
    assert.strictEqual(AppStorage.getPendingSyncMutations().sharedSettings?.customDomain, 'https://custom-noscheme.example');

    AppStorage.clearPendingSyncMutations();
    const clearedRemote = AppStorage.saveSettings({ tld: 'tv', customDomain: '' }, true);
    assert.strictEqual(clearedRemote.customDomain, undefined, 'F3: customDomain vuoto deve rimuovere customDomain');
    assert.strictEqual(clearedRemote.tld, 'tv', 'F3: customDomain vuoto deve applicare il tld fornito');
    assert.strictEqual(scraperConfig.getBaseUrl(), 'https://www.animeworld.tv');
    assert.strictEqual(AppStorage.getPendingSyncMutations().sharedSettings, undefined, 'F3: clear remoto non deve generare sync loop');

    AppStorage.setCustomDomain('https://to-be-cleared-by-tld.example', true);
    let latestNotifiedSettings: any = null;
    const unsubTldCheck = AppStorage.addSettingsListener((s) => {
      latestNotifiedSettings = s;
    });
    const tldOnly = AppStorage.saveSettings({ tld: 'ac' }, true);
    unsubTldCheck();
    assert.strictEqual(tldOnly.customDomain, undefined, 'F3: saveSettings({ tld }) senza customDomain deve azzerare customDomain anche nel valore di ritorno');
    assert.strictEqual(latestNotifiedSettings?.customDomain, undefined, 'F3: listener deve ricevere customDomain rimosso');
    assert.strictEqual(scraperConfig.getBaseUrl(), 'https://www.animeworld.ac');

    // F3 edge cases: uppercase scheme, clearing customDomain via tld-only local saveSettings, whitespace/unnormalized tld, explicit undefined
    AppStorage.clearPendingSyncMutations();
    const savedUpperScheme = AppStorage.saveSettings({ customDomain: 'HTTPS://CUSTOM.EXAMPLE/' });
    assert.strictEqual(savedUpperScheme.customDomain, 'https://CUSTOM.EXAMPLE', 'F3: schema HTTPS:// maiuscolo deve essere normalizzato senza doppio prefisso');
    assert.strictEqual(scraperConfig.getBaseUrl(), 'https://CUSTOM.EXAMPLE');

    AppStorage.clearPendingSyncMutations();
    AppStorage.setCustomDomain('https://clear-me.example');
    AppStorage.clearPendingSyncMutations();
    AppStorage.saveSettings({ tld: '  .AC  ' });
    assert.deepStrictEqual(
      AppStorage.getPendingSyncMutations().sharedSettings,
      { tld: 'ac', customDomain: '' },
      'F3: saveSettings({ tld }) locale che rimuove customDomain deve emettere customDomain: "" e tld normalizzato'
    );

    AppStorage.clearPendingSyncMutations();
    const savedWsTldWithCustom = AppStorage.saveSettings({
      tld: '   ',
      customDomain: 'https://ok.example',
    });
    assert.strictEqual(savedWsTldWithCustom.tld, 'example');
    assert.deepStrictEqual(
      AppStorage.getPendingSyncMutations().sharedSettings,
      { customDomain: 'https://ok.example' },
      'F3: tld solo spazi non deve finire in sharedSettings pending'
    );

    AppStorage.clearPendingSyncMutations();
    AppStorage.setTld('so');
    const savedWsTldOnly = AppStorage.saveSettings({ tld: '   ' });
    assert.strictEqual(savedWsTldOnly.tld, 'so', 'F3: tld solo spazi deve preservare il tld corrente');
    assert.strictEqual(AppStorage.getPendingSyncMutations().sharedSettings, undefined);

    AppStorage.setCustomDomain('https://keep.example');
    const savedExplicitUndef = AppStorage.saveSettings({ autoplayNext: false, customDomain: undefined });
    assert.strictEqual(savedExplicitUndef.customDomain, 'https://keep.example', 'F3: customDomain: undefined esplicito non deve desincronizzare MMKV da scraperConfig');
    assert.strictEqual(AppStorage.getCustomDomain(), 'https://keep.example');
    assert.strictEqual(scraperConfig.getBaseUrl(), 'https://keep.example');

    // --- NEW-6: setCustomDomain / removeCustomDomain + listener + sync + compound key parser ---
    AppStorage.clearPendingSyncMutations();
    const listenerEvents: Array<{ customDomain?: string; tld: string }> = [];
    const unsubCustomDomain = AppStorage.addSettingsListener((s) => {
      listenerEvents.push({ customDomain: s.customDomain, tld: s.tld });
    });

    AppStorage.setCustomDomain('https://proxy.foo.bar/');
    assert.strictEqual(AppStorage.getCustomDomain(), 'https://proxy.foo.bar');
    assert.strictEqual(AppStorage.getTld(), 'bar');
    assert.strictEqual(scraperConfig.getBaseUrl(), 'https://proxy.foo.bar');
    assert.strictEqual(listenerEvents.length, 1, 'NEW-6: setCustomDomain deve notificare i listener');
    assert.deepStrictEqual(AppStorage.getPendingSyncMutations().sharedSettings, {
      customDomain: 'https://proxy.foo.bar',
      tld: 'bar',
    });

    AppStorage.clearPendingSyncMutations();
    AppStorage.setCustomDomain('https://proxy-remote.foo.baz', true);
    assert.strictEqual(AppStorage.getPendingSyncMutations().sharedSettings, undefined, 'NEW-6: setCustomDomain remoto non deve accodare mutazioni');
    assert.strictEqual(listenerEvents.length, 2, 'NEW-6: setCustomDomain remoto deve comunque notificare i listener');

    AppStorage.clearPendingSyncMutations();
    AppStorage.removeCustomDomain();
    assert.strictEqual(AppStorage.getCustomDomain(), undefined, 'NEW-6: removeCustomDomain deve rimuovere customDomain');
    assert.strictEqual(AppStorage.getTld(), 'so', 'NEW-6: removeCustomDomain deve ripristinare il TLD default so (non baz)');
    assert.strictEqual(scraperConfig.getBaseUrl(), 'https://www.animeworld.so');
    assert.strictEqual(listenerEvents.length, 3, 'NEW-6: removeCustomDomain deve notificare i listener');
    assert.deepStrictEqual(AppStorage.getPendingSyncMutations().sharedSettings, {
      customDomain: '',
      tld: 'so',
    });

    AppStorage.clearPendingSyncMutations();
    AppStorage.setCustomDomain('https://proxy-again.foo.qux', true);
    AppStorage.removeCustomDomain(true);
    assert.strictEqual(AppStorage.getTld(), 'so');
    assert.strictEqual(AppStorage.getPendingSyncMutations().sharedSettings, undefined, 'NEW-6: removeCustomDomain remoto non deve accodare mutazioni');
    unsubCustomDomain();

    assert.deepStrictEqual(parseWatchItemCompoundKey('re:zero-subita.abc123:5'), {
      animeId: 're:zero-subita.abc123',
      episodeNumber: 5,
    });
    assert.deepStrictEqual(parseWatchItemCompoundKey('a:b:c:12.5'), {
      animeId: 'a:b:c',
      episodeNumber: 12.5,
    });
    assert.deepStrictEqual(parseWatchItemCompoundKey('re:zero-subita.abc123'), {
      animeId: 're:zero-subita.abc123',
    });
    assert.deepStrictEqual(parseWatchItemCompoundKey('one-piece:7'), {
      animeId: 'one-piece',
      episodeNumber: 7,
    });
    assert.deepStrictEqual(parseWatchItemCompoundKey(':5'), { animeId: ':5' });
    assert.deepStrictEqual(parseWatchItemCompoundKey('one-piece:'), { animeId: 'one-piece:' });

    AppStorage.clearPendingSyncMutations();
    AppStorage.clearPendingSyncDeletions();
    AppStorage.clearKnownTombstones();
    AppStorage.recordSyncMutation('watchProgress', {
      animeId: 're:zero-subita.abc123',
      animeTitle: 'Re:Zero',
      thumbnail: '',
      episodeId: 'ep-5',
      episodeNumber: 5,
      currentTime: 300,
      duration: 1400,
      percentage: 21,
      isCompleted: false,
      updatedAt: 1000,
    });
    AppStorage.recordSyncMutation('watchProgress', {
      animeId: 're:zero-subita.abc123',
      animeTitle: 'Re:Zero',
      thumbnail: '',
      episodeId: 'ep-6',
      episodeNumber: 6,
      currentTime: 100,
      duration: 1400,
      percentage: 7,
      isCompleted: false,
      updatedAt: 1000,
    });
    AppStorage.recordSyncDeletion('watch_progress', 're:zero-subita.abc123:5', 2000);
    const remainingColonWp = AppStorage.getPendingSyncMutations().watchProgress || [];
    assert.strictEqual(remainingColonWp.length, 1, 'NEW-6: recordSyncDeletion deve rimuovere la mutazione corretta quando animeId contiene :');
    assert.strictEqual(remainingColonWp[0].episodeNumber, 6);

    // Verifica NEW-6 in SyncManager.performFullSync (purge watch_progress tombstone con ':' in animeId)
    AppStorage.clearPendingSyncMutations();
    AppStorage.clearPendingSyncDeletions();
    AppStorage.clearKnownTombstones();
    const colonProgKey5 = `${StorageKeys.WATCH_PROGRESS_PREFIX}re:zero-subita.abc123.5`;
    const colonProgKey6 = `${StorageKeys.WATCH_PROGRESS_PREFIX}re:zero-subita.abc123.6`;
    AppStorage.setObject(colonProgKey5, {
      animeId: 're:zero-subita.abc123',
      animeTitle: 'Re:Zero',
      thumbnail: '',
      episodeId: 'ep-5',
      episodeNumber: 5,
      currentTime: 300,
      duration: 1400,
      percentage: 21,
      isCompleted: false,
      updatedAt: 1000,
    });
    AppStorage.setObject(colonProgKey6, {
      animeId: 're:zero-subita.abc123',
      animeTitle: 'Re:Zero',
      thumbnail: '',
      episodeId: 'ep-6',
      episodeNumber: 6,
      currentTime: 100,
      duration: 1400,
      percentage: 7,
      isCompleted: false,
      updatedAt: 1000,
    });
    AppStorage.setString(StorageKeys.SYNC_SERVER_URL, 'https://sync-f1.example');
    AppStorage.setString(StorageKeys.SYNC_DEVICE_TOKEN, 'tok-f1');
    AppStorage.setString(StorageKeys.SYNC_PROFILE_ID, 'prof-f1');
    AppStorage.setBoolean(StorageKeys.SYNC_IS_ENABLED, true);
    (SyncManager as any).isSyncing = false;
    (SyncManager as any).lastKnownServerUrl = 'https://sync-f1.example';
    (SyncManager as any).client = {
      getBaseUrl: () => 'https://sync-f1.example',
      setBaseUrl: () => {},
      getDeviceToken: () => 'tok-f1',
      setDeviceToken: () => {},
      pullDelta: async () => ({
        serverTime: 5000,
        deltas: {
          favorites: [],
          continueWatching: [],
          watchHistory: [],
          watchProgress: [],
          sharedSettings: {},
          searchHistory: [],
        },
        tombstones: [{ type: 'watch_progress', key: 're:zero-subita.abc123:5', deletedAt: 2000 }],
      }),
      pushDelta: async () => ({ ok: true, serverTime: 5001, appliedCount: 0 }),
    };
    const syncColonRes = await SyncManager.performFullSync();
    assert.strictEqual(syncColonRes.ok, true);
    assert.strictEqual(AppStorage.getObject(colonProgKey5), null, 'NEW-6: performFullSync deve rimuovere watch_progress tombstone con : in animeId');
    assert(AppStorage.getObject(colonProgKey6) !== null, 'NEW-6: episodi non colpiti dal tombstone devono restare intatti');
    AppStorage.remove(colonProgKey5);
    AppStorage.remove(colonProgKey6);

    // Verifica F4/NEW-6 in performFullSync: tombstone lowercase remoto deve purgare chiave MMKV mixed-case
    AppStorage.clearPendingSyncMutations();
    AppStorage.clearPendingSyncDeletions();
    AppStorage.clearKnownTombstones();
    const mixedProgKey10 = `${StorageKeys.WATCH_PROGRESS_PREFIX}one-piece-subita.qzG-LE.10`;
    AppStorage.setObject(mixedProgKey10, {
      animeId: 'one-piece-subita.qzG-LE',
      animeTitle: 'One Piece',
      thumbnail: '',
      episodeId: 'ep-10',
      episodeNumber: 10,
      currentTime: 100,
      duration: 1400,
      percentage: 7,
      isCompleted: false,
      updatedAt: 1500,
    });
    (SyncManager as any).client = {
      getBaseUrl: () => 'https://sync-f1.example',
      setBaseUrl: () => {},
      getDeviceToken: () => 'tok-f1',
      setDeviceToken: () => {},
      pullDelta: async () => ({
        serverTime: 6000,
        deltas: {
          favorites: [],
          continueWatching: [],
          watchHistory: [],
          watchProgress: [],
          sharedSettings: {},
          searchHistory: [],
        },
        tombstones: [{ type: 'watch_progress', key: 'one-piece-subita.qzg-le:10', deletedAt: 2000 }],
      }),
      pushDelta: async () => ({ ok: true, serverTime: 6001, appliedCount: 0 }),
    };
    const syncMixedRes = await SyncManager.performFullSync();
    assert.strictEqual(syncMixedRes.ok, true);
    assert.strictEqual(
      AppStorage.getObject(mixedProgKey10),
      null,
      'F4/NEW-6: performFullSync deve rimuovere anche la chiave MMKV mixed-case colpita da tombstone lowercase'
    );

    // --- F4: tombstones lowercase in SYNC_KNOWN_TOMBSTONES bloccano ID mixed-case ---
    AppStorage.clearKnownTombstones();
    const mixedId = 'one-piece-subita.qzG-LE';
    AppStorage.recordKnownTombstones([
      { type: 'favorite', key: mixedId, deletedAt: 2000 },
      { type: 'continue_watching', key: mixedId, deletedAt: 2000 },
      { type: 'watch_history', key: `${mixedId}:10`, deletedAt: 2000 },
      { type: 'watch_progress', key: `${mixedId}:10`, deletedAt: 2000 },
    ]);
    const storedLowerTombs = AppStorage.getKnownTombstones();
    assert(storedLowerTombs.every((t) => t.key === t.key.toLowerCase()), 'Precondizione F4: known tombstones sono salvati lowercase');

    const mixedCaseMergeBlocked = mergeLocalAndRemote(
      {
        favorites: [{ id: mixedId, title: 'One Piece', thumbnail: '', link: '', genres: [], updatedAt: 1500 }],
        continueWatching: [
          {
            animeId: mixedId,
            title: 'One Piece',
            thumbnail: '',
            episodeId: 'ep-10',
            episodeNumber: 10,
            position: 100,
            duration: 1400,
            percentage: 7,
            updatedAt: 1500,
          },
        ],
        watchHistory: [
          {
            animeId: mixedId,
            title: 'One Piece',
            thumbnail: '',
            episodeId: 'ep-10',
            episodeNumber: 10,
            position: 100,
            duration: 1400,
            progressPercent: 7,
            updatedAt: 1500,
          },
        ],
        watchProgress: [
          {
            animeId: mixedId,
            animeTitle: 'One Piece',
            thumbnail: '',
            episodeId: 'ep-10',
            episodeNumber: 10,
            currentTime: 100,
            duration: 1400,
            percentage: 7,
            isCompleted: false,
            updatedAt: 1500,
          },
        ],
        sharedSettings: {},
        searchHistory: [],
      },
      {
        serverTime: 5000,
        deltas: {
          favorites: [{ id: mixedId, title: 'One Piece Stale', thumbnail: '', link: '', genres: [], updatedAt: 1800 }],
          continueWatching: [
            {
              animeId: mixedId,
              title: 'One Piece Stale',
              thumbnail: '',
              episodeId: 'ep-10',
              episodeNumber: 10,
              position: 200,
              duration: 1400,
              percentage: 14,
              updatedAt: 1800,
            },
          ],
          watchHistory: [
            {
              animeId: mixedId,
              title: 'One Piece Stale',
              thumbnail: '',
              episodeId: 'ep-10',
              episodeNumber: 10,
              position: 200,
              duration: 1400,
              progressPercent: 14,
              updatedAt: 1800,
            },
          ],
          watchProgress: [
            {
              animeId: mixedId,
              animeTitle: 'One Piece Stale',
              thumbnail: '',
              episodeId: 'ep-10',
              episodeNumber: 10,
              currentTime: 200,
              duration: 1400,
              percentage: 14,
              isCompleted: false,
              updatedAt: 1800,
            },
          ],
          sharedSettings: {},
          searchHistory: [],
        },
        tombstones: [
          // Older remote tombstone mixed-case must NOT downgrade known tombstone at 2000
          { type: 'favorite', key: mixedId, deletedAt: 1000 },
        ],
      },
      // Older localDeletion mixed-case must NOT downgrade known tombstone at 2000
      [{ type: 'continue_watching', key: mixedId, deletedAt: 1000 }],
      {},
      storedLowerTombs
    );
    assert.strictEqual(mixedCaseMergeBlocked.state.favorites.length, 0, 'F4: tombstone lowercase deve bloccare favorite mixed-case (e non essere degradato da remote.tombstones più vecchio)');
    assert.strictEqual(mixedCaseMergeBlocked.state.continueWatching.length, 0, 'F4: tombstone lowercase deve bloccare continue_watching mixed-case (e non essere degradato da localDeletions più vecchio)');
    assert.strictEqual(mixedCaseMergeBlocked.state.watchHistory.length, 0, 'F4: tombstone lowercase deve bloccare watch_history mixed-case');
    assert.strictEqual(mixedCaseMergeBlocked.state.watchProgress.length, 0, 'F4: tombstone lowercase deve bloccare watch_progress mixed-case');

    // Ri-aggiunta più recente (updatedAt > deletedAt) deve passare regolarmente
    const mixedCaseMergeReAdded = mergeLocalAndRemote(
      {
        favorites: [],
        continueWatching: [],
        watchHistory: [],
        watchProgress: [],
        sharedSettings: {},
        searchHistory: [],
      },
      {
        serverTime: 5000,
        deltas: {
          favorites: [{ id: mixedId, title: 'One Piece Restored', thumbnail: '', link: '', genres: [], updatedAt: 2500 }],
          continueWatching: [],
          watchHistory: [],
          watchProgress: [],
          sharedSettings: {},
          searchHistory: [],
        },
        tombstones: [],
      },
      [],
      {},
      storedLowerTombs
    );
    assert.strictEqual(mixedCaseMergeReAdded.state.favorites.length, 1, 'F4: ri-aggiunta con updatedAt > deletedAt deve essere consentita');

    // F4 edge case: deletedAt undefined/NaN in remote.tombstones non deve corrompere knownTombstones a NaN
    const mergeNanTomb = mergeLocalAndRemote(
      {
        favorites: [{ id: mixedId, title: 'One Piece', thumbnail: '', link: '', genres: [], updatedAt: 1500 }],
        continueWatching: [],
        watchHistory: [],
        watchProgress: [],
        sharedSettings: {},
        searchHistory: [],
      },
      {
        serverTime: 5000,
        deltas: {
          favorites: [],
          continueWatching: [],
          watchHistory: [],
          watchProgress: [],
          sharedSettings: {},
          searchHistory: [],
        },
        tombstones: [{ type: 'favorite', key: mixedId, deletedAt: undefined as any }],
      },
      [],
      {},
      [{ type: 'favorite', key: mixedId.toLowerCase(), deletedAt: 2000 }]
    );
    assert.strictEqual(mergeNanTomb.state.favorites.length, 0, 'F4: deletedAt undefined/NaN remoto non deve disabilitare tombstone valido');

    // F4 edge case: prunePendingMutationsAgainstTombstones deve usare Math.max sui duplicati case-insensitive e .trim()
    AppStorage.clearPendingSyncMutations();
    AppStorage.setObject(StorageKeys.SYNC_PENDING_MUTATIONS, {
      favorites: [{ id: mixedId, title: 'OP', updatedAt: 1500 }],
    });
    AppStorage.prunePendingMutationsAgainstTombstones([
      { type: 'favorite', key: mixedId, deletedAt: 2000 },
      { type: 'favorite', key: `  ${mixedId.toLowerCase()}  `, deletedAt: 1000 },
    ]);
    assert.strictEqual(
      AppStorage.getPendingSyncMutations().favorites,
      undefined,
      'F4: prunePendingMutationsAgainstTombstones non deve degradare tombstone più recente con duplicato più vecchio'
    );

    // F4/F9 edge case: recordSyncDeletions conserva Math.max(deletedAt) e recordSyncMutation deduplica searchHistory con .trim()
    AppStorage.clearPendingSyncDeletions();
    AppStorage.clearKnownTombstones();
    AppStorage.recordSyncDeletion('favorite', mixedId, 3000);
    AppStorage.recordSyncDeletion('favorite', mixedId, 1000);
    const delWithMax = AppStorage.getPendingSyncDeletions().find((d) => d.key === mixedId);
    assert.strictEqual(delWithMax?.deletedAt, 3000, 'F4: recordSyncDeletions deve preservare il deletedAt maggiore');
    AppStorage.clearPendingSyncMutations();
    AppStorage.recordSyncMutation('searchHistory', { query: '  Frieren  ', timestamp: 100 });
    AppStorage.recordSyncMutation('searchHistory', { query: 'Frieren', timestamp: 200 });
    assert.strictEqual(
      AppStorage.getPendingSyncMutations().searchHistory?.length,
      1,
      'F9: recordSyncMutation deve deduplicare searchHistory con .trim().toLowerCase()'
    );
    assert.strictEqual(AppStorage.getPendingSyncMutations().searchHistory[0].timestamp, 200);

    // --- F7 & F15: endingThresholdSeconds = 0 disattivato + pos > 30 uniforme ---
    AppStorage.setEndingThreshold(0);
    assert.strictEqual(AppStorage.getEndingThreshold(), 0);
    const savedAt80WithZero = AppStorage.saveWatchProgress({
      animeId: 'f7-threshold-zero',
      animeTitle: 'Threshold Zero',
      episodeId: 'ep-1',
      episodeNumber: 1,
      currentTime: 240,
      duration: 300, // 80%, 60s remaining
    });
    assert.strictEqual(savedAt80WithZero?.isCompleted, false, 'F7: endingThreshold=0 non deve ripiegare a 90s e marcare completato all\'80%');
    const savedNearEndWithZero = AppStorage.saveWatchProgress({
      animeId: 'f7-threshold-zero',
      animeTitle: 'Threshold Zero',
      episodeId: 'ep-2',
      episodeNumber: 2,
      currentTime: 295,
      duration: 300, // 98% >= 90%
    });
    assert.strictEqual(savedNearEndWithZero?.isCompleted, true, 'F7: >=90% deve comunque risultare completato');

    AppStorage.setEndingThreshold(90);
    const savedAt80With90 = AppStorage.saveWatchProgress({
      animeId: 'f7-threshold-90',
      animeTitle: 'Threshold 90',
      episodeId: 'ep-1',
      episodeNumber: 1,
      currentTime: 240,
      duration: 300,
    });
    assert.strictEqual(savedAt80With90?.isCompleted, true, 'F7: endingThreshold=90 deve marcare completato a 60s dalla fine');

    const savedShortClipEarly = AppStorage.saveWatchProgress({
      animeId: 'f15-short-clip',
      animeTitle: 'Short Clip',
      episodeId: 'ep-1',
      episodeNumber: 1,
      currentTime: 20,
      duration: 60, // < 90s and pos <= 30
    });
    assert.strictEqual(savedShortClipEarly?.isCompleted, false, 'F15: video < 90s a pos <= 30s non deve risultare completato');
    assert.strictEqual(hasReachedEpisodeCompletionThreshold(240, 300, 0), false);
    assert.strictEqual(hasReachedEpisodeCompletionThreshold(240, 300, undefined), true);
    assert.strictEqual(hasReachedEpisodeCompletionThreshold(20, 60, 90), false);
    assert.strictEqual(hasReachedEpisodeCompletionThreshold(40, 60, 90), true);
    assert.strictEqual(hasReachedEpisodeCompletionThreshold(0, 0, 90), false);
    const playerF7Src = fs.readFileSync(path.resolve(process.cwd(), 'app/player/[id].tsx'), 'utf-8');
    assert(
      playerF7Src.includes('hasReachedEpisodeCompletionThreshold(') &&
        playerF7Src.includes('const isCompleted = crossedCompletionThreshold;'),
      'F7/F15: player/[id].tsx deve riusare hasReachedEpisodeCompletionThreshold anche per isCompleted di KuroSync'
    );
    AppStorage.remove(`${StorageKeys.WATCH_PROGRESS_PREFIX}f7-threshold-zero.1`);
    AppStorage.remove(`${StorageKeys.WATCH_PROGRESS_PREFIX}f7-threshold-zero.2`);
    AppStorage.remove(`${StorageKeys.WATCH_PROGRESS_PREFIX}f7-threshold-90.1`);
    AppStorage.remove(`${StorageKeys.WATCH_PROGRESS_PREFIX}f15-short-clip.1`);
    AppStorage.removeContinueWatching('f7-threshold-zero');
    AppStorage.removeContinueWatching('f7-threshold-90');
    AppStorage.removeContinueWatching('f15-short-clip');

    // --- F9: removePendingSyncMutations non cancella sharedSettings / searchHistory modificati in-flight ---
    AppStorage.clearPendingSyncMutations();
    AppStorage.clearPendingSyncDeletions();
    AppStorage.clearKnownTombstones();

    AppStorage.recordSyncMutation('sharedSettings', {
      endingThresholdSeconds: 0,
      autoplayNext: true,
      themeSettings: { family: 'pikachu', mode: 'dark', modes: { oled: 'dark', pikachu: 'dark' } },
      aniSkipSettings: { mode: 'auto', enableOpening: true, enableEnding: true, enableRecap: true, buttonDuration: 15 },
    });
    AppStorage.recordSyncMutation('searchHistory', { query: 'One Piece', timestamp: 200 });
    AppStorage.recordSyncMutation('searchHistory', { query: 'Naruto', timestamp: 100 });
    AppStorage.recordSyncMutation('searchHistory', { query: 'Bleach', timestamp: 150 });

    AppStorage.removePendingSyncMutations({
      sharedSettings: {
        endingThresholdSeconds: 90, // modificato in-flight -> preservare 0
        autoplayNext: true, // invariato -> rimuovere
        themeSettings: { family: 'oled', mode: 'dark', modes: { oled: 'dark', pikachu: 'dark' } }, // modificato annidato -> preservare
        aniSkipSettings: { buttonDuration: 15, enableRecap: true, enableEnding: true, enableOpening: true, mode: 'auto' }, // chiavi riordinate ma identiche -> rimuovere
      },
      searchHistory: [
        { query: 'one piece', timestamp: 100 }, // più vecchio -> preservare timestamp 200
        { query: 'Naruto', timestamp: 100 }, // stesso timestamp -> rimuovere
      ],
    });
    const afterF9Direct = AppStorage.getPendingSyncMutations();
    assert.strictEqual(afterF9Direct.sharedSettings?.endingThresholdSeconds, 0, 'F9: primitiva sharedSettings modificata in-flight deve essere preservata');
    assert.strictEqual('autoplayNext' in (afterF9Direct.sharedSettings || {}), false, 'F9: primitiva sharedSettings invariata deve essere rimossa');
    assert.strictEqual(afterF9Direct.sharedSettings?.themeSettings?.family, 'pikachu', 'F9: oggetto annidato sharedSettings modificato in-flight deve essere preservato');
    assert.strictEqual('aniSkipSettings' in (afterF9Direct.sharedSettings || {}), false, 'F9: oggetto annidato identico con ordine chiavi diverso deve essere rimosso');
    assert.strictEqual(afterF9Direct.searchHistory?.length, 2, 'F9: searchHistory aggiornata o aggiunta in-flight deve essere preservata');
    assert(afterF9Direct.searchHistory.some((s: any) => s.query === 'One Piece' && s.timestamp === 200));
    assert(afterF9Direct.searchHistory.some((s: any) => s.query === 'Bleach' && s.timestamp === 150));

    // Integration test F9 tramite SyncManager.pushPending con pushDelta in-flight
    AppStorage.clearPendingSyncMutations();
    AppStorage.clearPendingSyncDeletions();
    AppStorage.recordSyncMutation('sharedSettings', { endingThresholdSeconds: 90 });
    AppStorage.recordSyncMutation('searchHistory', { query: 'Frieren', timestamp: 100 });
    let resolvePush!: (value: any) => void;
    let pushStartedResolve!: () => void;
    const pushStarted = new Promise<void>((res) => {
      pushStartedResolve = res;
    });
    (SyncManager as any).isSyncing = false;
    (SyncManager as any).client = {
      getBaseUrl: () => 'https://sync-f1.example',
      setBaseUrl: () => {},
      getDeviceToken: () => 'tok-f1',
      setDeviceToken: () => {},
      pushDelta: () => {
        pushStartedResolve();
        return new Promise((res) => {
          resolvePush = res;
        });
      },
    };
    const pushPromise = SyncManager.pushPending(false, { manual: true });
    await pushStarted;
    // Simula modifiche utente mentre pushDelta è in volo
    AppStorage.recordSyncMutation('sharedSettings', { endingThresholdSeconds: 0 });
    AppStorage.recordSyncMutation('searchHistory', { query: 'Frieren', timestamp: 250 });
    resolvePush({ ok: true, serverTime: 9000, appliedCount: 2 });
    const pushRes = await pushPromise;
    assert.strictEqual(pushRes.ok, true);
    const afterF9InFlight = AppStorage.getPendingSyncMutations();
    assert.strictEqual(afterF9InFlight.sharedSettings?.endingThresholdSeconds, 0, 'F9 integration: setting modificato durante pushDelta deve sopravvivere all\'ack');
    assert(
      Array.isArray(afterF9InFlight.searchHistory) &&
        afterF9InFlight.searchHistory.some((s: any) => s.query === 'Frieren' && s.timestamp === 250),
      'F9 integration: searchHistory modificata durante pushDelta deve sopravvivere all\'ack'
    );

    // --- Regressione: searchHistory stantia (assente da getSearchHistory / mergedState) non deve restare IN ATTESA ---
    AppStorage.clearPendingSyncMutations();
    AppStorage.clearPendingSyncDeletions();
    AppStorage.clearKnownTombstones();
    AppStorage.remove(StorageKeys.SEARCH_HISTORY);

    // Case 1: pushPending senza altri payload (solo ricerca stantia / malformata in coda)
    AppStorage.setObject(StorageKeys.SYNC_PENDING_MUTATIONS, {
      searchHistory: [
        { query: 'Vecchia Ricerca', timestamp: 100 },
        { query: '   ', timestamp: 110 },
      ],
    });
    let stalePushCalled = false;
    (SyncManager as any).isSyncing = false;
    (SyncManager as any).client = {
      getBaseUrl: () => 'https://sync-f1.example',
      setBaseUrl: () => {},
      getDeviceToken: () => 'tok-f1',
      setDeviceToken: () => {},
      pushDelta: async () => {
        stalePushCalled = true;
        return { ok: true, serverTime: 9100, appliedCount: 0 };
      },
    };
    const stalePushOnlyRes = await SyncManager.pushPending(false, { manual: true });
    assert.strictEqual(stalePushOnlyRes.ok, true);
    assert.strictEqual(stalePushCalled, false, 'Solo searchHistory vuota/stantia non deve fare push inutile');
    assert.strictEqual(
      AppStorage.getPendingSyncMutations().searchHistory,
      undefined,
      'searchHistory stantia e malformata deve essere rimossa da pushPending'
    );

    // Case 2: performFullSync con altro payload (server riceve searchHistory: []) -> ricerca stantia rimossa, modifica in-flight preservata
    AppStorage.clearPendingSyncMutations();
    AppStorage.clearPendingSyncDeletions();
    AppStorage.setNumber(StorageKeys.SYNC_LAST_TIMESTAMP, 5000);
    AppStorage.setString(StorageKeys.SYNC_PROFILE_ID, 'prof-stale-search');
    AppStorage.setProfileLastSyncTimestamp('prof-stale-search', 5000);
    AppStorage.recordSyncMutation('sharedSettings', { endingThresholdSeconds: 60 });
    AppStorage.recordSyncMutation('searchHistory', { query: 'Ricerca Eliminata', timestamp: 200 });
    let resolveFullPush!: (value: any) => void;
    let fullPushStartedResolve!: () => void;
    const fullPushStarted = new Promise<void>((res) => {
      fullPushStartedResolve = res;
    });
    let pushedSearchHistoryOnFullSync: any = undefined;
    (SyncManager as any).isSyncing = false;
    (SyncManager as any).client = {
      getBaseUrl: () => 'https://sync-f1.example',
      setBaseUrl: () => {},
      getDeviceToken: () => 'tok-f1',
      setDeviceToken: () => {},
      pullDelta: async () => ({
        serverTime: 6000,
        deltas: {
          favorites: [],
          continueWatching: [],
          watchHistory: [],
          watchProgress: [],
          sharedSettings: {},
          searchHistory: [],
        },
        tombstones: [],
      }),
      pushDelta: (payload: any) => {
        pushedSearchHistoryOnFullSync = payload.searchHistory;
        fullPushStartedResolve();
        return new Promise((res) => {
          resolveFullPush = res;
        });
      },
    };
    const fullSyncPromise = SyncManager.performFullSync(undefined, false, { manual: true });
    await fullPushStarted;
    AppStorage.recordSyncMutation('searchHistory', { query: 'Ricerca Nuova', timestamp: 7000 });
    resolveFullPush({ ok: true, serverTime: 6100, appliedCount: 2 });
    const fullSyncStaleRes = await fullSyncPromise;
    assert.strictEqual(fullSyncStaleRes.ok, true);
    assert.deepStrictEqual(pushedSearchHistoryOnFullSync, [], 'performFullSync deve inviare searchHistory: []');
    const afterFullSyncStale = AppStorage.getPendingSyncMutations();
    assert.strictEqual(
      afterFullSyncStale.searchHistory?.length,
      1,
      'La ricerca stantia deve essere rimossa mentre la ricerca in-flight deve restare'
    );
    assert.strictEqual(afterFullSyncStale.searchHistory?.[0]?.query, 'Ricerca Nuova');

    // Case 3: performFullSync con SOLO ricerca stantia (senza altri payload)
    AppStorage.clearPendingSyncMutations();
    AppStorage.clearPendingSyncDeletions();
    AppStorage.remove(StorageKeys.SEARCH_HISTORY);
    AppStorage.recordSyncMutation('searchHistory', { query: 'Solo Stantia', timestamp: 300 });
    let emptyFullPushCalled = false;
    (SyncManager as any).isSyncing = false;
    (SyncManager as any).client = {
      getBaseUrl: () => 'https://sync-f1.example',
      setBaseUrl: () => {},
      getDeviceToken: () => 'tok-f1',
      setDeviceToken: () => {},
      pullDelta: async () => ({
        serverTime: 6200,
        deltas: {
          favorites: [],
          continueWatching: [],
          watchHistory: [],
          watchProgress: [],
          sharedSettings: {},
          searchHistory: [],
        },
        tombstones: [],
      }),
      pushDelta: async () => {
        emptyFullPushCalled = true;
        return { ok: true, serverTime: 6300, appliedCount: 0 };
      },
    };
    const fullSyncOnlyStaleRes = await SyncManager.performFullSync(undefined, false, { manual: true });
    assert.strictEqual(fullSyncOnlyStaleRes.ok, true);
    assert.strictEqual(emptyFullPushCalled, false, 'performFullSync non deve inviare push vuoto per sola ricerca stantia');
    assert.strictEqual(
      AppStorage.getPendingSyncMutations().searchHistory,
      undefined,
      'performFullSync deve rimuovere la ricerca stantia dalla coda anche senza pushDelta'
    );
    AppStorage.clearProfileLastSyncTimestamp('prof-stale-search');
    AppStorage.remove(StorageKeys.SYNC_PROFILE_ID);

    // --- F28: normalizzazione playerTapDelayMs in mergeLocalAndRemote ---
    const emptyBaseF28: LocalStorageState = {
      favorites: [],
      continueWatching: [],
      watchHistory: [],
      watchProgress: [],
      sharedSettings: {},
      searchHistory: [],
    };
    const mergeTapAbsent = mergeLocalAndRemote(emptyBaseF28, {
      serverTime: 1,
      deltas: { ...emptyBaseF28, sharedSettings: {} },
      tombstones: [],
    });
    assert.strictEqual('playerTapDelayMs' in mergeTapAbsent.state.sharedSettings, false, 'F28: playerTapDelayMs assente non deve essere fabbricato');

    const mergeTapZero = mergeLocalAndRemote(
      { ...emptyBaseF28, sharedSettings: { playerTapDelayMs: 200 } },
      { serverTime: 2, deltas: { ...emptyBaseF28, sharedSettings: { playerTapDelayMs: 0 } }, tombstones: [] }
    );
    assert.strictEqual(mergeTapZero.state.sharedSettings.playerTapDelayMs, 0, 'F28: 0 deve essere preservato');

    const mergeTapNegZero = mergeLocalAndRemote(emptyBaseF28, {
      serverTime: 3,
      deltas: { ...emptyBaseF28, sharedSettings: { playerTapDelayMs: -0 } },
      tombstones: [],
    });
    assert.strictEqual(Object.is(mergeTapNegZero.state.sharedSettings.playerTapDelayMs, 0), true, 'F28: -0 deve essere normalizzato a +0');

    const mergeTapStr = mergeLocalAndRemote(emptyBaseF28, {
      serverTime: 4,
      deltas: { ...emptyBaseF28, sharedSettings: { playerTapDelayMs: '150' as any } },
      tombstones: [],
    });
    assert.strictEqual(mergeTapStr.state.sharedSettings.playerTapDelayMs, 150, 'F28: stringa "150" deve essere normalizzata a 150');

    for (const invalidVal of [999, 'invalid', null, NaN]) {
      const mergeTapInvalid = mergeLocalAndRemote(emptyBaseF28, {
        serverTime: 5,
        deltas: { ...emptyBaseF28, sharedSettings: { playerTapDelayMs: invalidVal as any } },
        tombstones: [],
      });
      assert.strictEqual(mergeTapInvalid.state.sharedSettings.playerTapDelayMs, 200, `F28: valore non valido (${String(invalidVal)}) deve normalizzare a 200`);
    }

    const mergeTapPending = mergeLocalAndRemote(
      emptyBaseF28,
      { serverTime: 6, deltas: { ...emptyBaseF28, sharedSettings: { playerTapDelayMs: 250 } }, tombstones: [] },
      [],
      { sharedSettings: { playerTapDelayMs: 0 } }
    );
    assert.strictEqual(mergeTapPending.state.sharedSettings.playerTapDelayMs, 0, 'F28: pending 0 deve prevalere sul valore remoto 250');

    console.log('✓ Fase 1 (F3, F4, F7, F15, F9, F28, NEW-6) verificata con successo.');
  } finally {
    (SyncManager as any).client = savedSyncClientF1;
    (SyncManager as any).isSyncing = savedSyncingF1;
    (SyncManager as any).lastKnownServerUrl = savedLastKnownServerUrlF1;
    if (savedSupportsMalRawF1 !== undefined) {
      AppStorage.setString(StorageKeys.SYNC_SERVER_SUPPORTS_MAL_AUTH, savedSupportsMalRawF1);
    } else {
      AppStorage.remove(StorageKeys.SYNC_SERVER_SUPPORTS_MAL_AUTH);
    }
    AppStorage.remove('sync.last_timestamp.prof-f1');
    if (savedLastSyncTsF1 !== undefined) AppStorage.setNumber(StorageKeys.SYNC_LAST_TIMESTAMP, savedLastSyncTsF1);
    else AppStorage.remove(StorageKeys.SYNC_LAST_TIMESTAMP);
    if (savedLastSyncTimeF1 !== undefined) AppStorage.setNumber(StorageKeys.SYNC_LAST_TIME, savedLastSyncTimeF1);
    else AppStorage.remove(StorageKeys.SYNC_LAST_TIME);
    if (savedServerUrlBeforeF1 !== undefined) AppStorage.setString(StorageKeys.SYNC_SERVER_URL, savedServerUrlBeforeF1);
    else AppStorage.remove(StorageKeys.SYNC_SERVER_URL);
    if (savedServerUrlBackupBeforeF1 !== undefined) AppStorage.setString('sync.server_url_backup', savedServerUrlBackupBeforeF1);
    else AppStorage.remove('sync.server_url_backup');
    if (savedDeviceTokenBeforeF1 !== undefined) AppStorage.setString(StorageKeys.SYNC_DEVICE_TOKEN, savedDeviceTokenBeforeF1);
    else AppStorage.remove(StorageKeys.SYNC_DEVICE_TOKEN);
    if (savedProfileIdBeforeF1 !== undefined) AppStorage.setString(StorageKeys.SYNC_PROFILE_ID, savedProfileIdBeforeF1);
    else AppStorage.remove(StorageKeys.SYNC_PROFILE_ID);
    if (savedSyncEnabledBeforeF1 !== undefined) AppStorage.setBoolean(StorageKeys.SYNC_IS_ENABLED, savedSyncEnabledBeforeF1);
    else AppStorage.remove(StorageKeys.SYNC_IS_ENABLED);
    AppStorage.setObject(StorageKeys.APP_SETTINGS, savedSettingsBeforeF1);
    if (savedSettingsBeforeF1.customDomain) scraperConfig.setBaseUrl(savedSettingsBeforeF1.customDomain);
    else scraperConfig.setTld(savedSettingsBeforeF1.tld || 'so');
    AppStorage.setEndingThreshold(savedEndingThresholdBeforeF1);
    AppStorage.clearKnownTombstones();
    AppStorage.clearPendingSyncMutations();
    AppStorage.clearPendingSyncDeletions();
  }

  // -----------------------------------------------------------------------------
  // [Fase 2] Mutex & atomicità SyncManager + bootstrap sessioni condiviso (F1, F5, F8, NEW-2)
  // -----------------------------------------------------------------------------
  console.log('\n[Fase 2] Verifica mutex SyncManager, generation token, rollback switchProfile, retry pause, bootstrap & createProfile...');

  const savedFetchF2 = globalThis.fetch;
  const savedClientF2 = (SyncManager as any).client;
  const savedIsSyncingF2 = (SyncManager as any).isSyncing;
  const savedSyncGenF2 = (SyncManager as any).syncGeneration;
  const savedLastKnownUrlF2 = (SyncManager as any).lastKnownServerUrl;
  const savedLastErrorF2 = (SyncManager as any).lastError;
  const savedLastErrorKindF2 = (SyncManager as any).lastErrorKind;
  const savedAutoSyncSuppF2 = (SyncManager as any).isAutoSyncSuppressed;
  const savedErrorDismissedF2 = (SyncManager as any).isErrorDismissed;
  const savedLastSwitchErrorF2 = (SyncManager as any).lastSwitchError;
  const savedLastSwitchErrorKindF2 = (SyncManager as any).lastSwitchErrorKind;
  const savedLastSwitchStatusF2 = (SyncManager as any).lastSwitchStatus;
  const savedPendingPbF2 = (SyncManager as any).pendingPlaybackPayload;
  const savedLastPbPushF2 = (SyncManager as any).lastPlaybackPushTime;
  const savedLastPbPosF2 = (SyncManager as any).lastPlaybackPos;
  const savedLastPullTimeF2 = (SyncManager as any).lastPullDeltaTime;
  const savedServerUrlF2 = AppStorage.getString(StorageKeys.SYNC_SERVER_URL);
  const savedBackupUrlF2 = AppStorage.getString('sync.server_url_backup');
  const savedTokenF2 = AppStorage.getString(StorageKeys.SYNC_DEVICE_TOKEN);
  const savedDeviceIdF2 = AppStorage.getString(StorageKeys.SYNC_DEVICE_ID);
  const savedProfIdF2 = AppStorage.getString(StorageKeys.SYNC_PROFILE_ID);
  const savedProfNameF2 = AppStorage.getString(StorageKeys.SYNC_PROFILE_NAME);
  const savedEnabledF2 = AppStorage.getBoolean(StorageKeys.SYNC_IS_ENABLED);
  const savedPausedF2 = AppStorage.isSyncPaused();
  const savedFavoritesF2 = AppStorage.getFavorites();

  const restoreSyncManagerF2State = () => {
    globalThis.fetch = savedFetchF2;
    (SyncManager as any).client = savedClientF2;
    (SyncManager as any).isSyncing = savedIsSyncingF2;
    (SyncManager as any).syncGeneration = savedSyncGenF2;
    (SyncManager as any).lastKnownServerUrl = savedLastKnownUrlF2;
    (SyncManager as any).lastError = savedLastErrorF2;
    (SyncManager as any).lastErrorKind = savedLastErrorKindF2;
    (SyncManager as any).isAutoSyncSuppressed = savedAutoSyncSuppF2;
    (SyncManager as any).isErrorDismissed = savedErrorDismissedF2;
    (SyncManager as any).lastSwitchError = savedLastSwitchErrorF2;
    (SyncManager as any).lastSwitchErrorKind = savedLastSwitchErrorKindF2;
    (SyncManager as any).lastSwitchStatus = savedLastSwitchStatusF2;
    (SyncManager as any).pendingPlaybackPayload = savedPendingPbF2;
    (SyncManager as any).lastPlaybackPushTime = savedLastPbPushF2;
    (SyncManager as any).lastPlaybackPos = savedLastPbPosF2;
    (SyncManager as any).lastPullDeltaTime = savedLastPullTimeF2;
    (SyncManager as any).cancelAutoSync();
    (SyncManager as any).stopPeriodicSync();
    AppStorage.setObject(StorageKeys.FAVORITES, savedFavoritesF2);
    if (savedServerUrlF2 !== undefined) AppStorage.setString(StorageKeys.SYNC_SERVER_URL, savedServerUrlF2);
    else AppStorage.remove(StorageKeys.SYNC_SERVER_URL);
    if (savedBackupUrlF2 !== undefined) AppStorage.setString('sync.server_url_backup', savedBackupUrlF2);
    else AppStorage.remove('sync.server_url_backup');
    if (savedTokenF2 !== undefined) AppStorage.setString(StorageKeys.SYNC_DEVICE_TOKEN, savedTokenF2);
    else AppStorage.remove(StorageKeys.SYNC_DEVICE_TOKEN);
    if (savedDeviceIdF2 !== undefined) AppStorage.setString(StorageKeys.SYNC_DEVICE_ID, savedDeviceIdF2);
    else AppStorage.remove(StorageKeys.SYNC_DEVICE_ID);
    if (savedProfIdF2 !== undefined) AppStorage.setString(StorageKeys.SYNC_PROFILE_ID, savedProfIdF2);
    else AppStorage.remove(StorageKeys.SYNC_PROFILE_ID);
    if (savedProfNameF2 !== undefined) AppStorage.setString(StorageKeys.SYNC_PROFILE_NAME, savedProfNameF2);
    else AppStorage.remove(StorageKeys.SYNC_PROFILE_NAME);
    if (savedEnabledF2 !== undefined) AppStorage.setBoolean(StorageKeys.SYNC_IS_ENABLED, savedEnabledF2);
    else AppStorage.remove(StorageKeys.SYNC_IS_ENABLED);
    AppStorage.setSyncPaused(savedPausedF2);
    AppStorage.clearKnownTombstones();
    AppStorage.clearPendingSyncMutations();
    AppStorage.clearPendingSyncDeletions();
    AppStorage.remove('sync.last_timestamp.prof-a');
    AppStorage.remove('sync.last_timestamp.prof-b');
    AppStorage.remove('sync.last_timestamp.prof-conn');
  };

  try {
    const emptyPullPayloadF2 = (serverTime: number, favorites: any[] = []) => ({
      serverTime,
      deltas: {
        favorites,
        continueWatching: [],
        watchHistory: [],
        watchProgress: [],
        sharedSettings: {},
        searchHistory: [],
      },
      tombstones: [],
    });

    const resetConnectedProfileA = () => {
      (SyncManager as any).isSyncing = false;
      (SyncManager as any).isAutoSyncSuppressed = false;
      (SyncManager as any).isErrorDismissed = false;
      (SyncManager as any).lastError = null;
      (SyncManager as any).lastErrorKind = null;
      (SyncManager as any).lastKnownServerUrl = 'https://sync-f2.test';
      AppStorage.setString(StorageKeys.SYNC_SERVER_URL, 'https://sync-f2.test');
      AppStorage.setString('sync.server_url_backup', 'https://sync-f2.test');
      AppStorage.setString(StorageKeys.SYNC_DEVICE_TOKEN, 'tok-f2-a');
      AppStorage.setString(StorageKeys.SYNC_PROFILE_ID, 'prof-a');
      AppStorage.setString(StorageKeys.SYNC_PROFILE_NAME, 'Alpha');
      AppStorage.setBoolean(StorageKeys.SYNC_IS_ENABLED, true);
      AppStorage.setSyncPaused(false);
      AppStorage.clearKnownTombstones();
      AppStorage.clearPendingSyncMutations();
      AppStorage.clearPendingSyncDeletions();
      AppStorage.remove('sync.last_timestamp.prof-b');
      AppStorage.setProfileLastSyncTimestamp('prof-a', 100);
      AppStorage.setObject(StorageKeys.FAVORITES, [
        { id: 'fav-a-1', title: 'Alpha Show', thumbnail: '', genres: [], link: '/play/alpha' },
      ]);
    };

    // 1. switchProfile with failing pre-switch pushDelta blocks switch and preserves offline mutations/deletions
    resetConnectedProfileA();
    AppStorage.recordSyncMutation('favorites', {
      id: 'fav-offline-1',
      title: 'Offline Fav',
      thumbnail: '',
      genres: [],
      link: '/play/offline',
    });
    AppStorage.recordSyncDeletion('favorite', 'fav-deleted-offline');
    let switchCallsOnPushFail = 0;
    let pullCallsOnPushFail = 0;
    (SyncManager as any).client = {
      getBaseUrl: () => 'https://sync-f2.test',
      setBaseUrl: () => {},
      getDeviceToken: () => 'tok-f2-a',
      setDeviceToken: () => {},
      pushDelta: async () => {
        const err: any = new Error('Server offline during pre-switch push');
        err.status = 500;
        throw err;
      },
      switchProfile: async () => {
        switchCallsOnPushFail += 1;
        return { ok: true, profileId: 'prof-b', profile: { id: 'prof-b', name: 'Beta', avatarColor: '#000' } };
      },
      pullDelta: async () => {
        pullCallsOnPushFail += 1;
        return emptyPullPayloadF2(500);
      },
    };
    const pushFailSwitchOk = await SyncManager.switchProfile('prof-b', 'Beta');
    assert.strictEqual(pushFailSwitchOk, false, 'F1/Decision#5: switchProfile deve bloccare lo switch se pushDelta pre-switch fallisce');
    assert.strictEqual(switchCallsOnPushFail, 0, 'F1/Decision#5: client.switchProfile non deve essere chiamato se pushDelta fallisce');
    assert.strictEqual(pullCallsOnPushFail, 0, 'F1/Decision#5: client.pullDelta non deve essere chiamato se pushDelta fallisce');
    assert.strictEqual(AppStorage.getString(StorageKeys.SYNC_PROFILE_ID), 'prof-a', 'F1/Decision#5: SYNC_PROFILE_ID deve restare prof-a');
    assert.strictEqual(AppStorage.getString(StorageKeys.SYNC_PROFILE_NAME), 'Alpha', 'F1/Decision#5: SYNC_PROFILE_NAME deve restare Alpha');
    assert(
      AppStorage.getPendingSyncMutations().favorites?.some((f: any) => f.id === 'fav-offline-1'),
      'F1/Decision#5: le mutazioni pendenti offline devono restare intatte'
    );
    assert(
      AppStorage.getPendingSyncDeletions().some((d) => d.type === 'favorite' && d.key === 'fav-deleted-offline'),
      'F1/Decision#5: le cancellazioni pendenti offline devono restare intatte'
    );

    // 2. switchProfile with failing pullDelta(0) rolls back client.switchProfile(oldProfileId) and leaves MMKV untouched
    resetConnectedProfileA();
    AppStorage.recordKnownTombstones([{ type: 'favorite', key: 'known-tomb-a', deletedAt: 50 }]);
    const switchOrder: string[] = [];
    (SyncManager as any).client = {
      getBaseUrl: () => 'https://sync-f2.test',
      setBaseUrl: () => {},
      getDeviceToken: () => 'tok-f2-a',
      setDeviceToken: () => {},
      pushDelta: async () => ({ ok: true, serverTime: 101, appliedCount: 0 }),
      switchProfile: async (targetId: string) => {
        switchOrder.push(targetId);
        return { ok: true, profileId: targetId, profile: { id: targetId, name: targetId, avatarColor: '#000' } };
      },
      pullDelta: async () => {
        const err: any = new Error('Pull 0 failed');
        err.status = 500;
        throw err;
      },
    };
    const pullFailSwitchOk = await SyncManager.switchProfile('prof-b', 'Beta');
    assert.strictEqual(pullFailSwitchOk, false, 'F1/Decision#5: switchProfile deve fallire se pullDelta(0) fallisce');
    assert.deepStrictEqual(
      switchOrder,
      ['prof-b', 'prof-a'],
      'F1/Decision#5: switchProfile deve eseguire rollback best-effort verso oldProfileId (prof-a)'
    );
    assert.strictEqual(AppStorage.getString(StorageKeys.SYNC_PROFILE_ID), 'prof-a', 'SYNC_PROFILE_ID deve restare prof-a');
    assert.strictEqual(AppStorage.getString(StorageKeys.SYNC_PROFILE_NAME), 'Alpha', 'SYNC_PROFILE_NAME deve restare Alpha');
    assert.strictEqual(AppStorage.getProfileLastSyncTimestamp('prof-a'), 100, 'Il cursore prof-a non deve essere alterato');
    assert.strictEqual(
      AppStorage.getKnownTombstones().some((t) => t.key === 'known-tomb-a'),
      true,
      'I tombstone locali di prof-a non devono essere cancellati su fallimento pullDelta(0)'
    );
    assert.strictEqual(
      AppStorage.getFavorites()[0]?.id,
      'fav-a-1',
      'I preferiti locali di prof-a non devono essere alterati su fallimento pullDelta(0)'
    );

    // 3. In-flight performFullSync + concurrent disconnect/switchProfile guard
    resetConnectedProfileA();
    let resolveInFlightPull!: (v: any) => void;
    let inFlightPullStarted!: () => void;
    const inFlightPullReady = new Promise<void>((res) => {
      inFlightPullStarted = res;
    });
    let logoutCalledF2 = false;
    (SyncManager as any).client = {
      getBaseUrl: () => 'https://sync-f2.test',
      setBaseUrl: () => {},
      getDeviceToken: () => 'tok-f2-a',
      setDeviceToken: () => {},
      logout: async () => {
        logoutCalledF2 = true;
      },
      pullDelta: () => {
        inFlightPullStarted();
        return new Promise((res) => {
          resolveInFlightPull = res;
        });
      },
      pushDelta: async () => ({ ok: true, serverTime: 99999, appliedCount: 0 }),
    };

    const staleSyncPromise = SyncManager.performFullSync();
    await inFlightPullReady;

    // 3a. Concurrent switchProfile while performFullSync is running must reject cleanly
    const concurrentSwitchOk = await SyncManager.switchProfile('prof-b', 'Beta');
    assert.strictEqual(concurrentSwitchOk, false, 'F1: switchProfile deve essere rifiutato se isSyncing === true');
    assert.strictEqual(AppStorage.getString(StorageKeys.SYNC_PROFILE_ID), 'prof-a');

    // 3b. Concurrent performFullSync / pushPending / pullDelta while isSyncing === true must NOT return ok: true
    (SyncManager as any).lastPullDeltaTime = 12345;
    const skippedFullSync = await SyncManager.performFullSync();
    assert.strictEqual(skippedFullSync.ok, false, 'F1: performFullSync saltato per isSyncing non deve restituire ok: true');
    assert.strictEqual(skippedFullSync.skipped, true, 'F1: performFullSync saltato deve avere skipped: true');
    const skippedPush = await SyncManager.pushPending(true, { manual: true });
    assert.strictEqual(skippedPush.ok, false, 'F1: pushPending saltato per isSyncing non deve restituire ok: true');
    assert.strictEqual(skippedPush.skipped, true, 'F1: pushPending saltato deve avere skipped: true');
    const skippedPull = await SyncManager.pullDelta({ manual: true });
    assert.strictEqual(skippedPull.ok, false, 'F1: pullDelta saltato per isSyncing non deve restituire ok: true');
    assert.strictEqual(skippedPull.skipped, true, 'F1: pullDelta saltato deve avere skipped: true');
    assert.strictEqual((SyncManager as any).lastPullDeltaTime, 12345, 'F1: pullDelta saltato non deve aggiornare lastPullDeltaTime');

    // 4. disconnect() resets playback debounce state + lastPullDeltaTime + advances syncGeneration
    (SyncManager as any).pendingPlaybackPayload = {
      animeId: 'pb-1',
      episodeId: 'ep-1',
      episodeNumber: 1,
      currentTime: 42,
      duration: 1200,
    };
    (SyncManager as any).lastPlaybackPushTime = 77777;
    (SyncManager as any).lastPlaybackPos = 42;
    (SyncManager as any).lastPullDeltaTime = 88888;
    const genBeforeDisconnect = (SyncManager as any).syncGeneration;

    await SyncManager.disconnect();
    assert.strictEqual(logoutCalledF2, true, 'disconnect deve chiamare client.logout()');
    assert.strictEqual((SyncManager as any).pendingPlaybackPayload, null, 'F1: disconnect deve azzerare pendingPlaybackPayload');
    assert.strictEqual((SyncManager as any).lastPlaybackPushTime, 0, 'F1: disconnect deve azzerare lastPlaybackPushTime');
    assert.strictEqual((SyncManager as any).lastPlaybackPos, 0, 'F1: disconnect deve azzerare lastPlaybackPos');
    assert.strictEqual((SyncManager as any).lastPullDeltaTime, 0, 'F1: disconnect deve azzerare lastPullDeltaTime');
    assert((SyncManager as any).syncGeneration > genBeforeDisconnect, 'F1: disconnect deve incrementare syncGeneration');

    // Resolve stale pull after disconnect: must NOT overwrite MMKV, SYNC_PROFILE_ID, or cursor
    resolveInFlightPull(
      emptyPullPayloadF2(55555, [
        { id: 'fav-stale', title: 'Stale Ghost', thumbnail: '', genres: [], link: '/play/stale', updatedAt: 55555 },
      ])
    );
    const staleSyncRes = await staleSyncPromise;
    assert.strictEqual(staleSyncRes.ok, false, 'F1: pull obsoleto dopo disconnect non deve restituire ok: true');
    assert.strictEqual(staleSyncRes.skipped, true, 'F1: pull obsoleto dopo disconnect deve essere skipped');
    assert.strictEqual(AppStorage.getString(StorageKeys.SYNC_PROFILE_ID), undefined, 'F1: pull obsoleto non deve ripristinare SYNC_PROFILE_ID');
    assert.strictEqual(AppStorage.getProfileLastSyncTimestamp('prof-a'), 0, 'F1: pull obsoleto non deve scrivere il cursore');
    assert.strictEqual(
      AppStorage.getFavorites().some((f) => f.id === 'fav-stale'),
      false,
      'F1: pull obsoleto non deve scrivere preferiti in MMKV'
    );

    // 3c. In-flight performFullSync push phase invalidated by generation bump (simulating switch/connect)
    resetConnectedProfileA();
    AppStorage.recordSyncMutation('favorites', {
      id: 'fav-pending-gen',
      title: 'Pending Gen',
      thumbnail: '',
      genres: [],
      link: '/play/pg',
    });
    let resolveInFlightPush!: (v: any) => void;
    let pushStartedF2!: () => void;
    const pushStartedPromiseF2 = new Promise<void>((res) => {
      pushStartedF2 = res;
    });
    (SyncManager as any).client = {
      getBaseUrl: () => 'https://sync-f2.test',
      setBaseUrl: () => {},
      getDeviceToken: () => 'tok-f2-a',
      setDeviceToken: () => {},
      pullDelta: async () => emptyPullPayloadF2(200),
      pushDelta: () => {
        pushStartedF2();
        return new Promise((res) => {
          resolveInFlightPush = res;
        });
      },
    };
    const pushPhaseSync = SyncManager.performFullSync();
    await pushStartedPromiseF2;
    // Advance generation & change profile binding as if a new session started
    (SyncManager as any).syncGeneration += 1;
    AppStorage.setString(StorageKeys.SYNC_PROFILE_ID, 'prof-b');
    AppStorage.setProfileLastSyncTimestamp('prof-b', 777);
    resolveInFlightPush({ ok: true, serverTime: 99999, appliedCount: 1 });
    const pushPhaseRes = await pushPhaseSync;
    assert.strictEqual(pushPhaseRes.ok, false);
    assert.strictEqual(pushPhaseRes.skipped, true);
    assert.strictEqual(AppStorage.getProfileLastSyncTimestamp('prof-b'), 777, 'F1: push obsoleto non deve sovrascrivere cursore del nuovo profilo');
    assert(
      AppStorage.getPendingSyncMutations().favorites?.some((f: any) => f.id === 'fav-pending-gen'),
      'F1: push obsoleto non deve rimuovere mutazioni pendenti dopo cambio generazione'
    );

    resetConnectedProfileA();
    let resolveSwPull!: (v: any) => void;
    let swPullStarted!: () => void;
    const swPullReady = new Promise<void>((res) => {
      swPullStarted = res;
    });
    const swCallsDuringDisconnect: string[] = [];
    (SyncManager as any).client = {
      getBaseUrl: () => 'https://sync-f2.test',
      setBaseUrl: () => {},
      getDeviceToken: () => 'tok-f2-a',
      setDeviceToken: () => {},
      logout: async () => {},
      pushDelta: async () => ({ ok: true, serverTime: 101, appliedCount: 0 }),
      switchProfile: async (targetId: string) => {
        swCallsDuringDisconnect.push(targetId);
        return { ok: true, profileId: targetId, profile: { id: targetId, name: targetId, avatarColor: '#000' } };
      },
      pullDelta: () => {
        swPullStarted();
        return new Promise((res) => {
          resolveSwPull = res;
        });
      },
    };
    const inFlightSwitchPromise = SyncManager.switchProfile('prof-b', 'Beta');
    await swPullReady;
    await SyncManager.disconnect();
    resolveSwPull(
      emptyPullPayloadF2(88888, [
        { id: 'fav-ghost-b', title: 'Ghost B', thumbnail: '', genres: [], link: '/play/gb', updatedAt: 88888 },
      ])
    );
    const inFlightSwitchRes = await inFlightSwitchPromise;
    assert.strictEqual(inFlightSwitchRes, false, 'F1: switchProfile interrotto da disconnect deve restituire false');
    assert.deepStrictEqual(swCallsDuringDisconnect, ['prof-b'], 'F1: rollback switchProfile non deve partire dopo disconnect');
    assert.strictEqual(AppStorage.getString(StorageKeys.SYNC_PROFILE_ID), undefined, 'F1: switchProfile interrotto da disconnect non deve scrivere SYNC_PROFILE_ID');
    assert.strictEqual(AppStorage.getProfileLastSyncTimestamp('prof-b'), 0, 'F1: switchProfile interrotto da disconnect non deve scrivere cursore');
    assert.strictEqual(AppStorage.getFavorites().some((f) => f.id === 'fav-ghost-b'), false);

    // 5. performFullSyncWithRetries(..., { manual: false }) respects isPaused() on retry attempts
    resetConnectedProfileA();
    let retryPullAttempts = 0;
    (SyncManager as any).client = {
      getBaseUrl: () => 'https://sync-f2.test',
      setBaseUrl: () => {},
      getDeviceToken: () => 'tok-f2-a',
      setDeviceToken: () => {},
      pullDelta: async () => {
        retryPullAttempts += 1;
        const err: any = new Error('Transient 500');
        err.status = 500;
        throw err;
      },
      pushDelta: async () => ({ ok: true, serverTime: 201, appliedCount: 0 }),
    };
    const pausedRetryRes = await SyncManager.performFullSyncWithRetries(
      2,
      () => {
        AppStorage.setSyncPaused(true);
      },
      { manual: false }
    );
    assert.strictEqual(pausedRetryRes.ok, false, 'F5: retry con manual: false deve fermarsi se isPaused() diventa true');
    assert.strictEqual(pausedRetryRes.skipped, true, 'F5: deve segnalare skipped: true quando messo in pausa durante il retry');
    assert.strictEqual(retryPullAttempts, 1, 'F5: NON deve eseguire il secondo tentativo quando isPaused() è true e manual: false');

    // 6. createProfile with explicit deviceToken must leave singleton this.client untouched on error & success
    resetConnectedProfileA();
    AppStorage.setString(StorageKeys.SYNC_SERVER_URL, 'https://sentinel-singleton.test');
    AppStorage.setString('sync.server_url_backup', 'https://sentinel-singleton.test');
    AppStorage.setString(StorageKeys.SYNC_DEVICE_TOKEN, 'tok-sentinel-orig');
    (SyncManager as any).lastKnownServerUrl = 'https://sentinel-singleton.test';
    const sentinelClient = new KuroSyncClient({
      baseUrl: 'https://sentinel-singleton.test',
      deviceToken: 'tok-sentinel-orig',
    });
    (SyncManager as any).client = sentinelClient;
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ ok: false, error: 'Create failed' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      })) as typeof fetch;

    const failCreateTemp = await SyncManager.createProfile(
      { name: 'TempFail' },
      { serverUrl: 'https://other-temp.test', deviceToken: 'tok-temp-other' }
    );
    assert.strictEqual(failCreateTemp.ok, false);
    assert.strictEqual(
      sentinelClient.getBaseUrl(),
      'https://sentinel-singleton.test',
      'NEW-2: createProfile con deviceToken esplicito NON deve mutare baseUrl del singleton su errore'
    );
    assert.strictEqual(
      sentinelClient.getDeviceToken(),
      'tok-sentinel-orig',
      'NEW-2: createProfile con deviceToken esplicito NON deve mutare deviceToken del singleton su errore'
    );

    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({ ok: true, profile: { id: 'p-new', name: 'TempOk', avatarColor: '#123456' } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )) as typeof fetch;
    const okCreateTemp = await SyncManager.createProfile(
      { name: 'TempOk' },
      { serverUrl: 'https://other-temp.test', deviceToken: 'tok-temp-other' }
    );
    assert.strictEqual(okCreateTemp.ok, true);
    assert.strictEqual(sentinelClient.getBaseUrl(), 'https://sentinel-singleton.test');
    assert.strictEqual(sentinelClient.getDeviceToken(), 'tok-sentinel-orig');

    // 7. Connect methods: do not mutate SYNC_SERVER_URL/client on handshake error, restore on 401 auth failure,
    // and return ok: false (preserving credentials) on 403 proxy_blocked / 500 initial sync failure.
    resetConnectedProfileA();
    const prevSingletonClient = new KuroSyncClient({
      baseUrl: 'https://sync-f2.test',
      deviceToken: 'tok-f2-a',
    });
    (SyncManager as any).client = prevSingletonClient;

    // 7a. prepareQrConnection expired 410 must NOT overwrite SYNC_SERVER_URL or singleton client
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ ok: false, error: 'QR expired' }), {
        status: 410,
        headers: { 'Content-Type': 'application/json' },
      })) as typeof fetch;
    const failedPrepRes = await SyncManager.prepareQrConnection(
      'kurotv://sync?endpoint=https%3A%2F%2Fevil-temp.test&token=qr_expired123'
    );
    assert.strictEqual(failedPrepRes.ok, false);
    assert.strictEqual(failedPrepRes.isExpiredQr, true);
    assert.strictEqual(AppStorage.getString(StorageKeys.SYNC_SERVER_URL), 'https://sync-f2.test', 'F8: prepareQrConnection fallito non deve mutare SYNC_SERVER_URL');
    assert.strictEqual(prevSingletonClient.getBaseUrl(), 'https://sync-f2.test', 'F8: prepareQrConnection fallito non deve mutare this.client');

    // 7a-bis. prepareQrConnection succeeding while already connected must NOT overwrite active SYNC_SERVER_URL
    globalThis.fetch = (async (url: any) => {
      const u = String(url);
      if (u.includes('/api/auth/exchange')) {
        return new Response(
          JSON.stringify({ ok: true, deviceToken: 'tok-qr-other', deviceId: 'dev-other', profileId: 'prof-other' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (u.includes('/api/profiles')) {
        return new Response(
          JSON.stringify({ profiles: [{ id: 'prof-other', name: 'Other', avatarColor: '#fff' }] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }) as typeof fetch;
    const activeSessionPrepRes = await SyncManager.prepareQrConnection(
      'kurotv://sync?endpoint=https%3A%2F%2Fother-active.test&token=qr_ok123'
    );
    assert.strictEqual(activeSessionPrepRes.ok, true);
    assert.strictEqual(
      AppStorage.getString(StorageKeys.SYNC_SERVER_URL),
      'https://sync-f2.test',
      'F8: prepareQrConnection riuscito con sessione attiva non deve sovrascrivere SYNC_SERVER_URL prima della conferma profilo'
    );
    assert.strictEqual(prevSingletonClient.getBaseUrl(), 'https://sync-f2.test');

    // 7b. connectWithToken: initial sync 403 Cloudflare -> returns ok: false, isProxyBlocked: true, keeps token
    globalThis.fetch = (async (url: any) => {
      const u = String(url);
      if (u.includes('/api/auth/exchange')) {
        return new Response(
          JSON.stringify({ ok: true, deviceToken: 'tok-new-cf', deviceId: 'dev-cf', profileId: 'prof-conn' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (u.includes('/api/profiles')) {
        return new Response(JSON.stringify({ profiles: [{ id: 'prof-conn', name: 'CloudProfile', avatarColor: '#fff' }] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (u.includes('/api/sync/pull')) {
        return new Response('<html><body>Cloudflare 1020</body></html>', {
          status: 403,
          headers: { 'Content-Type': 'text/html', server: 'cloudflare', 'cf-ray': 'abc-AMS' },
        });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }) as typeof fetch;

    const cfConnectRes = await SyncManager.connectWithToken('https://cf-sync.test', 'qr_cf_valid');
    assert.strictEqual(cfConnectRes.ok, false, 'F8: connectWithToken non deve restituire ok: true se initial sync riceve 403 proxy_blocked');
    assert.strictEqual(cfConnectRes.isProxyBlocked, true, 'F8: deve segnalare isProxyBlocked: true');
    assert.strictEqual(SyncManager.isConnected(), true, 'AGENTS.md §1.8: 403 proxy_blocked su initial sync non deve sloggare');
    assert.strictEqual(AppStorage.getString(StorageKeys.SYNC_DEVICE_TOKEN), 'tok-new-cf');

    // 7c. loginDeviceWithProfile: initial sync 500 -> returns ok: false, keeps token
    globalThis.fetch = (async (url: any) => {
      const u = String(url);
      if (u.includes('/api/auth/device-login')) {
        return new Response(
          JSON.stringify({ ok: true, deviceToken: 'tok-login-500', deviceId: 'dev-500', profile: { id: 'prof-conn', name: 'FiveHundred' } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (u.includes('/api/sync/pull')) {
        return new Response(JSON.stringify({ ok: false, error: 'DB down' }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }) as typeof fetch;

    const err500LoginRes = await SyncManager.loginDeviceWithProfile({
      serverUrl: 'https://fivehundred.test',
      password: 'pw',
      profileId: 'prof-conn',
    });
    assert.strictEqual(err500LoginRes.ok, false, 'F8: loginDeviceWithProfile non deve restituire ok: true se initial sync riceve 500');
    assert.strictEqual(err500LoginRes.isProxyBlocked, false);
    assert.strictEqual(SyncManager.isConnected(), true, 'AGENTS.md §1.8: errore 500 su initial sync non deve sloggare');
    assert.strictEqual(AppStorage.getString(StorageKeys.SYNC_DEVICE_TOKEN), 'tok-login-500');

    // 7d. completeQrConnection: initial sync 401 JSON -> returns ok: false, disconnects & restores previous SYNC_SERVER_URL
    resetConnectedProfileA();
    const restoredClient = new KuroSyncClient({ baseUrl: 'https://sync-f2.test', deviceToken: 'tok-f2-a' });
    (SyncManager as any).client = restoredClient;
    globalThis.fetch = (async (url: any) => {
      const u = String(url);
      if (u.includes('/api/auth/switch-profile')) {
        return new Response(
          JSON.stringify({ ok: true, profileId: 'prof-conn', profile: { id: 'prof-conn', name: 'AuthFail', avatarColor: '#000' } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (u.includes('/api/sync/pull')) {
        return new Response(JSON.stringify({ ok: false, error: 'Token revoked' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }) as typeof fetch;

    const auth401QrRes = await SyncManager.completeQrConnection({
      serverUrl: 'https://bad-auth.test',
      deviceToken: 'tok-revoked',
      deviceId: 'dev-rev',
      profileId: 'prof-conn',
      profileName: 'AuthFail',
    });
    assert.strictEqual(auth401QrRes.ok, false, 'F8: completeQrConnection deve fallire su 401 initial sync');
    assert.strictEqual(auth401QrRes.errorKind, 'auth');
    assert.strictEqual(SyncManager.isConnected(), false, 'F8: 401 JSON su initial sync deve rimuovere token/sessione');
    assert.strictEqual(AppStorage.getString(StorageKeys.SYNC_SERVER_URL), 'https://sync-f2.test', 'F8: rollback 401 deve ripristinare SYNC_SERVER_URL precedente');
    assert.strictEqual(restoredClient.getBaseUrl(), 'https://sync-f2.test', 'F8: rollback 401 deve ripristinare baseUrl di this.client');
    assert.strictEqual(restoredClient.getDeviceToken(), undefined, 'F8: rollback 401 deve azzerare deviceToken di this.client');

    // 7e. connectWithPassword: initial sync 500 -> returns ok: false, preserves credentials
    globalThis.fetch = (async (url: any) => {
      const u = String(url);
      if (u.includes('/api/auth/profiles')) {
        return new Response(JSON.stringify({ profiles: [{ id: 'prof-conn', name: 'PwProf', avatarColor: '#000' }] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (u.includes('/api/auth/device-login')) {
        return new Response(
          JSON.stringify({ ok: true, deviceToken: 'tok-pw-500', deviceId: 'dev-pw', profile: { id: 'prof-conn', name: 'PwProf' } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (u.includes('/api/sync/pull')) {
        return new Response(JSON.stringify({ ok: false, error: 'Server 500' }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }) as typeof fetch;

    const pw500Res = await SyncManager.connectWithPassword('https://pw500.test', 'pw');
    assert.strictEqual(pw500Res.ok, false, 'F8: connectWithPassword non deve restituire ok: true se initial sync riceve 500');
    assert.strictEqual(SyncManager.isConnected(), true, 'AGENTS.md §1.8: errore 500 su connectWithPassword non deve sloggare');
    assert.strictEqual(AppStorage.getString(StorageKeys.SYNC_DEVICE_TOKEN), 'tok-pw-500');
    assert(
      pw500Res.message?.toLowerCase().includes('salvate localmente'),
      'F8: connectWithPassword su errore 500 deve indicare che le credenziali sono salvate localmente'
    );

    // 8. disconnect() concurrent with loginDeviceWithProfile (real disposable KuroSyncClient AND delayed mock)
    resetConnectedProfileA();
    let resolveLogoutFetch!: (v: Response) => void;
    let logoutFetchStarted!: () => void;
    const logoutFetchReady = new Promise<void>((res) => {
      logoutFetchStarted = res;
    });
    const logoutAuthHeaders: string[] = [];
    const realClientA = new KuroSyncClient({
      baseUrl: 'https://sync-f2.test',
      deviceToken: 'tok-f2-a',
    });
    (SyncManager as any).client = realClientA;
    globalThis.fetch = (async (url: any, init?: any) => {
      const u = String(url);
      if (u.includes('/api/auth/logout')) {
        const authHdr = init?.headers?.Authorization || init?.headers?.authorization || '';
        logoutAuthHeaders.push(String(authHdr));
        logoutFetchStarted();
        return new Promise<Response>((res) => {
          resolveLogoutFetch = res;
        });
      }
      if (u.includes('/api/auth/device-login')) {
        return new Response(
          JSON.stringify({ ok: true, deviceToken: 'tok-new-session-b', deviceId: 'dev-b', profile: { id: 'prof-b', name: 'Beta' } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (u.includes('/api/sync/pull')) {
        return new Response(JSON.stringify(emptyPullPayloadF2(600)), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (u.includes('/api/sync/push')) {
        return new Response(JSON.stringify({ ok: true, serverTime: 601, appliedCount: 0 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }) as typeof fetch;

    const pendingDisconnect = SyncManager.disconnect();
    // Session A must be cleared immediately BEFORE logout resolves
    assert.strictEqual(SyncManager.isConnected(), false, 'F1: disconnect deve invalidare isConnected() immediatamente prima di attendere logout()');
    await logoutFetchReady;
    assert.strictEqual(logoutAuthHeaders[0], 'Bearer tok-f2-a', 'F1: disconnect deve inviare il vecchio token sul client usa-e-getta');

    // User immediately logs into Session B while Session A's logout() is still in-flight
    const reLoginRes = await SyncManager.loginDeviceWithProfile({
      serverUrl: 'https://sync-b.test',
      password: 'pw',
      profileId: 'prof-b',
      profileName: 'Beta',
    });
    assert.strictEqual(reLoginRes.ok, true, 'F1: nuovo login durante logout in volo deve riuscire');

    // Late resolution of Session A's logout must NOT wipe Session B or singleton client token
    resolveLogoutFetch(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    await pendingDisconnect;
    assert.strictEqual(SyncManager.isConnected(), true, 'F1: logout in ritardo non deve disconnettere la nuova sessione B');
    assert.strictEqual(AppStorage.getString(StorageKeys.SYNC_DEVICE_TOKEN), 'tok-new-session-b');
    assert.strictEqual(AppStorage.getString(StorageKeys.SYNC_PROFILE_ID), 'prof-b');
    assert.strictEqual(realClientA.getDeviceToken(), 'tok-new-session-b', 'F1: logout su client usa-e-getta non deve azzerare deviceToken del singleton');

    // 8b. Same race using a non-KuroSyncClient mock (must guard finally by syncGeneration)
    resetConnectedProfileA();
    let resolveMockLogout!: () => void;
    let mockLogoutStarted!: () => void;
    const mockLogoutReady = new Promise<void>((res) => {
      mockLogoutStarted = res;
    });
    let mockToken = 'tok-f2-a';
    (SyncManager as any).client = {
      getBaseUrl: () => 'https://sync-f2.test',
      setBaseUrl: () => {},
      getDeviceToken: () => mockToken,
      setDeviceToken: (t?: string) => { mockToken = t || ''; },
      logout: () => {
        mockLogoutStarted();
        return new Promise<void>((res) => {
          resolveMockLogout = res;
        });
      },
      pullDelta: async () => emptyPullPayloadF2(700),
      pushDelta: async () => ({ ok: true, serverTime: 701, appliedCount: 0 }),
    };
    const pendingMockDisconnect = SyncManager.disconnect();
    await mockLogoutReady;
    // Simulate a concurrent login setting new token & advancing generation
    (SyncManager as any).syncGeneration += 1;
    mockToken = 'tok-concurrent-b';
    AppStorage.setString(StorageKeys.SYNC_DEVICE_TOKEN, 'tok-concurrent-b');
    resolveMockLogout();
    await pendingMockDisconnect;
    assert.strictEqual(mockToken, 'tok-concurrent-b', 'F1: finally di disconnect() mock non deve azzerare il token di una generazione successiva');

    // 9. completeQrConnection rejects whitespace-only deviceToken / profileId without mutating MMKV
    resetConnectedProfileA();
    const wsTokenRes = await SyncManager.completeQrConnection({
      serverUrl: 'https://whitespace.test',
      deviceToken: '   ',
      profileId: 'prof-ws',
    });
    assert.strictEqual(wsTokenRes.ok, false, 'F8: completeQrConnection deve rifiutare deviceToken fatto di soli spazi');
    assert.strictEqual(AppStorage.getString(StorageKeys.SYNC_SERVER_URL), 'https://sync-f2.test');
    assert.strictEqual(AppStorage.getString(StorageKeys.SYNC_DEVICE_TOKEN), 'tok-f2-a');

    // 10. connectWithToken does NOT send Authorization: Bearer qr_... on /api/auth/exchange,
    // and direct non-qr fallback sets Bearer token before /api/profiles
    resetConnectedProfileA();
    let seenExchangeAuth: string | undefined;
    let seenDirectProfilesAuth: string | undefined;
    globalThis.fetch = (async (url: any, init?: any) => {
      const u = String(url);
      const auth = init?.headers?.Authorization || init?.headers?.authorization;
      if (u.includes('/api/auth/exchange')) {
        if (u.includes('qr-header-test')) {
          seenExchangeAuth = auth;
          return new Response(JSON.stringify({ ok: true, deviceToken: 'tok-exch-ok', profileId: 'prof-ex' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(JSON.stringify({ ok: false, error: 'not an exchange token' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (u.includes('/api/profiles')) {
        seenDirectProfilesAuth = auth;
        return new Response(JSON.stringify({ profiles: [{ id: 'prof-ex', name: 'Ex', avatarColor: '#fff' }] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (u.includes('/api/sync/pull')) {
        return new Response(JSON.stringify(emptyPullPayloadF2(800)), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ ok: true, serverTime: 801 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;
    await SyncManager.connectWithToken('https://qr-header-test.test', 'qr_secret_xyz');
    assert.strictEqual(seenExchangeAuth, undefined, 'F8: connectWithToken non deve inviare Authorization Bearer qr_... su /api/auth/exchange');
    await SyncManager.connectWithToken('https://direct-fallback.test', 'direct-tok-123');
    assert.strictEqual(seenDirectProfilesAuth, 'Bearer direct-tok-123', 'F8: fallback token diretto non-qr deve inviare Authorization su /api/profiles');

    // 11. persistSessionAndBootstrap catch restores FULL previous session (not just serverUrl)
    resetConnectedProfileA();
    const prevMalAuthModule = await import('../../src/services/mal/auth');
    const origHandleScope = prevMalAuthModule.MalAuthService.handleSyncScopeChanged;
    const prevClientForCatch = new KuroSyncClient({ baseUrl: 'https://sync-f2.test', deviceToken: 'tok-f2-a' });
    (SyncManager as any).client = prevClientForCatch;
    (SyncManager as any).lastPullDeltaTime = 44444;
    AppStorage.setString(StorageKeys.SYNC_DEVICE_ID, 'dev-a-orig');
    AppStorage.setProfileLastSyncTimestamp('prof-new-throw', 333);
    prevMalAuthModule.MalAuthService.handleSyncScopeChanged = () => {
      throw new Error('Simulated mid-bootstrap failure');
    };
    try {
      const midThrowRes = await SyncManager.completeQrConnection({
        serverUrl: 'https://throw-mid.test',
        deviceToken: 'tok-throw-new',
        deviceId: 'dev-throw-new',
        profileId: 'prof-new-throw',
        profileName: 'ThrowNew',
      });
      assert.strictEqual(midThrowRes.ok, false);
      assert.strictEqual(AppStorage.getString(StorageKeys.SYNC_SERVER_URL), 'https://sync-f2.test');
      assert.strictEqual(AppStorage.getString(StorageKeys.SYNC_DEVICE_TOKEN), 'tok-f2-a', 'F8: catch deve ripristinare SYNC_DEVICE_TOKEN precedente');
      assert.strictEqual(AppStorage.getString(StorageKeys.SYNC_DEVICE_ID), 'dev-a-orig', 'F8: catch deve ripristinare SYNC_DEVICE_ID precedente');
      assert.strictEqual(AppStorage.getString(StorageKeys.SYNC_PROFILE_ID), 'prof-a', 'F8: catch deve ripristinare SYNC_PROFILE_ID precedente');
      assert.strictEqual(AppStorage.getString(StorageKeys.SYNC_PROFILE_NAME), 'Alpha', 'F8: catch deve ripristinare SYNC_PROFILE_NAME precedente');
      assert.strictEqual(AppStorage.getProfileLastSyncTimestamp('prof-new-throw'), 333, 'F8: catch deve ripristinare cursore precedente');
      assert.strictEqual((SyncManager as any).lastPullDeltaTime, 44444, 'F8: catch deve ripristinare lastPullDeltaTime');
      assert.strictEqual(prevClientForCatch.getBaseUrl(), 'https://sync-f2.test');
      assert.strictEqual(prevClientForCatch.getDeviceToken(), 'tok-f2-a');
    } finally {
      prevMalAuthModule.MalAuthService.handleSyncScopeChanged = origHandleScope;
      AppStorage.remove('sync.last_timestamp.prof-new-throw');
    }

    // 12. restorePreviousServerBinding removes sync.server_url_backup when it was undefined
    AppStorage.remove(StorageKeys.SYNC_SERVER_URL);
    AppStorage.remove('sync.server_url_backup');
    AppStorage.remove(StorageKeys.SYNC_DEVICE_TOKEN);
    (SyncManager as any).lastKnownServerUrl = '';
    (SyncManager as any).client = new KuroSyncClient({ baseUrl: '' });
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ ok: false, error: 'Unauthorized' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      })) as typeof fetch;
    const firstConnect401 = await SyncManager.completeQrConnection({
      serverUrl: 'https://first-401.test',
      deviceToken: 'tok-first-401',
      profileId: 'prof-1',
    });
    assert.strictEqual(firstConnect401.ok, false);
    assert.strictEqual(firstConnect401.errorKind, 'auth');
    assert.strictEqual(
      AppStorage.getString('sync.server_url_backup'),
      undefined,
      'F8: sync.server_url_backup deve essere rimossa se era undefined prima del connect fallito con 401'
    );

    // 13. switchProfile busy-rejection must NOT clobber global lastError / lastErrorKind
    resetConnectedProfileA();
    (SyncManager as any).isSyncing = true;
    (SyncManager as any).lastError = 'Cloudflare block active';
    (SyncManager as any).lastErrorKind = 'proxy_blocked';
    const busySwitchRes = await SyncManager.switchProfile('prof-b', 'Beta');
    assert.strictEqual(busySwitchRes, false);
    assert.strictEqual((SyncManager as any).lastError, 'Cloudflare block active', 'F1: rifiuto switch per isSyncing non deve sovrascrivere lastError globale');
    assert.strictEqual((SyncManager as any).lastErrorKind, 'proxy_blocked', 'F1: rifiuto switch per isSyncing non deve sovrascrivere lastErrorKind globale');
    assert.strictEqual(
      (SyncManager as any).lastSwitchError,
      'Sincronizzazione in corso. Riprova tra qualche istante.',
      'F1: messaggio busy deve restare disponibile su lastSwitchError per switchProfileWithRetries'
    );
    (SyncManager as any).isSyncing = false;

    // 14. performFullSyncWithRetries (options undefined) exits immediately without 1200ms sleep or clobbering isErrorDismissed when onRetry pauses
    resetConnectedProfileA();
    let immediateRetryCalls = 0;
    (SyncManager as any).client = {
      getBaseUrl: () => 'https://sync-f2.test',
      setBaseUrl: () => {},
      getDeviceToken: () => 'tok-f2-a',
      setDeviceToken: () => {},
      pullDelta: async () => {
        immediateRetryCalls += 1;
        const err: any = new Error('Transient 500');
        err.status = 500;
        throw err;
      },
      pushDelta: async () => ({ ok: true, serverTime: 901, appliedCount: 0 }),
    };
    const t0Pause = Date.now();
    const pauseInRetryRes = await SyncManager.performFullSyncWithRetries(2, () => {
      SyncManager.setPaused(true);
    });
    const elapsedPauseMs = Date.now() - t0Pause;
    assert.strictEqual(pauseInRetryRes.ok, false);
    assert.strictEqual(pauseInRetryRes.skipped, true);
    assert.strictEqual(immediateRetryCalls, 1);
    assert.strictEqual((SyncManager as any).isErrorDismissed, true, 'F5: pausa in onRetry non deve essere sovrascritta da isErrorDismissed = false');
    assert(elapsedPauseMs < 800, `F5: uscita su pausa in onRetry deve essere immediata senza sleep 1200ms (impiegato ${elapsedPauseMs}ms)`);

    // 15. createProfile with explicit deviceToken returning 403 proxy_blocked must NOT pollute singleton auto-sync or lastError
    resetConnectedProfileA();
    (SyncManager as any).lastError = 'Keep me';
    (SyncManager as any).lastErrorKind = 'network';
    (SyncManager as any).isAutoSyncSuppressed = false;
    globalThis.fetch = (async () =>
      new Response('<html><body>Cloudflare 1020</body></html>', {
        status: 403,
        headers: { 'Content-Type': 'text/html', server: 'cloudflare', 'cf-ray': 'xyz-FRA' },
      })) as typeof fetch;
    const tempCreate403 = await SyncManager.createProfile(
      { name: 'Temp403' },
      { serverUrl: 'https://temp-cf.test', deviceToken: 'tok-temp-cf' }
    );
    assert.strictEqual(tempCreate403.ok, false);
    assert.strictEqual(tempCreate403.isProxyBlocked, true);
    assert.strictEqual((SyncManager as any).isAutoSyncSuppressed, false, 'NEW-2: 403 su createProfile temporaneo non deve sopprimere auto-sync del singleton');
    assert.strictEqual((SyncManager as any).lastError, 'Keep me', 'NEW-2: 403 su createProfile temporaneo non deve sovrascrivere lastError del singleton');
    assert.strictEqual((SyncManager as any).lastErrorKind, 'network', 'NEW-2: 403 su createProfile temporaneo non deve sovrascrivere lastErrorKind del singleton');

    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ ok: true, profile: { id: 'p-temp-ok', name: 'TempOk2', avatarColor: '#fff' } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })) as typeof fetch;
    const tempCreate200 = await SyncManager.createProfile(
      { name: 'TempOk2' },
      { serverUrl: 'https://temp-cf.test', deviceToken: 'tok-temp-cf' }
    );
    assert.strictEqual(tempCreate200.ok, true);
    assert.strictEqual((SyncManager as any).lastError, 'Keep me', 'NEW-2: 200 su createProfile temporaneo non deve azzerare lastError del singleton');

    // 16. approveTvPairing does not clobber isSyncing during concurrent sync
    resetConnectedProfileA();
    (SyncManager as any).isSyncing = true;
    (SyncManager as any).client = {
      getBaseUrl: () => 'https://sync-f2.test',
      setBaseUrl: () => {},
      getDeviceToken: () => 'tok-f2-a',
      setDeviceToken: () => {},
      approveTvPairing: async () => ({ ok: true, deviceId: 'tv-1' }),
    };
    const tvPairRes = await SyncManager.approveTvPairing('K7X9P2', 'prof-a');
    assert.strictEqual(tvPairRes.ok, true);
    assert.strictEqual((SyncManager as any).isSyncing, true, 'F1: approveTvPairing non deve azzerare isSyncing posseduto da una sync concorrente');
    (SyncManager as any).isSyncing = false;

    console.log('✓ Fase 2 (F1, F5, F8, NEW-2) verificata con successo.');
  } finally {
    restoreSyncManagerF2State();
  }

}
