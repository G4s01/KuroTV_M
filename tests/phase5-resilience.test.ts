import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const rootDir = process.cwd();

const { AppStorage, StorageKeys } = await import('../src/services/storage/app-storage');
const { shouldRevokeMalSessionOnRefreshError } = await import('../src/services/mal/auth');
const { MalClient, MalApiError, parseRetryAfterMs } = await import('../src/services/mal/client');
const { MalSyncService } = await import('../src/services/mal/sync');
const {
  getMalScopedKey,
  saveMalListCache,
  saveMalSettings,
} = await import('../src/services/mal/config');
const { isSyncAuthError, classifySyncError } = await import('../src/services/sync/error-classification');
const {
  parseKuroSyncDeepLink,
  isKuroSyncActionDeepLink,
} = await import('../src/services/sync/deep-link');
const { AnimeWorldScraper } = await import('../src/services/scraper');
const { AniSkipService } = await import('../src/services/aniskip');
const {
  DEFAULT_NOTIFICATION_SETTINGS,
  NotificationsService,
  clearNotificationRuntimeHistory,
  runEpisodeNotificationCheck,
  writeNotificationSettings,
} = await import('../src/services/notifications');
const { executePlayerMetadataAndAniSkipLoad } = await import(
  '../src/components/player/hooks/usePlayerMetadataAndAniSkip'
);

const networkSecurityPlugin = require(path.join(rootDir, 'plugins/withNetworkSecurityConfig.js'));

let passed = 0;

async function test(name: string, fn: () => void | Promise<void>) {
  await fn();
  passed += 1;
  console.log(`✓ ${name}`);
}

function deferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: any) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function seedMalSession() {
  const scopeKey = getMalScopedKey(StorageKeys.MAL_AUTH_SESSION);
  AppStorage.setObject(scopeKey, {
    accessToken: 'tok_phase5',
    refreshToken: 'ref_phase5',
    expiresAt: Date.now() + 3600_000,
    tokenType: 'Bearer',
    username: 'Phase5Tester',
    userId: 505,
    updatedAt: Date.now(),
  });
}

// -----------------------------------------------------------------------------
// F14: Non-destructive MAL 403 refresh & word-boundary 401 classification
// -----------------------------------------------------------------------------
await test('F14: shouldRevokeMalSessionOnRefreshError treats plain 403 as non-destructive', () => {
  assert.strictEqual(shouldRevokeMalSessionOnRefreshError(401, undefined), true);
  assert.strictEqual(shouldRevokeMalSessionOnRefreshError(403, undefined), false);
  assert.strictEqual(shouldRevokeMalSessionOnRefreshError(403, 'access_denied'), false);
  assert.strictEqual(shouldRevokeMalSessionOnRefreshError(403, 'cloudflare_challenge'), false);
  assert.strictEqual(shouldRevokeMalSessionOnRefreshError(403, 'invalid_grant'), true);
  assert.strictEqual(shouldRevokeMalSessionOnRefreshError(403, 'INVALID_CLIENT'), true);
  assert.strictEqual(shouldRevokeMalSessionOnRefreshError(400, 'invalid_grant'), true);
  assert.strictEqual(shouldRevokeMalSessionOnRefreshError(400, 'invalid_client'), true);
  assert.strictEqual(shouldRevokeMalSessionOnRefreshError(400, 'invalid_request'), false);
  assert.strictEqual(shouldRevokeMalSessionOnRefreshError(429, undefined), false);
  assert.strictEqual(shouldRevokeMalSessionOnRefreshError(500, undefined), false);
});

await test('F14: isSyncAuthError uses word-boundary /\\b401\\b/ instead of substring match', () => {
  assert.strictEqual(isSyncAuthError('HTTP 401 Unauthorized'), true);
  assert.strictEqual(isSyncAuthError('Request failed with status code 401'), true);
  assert.strictEqual(isSyncAuthError('status:401'), true);
  assert.strictEqual(isSyncAuthError(undefined, 401), true);
  assert.strictEqual(classifySyncError('Error 401'), 'auth');

  // Non-auth messages merely containing the digits "401"
  assert.strictEqual(isSyncAuthError('Request timeout after 4010ms'), false);
  assert.strictEqual(isSyncAuthError('Failed to connect to https://sync.example:4010/api'), false);
  assert.strictEqual(isSyncAuthError('Anime ID 14012 not found'), false);
  assert.strictEqual(isSyncAuthError('Unexpected error 4011'), false);
  assert.strictEqual(classifySyncError('Failed to connect to https://sync.example:4010/api'), 'network');
  assert.strictEqual(classifySyncError('HTTP 403 Forbidden', 403), 'proxy_blocked');
  assert.strictEqual(isSyncAuthError('401 Unauthorized', 403), false);
});

