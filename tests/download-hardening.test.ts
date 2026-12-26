import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const expoMock = (await import('expo')) as any;
const { DownloadService } = await import('../src/services/downloads/download-service');
const { AnimeWorldScraper, ProviderRegistry } = await import('../src/services/scraper');

let passed = 0;

async function test(name: string, fn: () => void | Promise<void>) {
  await cleanup();
  await fn();
  passed += 1;
  console.log(`✓ ${name}`);
}

const origGetAnimeDetail = AnimeWorldScraper.getAnimeDetail.bind(AnimeWorldScraper);
const origResolveEpisodeVideo = AnimeWorldScraper.resolveEpisodeVideo.bind(AnimeWorldScraper);
const origResolveWithFallback = ProviderRegistry.resolveVideoWithFallback.bind(ProviderRegistry);
const origDateNow = Date.now;

function deferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: any) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function waitForCondition(
  predicate: () => boolean,
  timeoutMs = 1500,
  label = 'condition'
): Promise<void> {
  const start = origDateNow();
  while (!predicate()) {
    if (origDateNow() - start > timeoutMs) {
      throw new Error(`Timed out waiting for ${label} after ${timeoutMs}ms`);
    }
    await new Promise((r) => setTimeout(r, 15));
  }
}

async function cleanup() {
  Date.now = origDateNow;
  AnimeWorldScraper.getAnimeDetail = origGetAnimeDetail;
  AnimeWorldScraper.resolveEpisodeVideo = origResolveEpisodeVideo;
  ProviderRegistry.resolveVideoWithFallback = origResolveWithFallback;
  expoMock.setMockGetInfoAsyncHandler(null);
  expoMock.setMockDeleteAsyncHandler(null);
  expoMock.setMockDownloadHandler(null);
  expoMock.setMockNetworkStateHandler(null);
  expoMock.setMockMakeDirectoryAsyncHandler(null);
  DownloadService.setWifiOnly(true);
  await DownloadService.clearAllDownloads();
}

function makeAnime(id: string) {
  return { id, title: `Anime ${id}`, thumbnail: `https://example.com/${id}.jpg` };
}

function makeEp(number: number, remoteUrl?: string) {
  return {
    id: `ep-${number}`,
    number,
    title: `Episodio ${number}`,
    dataId: `data-${number}`,
    servers: [
      { id: '9', name: 'Server 9', dataId: `s9-${number}` },
      { id: '4', name: 'Server 4', dataId: `s4-${number}` },
    ],
    ...(remoteUrl !== undefined ? { remoteUrl } : {}),
  } as any;
}

