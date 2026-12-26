import assert from 'node:assert';
import { AppStorage, StorageKeys } from '../../src/services/storage/app-storage';
import {
  MalAuthService,
  MalClient,
  MalSyncService,
  addMalIgnoredAnimeIds,
  clearMalIgnoredAnimeIds,
  clearMalListCache,
  computeLocalAppToMalDiffSnapshot,
  detectAnimeWorldAudioVariant,
  getEffectiveMalClientId,
  getLocalCompletedEpisodesForAnime,
  getMalIdMapStore,
  getMalIgnoredAnimeIds,
  getMalListCache,
  getMalSettings,
  getMappingByAnimeId,
  isOngoingAnimeDetail,
  parsePositiveTotalEpisodes,
  recordAnimeMalMapping,
  resolveMalToAnimeWorld,
  resolveMissingAnimeMalMappings,
  saveMalListCache,
  saveMalSettings,
  setMalScraperAdapterForTest,
  setManualAnimeMalMapping,
  setStoredMalClientId,
} from '../../src/services/mal';
import type { AnimeDetail } from '../../src/types';
import { TEST_CLIENT_ID, resetMalTestEnvironment, makeFakeMalEntry, makeFakeDetail } from './helpers';

export async function runMalMapperDiffAndAutosyncTests(): Promise<void> {
  try {
    // -------------------------------------------------------------------------
    // 6. Bidirectional Mapper & Strict Rejection of anilistId
    // -------------------------------------------------------------------------
    resetMalTestEnvironment();

    assert.strictEqual(parsePositiveTotalEpisodes(12), 12);
    assert.strictEqual(parsePositiveTotalEpisodes('12/24'), 24);
    assert.strictEqual(parsePositiveTotalEpisodes('12/?'), null);
    assert.strictEqual(parsePositiveTotalEpisodes('??'), null);
    assert.strictEqual(parsePositiveTotalEpisodes(0), null);

    assert.strictEqual(detectAnimeWorldAudioVariant({ id: 'frieren-ita.abc', title: 'Frieren (ITA)' }), 'ita');
    assert.strictEqual(detectAnimeWorldAudioVariant({ id: 'frieren.abc', title: 'Frieren (Sub ITA)' }), 'sub');
    assert.strictEqual(isOngoingAnimeDetail({ totalEpisodes: '??', status: 'In corso' }), true);

    recordAnimeMalMapping(
      makeFakeDetail({
        id: 'anilist-only-slug',
        title: 'AniList Only Anime',
        anilistId: 123456,
        malId: undefined,
      })
    );
    assert.strictEqual(getMalIdMapStore().byAnimeId['anilist-only-slug'], undefined, 'anilistId non deve mai popolare la mappa MAL');
    assert.strictEqual(getMalIdMapStore().byMalId[123456], undefined, 'anilistId non deve essere indicizzato per MAL ID');

    recordAnimeMalMapping(
      makeFakeDetail({
        id: 'frieren-sub.111',
        title: 'Sousou no Frieren',
        malId: 52991,
        audio: 'Giapponese',
      })
    );
    recordAnimeMalMapping(
      makeFakeDetail({
        id: 'frieren-ita.222',
        title: 'Sousou no Frieren (ITA)',
        malId: 52991,
        audio: 'Italiano',
      })
    );

    const storeTemp = getMalIdMapStore();
    delete storeTemp.byMalId[52991];
    AppStorage.setObject(StorageKeys.MAL_ID_MAP, storeTemp);

    AppStorage.toggleFavorite({
      id: 'frieren-ita.222',
      title: 'Sousou no Frieren (ITA)',
      image: 'img',
      thumbnail: 'img',
      genres: [],
      link: '/play/frieren-ita.222',
    });
    const localPriorityRes = await resolveMalToAnimeWorld(
      makeFakeMalEntry({ malId: 52991, title: 'Sousou no Frieren' })
    );
    assert.strictEqual(localPriorityRes.status, 'resolved');
    if (localPriorityRes.status === 'resolved') {
      assert.strictEqual(localPriorityRes.animeId, 'frieren-ita.222');
      assert.strictEqual(localPriorityRes.source, 'local_history');
    }

    resetMalTestEnvironment();
    let searchCount = 0;
    setMalScraperAdapterForTest({
      searchAnime: async (q: string) => {
        searchCount++;
        if (q.toLowerCase().includes('frieren')) {
          return {
            items: [
              { id: 'frieren-sub.1', title: 'Sousou no Frieren', image: '', thumbnail: '', audio: 'Giapponese', genres: [], link: '/play/frieren-sub.1' },
              { id: 'frieren-ita.2', title: 'Sousou no Frieren (ITA)', image: '', thumbnail: '', audio: 'Italiano', genres: [], link: '/play/frieren-ita.2' },
              { id: 'fake-anilist-match.3', title: 'Sousou no Frieren Special', image: '', thumbnail: '', genres: [], link: '/play/fake-anilist-match.3' },
            ],
          };
        }
        return { items: [] };
      },
      getAnimeDetail: async (id: string) => {
        if (id === 'frieren-sub.1') {
          return makeFakeDetail({ id, title: 'Sousou no Frieren', malId: 52991, totalEpisodes: 28 });
        }
        if (id === 'frieren-ita.2') {
          return makeFakeDetail({ id, title: 'Sousou no Frieren (ITA)', malId: 52991, totalEpisodes: 28, audio: 'Italiano' });
        }
        if (id === 'batch-mapped.1') {
          return makeFakeDetail({ id, title: 'Batch Mapped Show', malId: 44444, totalEpisodes: 12 });
        }
        if (id === 'batch-missing.2') {
          return makeFakeDetail({ id, title: 'Batch Missing Show', anilistId: 777777, malId: undefined });
        }
        return makeFakeDetail({ id, title: 'Sousou no Frieren Special', anilistId: 52991, malId: undefined });
      },
    });

    const batchRes = await resolveMissingAnimeMalMappings(['batch-mapped.1', 'batch-missing.2']);
    assert.strictEqual(batchRes.resolved, 1);
    assert.deepStrictEqual(batchRes.unmappedIds, ['batch-missing.2']);
    assert.strictEqual(getMalIdMapStore().byAnimeId['batch-mapped.1']?.malId, 44444);

    saveMalSettings({ audioPreference: 'ask' });
    const askRes = await resolveMalToAnimeWorld(makeFakeMalEntry({ malId: 52991, title: 'Sousou no Frieren' }));
    assert.strictEqual(askRes.status, 'needs_picker');
    if (askRes.status === 'needs_picker') {
      assert.strictEqual(askRes.reason, 'multiple_variants');
      assert.strictEqual(askRes.candidates.length, 2);
      assert(askRes.candidates.every((c) => c.malId === 52991 && c.exactMalMatch === true));
    }

    saveMalSettings({ audioPreference: 'ita' });
    const itaRes = await resolveMalToAnimeWorld(makeFakeMalEntry({ malId: 52991, title: 'Sousou no Frieren' }));
    assert.strictEqual(itaRes.status, 'resolved');
    if (itaRes.status === 'resolved') {
      assert.strictEqual(itaRes.animeId, 'frieren-ita.2');
      assert.strictEqual(itaRes.source, 'audio_preference');
    }
    assert(searchCount >= 1);

    // setManualAnimeMalMapping without totalEpisodes/status MUST preserve existing isOngoingSeries/totalEpisodes
    recordAnimeMalMapping(
      makeFakeDetail({
        id: 'ongoing-preserve.1',
        title: 'Ongoing Show',
        malId: 77771,
        totalEpisodes: 24,
        status: 'In corso',
      })
    );
    setManualAnimeMalMapping({
      malId: 77771,
      animeId: 'ongoing-preserve.1',
      title: 'Ongoing Show',
      audio: 'sub',
    });
    const preservedMap = getMappingByAnimeId('ongoing-preserve.1');
    assert.strictEqual(preservedMap?.isOngoingSeries, true, 'setManualAnimeMalMapping deve preservare isOngoingSeries');
    assert.strictEqual(preservedMap?.totalEpisodes, 24, 'setManualAnimeMalMapping deve preservare totalEpisodes');

    // Local favorites priority even when byAnimeId was NOT pre-cached before tap
    resetMalTestEnvironment();
    AppStorage.toggleFavorite({
      id: 'kuro-fav-ita.9',
      title: 'Kuro Imported Fav (ITA)',
      image: 'img',
      thumbnail: 'img',
      genres: [],
      link: '/play/kuro-fav-ita.9',
    });
    saveMalSettings({ audioPreference: 'ask' });
    setMalScraperAdapterForTest({
      searchAnime: async () => ({
        items: [
          { id: 'kuro-fav-sub.8', title: 'Kuro Imported Fav', image: '', thumbnail: '', audio: 'Giapponese', genres: [], link: '/play/kuro-fav-sub.8' },
          { id: 'kuro-fav-ita.9', title: 'Kuro Imported Fav (ITA)', image: '', thumbnail: '', audio: 'Italiano', genres: [], link: '/play/kuro-fav-ita.9' },
        ],
      }),
      getAnimeDetail: async (id: string) =>
        makeFakeDetail({ id, title: id, malId: 66661, audio: id.includes('ita') ? 'Italiano' : 'Giapponese' }),
    });
    const uncachedLocalFavRes = await resolveMalToAnimeWorld(
      makeFakeMalEntry({ malId: 66661, title: 'Kuro Imported Fav' })
    );
    assert.strictEqual(uncachedLocalFavRes.status, 'resolved');
    if (uncachedLocalFavRes.status === 'resolved') {
      assert.strictEqual(uncachedLocalFavRes.animeId, 'kuro-fav-ita.9');
      assert.strictEqual(uncachedLocalFavRes.source, 'local_history');
    }

    // -------------------------------------------------------------------------
    // 7. Anti-Off-by-One, 60-Day Prune Protection, Diff Engine & Edge Cases
    // -------------------------------------------------------------------------
    resetMalTestEnvironment();

    // Case A: Watched Ep 1..3 + nextEpisode Ep 4 at 0:00 -> ContinueWatching isCaughtUp=false -> MUST yield 3
    for (const ep of [1, 2]) {
      AppStorage.saveWatchProgress({
        animeId: 'dandadan.1',
        episodeId: `dandadan-ep-${ep}`,
        episodeNumber: ep,
        animeTitle: 'Dandadan',
        currentTime: 1400,
        duration: 1440,
        totalEpisodes: 12,
      });
    }
    AppStorage.saveWatchProgress({
      animeId: 'dandadan.1',
      episodeId: 'dandadan-ep-3',
      episodeNumber: 3,
      animeTitle: 'Dandadan',
      currentTime: 1400,
      duration: 1440,
      totalEpisodes: 12,
      nextEpisode: { id: 'dandadan-ep-4', number: 4 },
    });

    // Ep 0, Ep 3.5, and incomplete Ep 5 (42%) MUST be excluded
    AppStorage.saveWatchProgress({
      animeId: 'dandadan.1',
      episodeId: 'dandadan-ep-0',
      episodeNumber: 0,
      currentTime: 500,
      duration: 500,
    });
    AppStorage.saveWatchProgress({
      animeId: 'dandadan.1',
      episodeId: 'dandadan-ep-3.5',
      episodeNumber: 3.5,
      currentTime: 500,
      duration: 500,
    });
    AppStorage.saveWatchProgress({
      animeId: 'dandadan.1',
      episodeId: 'dandadan-ep-5',
      episodeNumber: 5,
      currentTime: 600,
      duration: 1440,
    });

    assert.strictEqual(
      getLocalCompletedEpisodesForAnime('dandadan.1'),
      3,
      'ContinueWatching a Ep 4 non deve contare Ep 4 come visto'
    );

    // Case B: isCaughtUp === true at Ep 12 (no nextEpisode, ongoing) -> MUST yield 12
    AppStorage.saveWatchProgress({
      animeId: 'bocchi.1',
      episodeId: 'bocchi-ep-12',
      episodeNumber: 12,
      animeTitle: 'Bocchi the Rock!',
      currentTime: 1420,
      duration: 1440,
      totalEpisodes: 12,
      isOngoing: true,
    });
    assert.strictEqual(
      AppStorage.getContinueWatching().find((c) => c.animeId === 'bocchi.1')?.isCaughtUp,
      true
    );
    assert.strictEqual(
      getLocalCompletedEpisodesForAnime('bocchi.1'),
      12,
      'isCaughtUp=true deve contare Ep 12 completato'
    );

    // Case C: 60-day pruneOldProgress MUST preserve completed highwater in MAL_WATCHED_HIGHWATER
    const seventyDaysAgo = Date.now() - 70 * 24 * 60 * 60 * 1000;
    AppStorage.saveWatchProgress({
      animeId: 'old-classic.1',
      episodeId: 'old-ep-10',
      episodeNumber: 10,
      animeTitle: 'Old Classic',
      currentTime: 1400,
      duration: 1420,
      totalEpisodes: 24,
    });
    // Backdate progress key and simulate removal from continueWatching / watchHistory
    const oldProgKey = `${StorageKeys.WATCH_PROGRESS_PREFIX}old-classic.1.10`;
    const oldProgObj = AppStorage.getObject<any>(oldProgKey);
    AppStorage.setObject(oldProgKey, { ...oldProgObj, updatedAt: seventyDaysAgo });
    AppStorage.setObject(
      StorageKeys.CONTINUE_WATCHING,
      AppStorage.getContinueWatching().filter((c) => c.animeId !== 'old-classic.1')
    );
    AppStorage.setObject(
      StorageKeys.WATCH_HISTORY,
      AppStorage.getWatchHistory().filter((h) => h.animeId !== 'old-classic.1')
    );

    AppStorage.pruneOldProgress();
    assert.strictEqual(
      AppStorage.getWatchProgress('old-classic.1', 10),
      undefined,
      'pruneOldProgress deve eliminare chiave progress oltre 60 giorni'
    );
    assert.strictEqual(
      getLocalCompletedEpisodesForAnime('old-classic.1'),
      10,
      'MAL_WATCHED_HIGHWATER deve preservare gli episodi completati oltre i 60 giorni'
    );

    // Case D: Diff proposals (PTW promote, Completed promotion, Ongoing protection, SUB+ITA consolidation, Non-regression, Ignore list)
    recordAnimeMalMapping(makeFakeDetail({ id: 'dandadan.1', title: 'Dandadan', malId: 57334, totalEpisodes: 12 }));
    recordAnimeMalMapping(makeFakeDetail({ id: 'bocchi.1', title: 'Bocchi the Rock!', malId: 47917, totalEpisodes: 12 }));
    recordAnimeMalMapping(makeFakeDetail({ id: 'one-piece-sub.1', title: 'One Piece', malId: 21, totalEpisodes: '??', status: 'In corso' }));
    recordAnimeMalMapping(makeFakeDetail({ id: 'frieren-sub.1', title: 'Sousou no Frieren', malId: 52991, totalEpisodes: 28 }));
    recordAnimeMalMapping(makeFakeDetail({ id: 'frieren-ita.2', title: 'Sousou no Frieren (ITA)', malId: 52991, totalEpisodes: 28, audio: 'Italiano' }));
    recordAnimeMalMapping(makeFakeDetail({ id: 'ahead-show.1', title: 'Already Ahead', malId: 8888, totalEpisodes: 24 }));
    recordAnimeMalMapping(makeFakeDetail({ id: 'completed-show.1', title: 'Already Completed', malId: 9999, totalEpisodes: 12 }));

    AppStorage.saveWatchProgress({
      animeId: 'frieren-sub.1',
      episodeId: 'fr-sub-10',
      episodeNumber: 10,
      currentTime: 1400,
      duration: 1420,
    });
    AppStorage.saveWatchProgress({
      animeId: 'frieren-ita.2',
      episodeId: 'fr-ita-14',
      episodeNumber: 14,
      currentTime: 1400,
      duration: 1420,
    });

    AppStorage.saveWatchProgress({
      animeId: 'one-piece-sub.1',
      episodeId: 'op-24',
      episodeNumber: 24,
      currentTime: 1400,
      duration: 1420,
      isOngoing: true,
    });

    AppStorage.saveWatchProgress({
      animeId: 'ahead-show.1',
      episodeId: 'ahead-5',
      episodeNumber: 5,
      currentTime: 1400,
      duration: 1420,
    });

    AppStorage.saveWatchProgress({
      animeId: 'completed-show.1',
      episodeId: 'comp-12',
      episodeNumber: 12,
      currentTime: 1400,
      duration: 1420,
    });

    AppStorage.saveWatchProgress({
      animeId: 'unmapped-show.1',
      episodeId: 'unm-2',
      episodeNumber: 2,
      animeTitle: 'Unmapped Show',
      currentTime: 1300,
      duration: 1400,
    });
    AppStorage.saveWatchProgress({
      animeId: 'ignored-show.1',
      episodeId: 'ign-2',
      episodeNumber: 2,
      animeTitle: 'Ignored Show',
      currentTime: 1300,
      duration: 1400,
    });
    addMalIgnoredAnimeIds(['ignored-show.1']);
    assert(getMalIgnoredAnimeIds().includes('ignored-show.1'));

    const diffInput = {
      watching: [
        makeFakeMalEntry({ malId: 47917, title: 'Bocchi the Rock!', status: 'watching', watchedEpisodes: 10, numEpisodes: 12, mediaStatus: 'finished_airing' }),
        makeFakeMalEntry({ malId: 21, title: 'One Piece', status: 'watching', watchedEpisodes: 20, numEpisodes: 24, mediaStatus: 'currently_airing' }),
        makeFakeMalEntry({ malId: 52991, title: 'Sousou no Frieren', status: 'watching', watchedEpisodes: 9, numEpisodes: 28 }),
        makeFakeMalEntry({ malId: 8888, title: 'Already Ahead', status: 'watching', watchedEpisodes: 10, numEpisodes: 24 }),
      ],
      plan_to_watch: [
        makeFakeMalEntry({ malId: 57334, title: 'Dandadan', status: 'plan_to_watch', watchedEpisodes: 0, numEpisodes: 12 }),
      ],
      completed: [
        makeFakeMalEntry({ malId: 9999, title: 'Already Completed', status: 'completed', watchedEpisodes: 12, numEpisodes: 12 }),
      ],
      updatedAt: Date.now(),
    };
    saveMalListCache(diffInput);

    const diff = computeLocalAppToMalDiffSnapshot(diffInput);

    const pDandadan = diff.proposals.find((p) => p.malId === 57334);
    assert(pDandadan, 'Dandadan PTW deve essere proposto');
    assert.strictEqual(pDandadan!.reason, 'promote_ptw');
    assert.strictEqual(pDandadan!.targetStatus, 'watching');
    assert.strictEqual(pDandadan!.targetEpisodes, 3);

    const pBocchi = diff.proposals.find((p) => p.malId === 47917);
    assert(pBocchi, 'Bocchi 12/12 deve essere proposto a completed');
    assert.strictEqual(pBocchi!.reason, 'complete_series');
    assert.strictEqual(pBocchi!.targetStatus, 'completed');
    assert.strictEqual(pBocchi!.targetEpisodes, 12);

    const pOnePiece = diff.proposals.find((p) => p.malId === 21);
    assert(pOnePiece, 'One Piece deve avanzare a 24');
    assert.strictEqual(pOnePiece!.targetStatus, 'watching', 'currently_airing non deve mai diventare completed');
    assert.strictEqual(pOnePiece!.targetEpisodes, 24);

    const pFrieren = diff.proposals.find((p) => p.malId === 52991);
    assert(pFrieren, 'SUB+ITA devono consolidarsi in un unica proposta');
    assert.strictEqual(pFrieren!.targetEpisodes, 14);
    assert.strictEqual(pFrieren!.animeIds.length, 2);

    assert.strictEqual(diff.proposals.find((p) => p.malId === 8888), undefined, 'E_mal >= E_app non deve regredire');
    assert.strictEqual(diff.proposals.find((p) => p.malId === 9999), undefined, 'completed su MAL non deve mai essere sovrascritto');
    assert.strictEqual(diff.unmapped.some((u) => u.animeId === 'unmapped-show.1'), true);
    assert.strictEqual(diff.unmapped.some((u) => u.animeId === 'ignored-show.1'), false, 'Anime ignorato escluso da unmapped');
    clearMalIgnoredAnimeIds();

    // -------------------------------------------------------------------------
    // 8. Opt-in Player Auto-Sync (OFF default) + Offline Queue + Flush
    // -------------------------------------------------------------------------
    assert.strictEqual(getMalSettings().autoSyncOnComplete, false, 'Auto-sync player deve essere OFF per default');

    AppStorage.setObject(StorageKeys.MAL_AUTH_SESSION, {
      accessToken: 'sync_token',
      refreshToken: 'sync_refresh',
      expiresAt: Date.now() + 3600_000,
      tokenType: 'Bearer',
    });

    let autoSyncPatchCount = 0;
    let shouldFailOffline = false;
    MalClient.setAxiosInstanceForTest({
      request: async (cfg: any) => {
        if (shouldFailOffline) {
          const e: any = new Error('Offline timeout');
          e.code = 'ETIMEDOUT';
          throw e;
        }
        autoSyncPatchCount++;
        const form = new URLSearchParams(cfg.data);
        return {
          data: {
            status: form.get('status') || 'watching',
            num_episodes_watched: Number(form.get('num_watched_episodes') || 0),
            score: 0,
            updated_at: new Date().toISOString(),
          },
        };
      },
    } as any);

    const disabledRes = await MalSyncService.maybeAutoSyncOnEpisodeComplete({
      animeId: 'dandadan.1',
      malId: 57334,
      episodeNumber: 4,
      totalEpisodes: 12,
    });
    assert.strictEqual(disabledRes.status, 'disabled');
    assert.strictEqual(autoSyncPatchCount, 0);

    saveMalSettings({ autoSyncOnComplete: true });
    const syncedRes = await MalSyncService.maybeAutoSyncOnEpisodeComplete({
      animeId: 'dandadan.1',
      malId: 57334,
      episodeNumber: 4,
      title: 'Dandadan',
      totalEpisodes: 12,
    });
    assert.strictEqual(syncedRes.status, 'synced');
    assert.strictEqual(syncedRes.targetStatus, 'watching');
    assert.strictEqual(syncedRes.targetEpisodes, 4);
    assert.strictEqual(autoSyncPatchCount, 1);

    const dedupedRes = await MalSyncService.maybeAutoSyncOnEpisodeComplete({
      animeId: 'dandadan.1',
      malId: 57334,
      episodeNumber: 4,
      totalEpisodes: 12,
    });
    assert.strictEqual(dedupedRes.status, 'deduped');
    assert.strictEqual(autoSyncPatchCount, 1);

    shouldFailOffline = true;
    const queuedRes = await MalSyncService.maybeAutoSyncOnEpisodeComplete({
      animeId: 'dandadan.1',
      malId: 57334,
      episodeNumber: 5,
      title: 'Dandadan',
      totalEpisodes: 12,
    });
    assert.strictEqual(queuedRes.status, 'queued');
    assert.strictEqual(MalAuthService.isConnected(), true, 'Errore offline in auto-sync non deve disconnettere');
    assert.strictEqual(MalSyncService.getPendingUpdatesCount(), 1);
    assert.strictEqual(MalSyncService.getPendingUpdates()[0].watchedEpisodes, 5);

    shouldFailOffline = false;
    const flushRes = await MalSyncService.flushPendingUpdates();
    assert.strictEqual(flushRes.flushed, 1);
    assert.strictEqual(flushRes.remaining, 0);
    assert.strictEqual(MalSyncService.getPendingUpdatesCount(), 0);
    assert.strictEqual(autoSyncPatchCount, 2);

    // Also test applyAppToMalProposals respecting selected/deselected proposals
    const applyRes = await MalSyncService.applyAppToMalProposals([
      { ...pDandadan!, selected: true },
      { ...pBocchi!, selected: false },
    ]);
    assert.strictEqual(applyRes.total, 1);
    assert.strictEqual(applyRes.succeeded, 1);
    assert.strictEqual(applyRes.failed, 0);

    // Edge cases: offline auto-sync must respect byAnimeId.isOngoingSeries & PTW non-regression & flush non-regression
    recordAnimeMalMapping(
      makeFakeDetail({
        id: 'airing-offline.1',
        title: 'Airing Offline',
        malId: 71234,
        totalEpisodes: 12,
        status: 'In corso',
      })
    );
    const offlineOngoingRes = await MalSyncService.maybeAutoSyncOnEpisodeComplete({
      animeId: 'airing-offline.1',
      malId: 71234,
      episodeNumber: 12,
      title: 'Airing Offline',
      totalEpisodes: 12,
      isOngoingSeries: false,
    });
    assert.strictEqual(offlineOngoingRes.status, 'synced');
    assert.strictEqual(
      offlineOngoingRes.targetStatus,
      'watching',
      'Mapping byAnimeId.isOngoingSeries=true deve evitare completamento prematuro offline'
    );

    saveMalListCache({
      watching: [makeFakeMalEntry({ malId: 72001, title: 'Ahead Watching', status: 'watching', watchedEpisodes: 10, numEpisodes: 24 })],
      plan_to_watch: [makeFakeMalEntry({ malId: 71235, title: 'PTW With Eps', status: 'plan_to_watch', watchedEpisodes: 5, numEpisodes: 12 })],
      completed: [],
      updatedAt: Date.now(),
    });
    const ptwNonRegress = await MalSyncService.maybeAutoSyncOnEpisodeComplete({
      animeId: 'ptw-eps.1',
      malId: 71235,
      episodeNumber: 2,
      title: 'PTW With Eps',
      totalEpisodes: 12,
    });
    assert.strictEqual(ptwNonRegress.status, 'synced');
    assert.strictEqual(ptwNonRegress.targetStatus, 'watching');
    assert.strictEqual(ptwNonRegress.targetEpisodes, 5, 'PTW con 5 ep già su MAL non deve regredire a 2');

    // Queued older update for malId=72001 (watched=6) when cache is already watching=10 must skip PATCH
    AppStorage.setObject(StorageKeys.MAL_PENDING_UPDATES, [
      {
        malId: 72001,
        animeId: 'ahead-watch.1',
        title: 'Ahead Watching',
        status: 'watching',
        watchedEpisodes: 6,
        updatedAt: Date.now(),
      },
    ]);
    const prevPatchCount = autoSyncPatchCount;
    const flushAheadRes = await MalSyncService.flushPendingUpdates();
    assert.strictEqual(flushAheadRes.flushed, 1);
    assert.strictEqual(flushAheadRes.remaining, 0);
    assert.strictEqual(autoSyncPatchCount, prevPatchCount, 'Flush coda offline non deve inviare PATCH regressivo');

    // Old '??' progress key overridden when fresh AnimeDetail mapping marks series finished
    AppStorage.saveWatchProgress({
      animeId: 'finished-now.1',
      episodeId: 'fn-ep-12',
      episodeNumber: 12,
      currentTime: 1400,
      duration: 1420,
      totalEpisodes: '??',
      isOngoing: true,
    });
    recordAnimeMalMapping(
      makeFakeDetail({
        id: 'finished-now.1',
        title: 'Finished Now',
        malId: 73001,
        totalEpisodes: 12,
        status: 'Finito',
      })
    );
    const finishedDiff = computeLocalAppToMalDiffSnapshot({
      watching: [],
      plan_to_watch: [],
      completed: [],
      updatedAt: Date.now(),
    });
    const fnProp = finishedDiff.proposals.find((p) => p.malId === 73001);
    assert.strictEqual(fnProp?.targetStatus, 'completed', 'Mapping fresco non-ongoing deve prevalere su vecchio totalEpisodes="??"');

    // -------------------------------------------------------------------------
    // 9. Isolamento Assoluto da KuroSync & Protezione da AppStorage.clearCache()
    // -------------------------------------------------------------------------
    AppStorage.remove(StorageKeys.SYNC_PENDING_MUTATIONS);
    AppStorage.remove(StorageKeys.SYNC_PENDING_DELETIONS);

    // Pure MAL mutations must generate ZERO KuroSync mutations or tombstones
    setStoredMalClientId(TEST_CLIENT_ID);
    AppStorage.setObject(StorageKeys.MAL_SETTINGS, { autoSyncOnComplete: true, audioPreference: 'ita' });
    recordAnimeMalMapping(makeFakeDetail({ id: 'iso-test.1', title: 'Isolation Test', malId: 65432 }));
    addMalIgnoredAnimeIds(['iso-ign.1']);
    AppStorage.recordMalWatchedHighwater('iso-test.1', 7);
    await MalClient.updateAnimeListStatus(65432, { status: 'watching', numWatchedEpisodes: 7 });

    assert.strictEqual(
      Object.keys(AppStorage.getPendingSyncMutations()).length,
      0,
      'Nessuna operazione MAL deve generare mutazioni pendenti su KuroSync'
    );
    assert.strictEqual(
      AppStorage.getPendingSyncDeletions().length,
      0,
      'Nessuna operazione MAL deve generare tombstones su KuroSync'
    );

    AppStorage.clearCache();
    assert.strictEqual(MalAuthService.isConnected(), true, 'clearCache non deve toccare sessione MAL');
    assert.strictEqual(getEffectiveMalClientId(), TEST_CLIENT_ID, 'clearCache non deve toccare Client ID MAL');
    assert.strictEqual(getMalSettings().audioPreference, 'ita', 'clearCache non deve toccare preferenze MAL');
    assert(
      AppStorage.getMalWatchedHighwaterForAnime('old-classic.1') >= 10,
      'clearCache non deve cancellare MAL_WATCHED_HIGHWATER'
    );
    clearMalListCache();
    assert.strictEqual(getMalListCache(), null);

  } finally {
    resetMalTestEnvironment();
  }
}