// -----------------------------------------------------------------------------
// NEW-4: Strict deep-link & JSON QR URL scheme validation
// -----------------------------------------------------------------------------
await test('NEW-4: rejects unrelated third-party HTTP URLs and unsafe schemes while keeping KuroSync links intact', () => {
  // Valid custom schemes
  assert.deepStrictEqual(
    parseKuroSyncDeepLink('kurosync://connect?url=https%3A%2F%2Fmy-sync.workers.dev&token=tok1'),
    { url: 'https://my-sync.workers.dev', token: 'tok1', profile: undefined, code: undefined }
  );
  assert.deepStrictEqual(
    parseKuroSyncDeepLink('kurosync://pair?code=k7x9p2'),
    { url: undefined, token: undefined, profile: undefined, code: 'K7X9P2' }
  );
  assert.deepStrictEqual(
    parseKuroSyncDeepLink('kurotv://sync?token=qr1&endpoint=https%3A%2F%2Fep.example'),
    { url: 'https://ep.example', token: 'qr1', profile: undefined, code: undefined }
  );
  assert.strictEqual(isKuroSyncActionDeepLink('kurotv://sync'), true);
  assert.strictEqual(isKuroSyncActionDeepLink('kurosync://unknown'), true);
  assert.strictEqual(isKuroSyncActionDeepLink('kurotv://anime/naruto'), false);

  // Valid KuroSync web console links
  assert.deepStrictEqual(
    parseKuroSyncDeepLink('https://my-sync.workers.dev/pair?code=abc123'),
    { url: 'https://my-sync.workers.dev', token: undefined, profile: undefined, code: 'ABC123' }
  );
  assert.deepStrictEqual(
    parseKuroSyncDeepLink('https://my-sync.workers.dev/pair/?pairCode=xyz789'),
    { url: 'https://my-sync.workers.dev', token: undefined, profile: undefined, code: 'XYZ789' }
  );
  assert.deepStrictEqual(
    parseKuroSyncDeepLink('https://my-sync.workers.dev/connect?token=xyz'),
    { url: 'https://my-sync.workers.dev', token: 'xyz', profile: undefined, code: undefined }
  );
  assert.deepStrictEqual(
    parseKuroSyncDeepLink('http://192.168.1.50:8787/connect?qrToken=qr_123'),
    { url: 'http://192.168.1.50:8787', token: 'qr_123', profile: undefined, code: undefined }
  );

  // False positives that MUST be rejected
  const falsePositives = [
    'https://example.com/oauth/callback?code=12345&state=abc',
    'https://example.com/reset-password?token=secret',
    'https://example.com/redirect?url=https://evil.example',
    'https://example.com/status?server=eu1',
    'https://example.com/pair/shoes?code=123',
    'https://example.com/api/connect?token=abc',
    'https://example.com/connect',
    'https://example.com/pair',
    'https://example.com/connect?foo=bar',
    'https://google.com/search?q=kurosync',
    'https://example.com/docs/kurosync-guide',
    'https://example.com/kurosync',
  ];
  for (const url of falsePositives) {
    assert.strictEqual(parseKuroSyncDeepLink(url), null, `parseKuroSyncDeepLink must reject ${url}`);
    assert.strictEqual(isKuroSyncActionDeepLink(url), false, `isKuroSyncActionDeepLink must reject ${url}`);
  }

  // Unsafe schemes in JSON QR payloads and query params
  assert.strictEqual(parseKuroSyncDeepLink(JSON.stringify({ url: 'javascript:alert(1)', token: 'x' })), null);
  assert.strictEqual(parseKuroSyncDeepLink(JSON.stringify({ url: 'file:///etc/passwd' })), null);
  assert.strictEqual(parseKuroSyncDeepLink(JSON.stringify({ url: 'intent://evil#Intent;end', code: 'ABC' })), null);
  assert.strictEqual(parseKuroSyncDeepLink(JSON.stringify({ serverUrl: 'ftp://bad.host', token: 'x' })), null);
  assert.deepStrictEqual(
    parseKuroSyncDeepLink(JSON.stringify({ url: 'http://192.168.1.10:8787', token: 't1', profile: 'p1' })),
    { url: 'http://192.168.1.10:8787', token: 't1', profile: 'p1', code: undefined }
  );
  assert.strictEqual(
    parseKuroSyncDeepLink('kurosync://connect?url=javascript%3Aalert(1)&token=abc'),
    null
  );
  assert.strictEqual(
    parseKuroSyncDeepLink('https://my-sync.workers.dev/connect?url=file%3A%2F%2F%2Fetc%2Fpasswd&token=abc'),
    null
  );

  // Empty/whitespace primary fields must fall through to aliases instead of shadowing or bypassing validation
  assert.deepStrictEqual(
    parseKuroSyncDeepLink(
      JSON.stringify({ url: '', serverUrl: 'https://alias.workers.dev', token: '', deviceToken: 'dt1', code: '', pairCode: 'ab12' })
    ),
    { url: 'https://alias.workers.dev', token: 'dt1', profile: undefined, code: 'AB12' }
  );
  assert.strictEqual(
    parseKuroSyncDeepLink(
      JSON.stringify({ url: '   ', baseUrl: 'javascript:alert(1)', token: 'tok1' })
    ),
    null
  );
  assert.deepStrictEqual(
    parseKuroSyncDeepLink(
      'kurosync://connect?url=&serverUrl=https%3A%2F%2Falias.workers.dev&token=&qrToken=qt1&profile=&profileId=p2&code=&pairCode=tv9'
    ),
    { url: 'https://alias.workers.dev', token: 'qt1', profile: 'p2', code: 'TV9' }
  );
  assert.strictEqual(
    parseKuroSyncDeepLink('kurosync://connect?url=&endpoint=javascript%3Aalert(1)&token=abc'),
    null
  );
});