async function runTests() {
  console.log('=== KuroTV DownloadService & expo-video Hardening Tests (Fase 4) ===\n');

  await test('pauseDownload during URL resolution advances queue to next queued item without stalling', async () => {
    const firstResolveGate = deferred<any>();
    const startedUrls: string[] = [];

    AnimeWorldScraper.getAnimeDetail = async (id: string) => {
      if (id === 'pause-res-1') {
        return firstResolveGate.promise;
      }
      return { id, title: id, episodes: [makeEp(1)] } as any;
    };
    AnimeWorldScraper.resolveEpisodeVideo = async () => ({
      url: 'https://cdn.example/second.mp4',
      format: 'mp4',
      headers: {},
      serverId: '9',
      serverName: 'Server 9',
    });
    expoMock.setMockDownloadHandler((uri: string, fileUri: string) => {
      startedUrls.push(uri);
      return {
        downloadAsync: async () => ({ uri: fileUri, status: 200 }),
        pauseAsync: async () => ({ url: uri, fileUri, options: {} }),
      };
    });

    await DownloadService.startDownload(makeAnime('pause-res-1'), makeEp(1));
    await DownloadService.startDownload(makeAnime('pause-res-2'), makeEp(1));

    await waitForCondition(
      () => DownloadService.getDownloadItem('pause-res-1-ep-1')?.status === 'downloading',
      500,
      'item 1 downloading'
    );

    await DownloadService.pauseDownload('pause-res-1-ep-1');
    firstResolveGate.resolve({ id: 'pause-res-1', title: '1', episodes: [makeEp(1)] });

    await waitForCondition(
      () => DownloadService.getDownloadItem('pause-res-2-ep-1')?.status === 'completed',
      1500,
      'item 2 completed after pausing item 1 during URL resolution'
    );

    assert.equal(DownloadService.getDownloadItem('pause-res-1-ep-1')?.status, 'paused');
    assert.deepEqual(startedUrls, ['https://cdn.example/second.mp4']);
  });

  await test('cancelDownload during makeDirectoryAsync advances queue without stalling', async () => {
    const mkdirGate = deferred<void>();
    const completedFiles: string[] = [];
    let callIdx = 0;

    expoMock.setMockMakeDirectoryAsyncHandler(async () => {
      callIdx += 1;
      if (callIdx === 1) {
        await mkdirGate.promise;
      }
    });
    expoMock.setMockDownloadHandler((uri: string, fileUri: string) => ({
      downloadAsync: async () => {
        completedFiles.push(uri);
        return { uri: fileUri, status: 200 };
      },
      pauseAsync: async () => ({ url: uri, fileUri, options: {} }),
    }));

    await DownloadService.startDownload(
      makeAnime('cancel-mkdir-1'),
      makeEp(1, 'https://cdn.example/1.mp4')
    );
    await DownloadService.startDownload(
      makeAnime('cancel-mkdir-2'),
      makeEp(1, 'https://cdn.example/2.mp4')
    );

    await waitForCondition(() => callIdx === 1, 500, 'first makeDirectoryAsync entered');
    await DownloadService.cancelDownload('cancel-mkdir-1-ep-1');
    mkdirGate.resolve();

    await waitForCondition(
      () => DownloadService.getDownloadItem('cancel-mkdir-2-ep-1')?.status === 'completed',
      1500,
      'item 2 completed after cancelling item 1 during mkdir'
    );

    assert.equal(DownloadService.getDownloadItem('cancel-mkdir-1-ep-1'), undefined);
    assert.deepEqual(completedFiles, ['https://cdn.example/2.mp4']);
  });

  await test('deleteDownload and deleteAnimeDownloads deleting active item advance queue to next queued item', async () => {
    // Sub-case A: deleteDownload
    const activeGateA = deferred<any>();
    expoMock.setMockDownloadHandler((uri: string, fileUri: string) => ({
      downloadAsync: async () => {
        if (uri.includes('del-a1')) {
          return activeGateA.promise;
        }
        return { uri: fileUri, status: 200 };
      },
      pauseAsync: async () => {
        activeGateA.resolve({ uri: fileUri, status: 200 });
        return { url: uri, fileUri, options: {} };
      },
    }));

    await DownloadService.startDownload(
      makeAnime('del-a1'),
      makeEp(1, 'https://cdn.example/del-a1.mp4')
    );
    await DownloadService.startDownload(
      makeAnime('del-a2'),
      makeEp(1, 'https://cdn.example/del-a2.mp4')
    );

    await waitForCondition(
      () => DownloadService.getDownloadItem('del-a1-ep-1')?.status === 'downloading',
      500,
      'del-a1 downloading'
    );

    await DownloadService.deleteDownload('del-a1-ep-1');

    await waitForCondition(
      () => DownloadService.getDownloadItem('del-a2-ep-1')?.status === 'completed',
      1500,
      'del-a2 completed after deleteDownload on active item'
    );

    // Sub-case B: deleteAnimeDownloads
    const activeGateB = deferred<any>();
    expoMock.setMockDownloadHandler((uri: string, fileUri: string) => ({
      downloadAsync: async () => {
        if (uri.includes('del-b1')) {
          return activeGateB.promise;
        }
        return { uri: fileUri, status: 200 };
      },
      pauseAsync: async () => {
        activeGateB.resolve({ uri: fileUri, status: 200 });
        return { url: uri, fileUri, options: {} };
      },
    }));

    await DownloadService.startDownload(
      makeAnime('del-b1'),
      makeEp(1, 'https://cdn.example/del-b1.mp4')
    );
    await DownloadService.startDownload(
      makeAnime('del-b2'),
      makeEp(1, 'https://cdn.example/del-b2.mp4')
    );

    await waitForCondition(
      () => DownloadService.getDownloadItem('del-b1-ep-1')?.status === 'downloading',
      500,
      'del-b1 downloading'
    );

    await DownloadService.deleteAnimeDownloads('del-b1');

    await waitForCondition(
      () => DownloadService.getDownloadItem('del-b2-ep-1')?.status === 'completed',
      1500,
      'del-b2 completed after deleteAnimeDownloads on active item'
    );
  });

  await test('resume passes saved resumableState (resumeData + headers) and clears it on fresh start and completion', async () => {
    const calls: { url: string; headers: any; resumeData: any }[] = [];
    const firstGate = deferred<any>();
    let attempt = 0;

    expoMock.setMockDownloadHandler((uri: string, fileUri: string, options: any, _cb: any, resumeData: any) => {
      attempt += 1;
      calls.push({ url: uri, headers: options?.headers, resumeData });
      const currentAttempt = attempt;
      return {
        downloadAsync: async () => {
          if (currentAttempt === 1) {
            return firstGate.promise;
          }
          return { uri: fileUri, status: 206 };
        },
        pauseAsync: async () => {
          firstGate.resolve(undefined);
          return {
            url: uri,
            fileUri,
            options: { headers: { Referer: 'https://animeworld.example/' } },
            resumeData: 'saved-resume-token-123',
          };
        },
      };
    });

    await DownloadService.startDownload(
      makeAnime('resume-1'),
      makeEp(1, 'https://cdn.example/resume-1.mp4')
    );

    await waitForCondition(() => calls.length === 1, 500, 'first download started');
    assert.equal(calls[0].resumeData, undefined);

    await DownloadService.pauseDownload('resume-1-ep-1');
    const pausedItem = DownloadService.getDownloadItem('resume-1-ep-1');
    assert.ok(pausedItem?.resumableState?.includes('saved-resume-token-123'));

    // Resume must forward saved resumeData & restored headers
    await DownloadService.resumeDownload('resume-1-ep-1');
    await waitForCondition(
      () => DownloadService.getDownloadItem('resume-1-ep-1')?.status === 'completed',
      1500,
      'resumed download completed'
    );

    assert.equal(calls.length, 2);
    assert.equal(calls[1].resumeData, 'saved-resume-token-123');
    assert.deepEqual(calls[1].headers, { Referer: 'https://animeworld.example/' });
    assert.equal(DownloadService.getDownloadItem('resume-1-ep-1')?.resumableState, undefined);

    // Fresh startDownload over a paused item clears resumableState and sends undefined resumeData
    const secondGate = deferred<any>();
    attempt = 0;
    calls.length = 0;
    expoMock.setMockDownloadHandler((uri: string, fileUri: string, options: any, _cb: any, resumeData: any) => {
      attempt += 1;
      calls.push({ url: uri, headers: options?.headers, resumeData });
      const currentAttempt = attempt;
      return {
        downloadAsync: async () => {
          if (currentAttempt === 1) return secondGate.promise;
          return { uri: fileUri, status: 200 };
        },
        pauseAsync: async () => {
          secondGate.resolve(undefined);
          return { url: uri, fileUri, options: {}, resumeData: 'stale-token' };
        },
      };
    });

    await DownloadService.startDownload(
      makeAnime('resume-fresh'),
      makeEp(1, 'https://cdn.example/resume-fresh.mp4')
    );
    await waitForCondition(() => calls.length === 1, 500, 'resume-fresh started');
    await DownloadService.pauseDownload('resume-fresh-ep-1');
    assert.ok(DownloadService.getDownloadItem('resume-fresh-ep-1')?.resumableState?.includes('stale-token'));

    const freshItem = await DownloadService.startDownload(
      makeAnime('resume-fresh'),
      makeEp(1, 'https://cdn.example/resume-fresh.mp4')
    );
    assert.equal(freshItem.resumableState, undefined);
    await waitForCondition(
      () => DownloadService.getDownloadItem('resume-fresh-ep-1')?.status === 'completed',
      1500,
      'fresh restart completed'
    );
    assert.equal(calls[1].resumeData, undefined);
  });

  await test('expired cached remoteUrl returning 403/404/410/416 re-resolves once and clears remoteUrl + resumableState', async () => {
    for (const statusCode of [403, 404, 410, 416]) {
      await cleanup();
      const deletedUris: string[] = [];
      const seenAttempts: { url: string; resumeData: any }[] = [];
      let resolveCalls = 0;

      expoMock.setMockDeleteAsyncHandler(async (uri: string) => {
        deletedUris.push(uri);
      });
      AnimeWorldScraper.getAnimeDetail = async (id: string) =>
        ({ id, title: id, episodes: [makeEp(1)] }) as any;
      AnimeWorldScraper.resolveEpisodeVideo = async () => {
        resolveCalls += 1;
        return {
          url: `https://cdn.example/fresh-${statusCode}.mp4`,
          format: 'mp4',
          headers: {},
          serverId: '9',
          serverName: 'Server 9',
        };
      };

      let callNum = 0;
      expoMock.setMockDownloadHandler((uri: string, fileUri: string, _opts: any, _cb: any, resumeData: any) => {
        callNum += 1;
        seenAttempts.push({ url: uri, resumeData });
        const n = callNum;
        return {
          downloadAsync: async () => {
            if (n === 1) {
              return { uri: fileUri, status: statusCode };
            }
            return { uri: fileUri, status: 200 };
          },
          pauseAsync: async () => ({ url: uri, fileUri, options: {}, resumeData: 'old-resume' }),
        };
      });

      const ep = makeEp(1, `https://cdn.example/expired-${statusCode}.mp4`);
      const item = await DownloadService.startDownload(makeAnime(`exp-${statusCode}`), ep);
      item.resumableState = JSON.stringify({
        url: ep.remoteUrl,
        fileUri: item.fileUri,
        resumeData: 'old-resume',
      });

      await waitForCondition(
        () => DownloadService.getDownloadItem(item.id)?.status === 'completed',
        1500,
        `expired status ${statusCode} retry completed`
      );

      assert.equal(resolveCalls, 1, `status ${statusCode} should re-resolve once`);
      assert.equal(seenAttempts.length, 2);
      assert.equal(seenAttempts[0].url, `https://cdn.example/expired-${statusCode}.mp4`);
      assert.equal(seenAttempts[0].resumeData, 'old-resume');
      assert.equal(seenAttempts[1].url, `https://cdn.example/fresh-${statusCode}.mp4`);
      assert.equal(seenAttempts[1].resumeData, undefined);
      assert.equal(DownloadService.getDownloadItem(item.id)?.remoteUrl, `https://cdn.example/fresh-${statusCode}.mp4`);
      assert.equal(DownloadService.getDownloadItem(item.id)?.resumableState, undefined);
      assert.ok(deletedUris.length >= 1, `status ${statusCode} should delete partial file before retry`);
    }

    // Verify no infinite loop when retry also fails with 403/416
    await cleanup();
    let loopResolveCalls = 0;
    let loopDownloadCalls = 0;
    AnimeWorldScraper.getAnimeDetail = async (id: string) =>
      ({ id, title: id, episodes: [makeEp(1)] }) as any;
    AnimeWorldScraper.resolveEpisodeVideo = async () => {
      loopResolveCalls += 1;
      return {
        url: 'https://cdn.example/still-403.mp4',
        format: 'mp4',
        headers: {},
        serverId: '9',
        serverName: 'Server 9',
      };
    };
    expoMock.setMockDownloadHandler((uri: string, fileUri: string) => ({
      downloadAsync: async () => {
        loopDownloadCalls += 1;
        return { uri: fileUri, status: 403 };
      },
      pauseAsync: async () => ({ url: uri, fileUri, options: {} }),
    }));

    const origWarn = console.warn;
    console.warn = () => {};
    try {
      await DownloadService.startDownload(
        makeAnime('exp-loop'),
        makeEp(1, 'https://cdn.example/old-403.mp4')
      );
      await waitForCondition(
        () => DownloadService.getDownloadItem('exp-loop-ep-1')?.status === 'error',
        1500,
        'repeated 403 stops in error'
      );
    } finally {
      console.warn = origWarn;
    }

    assert.equal(loopResolveCalls, 1);
    assert.equal(loopDownloadCalls, 2);
    assert.equal(DownloadService.getDownloadItem('exp-loop-ep-1')?.resumableState, undefined);
  });

  await test('HTTP status outside 200..299 (302, 404, 500, NaN, Infinity) and thrown/undefined downloadAsync fail and delete partial file', async () => {
    const cases: { label: string; run: (fileUri: string) => Promise<any>; cached?: boolean }[] = [
      { label: 'status 199', run: async (u) => ({ uri: u, status: 199 }) },
      { label: 'status 302', run: async (u) => ({ uri: u, status: 302 }) },
      { label: 'status 404 (fresh)', run: async (u) => ({ uri: u, status: 404 }), cached: false },
      { label: 'status 500', run: async (u) => ({ uri: u, status: 500 }) },
      { label: 'status NaN', run: async (u) => ({ uri: u, status: Number.NaN }) },
      { label: 'status Infinity', run: async (u) => ({ uri: u, status: Number.POSITIVE_INFINITY }) },
      { label: 'undefined result', run: async () => undefined },
      {
        label: 'thrown error',
        run: async () => {
          throw new Error('socket reset');
        },
      },
    ];

    const origWarn = console.warn;
    console.warn = () => {};
    try {
      for (let i = 0; i < cases.length; i += 1) {
        const tc = cases[i];
        await cleanup();
        const deletedUris: string[] = [];
        expoMock.setMockDeleteAsyncHandler(async (uri: string) => {
          deletedUris.push(uri);
        });
        AnimeWorldScraper.getAnimeDetail = async (id: string) =>
          ({ id, title: id, episodes: [makeEp(1)] }) as any;
        AnimeWorldScraper.resolveEpisodeVideo = async () => ({
          url: `https://cdn.example/bad-${i}.mp4`,
          format: 'mp4',
          headers: {},
          serverId: '9',
          serverName: 'Server 9',
        });
        expoMock.setMockDownloadHandler((uri: string, fileUri: string) => ({
          downloadAsync: () => tc.run(fileUri),
          pauseAsync: async () => ({ url: uri, fileUri, options: {} }),
        }));

        const ep = makeEp(1, tc.cached === false ? undefined : `https://cdn.example/bad-${i}.mp4`);
        const item = await DownloadService.startDownload(makeAnime(`bad-${i}`), ep);

        await waitForCondition(
          () => DownloadService.getDownloadItem(item.id)?.status === 'error',
          1500,
          `${tc.label} enters error`
        );
        assert.ok(
          deletedUris.includes(item.fileUri),
          `${tc.label} must delete partial file ${item.fileUri}`
        );
        assert.equal(DownloadService.getDownloadItem(item.id)?.resumableState, undefined);
      }
    } finally {
      console.warn = origWarn;
    }

    // Intentional pause must NOT delete partial file
    await cleanup();
    const deletedOnPause: string[] = [];
    const pauseGate = deferred<any>();
    expoMock.setMockDeleteAsyncHandler(async (uri: string) => {
      deletedOnPause.push(uri);
    });
    expoMock.setMockDownloadHandler((uri: string, fileUri: string) => ({
      downloadAsync: () => pauseGate.promise,
      pauseAsync: async () => {
        pauseGate.reject(new Error('aborted by pause'));
        return { url: uri, fileUri, options: {}, resumeData: 'keep-me' };
      },
    }));

    const item = await DownloadService.startDownload(
      makeAnime('pause-keep'),
      makeEp(1, 'https://cdn.example/pause-keep.mp4')
    );
    await waitForCondition(
      () => DownloadService.getDownloadItem(item.id)?.status === 'downloading',
      500,
      'pause-keep downloading'
    );
    await DownloadService.pauseDownload(item.id);
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(DownloadService.getDownloadItem(item.id)?.status, 'paused');
    assert.deepEqual(deletedOnPause, []);
  });

  await test('canDownloadOnCurrentNetwork fails closed when wifiOnly is true and network check throws', async () => {
    let downloadStarted = false;
    expoMock.setMockDownloadHandler((uri: string, fileUri: string) => {
      downloadStarted = true;
      return {
        downloadAsync: async () => ({ uri: fileUri, status: 200 }),
        pauseAsync: async () => ({ url: uri, fileUri, options: {} }),
      };
    });
    expoMock.setMockNetworkStateHandler(async () => {
      throw new Error('network module failure');
    });

    const origWarn = console.warn;
    console.warn = () => {};
    try {
      DownloadService.setWifiOnly(true);
      await DownloadService.startDownload(
        makeAnime('net-fail'),
        makeEp(1, 'https://cdn.example/net-fail.mp4')
      );
      await waitForCondition(
        () => DownloadService.getDownloadItem('net-fail-ep-1')?.error === 'IN ATTESA DI RETE WI-FI',
        500,
        'waiting for wifi error'
      );
    } finally {
      console.warn = origWarn;
    }

    assert.equal(downloadStarted, false);
    assert.equal(DownloadService.getDownloadItem('net-fail-ep-1')?.status, 'queued');

    // Disabling wifiOnly allows draining immediately even when network lookup throws
    DownloadService.setWifiOnly(false);
    await waitForCondition(
      () => DownloadService.getDownloadItem('net-fail-ep-1')?.status === 'completed',
      1500,
      'completed when wifiOnly disabled'
    );
    assert.equal(downloadStarted, true);
  });

  await test('preferredServerId is persisted and forwarded to resolveEpisodeVideo and fallback instead of hardcoded 9', async () => {
    const requestedServerIds: string[] = [];
    const fallbackServerIds: string[] = [];

    AnimeWorldScraper.getAnimeDetail = async (id: string) =>
      ({ id, title: id, episodes: [makeEp(1)] }) as any;
    AnimeWorldScraper.resolveEpisodeVideo = async (_ep: any, serverId?: string) => {
      requestedServerIds.push(String(serverId));
      if (serverId === '4') {
        return null; // trigger fallback check too
      }
      return {
        url: `https://cdn.example/s-${serverId}.mp4`,
        format: 'mp4',
        headers: {},
        serverId: serverId || '9',
        serverName: `Server ${serverId || '9'}`,
      };
    };
    ProviderRegistry.resolveVideoWithFallback = async (_ep: any, serverId?: string) => {
      fallbackServerIds.push(String(serverId));
      return { url: `https://cdn.example/fb-${serverId}.mp4`, format: 'mp4', headers: {} };
    };
    expoMock.setMockDownloadHandler((uri: string, fileUri: string) => ({
      downloadAsync: async () => ({ uri: fileUri, status: 200 }),
      pauseAsync: async () => ({ url: uri, fileUri, options: {} }),
    }));

    await DownloadService.startDownload(makeAnime('srv-custom'), makeEp(1), '4');
    await waitForCondition(
      () => DownloadService.getDownloadItem('srv-custom-ep-1')?.status === 'completed',
      1500,
      'custom server download completed'
    );
    assert.deepEqual(requestedServerIds, ['4']);
    assert.deepEqual(fallbackServerIds, ['4']);
    assert.equal(DownloadService.getDownloadItem('srv-custom-ep-1')?.preferredServerId, '4');

    // Batch download forwards preferredServerId
    requestedServerIds.length = 0;
    await DownloadService.startBatchDownload(makeAnime('srv-batch'), [makeEp(1)], '7');
    await waitForCondition(
      () => DownloadService.getDownloadItem('srv-batch-ep-1')?.status === 'completed',
      1500,
      'batch custom server completed'
    );
    assert.deepEqual(requestedServerIds, ['7']);

    // Default remains '9' when omitted
    requestedServerIds.length = 0;
    await DownloadService.startDownload(makeAnime('srv-default'), makeEp(1));
    await waitForCondition(
      () => DownloadService.getDownloadItem('srv-default-ep-1')?.status === 'completed',
      1500,
      'default server completed'
    );
    assert.deepEqual(requestedServerIds, ['9']);
  });

  await test('startDownload over an active downloading item aborts prior run cleanly without overlapping transfers', async () => {
    let activeTransfers = 0;
    let maxConcurrentTransfers = 0;
    let firstPaused = false;
    const firstGate = deferred<any>();
    const transferOrder: string[] = [];

    expoMock.setMockDownloadHandler((uri: string, fileUri: string) => {
      activeTransfers += 1;
      maxConcurrentTransfers = Math.max(maxConcurrentTransfers, activeTransfers);
      transferOrder.push(uri);
      const isFirst = uri.includes('first.mp4');
      return {
        downloadAsync: async () => {
          try {
            if (isFirst) {
              return await firstGate.promise;
            }
            return { uri: fileUri, status: 200 };
          } finally {
            activeTransfers -= 1;
          }
        },
        pauseAsync: async () => {
          if (isFirst) {
            firstPaused = true;
            firstGate.resolve({ uri: fileUri, status: 200 });
          }
          return { url: uri, fileUri, options: {} };
        },
      };
    });

    await DownloadService.startDownload(
      makeAnime('replace-1'),
      makeEp(1, 'https://cdn.example/first.mp4')
    );
    await waitForCondition(() => transferOrder.length === 1, 500, 'first transfer started');

    await DownloadService.startDownload(
      makeAnime('replace-1'),
      makeEp(1, 'https://cdn.example/second.mp4')
    );

    await waitForCondition(
      () =>
        DownloadService.getDownloadItem('replace-1-ep-1')?.remoteUrl === 'https://cdn.example/second.mp4' &&
        DownloadService.getDownloadItem('replace-1-ep-1')?.status === 'completed',
      1500,
      'replacement transfer completed'
    );

    assert.equal(firstPaused, true, 'prior activeResumable must be paused');
    assert.equal(maxConcurrentTransfers, 1, 'two transfers must never overlap on the same fileUri');
    assert.deepEqual(transferOrder, [
      'https://cdn.example/first.mp4',
      'https://cdn.example/second.mp4',
    ]);
  });

  await test('pauseDownload followed immediately by resumeDownload waits for pauseAsync, preserves resumeData, and never overlaps', async () => {
    const pauseGate = deferred<void>();
    const dl1Gate = deferred<any>();
    const events: string[] = [];
    const calls: { uri: string; resumeData: any }[] = [];
    let activeTransfers = 0;
    let maxConcurrent = 0;
    let pauseCompleted = false;

    expoMock.setMockDownloadHandler((uri: string, fileUri: string, opts: any, _cb: any, resumeData: any) => {
      const idx = calls.length + 1;
      calls.push({ uri, resumeData });
      return {
        downloadAsync: async () => {
          events.push(`dl-start-${idx}:${pauseCompleted ? 'after-pause' : 'during-pause'}`);
          activeTransfers += 1;
          maxConcurrent = Math.max(maxConcurrent, activeTransfers);
          try {
            if (idx === 1) return await dl1Gate.promise;
            return { uri: fileUri, status: 206 };
          } finally {
            activeTransfers -= 1;
          }
        },
        pauseAsync: async () => {
          events.push('pause-begin');
          dl1Gate.resolve(undefined);
          await pauseGate.promise;
          pauseCompleted = true;
          events.push('pause-end');
          return {
            url: uri,
            fileUri,
            options: opts,
            resumeData: '4096',
          };
        },
      };
    });

    await DownloadService.startDownload(
      makeAnime('pause-resume-race'),
      makeEp(1, 'https://cdn.example/pr.mp4')
    );
    await waitForCondition(() => calls.length === 1, 500, 'first transfer started');

    const pausePromise = DownloadService.pauseDownload('pause-resume-race-ep-1');
    await DownloadService.resumeDownload('pause-resume-race-ep-1');
    await new Promise((r) => setTimeout(r, 300));

    assert.equal(calls.length, 1, 'resume must wait until in-flight pauseAsync finishes');
    pauseGate.resolve();
    await pausePromise;

    await waitForCondition(
      () => DownloadService.getDownloadItem('pause-resume-race-ep-1')?.status === 'completed',
      1500,
      'resumed transfer completed after pause settled'
    );

    assert.equal(calls.length, 2);
    assert.equal(calls[1].resumeData, '4096', 'resumeData saved by pauseAsync must be forwarded');
    assert.equal(maxConcurrent, 1);
    assert.equal(events[events.indexOf('dl-start-2:after-pause')], 'dl-start-2:after-pause');
  });

  await test('startDownload replacing active item waits for old pauseAsync and clears partial file before starting replacement', async () => {
    const pauseGate = deferred<void>();
    const dl1Gate = deferred<any>();
    const events: string[] = [];
    let pauseDone = false;

    expoMock.setMockDeleteAsyncHandler(async (uri: string) => {
      events.push(`delete:${uri}:${pauseDone ? 'after-pause' : 'before-pause'}`);
    });
    expoMock.setMockDownloadHandler((uri: string, fileUri: string) => ({
      downloadAsync: async () => {
        events.push(`dl-start:${uri}:${pauseDone ? 'after-pause' : 'before-pause'}`);
        if (uri.includes('old.mp4')) return await dl1Gate.promise;
        return { uri: fileUri, status: 200 };
      },
      pauseAsync: async () => {
        events.push('pause-begin');
        dl1Gate.resolve(undefined);
        await pauseGate.promise;
        pauseDone = true;
        events.push('pause-end');
        return { url: uri, fileUri, options: {} };
      },
    }));

    await DownloadService.startDownload(
      makeAnime('replace-race'),
      makeEp(1, 'https://cdn.example/old.mp4')
    );
    await waitForCondition(
      () => events.includes('dl-start:https://cdn.example/old.mp4:before-pause'),
      500,
      'old transfer started'
    );

    const replacePromise = DownloadService.startDownload(
      makeAnime('replace-race'),
      makeEp(1, 'https://cdn.example/new.mp4')
    );
    await new Promise((r) => setTimeout(r, 300));

    assert.ok(
      !events.some((e) => e.includes('new.mp4')),
      'replacement transfer must NOT start while old pauseAsync is still pending'
    );

    pauseGate.resolve();
    await replacePromise;

    await waitForCondition(
      () => DownloadService.getDownloadItem('replace-race-ep-1')?.status === 'completed',
      1500,
      'replacement transfer completed'
    );

    const pauseEndIdx = events.indexOf('pause-end');
    const deleteIdx = events.findIndex((e) => e.startsWith('delete:') && e.endsWith(':after-pause'));
    const newStartIdx = events.indexOf('dl-start:https://cdn.example/new.mp4:after-pause');
    assert.ok(pauseEndIdx >= 0 && deleteIdx > pauseEndIdx && newStartIdx > deleteIdx);
  });

  await test('cancelDownload followed immediately by startDownload does not delete replacement file', async () => {
    const pauseGate = deferred<void>();
    const dl1Gate = deferred<any>();
    const deletedUris: string[] = [];

    expoMock.setMockDeleteAsyncHandler(async (uri: string) => {
      deletedUris.push(uri);
    });
    expoMock.setMockDownloadHandler((uri: string, fileUri: string) => ({
      downloadAsync: async () => {
        if (uri.includes('first.mp4')) return await dl1Gate.promise;
        return { uri: fileUri, status: 200 };
      },
      pauseAsync: async () => {
        dl1Gate.resolve(undefined);
        await pauseGate.promise;
        return { url: uri, fileUri, options: {} };
      },
    }));

    await DownloadService.startDownload(
      makeAnime('cancel-recreate'),
      makeEp(1, 'https://cdn.example/first.mp4')
    );
    await waitForCondition(
      () => DownloadService.getDownloadItem('cancel-recreate-ep-1')?.status === 'downloading',
      500,
      'first transfer downloading'
    );

    const cancelPromise = DownloadService.cancelDownload('cancel-recreate-ep-1');
    await DownloadService.startDownload(
      makeAnime('cancel-recreate'),
      makeEp(1, 'https://cdn.example/second.mp4')
    );
    pauseGate.resolve();
    await cancelPromise;

    await waitForCondition(
      () => DownloadService.getDownloadItem('cancel-recreate-ep-1')?.status === 'completed',
      1500,
      'replacement download completed'
    );

    // Wait briefly to ensure no late delete runs after completion
    await new Promise((r) => setTimeout(r, 40));
    assert.deepEqual(deletedUris, [], 'cancelDownload must not delete a newly started replacement file');
  });

  await test('startDownload replacing an item during URL resolution cancels prior run cleanly without stalling', async () => {
    const firstResolveGate = deferred<any>();
    const startedUrls: string[] = [];
    let getDetailCalls = 0;

    AnimeWorldScraper.getAnimeDetail = async (id: string) => {
      getDetailCalls += 1;
      if (getDetailCalls === 1) {
        return firstResolveGate.promise;
      }
      return { id, title: id, episodes: [makeEp(1)] } as any;
    };
    AnimeWorldScraper.resolveEpisodeVideo = async () => ({
      url: 'https://cdn.example/replaced-after-resolve.mp4',
      format: 'mp4',
      headers: {},
      serverId: '4',
      serverName: 'Server 4',
    });
    expoMock.setMockDownloadHandler((uri: string, fileUri: string) => {
      startedUrls.push(uri);
      return {
        downloadAsync: async () => ({ uri: fileUri, status: 200 }),
        pauseAsync: async () => ({ url: uri, fileUri, options: {} }),
      };
    });

    await DownloadService.startDownload(makeAnime('replace-resolve'), makeEp(1), '9');
    await waitForCondition(() => getDetailCalls === 1, 500, 'first URL resolution started');

    await DownloadService.startDownload(makeAnime('replace-resolve'), makeEp(1), '4');
    firstResolveGate.resolve({ id: 'replace-resolve', title: 'old', episodes: [makeEp(1)] });

    await waitForCondition(
      () => DownloadService.getDownloadItem('replace-resolve-ep-1')?.status === 'completed',
      1500,
      'replacement after URL resolution completed'
    );

    assert.equal(DownloadService.getDownloadItem('replace-resolve-ep-1')?.preferredServerId, '4');
    assert.deepEqual(startedUrls, ['https://cdn.example/replaced-after-resolve.mp4']);
  });

  await test('resume handles HTTP 200 (ignored Range) by deleting partial file and retrying from byte 0, and ignores resumeData "0"', async () => {
    const deletedUris: string[] = [];
    const attempts: { url: string; resumeData: any }[] = [];

    expoMock.setMockDeleteAsyncHandler(async (uri: string) => {
      deletedUris.push(uri);
    });
    expoMock.setMockDownloadHandler((uri: string, fileUri: string, _opts: any, _cb: any, resumeData: any) => {
      attempts.push({ url: uri, resumeData });
      return {
        downloadAsync: async () => ({ uri: fileUri, status: 200 }),
        pauseAsync: async () => ({ url: uri, fileUri, options: {}, resumeData: '12345' }),
      };
    });

    const item = await DownloadService.startDownload(
      makeAnime('range-200'),
      makeEp(1, 'https://cdn.example/range-200.mp4')
    );
    await DownloadService.pauseDownload(item.id);
    item.resumableState = JSON.stringify({
      url: 'https://cdn.example/range-200.mp4',
      fileUri: item.fileUri,
      resumeData: '12345',
    });
    await DownloadService.resumeDownload(item.id);

    await waitForCondition(
      () => DownloadService.getDownloadItem(item.id)?.status === 'completed',
      1500,
      'range-200 retry completed'
    );

    assert.equal(attempts.length, 2, 'must retry once without resumeData when server ignores Range with HTTP 200');
    assert.equal(attempts[0].resumeData, '12345');
    assert.equal(attempts[1].resumeData, undefined);
    assert.ok(deletedUris.includes(item.fileUri), 'must delete partial file before clean retry from byte 0');
    assert.equal(DownloadService.getDownloadItem(item.id)?.resumableState, undefined);

    // Sub-case: resumeData "0" is normalized to undefined so no unnecessary Range: bytes=0- is sent
    await DownloadService.clearAllDownloads();
    attempts.length = 0;
    deletedUris.length = 0;
    const zeroItem = await DownloadService.startDownload(
      makeAnime('range-zero'),
      makeEp(1, 'https://cdn.example/range-zero.mp4')
    );
    await DownloadService.pauseDownload(zeroItem.id);
    zeroItem.resumableState = JSON.stringify({
      url: 'https://cdn.example/range-zero.mp4',
      fileUri: zeroItem.fileUri,
      resumeData: '0',
    });
    await DownloadService.resumeDownload(zeroItem.id);

    await waitForCondition(
      () => DownloadService.getDownloadItem(zeroItem.id)?.status === 'completed',
      1500,
      'range-zero completed'
    );
    assert.equal(attempts.length, 1);
    assert.equal(attempts[0].resumeData, undefined);
    assert.deepEqual(deletedUris, []);
  });

  await test('notifyProgressListeners throttles rapid intermediate updates while delivering 0%, 100%, elapsed >=150ms, backward clock jump, and status changes', async () => {
    let fakeNow = 10000;
    Date.now = () => fakeNow;

    const events: { status: string; progress: number }[] = [];
    const unsub = DownloadService.addProgressListener((item) => {
      events.push({ status: item.status, progress: item.progress });
    });

    let capturedCb: ((data: any) => void) | null = null;
    const downloadGate = deferred<any>();
    expoMock.setMockDownloadHandler((uri: string, fileUri: string, _opts: any, cb: any) => {
      capturedCb = cb;
      return {
        downloadAsync: () => downloadGate.promise.then(() => ({ uri: fileUri, status: 200 })),
        pauseAsync: async () => ({ url: uri, fileUri, options: {} }),
      };
    });

    try {
      await DownloadService.startDownload(
        makeAnime('throttle-1'),
        makeEp(1, 'https://cdn.example/throttle.mp4')
      );
      await waitForCondition(() => capturedCb !== null, 500, 'progress callback captured');

      // Initial downloading event (0%)
      assert.deepEqual(events, [{ status: 'downloading', progress: 0 }]);

      // Rapid intermediate updates within < 150ms should be throttled
      fakeNow = 10020;
      capturedCb!({ totalBytesWritten: 100, totalBytesExpectedToWrite: 1000 }); // 10%
      fakeNow = 10050;
      capturedCb!({ totalBytesWritten: 250, totalBytesExpectedToWrite: 1000 }); // 25%
      fakeNow = 10100;
      capturedCb!({ totalBytesWritten: 400, totalBytesExpectedToWrite: 1000 }); // 40%
      assert.equal(events.length, 1, 'rapid intermediate updates under 150ms must be throttled');

      // After >= 150ms, update is delivered
      fakeNow = 10160;
      capturedCb!({ totalBytesWritten: 550, totalBytesExpectedToWrite: 1000 }); // 55%
      assert.deepEqual(events[1], { status: 'downloading', progress: 55 });

      // Backward clock jump (NTP adjustment) does not freeze progress updates
      fakeNow = 9000;
      capturedCb!({ totalBytesWritten: 600, totalBytesExpectedToWrite: 1000 }); // 60%
      assert.deepEqual(events[2], { status: 'downloading', progress: 60 });

      // Another rapid update within 150ms is throttled
      fakeNow = 9040;
      capturedCb!({ totalBytesWritten: 750, totalBytesExpectedToWrite: 1000 }); // 75%
      assert.equal(events.length, 3);

      // 100% boundary is delivered immediately even within < 150ms
      fakeNow = 9050;
      capturedCb!({ totalBytesWritten: 1000, totalBytesExpectedToWrite: 1000 }); // 100%
      assert.deepEqual(events[3], { status: 'downloading', progress: 100 });

      // 0% boundary from non-zero is delivered immediately, duplicate 0% within 150ms is throttled
      fakeNow = 9055;
      capturedCb!({ totalBytesWritten: 0, totalBytesExpectedToWrite: 1000 }); // 0%
      fakeNow = 9060;
      capturedCb!({ totalBytesWritten: 0, totalBytesExpectedToWrite: 1000 }); // dup 0%
      assert.deepEqual(events[4], { status: 'downloading', progress: 0 });
      assert.equal(events.length, 5);

      // Status transition to completed is always delivered immediately
      fakeNow = 9065;
      downloadGate.resolve(undefined);
      await waitForCondition(
        () => DownloadService.getDownloadItem('throttle-1-ep-1')?.status === 'completed',
        1500,
        'throttle download completed'
      );
      assert.deepEqual(events[5], { status: 'completed', progress: 100 });
    } finally {
      unsub();
    }
  });

  await test('expo-video patches guard notification IDs, artwork callback, PiP init, and dead WeakReferences', () => {
    const playbackSvc = fs.readFileSync(
      path.resolve(process.cwd(), 'scripts/patches/expo-video/ExpoVideoPlaybackService.kt'),
      'utf-8'
    );
    assert.ok(playbackSvc.includes('activeNotificationIds'));
    assert.ok(!playbackSvc.includes('notificationManager.cancelAll()'));
    assert.ok(playbackSvc.includes('mediaSessions.values.any { it === session }'));
    assert.ok(playbackSvc.includes('session.wantsToShowNotification()'));
    const artworkBlockIdx = playbackSvc.indexOf('loadArtworkBitmap(artworkUri)');
    assert.ok(artworkBlockIdx >= 0);
    const artworkBlock = playbackSvc.slice(artworkBlockIdx, artworkBlockIdx + 1200);
    assert.ok(
      artworkBlock.includes('session.wantsToShowNotification()') &&
        artworkBlock.includes('isSessionActive') &&
        artworkBlock.includes('isArtworkStillCurrent'),
      'loadArtworkBitmap callback must re-check active session, current artwork URI, and wantsToShowNotification()'
    );

    const videoManager = fs.readFileSync(
      path.resolve(process.cwd(), 'scripts/patches/expo-video/VideoManager.kt'),
      'utf-8'
    );
    assert.ok(videoManager.includes('if (::pictureInPicture.isInitialized)'));
    assert.ok(videoManager.includes('listeners.removeAll { it.get() == null }'));
  });

  await cleanup();
  console.log(`\nALL ${passed} DOWNLOAD & EXPO-VIDEO HARDENING TESTS PASSED!`);
}

runTests().catch((err) => {
  console.error('\nTEST FAILED:', err);
  process.exit(1);
});