// -----------------------------------------------------------------------------
// NEW-10: MAL pre-await dedup & HTTP 429 Retry-After / exponential backoff
// -----------------------------------------------------------------------------
await test('NEW-10: parseRetryAfterMs handles numeric seconds, HTTP-date, and invalid inputs', () => {
  const fixedNow = Date.UTC(2026, 11, 26, 12, 0, 0);
  assert.strictEqual(parseRetryAfterMs('5', fixedNow), 5000);
  assert.strictEqual(parseRetryAfterMs('0', fixedNow), 0);
  assert.strictEqual(parseRetryAfterMs(['3'], fixedNow), 3000);
  assert.strictEqual(parseRetryAfterMs(new Date(fixedNow + 7000).toUTCString(), fixedNow), 7000);
  assert.strictEqual(parseRetryAfterMs(new Date(fixedNow - 1000).toUTCString(), fixedNow), 0);
  assert.strictEqual(parseRetryAfterMs('', fixedNow), undefined);
  assert.strictEqual(parseRetryAfterMs('-5', fixedNow), undefined);
  assert.strictEqual(parseRetryAfterMs('-1', fixedNow), undefined);
  assert.strictEqual(parseRetryAfterMs('-1.5', fixedNow), undefined);
  assert.strictEqual(parseRetryAfterMs('not-a-date', fixedNow), undefined);
  assert.strictEqual(parseRetryAfterMs(undefined, fixedNow), undefined);
});

await test('NEW-10: enqueueOrAutoSyncEpisode inserts dedupKey before await and cleans up on persist error', async () => {
  seedMalSession();
  saveMalSettings({ autoSyncMode: 'episodes', watchingThresholdEnabled: false });
  saveMalListCache({ watching: [], plan_to_watch: [], completed: [], updatedAt: Date.now() });
  MalSyncService.clearSessionAutoSyncCacheForTest();

  const origUpdate = MalClient.updateAnimeListStatus.bind(MalClient);
  const malSyncAny = MalSyncService as any;
  const origEnqueue = malSyncAny.enqueuePendingUpdate.bind(MalSyncService);
  let patchCount = 0;
  const gate = deferred<void>();

  try {
    MalClient.updateAnimeListStatus = (async () => {
      patchCount += 1;
      await gate.promise;
      return { status: 'watching', score: 0, watchedEpisodes: 1 };
    }) as any;

    const p1 = MalSyncService.enqueueOrAutoSyncEpisode({
      animeId: 'dedup-test',
      malId: 9001,
      episodeNumber: 1,
      title: 'Dedup Test',
    });
    const p2 = MalSyncService.enqueueOrAutoSyncEpisode({
      animeId: 'dedup-test',
      malId: 9001,
      episodeNumber: 1,
      title: 'Dedup Test',
    });

    gate.resolve();
    const [r1, r2] = await Promise.all([p1, p2]);
    assert.strictEqual(patchCount, 1, 'Concurrent calls must send only one PATCH');
    assert.strictEqual(r1.status, 'synced');
    assert.strictEqual(r2.status, 'deduped');

    // If PATCH fails AND persisting offline queue throws, dedupKey must be cleared so retry works
    let shouldFailPersist = true;
    MalClient.updateAnimeListStatus = (async () => {
      throw new MalApiError('offline', { isNetworkError: true });
    }) as any;
    malSyncAny.enqueuePendingUpdate = (item: any) => {
      if (shouldFailPersist) {
        throw new Error('MMKV write error');
      }
      return origEnqueue(item);
    };

    await assert.rejects(() =>
      MalSyncService.enqueueOrAutoSyncEpisode({
        animeId: 'dedup-retry',
        malId: 9002,
        episodeNumber: 2,
      })
    );

    shouldFailPersist = false;
    const retried = await MalSyncService.enqueueOrAutoSyncEpisode({
      animeId: 'dedup-retry',
      malId: 9002,
      episodeNumber: 2,
    });
    assert.strictEqual(retried.status, 'queued', 'After failed persistence, next attempt must not be falsely deduped');
  } finally {
    MalClient.updateAnimeListStatus = origUpdate;
    malSyncAny.enqueuePendingUpdate = origEnqueue;
    MalSyncService.clearSessionAutoSyncCacheForTest();
    AppStorage.remove(getMalScopedKey(StorageKeys.MAL_PENDING_UPDATES));
  }
});

await test('NEW-10: executeFlush honors HTTP 429 Retry-After and capped exponential backoff', async () => {
  seedMalSession();
  saveMalListCache({ watching: [], plan_to_watch: [], completed: [], updatedAt: Date.now() });
  const origUpdate = MalClient.updateAnimeListStatus.bind(MalClient);
  const sleeps: number[] = [];

  try {
    MalSyncService.setSleepForTest(async (ms) => {
      sleeps.push(ms);
    });

    // Seed 4 items
    const pendingKey = getMalScopedKey(StorageKeys.MAL_PENDING_UPDATES);
    AppStorage.setObject(pendingKey, [
      { malId: 1, animeId: 'a1', status: 'watching', watchedEpisodes: 1, updatedAt: 1 },
      { malId: 2, animeId: 'a2', status: 'watching', watchedEpisodes: 1, updatedAt: 2 },
      { malId: 3, animeId: 'a3', status: 'watching', watchedEpisodes: 1, updatedAt: 3 },
      { malId: 4, animeId: 'a4', status: 'watching', watchedEpisodes: 1, updatedAt: 4 },
    ]);

    let callIdx = 0;
    MalClient.updateAnimeListStatus = (async () => {
      callIdx += 1;
      if (callIdx === 1) throw new MalApiError('rate limit 1', { status: 429, isRateLimit: true });
      if (callIdx === 2) throw new MalApiError('rate limit 2', { status: 429, isRateLimit: true });
      if (callIdx === 3) {
        throw new MalApiError('rate limit 3', { status: 429, isRateLimit: true, retryAfterMs: 4500 });
      }
      return { status: 'watching', score: 0, watchedEpisodes: 1 };
    }) as any;

    const res = await MalSyncService.flushPendingUpdates();
    assert.deepStrictEqual(sleeps, [1000, 2000, 4500], 'Expected exponential backoff 1s/2s then Retry-After 4.5s');
    assert.strictEqual(res.flushed, 1);
    assert.strictEqual(res.remaining, 3);

    // Retry-After exceeding cap must break early without sleeping or hammering next items
    sleeps.length = 0;
    AppStorage.setObject(pendingKey, [
      { malId: 10, animeId: 'b1', status: 'watching', watchedEpisodes: 1, updatedAt: 1 },
      { malId: 11, animeId: 'b2', status: 'watching', watchedEpisodes: 1, updatedAt: 2 },
    ]);
    let hugeCalls = 0;
    MalClient.updateAnimeListStatus = (async () => {
      hugeCalls += 1;
      throw new MalApiError('too long', { status: 429, isRateLimit: true, retryAfterMs: 120_000 });
    }) as any;
    const hugeRes = await MalSyncService.flushPendingUpdates();
    assert.strictEqual(hugeCalls, 1, 'Should stop flushing when Retry-After exceeds cap');
    assert.deepStrictEqual(sleeps, []);
    assert.strictEqual(hugeRes.flushed, 0);
    assert.strictEqual(hugeRes.remaining, 2);
  } finally {
    MalClient.updateAnimeListStatus = origUpdate;
    MalSyncService.setSleepForTest(null);
    AppStorage.remove(getMalScopedKey(StorageKeys.MAL_PENDING_UPDATES));
  }
});

// -----------------------------------------------------------------------------
// NEW-14: Overlapping notification checks are deduplicated / serialized
// -----------------------------------------------------------------------------
await test('NEW-14: overlapping runEpisodeNotificationCheck calls share a single execution', async () => {
  const origGetAnimeDetail = AnimeWorldScraper.getAnimeDetail.bind(AnimeWorldScraper);
  const sent: any[] = [];
  let scrapeCalls = 0;
  const gate = deferred<void>();

  try {
    NotificationsService.setAdapterForTest({
      getPermissionsAsync: async () => ({ status: 'granted', canAskAgain: false, granted: true }),
      requestPermissionsAsync: async () => ({ status: 'granted', canAskAgain: false, granted: true }),
      scheduleImmediate: async (input) => {
        sent.push(input);
        return `n-${sent.length}`;
      },
      ensureChannelsAsync: async () => {},
      setForegroundHandler: () => {},
    });
    clearNotificationRuntimeHistory();
    writeNotificationSettings({ ...DEFAULT_NOTIFICATION_SETTINGS, enabled: true, episodesEnabled: true });
    AppStorage.setObject('user.continueWatching', [
      {
        animeId: 'mutex-anime',
        title: 'Mutex Anime',
        thumbnail: 'https://example.com/t.jpg',
        episodeId: 'ep-1',
        episodeNumber: 1,
        isCaughtUp: true,
        updatedAt: Date.now(),
      },
    ]);
    AppStorage.setObject('user.favorites', []);

    AnimeWorldScraper.getAnimeDetail = (async () => {
      scrapeCalls += 1;
      await gate.promise;
      return {
        id: 'mutex-anime',
        title: 'Mutex Anime',
        image: '',
        status: 'In corso',
        totalEpisodes: '?',
        episodes: [
          { id: 'ep-1', number: 1, title: 'Ep 1', servers: [] },
          { id: 'ep-2', number: 2, title: 'Ep 2', servers: [] },
        ],
      };
    }) as any;

    const p1 = runEpisodeNotificationCheck({ force: true, notify: true, now: 10_000 });
    const p2 = runEpisodeNotificationCheck({ force: true, notify: true, now: 10_001 });
    assert.strictEqual(p1, p2, 'Overlapping calls should return the same in-flight promise');

    gate.resolve();
    const [r1, r2] = await Promise.all([p1, p2]);
    assert.strictEqual(scrapeCalls, 1, 'Series should be scraped only once');
    assert.strictEqual(sent.length, 1, 'Notification batch should be sent only once');
    assert.strictEqual(r1.summary.notifiedCount, 1);
    assert.strictEqual(r2.summary.notifiedCount, 1);

    // Subsequent call after completion runs cleanly (mutex released)
    AppStorage.setObject('user.continueWatching', [
      {
        animeId: 'mutex-anime',
        title: 'Mutex Anime',
        thumbnail: 'https://example.com/t.jpg',
        episodeId: 'ep-2',
        episodeNumber: 2,
        isCaughtUp: true,
        updatedAt: Date.now(),
      },
    ]);
    const r3 = await runEpisodeNotificationCheck({ force: true, notify: true, now: 20_000 });
    assert.strictEqual(scrapeCalls, 2);
    assert.strictEqual(r3.skipped, false);

    // Mutex must also clear if an unexpected error escapes before completion
    const origGetCw = AppStorage.getContinueWatching;
    AppStorage.getContinueWatching = () => {
      throw new Error('boom');
    };
    try {
      await assert.rejects(() => runEpisodeNotificationCheck({ force: true, notify: true, now: 30_000 }), /boom/);
    } finally {
      AppStorage.getContinueWatching = origGetCw;
    }
    const r4 = await runEpisodeNotificationCheck({ force: true, notify: true, now: 40_000 });
    assert.strictEqual(scrapeCalls, 3);
    assert.strictEqual(r4.skipped, false);
  } finally {
    AnimeWorldScraper.getAnimeDetail = origGetAnimeDetail;
    clearNotificationRuntimeHistory();
    AppStorage.setObject('user.continueWatching', []);
  }
});

// -----------------------------------------------------------------------------
// F12: Stale metadata & AniSkip responses never overwrite newer episode state
// -----------------------------------------------------------------------------
await test('F12: executePlayerMetadataAndAniSkipLoad ignores stale getAnimeDetail and getSkipTimes responses', async () => {
  const origGetAnimeDetail = AnimeWorldScraper.getAnimeDetail.bind(AnimeWorldScraper);
  const origGetSkipTimes = AniSkipService.getSkipTimes.bind(AniSkipService);

  const detailA = deferred<any>();
  const detailB = deferred<any>();
  const skipsEp1 = deferred<any>();
  const skipsEp2 = deferred<any>();

  let latestDetail: any = null;
  let latestThumb = '';
  let latestSkips: any[] = [];

  const refs = {
    thumbnailRef: { current: '' },
    totalEpisodesRef: { current: undefined as number | string | undefined },
    isOngoingRef: { current: false },
    nextEpisodeRef: { current: null as { id: string; number: number; dataId?: string } | null },
    detailLoadedRef: { current: false },
    loadedAnimeIdRef: { current: '' },
    malIdRef: { current: null as number | null },
    pureMalIdRef: { current: null as number | null },
    malDetailRetryPromiseRef: { current: null as Promise<number | null> | null },
    completedEpisodeNumberRef: { current: null as number | null },
    aniSkipResultsRef: { current: [] as any[] },
    durationRef: { current: 1440 },
  };

  const makeParams = (animeId: string, episodeId: string, episodeNumber: number) => ({
    animeId,
    episodeId,
    episodeNumber,
    setAnimeDetail: (val: any) => {
      latestDetail = typeof val === 'function' ? val(latestDetail) : val;
    },
    setEpisodesList: () => {},
    setThumbnail: (val: any) => {
      latestThumb = typeof val === 'function' ? val(latestThumb) : val;
    },
    setAniSkipResults: (val: any) => {
      latestSkips = typeof val === 'function' ? val(latestSkips) : val;
    },
    ...refs,
    triggerMalAutoSyncIfCompleted: () => {},
  });

  try {
    AnimeWorldScraper.getAnimeDetail = (async (id: string) => {
      if (id === 'anime-a') return await detailA.promise;
      return await detailB.promise;
    }) as any;
    AniSkipService.getSkipTimes = (async (opts: any) => {
      if (opts.episodeNumber === 1) return await skipsEp1.promise;
      return await skipsEp2.promise;
    }) as any;

    let staleA = false;
    let staleB = false;

    const loadA = executePlayerMetadataAndAniSkipLoad(makeParams('anime-a', 'a-1', 1), () => staleA);
    // Rapid switch to anime-b cancels A before A resolves
    staleA = true;
    const loadB = executePlayerMetadataAndAniSkipLoad(makeParams('anime-b', 'b-2', 2), () => staleB);

    detailB.resolve({
      id: 'anime-b',
      title: 'Anime B',
      image: 'https://img.example/b.jpg',
      malId: 222,
      episodes: [
        { id: 'b-1', number: 1, servers: [] },
        { id: 'b-2', number: 2, servers: [] },
        { id: 'b-3', number: 3, servers: [] },
      ],
    });
    skipsEp2.resolve([{ skipId: 'skip-b2', skipType: 'op', interval: { startTime: 10, endTime: 90 } }]);
    await loadB;

    // Now stale Anime A arrives late
    detailA.resolve({
      id: 'anime-a',
      title: 'Anime A',
      image: 'https://img.example/a.jpg',
      malId: 111,
      episodes: [
        { id: 'a-1', number: 1, servers: [] },
        { id: 'a-2', number: 2, servers: [] },
      ],
    });
    await loadA;

    assert.strictEqual(latestDetail?.id, 'anime-b');
    assert.strictEqual(refs.thumbnailRef.current, 'https://img.example/b.jpg');
    assert.strictEqual(refs.nextEpisodeRef.current?.id, 'b-3');
    assert.strictEqual(refs.loadedAnimeIdRef.current, 'anime-b');
    assert.strictEqual(latestSkips[0]?.skipId, 'skip-b2');

    // Also verify stale getSkipTimes cannot overwrite newer skip results
    refs.aniSkipResultsRef.current = [];
    let staleSkip1 = false;
    const s1 = executePlayerMetadataAndAniSkipLoad(makeParams('anime-b', 'b-1', 1), () => staleSkip1);
    staleSkip1 = true;
    const s2 = executePlayerMetadataAndAniSkipLoad(makeParams('anime-b', 'b-2', 2), () => false);
    skipsEp1.resolve([{ skipId: 'stale-ep1', skipType: 'op', interval: { startTime: 0, endTime: 60 } }]);
    await s1;
    await s2;
    assert.strictEqual(refs.aniSkipResultsRef.current[0]?.skipId, 'skip-b2');
  } finally {
    AnimeWorldScraper.getAnimeDetail = origGetAnimeDetail;
    AniSkipService.getSkipTimes = origGetSkipTimes;
  }
});

// -----------------------------------------------------------------------------
// NEW-5: Android /anime/ intent filter & honest networkSecurityConfig
// -----------------------------------------------------------------------------
await test('NEW-5: app.json, AndroidManifest.xml, plugin, and network_security_config.xml are valid and honest', () => {
  const appJson = JSON.parse(fs.readFileSync(path.join(rootDir, 'app.json'), 'utf-8'));
  const awFilter = appJson.expo.android.intentFilters.find(
    (f: any) => Array.isArray(f.data) && f.data.some((d: any) => d.host === 'www.animeworld.ac')
  );
  assert(awFilter.data.some((d: any) => d.pathPrefix === '/play/'), 'app.json must keep /play/');
  assert(awFilter.data.some((d: any) => d.pathPrefix === '/anime/'), 'app.json must add /anime/');
  assert(
    appJson.expo.plugins.includes('./plugins/withNetworkSecurityConfig.js'),
    'app.json must register ./plugins/withNetworkSecurityConfig.js'
  );

  const manifest = fs.readFileSync(path.join(rootDir, 'android/app/src/main/AndroidManifest.xml'), 'utf-8');
  assert(manifest.includes('<data android:pathPrefix="/anime/"/>'), 'AndroidManifest.xml must include /anime/');
  assert(
    manifest.includes('android:networkSecurityConfig="@xml/network_security_config"'),
    'AndroidManifest.xml must reference @xml/network_security_config'
  );

  const releaseXml = fs.readFileSync(
    path.join(rootDir, 'android/app/src/main/res/xml/network_security_config.xml'),
    'utf-8'
  );
  assert(releaseXml.includes('<base-config cleartextTrafficPermitted="false">'));
  assert(releaseXml.includes('<domain includeSubdomains="true">localhost</domain>'));
  assert(releaseXml.includes('<domain includeSubdomains="false">127.0.0.1</domain>'));
  assert(releaseXml.includes('<domain includeSubdomains="false">10.0.2.2</domain>'));
  assert(releaseXml.includes('<domain includeSubdomains="true">local</domain>'));
  assert(!/\/(?:8|12|16|24|32)\b/.test(releaseXml.replace(/<!--[\s\S]*?-->/g, '')), 'XML elements must not use CIDR ranges');
  assert(!releaseXml.includes('192.168.0.0/16') || releaseXml.indexOf('<!--') < releaseXml.indexOf('192.168.0.0/16'));

  // Debug overlays exist so Metro over LAN keeps working
  for (const variant of ['debug', 'debugOptimized']) {
    const dbgXml = fs.readFileSync(
      path.join(rootDir, `android/app/src/${variant}/res/xml/network_security_config.xml`),
      'utf-8'
    );
    assert(dbgXml.includes('<base-config cleartextTrafficPermitted="true">'));
  }

  // Plugin helper idempotency
  const fakeManifest: any = { manifest: { application: [{ $: {} }] } };
  networkSecurityPlugin.ensureNetworkSecurityConfig(fakeManifest);
  networkSecurityPlugin.ensureNetworkSecurityConfig(fakeManifest);
  assert.strictEqual(
    fakeManifest.manifest.application[0].$['android:networkSecurityConfig'],
    '@xml/network_security_config'
  );
});

// -----------------------------------------------------------------------------
// Static verification of UI lifecycle & guard wiring (F11, F31, F13, F25, F26, F30, NEW-9, NEW-17, source.tsx)
// -----------------------------------------------------------------------------
await test('Fase 5 UI lifecycle & guard checks across root, player, home, settings', () => {
  const rootLayout = fs.readFileSync(path.join(rootDir, 'app/_layout.tsx'), 'utf-8');
  const navBarEffectIdx = rootLayout.indexOf('applyNavBarVisibility(navBarMode)');
  const stopPeriodicIdx = rootLayout.indexOf('SyncManager.stopPeriodicSync();', navBarEffectIdx);
  const appStateIdx = rootLayout.indexOf("AppState.addEventListener('change'");
  assert(navBarEffectIdx > 0 && appStateIdx > navBarEffectIdx && stopPeriodicIdx > appStateIdx, 'F11: navBarMode effect must be separated from AppState/stopPeriodicSync');
  assert(rootLayout.includes('initialRouteTimer') && rootLayout.includes('clearTimeout(initialRouteTimer)'), 'F31: initialRouteTimer must be cleared on cleanup');

  const playerSrc = fs.readFileSync(path.join(rootDir, 'app/player/[id].tsx'), 'utf-8');
  assert(playerSrc.includes('loadRequestIdRef.current += 1;'), 'F13: unmount must bump loadRequestIdRef');
  assert(playerSrc.includes('clearTimeout(skipTimeoutRef.current)'), 'F13: unmount must clear skipTimeoutRef');
  assert(playerSrc.includes('clearTimeout(hudTimeoutRef.current)'), 'F13: unmount must clear hudTimeoutRef');
  assert(playerSrc.includes('pipResumeTimersRef.current'), 'F13: PiP resume timers must be tracked and cleared');
  assert(
    playerSrc.includes('pendingEpisodeSwitchRef.current') &&
      playerSrc.includes('prevEpisodeKeyRef.current !== currentEpisodeKey') &&
      playerSrc.includes('lastSavedTimeRef.current = 0;'),
    'F13: episode switch must pause and gate stale events while keeping VideoView mounted'
  );
  assert(
    (playerSrc.match(/setVideoUrl\(null\);/g) || []).length >= 4,
    'F13: terminal error exits (no URL, load catch, replaceAsync catch, statusChange error) must clear videoUrl'
  );

  const homeSrc = fs.readFileSync(path.join(rootDir, 'app/(tabs)/index.tsx'), 'utf-8');
  assert(homeSrc.includes('heroPlayInFlightRef.current'), 'F25: handlePlayHero must guard with heroPlayInFlightRef');
  assert(homeSrc.includes('if (!isMountedRef.current) return;'), 'F25: handlePlayHero must guard post-await work with isMountedRef');

  const devicesSrc = fs.readFileSync(path.join(rootDir, 'src/components/settings/SyncDevicesCard.tsx'), 'utf-8');
  assert(devicesSrc.includes('isMountedRef.current') && devicesSrc.includes('loadRequestIdRef.current'), 'F26: loadDevices must guard with isMounted and requestId');

  const timelineSrc = fs.readFileSync(path.join(rootDir, 'src/components/player/PlayerTimeline.tsx'), 'utf-8');
  assert(timelineSrc.includes('videoGenerationRef.current') && timelineSrc.includes('activeVideoUrlRef.current'), 'F30: generateThumbnailsAsync must guard videoUrl & mount');

  const carouselSrc = fs.readFileSync(path.join(rootDir, 'src/components/player/PlayerEpisodesCarouselSheet.tsx'), 'utf-8');
  assert(/card:\s*\{[^}]*borderWidth:\s*2/.test(carouselSrc) && !carouselSrc.includes('cardActive'), 'NEW-9: carousel card must keep fixed borderWidth: 2');

  const pickerSrc = fs.readFileSync(path.join(rootDir, 'src/components/settings/ColorPickerPanel.tsx'), 'utf-8');
  assert(pickerSrc.includes('copiedTimerRef.current') && pickerSrc.includes('clearTimeout(copiedTimerRef.current)'), 'NEW-17: ColorPickerPanel must clear copied timer on unmount');

  const sourceSrc = fs.readFileSync(path.join(rootDir, 'app/settings/source.tsx'), 'utf-8');
  assert(sourceSrc.includes("tld.trim().replace(/^\\.+/, '').toLowerCase()"), 'source.tsx must trim before stripping leading dots');
  assert(sourceSrc.includes("const withoutLeadingDots = trimmed.replace(/^\\.+/, '');"), 'source.tsx must strip leading dots before checking single-token TLD');
  assert(sourceSrc.includes('/^https?:\\/\\//i.test('), 'source.tsx must check http(s) scheme case-insensitively');
  assert(sourceSrc.includes('AppStorage.saveSettings({ tld: clean })'), 'source.tsx must persist quick domain TLD via saveSettings');
  assert(!sourceSrc.includes('AppStorage.setTld('), 'source.tsx must not bypass saveSettings/sync with raw setTld');
});

console.log(`\nFase 5 resilience verification complete: ${passed} checks passed.`);
