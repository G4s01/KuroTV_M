import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import axios from 'axios';
import { Platform } from 'react-native';

const expoMock = (await import('expo')) as any;

const mockKuroDeviceControls: Record<string, any> = {
  getSupportedAbis: () => ['X86_64', 'ARM64-V8A'],
  computeFileSha256: async () => '',
};

// Register native mock BEFORE importing updater-service so KuroDeviceControls captures it
expoMock.setMockNativeModule('KuroDeviceControls', mockKuroDeviceControls);

const {
  UpdaterService,
  validateManifest,
  getManifestUrl,
  getDeviceSupportedAbis,
  selectApkForDevice,
  isAllowedUpdateUrl,
  DEFAULT_MANIFEST_URL,
} = await import('../src/services/updater/updater-service');

let passed = 0;

async function test(name: string, fn: () => void | Promise<void>) {
  await fn();
  passed += 1;
  console.log(`✓ ${name}`);
}

const VALID_HASH_LOWER = '11b3d3b541cfef9c759d6766fb9eb351b8bf4102306b1bec48e18637f5e285bb';
const VALID_HASH_UPPER = VALID_HASH_LOWER.toUpperCase();
const OTHER_HASH = '2222222222222222222222222222222222222222222222222222222222222222';

function withDevFlag<T>(value: boolean | undefined, fn: () => T): T {
  const g = globalThis as any;
  const hadOwn = Object.prototype.hasOwnProperty.call(g, '__DEV__');
  const prev = g.__DEV__;
  if (value === undefined) {
    delete g.__DEV__;
  } else {
    g.__DEV__ = value;
  }
  try {
    return fn();
  } finally {
    if (hadOwn) {
      g.__DEV__ = prev;
    } else {
      delete g.__DEV__;
    }
  }
}

async function withDevFlagAsync<T>(value: boolean | undefined, fn: () => Promise<T>): Promise<T> {
  const g = globalThis as any;
  const hadOwn = Object.prototype.hasOwnProperty.call(g, '__DEV__');
  const prev = g.__DEV__;
  if (value === undefined) {
    delete g.__DEV__;
  } else {
    g.__DEV__ = value;
  }
  try {
    return await fn();
  } finally {
    if (hadOwn) {
      g.__DEV__ = prev;
    } else {
      delete g.__DEV__;
    }
  }
}

async function withEnvToken<T>(token: string | undefined, fn: () => Promise<T>): Promise<T> {
  const prev = process.env.EXPO_PUBLIC_OTA_TOKEN;
  if (token === undefined) {
    delete process.env.EXPO_PUBLIC_OTA_TOKEN;
  } else {
    process.env.EXPO_PUBLIC_OTA_TOKEN = token;
  }
  try {
    return await fn();
  } finally {
    if (prev === undefined) {
      delete process.env.EXPO_PUBLIC_OTA_TOKEN;
    } else {
      process.env.EXPO_PUBLIC_OTA_TOKEN = prev;
    }
  }
}

function resetMocks() {
  expoMock.setMockGetInfoAsyncHandler(null);
  expoMock.setMockDeleteAsyncHandler(null);
  expoMock.setMockDownloadHandler(null);
  mockKuroDeviceControls.getSupportedAbis = () => ['arm64-v8a', 'armeabi-v7a'];
  mockKuroDeviceControls.computeFileSha256 = async () => VALID_HASH_LOWER;
}

async function runTests() {
  console.log('=== KuroTV Updater OTA Hardening Tests (Fase 3) ===\n');

  await test('isAllowedUpdateUrl & validateManifest reject file:// always and http:// outside __DEV__', () => {
    // Production (__DEV__ undefined and false)
    for (const devVal of [undefined, false] as const) {
      withDevFlag(devVal, () => {
        assert.equal(isAllowedUpdateUrl('https://kuro-tv.workers.dev/mobile/latest.apk'), true);
        assert.equal(isAllowedUpdateUrl('http://kuro-tv.workers.dev/mobile/latest.apk'), false);
        assert.equal(isAllowedUpdateUrl('file:///data/local/tmp/evil.apk'), false);
        assert.equal(isAllowedUpdateUrl('javascript:alert(1)'), false);
        assert.equal(isAllowedUpdateUrl('data:text/plain,evil'), false);
        assert.equal(isAllowedUpdateUrl('https://kuro-tv.workers.dev/a.apk\r\nX:1'), false);
        assert.equal(isAllowedUpdateUrl('https://'), false);

        assert.equal(
          validateManifest({
            version: '1.2.0',
            versionCode: 10,
            apkUrl: 'file:///data/evil.apk',
          }),
          null
        );
        assert.equal(
          validateManifest({
            version: '1.2.0',
            versionCode: 10,
            apkUrl: 'http://example.com/app.apk',
          }),
          null
        );
        // Reject manifest if any entry in apks uses forbidden scheme
        assert.equal(
          validateManifest({
            version: '1.2.0',
            versionCode: 10,
            apkUrl: 'https://example.com/app.apk',
            apks: {
              'arm64-v8a': 'file:///data/evil.apk',
            },
          }),
          null
        );
        assert.equal(
          validateManifest({
            version: '1.2.0',
            versionCode: 10,
            apkUrl: 'https://example.com/app.apk',
            apks: {
              'arm64-v8a': { url: 'http://example.com/arm64.apk' },
            },
          }),
          null
        );
        assert.equal(
          validateManifest({
            version: '1.2.0',
            versionCode: 10,
            apkUrl: 'https://example.com/app.apk',
            apks: {
              'arm64-v8a': { notUrl: 'https://example.com/arm64.apk' },
            },
          }),
          null
        );

        const ok = validateManifest({
          version: '1.2.0',
          versionCode: 10,
          apkUrl: 'https://example.com/universal.apk',
          apks: {
            'arm64-v8a': { url: 'https://example.com/arm64.apk', sha256: VALID_HASH_LOWER },
          },
        });
        assert.ok(ok !== null);
        assert.equal(ok.apkUrl, 'https://example.com/universal.apk');

        // Numeric string versionCode accepted; non-finite and garbage-suffixed values rejected
        const stringCodeOk = validateManifest({
          version: '1.2.0',
          versionCode: '12',
          apkUrl: 'https://example.com/universal.apk',
          apks: {
            'arm64-v8a': { url: 'https://example.com/arm64.apk', size: Infinity },
          },
        });
        assert.ok(stringCodeOk !== null);
        assert.equal(stringCodeOk.versionCode, 12);
        assert.equal((stringCodeOk.apks?.['arm64-v8a'] as any)?.size, undefined);

        for (const badCode of [Infinity, -Infinity, NaN, '2../../evil', '2abc', '0', 0, -3]) {
          assert.equal(
            validateManifest({
              version: '1.2.0',
              versionCode: badCode,
              apkUrl: 'https://example.com/universal.apk',
            }),
            null,
            `versionCode ${String(badCode)} deve essere rifiutato`
          );
        }

        // Prototype-pollution and empty keys in apks must be rejected
        const protoApks = JSON.parse(
          '{"__proto__":{"url":"https://example.com/evil.apk"}}'
        );
        assert.equal(
          validateManifest({
            version: '1.2.0',
            versionCode: 10,
            apkUrl: 'https://example.com/universal.apk',
            apks: protoApks,
          }),
          null
        );
        for (const badKey of ['', '   ', 'constructor', 'prototype']) {
          assert.equal(
            validateManifest({
              version: '1.2.0',
              versionCode: 10,
              apkUrl: 'https://example.com/universal.apk',
              apks: { [badKey]: 'https://example.com/arm64.apk' },
            }),
            null,
            `apks key ${JSON.stringify(badKey)} deve essere rifiutata`
          );
        }

        // selectApkForDevice ignores prototype property names
        const selectedProto = selectApkForDevice(ok, ['toString', 'constructor', 'prototype']);
        assert.equal(selectedProto.abi, 'universal');
      });
    }

    // Development (__DEV__ === true) allows http://, still forbids file://
    withDevFlag(true, () => {
      assert.equal(isAllowedUpdateUrl('http://192.168.1.5:8787/mobile/latest.apk'), true);
      assert.equal(isAllowedUpdateUrl('https://kuro-tv.workers.dev/mobile/latest.apk'), true);
      assert.equal(isAllowedUpdateUrl('file:///data/local/tmp/evil.apk'), false);

      const devManifest = validateManifest({
        version: '1.2.0',
        versionCode: 10,
        apkUrl: 'http://192.168.1.5:8787/mobile/app.apk',
        apks: {
          'arm64-v8a': { url: 'http://192.168.1.5:8787/mobile/app-arm64.apk' },
        },
      });
      assert.ok(devManifest !== null);

      assert.equal(
        validateManifest({
          version: '1.2.0',
          versionCode: 10,
          apkUrl: 'file:///data/evil.apk',
        }),
        null
      );
      assert.equal(
        validateManifest({
          version: '1.2.0',
          versionCode: 10,
          apkUrl: 'http://192.168.1.5:8787/mobile/app.apk',
          apks: {
            universal: 'file:///data/evil.apk',
          },
        }),
        null
      );
    });
  });

  await test('getManifestUrl enforces URL scheme rule on EXPO_PUBLIC_UPDATE_MANIFEST_URL', () => {
    const prev = process.env.EXPO_PUBLIC_UPDATE_MANIFEST_URL;
    try {
      process.env.EXPO_PUBLIC_UPDATE_MANIFEST_URL = 'http://insecure.local/manifest.json';
      withDevFlag(false, () => {
        assert.equal(getManifestUrl(), DEFAULT_MANIFEST_URL);
      });
      withDevFlag(true, () => {
        assert.equal(getManifestUrl(), 'http://insecure.local/mobile/manifest.json');
      });

      process.env.EXPO_PUBLIC_UPDATE_MANIFEST_URL = 'file:///tmp/manifest.json';
      withDevFlag(true, () => {
        assert.equal(getManifestUrl(), DEFAULT_MANIFEST_URL);
      });

      process.env.EXPO_PUBLIC_UPDATE_MANIFEST_URL = 'https://updates.example.com/manifest.json';
      withDevFlag(false, () => {
        assert.equal(getManifestUrl(), 'https://updates.example.com/mobile/manifest.json');
      });
    } finally {
      if (prev === undefined) {
        delete process.env.EXPO_PUBLIC_UPDATE_MANIFEST_URL;
      } else {
        process.env.EXPO_PUBLIC_UPDATE_MANIFEST_URL = prev;
      }
    }
  });

  await test('getDeviceSupportedAbis prefers KuroDeviceControls.getSupportedAbis over Platform.constants', () => {
    const prevConstants = Platform.constants;
    try {
      (Platform as any).constants = { supportedAbis: ['armeabi-v7a'] };
      mockKuroDeviceControls.getSupportedAbis = () => ['  X86_64 ', 'ARM64-v8a', ''];
      assert.deepEqual(getDeviceSupportedAbis(), ['x86_64', 'arm64-v8a']);

      // Fallback to Platform.constants when native returns empty
      mockKuroDeviceControls.getSupportedAbis = () => [];
      assert.deepEqual(getDeviceSupportedAbis(), ['armeabi-v7a']);

      // Fallback to Platform.constants when native throws
      mockKuroDeviceControls.getSupportedAbis = () => {
        throw new Error('native boom');
      };
      assert.deepEqual(getDeviceSupportedAbis(), ['armeabi-v7a']);
    } finally {
      (Platform as any).constants = prevConstants;
      resetMocks();
    }
  });

  await test('checkForUpdates sends auth headers only (no ?token=) and blocks disallowed schemes', async () => {
    const origGet = axios.get;
    const calls: Array<{ url: string; headers: Record<string, string> }> = [];
    (axios as any).get = async (url: string, config?: any) => {
      calls.push({ url, headers: config?.headers || {} });
      return {
        data: {
          version: '2.0.0',
          versionCode: 20,
          apkUrl: 'https://example.com/app.apk',
          sha256: VALID_HASH_LOWER,
        },
      };
    };

    try {
      await withEnvToken('super-secret-ota-token', async () => {
        await withDevFlagAsync(false, async () => {
          const blockedHttp = await UpdaterService.checkForUpdates('http://example.com/manifest.json');
          assert.equal(blockedHttp.isUpdateAvailable, false);
          assert.ok(blockedHttp.error);
          assert.equal(calls.length, 0);

          const blockedFile = await UpdaterService.checkForUpdates('file:///tmp/manifest.json');
          assert.equal(blockedFile.isUpdateAvailable, false);
          assert.ok(blockedFile.error);
          assert.equal(calls.length, 0);

          const res = await UpdaterService.checkForUpdates(
            'https://example.com/mobile/manifest.json?token=leaked-query&keep=1#frag'
          );
          assert.equal(res.isUpdateAvailable, true);
          assert.equal(calls.length, 1);
          assert.equal(calls[0].url.includes('token='), false, 'checkForUpdates non deve inviare ?token=');
          assert.equal(calls[0].url.includes('super-secret-ota-token'), false);
          assert.equal(calls[0].url.includes('leaked-query'), false);
          const parsedCalled = new URL(calls[0].url);
          assert.equal(parsedCalled.searchParams.get('keep'), '1');
          assert.ok(parsedCalled.searchParams.get('_t'), 'cache buster _t deve stare prima del #fragment');
          assert.equal(parsedCalled.hash, '#frag');
          assert.equal(calls[0].headers.Authorization, 'Bearer super-secret-ota-token');
          assert.equal(calls[0].headers['X-OTA-Token'], 'super-secret-ota-token');
        });

        await withDevFlagAsync(true, async () => {
          calls.length = 0;
          const resDev = await UpdaterService.checkForUpdates('http://127.0.0.1:8787/mobile/manifest.json');
          assert.equal(resDev.isUpdateAvailable, true);
          assert.equal(calls.length, 1);
          assert.equal(calls[0].url.includes('token='), false);
          assert.equal(calls[0].headers.Authorization, 'Bearer super-secret-ota-token');
          assert.equal(calls[0].headers['X-OTA-Token'], 'super-secret-ota-token');
        });
      });
    } finally {
      (axios as any).get = origGet;
      resetMocks();
    }
  });

  await test('downloadApk sends auth headers only, sanitizes filename, and rejects traversal/scheme bypass', async () => {
    resetMocks();
    const deletedUris: string[] = [];
    const requests: Array<{ uri: string; targetUri: string; headers: Record<string, string> }> = [];

    expoMock.setMockGetInfoAsyncHandler(async () => ({ exists: false }));
    expoMock.setMockDeleteAsyncHandler(async (uri: string) => {
      deletedUris.push(uri);
    });
    expoMock.setMockDownloadHandler((uri: string, targetUri: string, options: any) => {
      requests.push({ uri, targetUri, headers: options?.headers || {} });
      return {
        downloadAsync: async () => ({ uri: targetUri, status: 200 }),
        pauseAsync: async () => ({ fileUri: targetUri }),
      };
    });

    await withEnvToken('apk-secret-token', async () => {
      await withDevFlagAsync(false, async () => {
        // Traversal in manifest.version rejected BEFORE deleteAsync
        for (const badVersion of ['../../evil', '1.0/2.0', '1.0\\2.0', '1.0\u0000evil', '..', '.', '1..2']) {
          await assert.rejects(
            () =>
              UpdaterService.downloadApk({
                version: badVersion,
                versionCode: 5,
                apkUrl: 'https://example.com/app.apk',
                releaseNotes: '',
                sha256: VALID_HASH_LOWER,
                mandatory: false,
                publishedAt: '',
              }),
            /percorso|non valido/i,
            `version ${JSON.stringify(badVersion)} deve essere rifiutata`
          );
        }

        // Traversal in selectedApk.abi rejected BEFORE deleteAsync
        mockKuroDeviceControls.getSupportedAbis = () => ['../evil'];
        await assert.rejects(
          () =>
            UpdaterService.downloadApk({
              version: '1.2.3',
              versionCode: 5,
              apkUrl: 'https://example.com/app.apk',
              apks: {
                '../evil': { url: 'https://example.com/evil.apk', sha256: VALID_HASH_LOWER },
              },
              releaseNotes: '',
              sha256: VALID_HASH_LOWER,
              mandatory: false,
              publishedAt: '',
            }),
          /percorso|non consentiti/i
        );
        mockKuroDeviceControls.getSupportedAbis = () => ['arm64-v8a'];

        // Invalid versionCode rejected (including Infinity and garbage-suffixed string)
        for (const badCode of [0, Infinity, '2../../evil' as any]) {
          await assert.rejects(() =>
            UpdaterService.downloadApk({
              version: '1.2.3',
              versionCode: badCode,
              apkUrl: 'https://example.com/app.apk',
              releaseNotes: '',
              sha256: VALID_HASH_LOWER,
              mandatory: false,
              publishedAt: '',
            })
          );
        }

        // Disallowed scheme in selectedApk.url must NOT bypass check
        await assert.rejects(() =>
          UpdaterService.downloadApk({
            version: '1.2.3',
            versionCode: 5,
            apkUrl: 'https://example.com/universal.apk',
            apks: {
              'arm64-v8a': { url: 'file:///data/evil.apk', sha256: VALID_HASH_LOWER },
            },
            releaseNotes: '',
            sha256: VALID_HASH_LOWER,
            mandatory: false,
            publishedAt: '',
          })
        );
        await assert.rejects(() =>
          UpdaterService.downloadApk({
            version: '1.2.3',
            versionCode: 5,
            apkUrl: 'https://example.com/universal.apk',
            apks: {
              'arm64-v8a': { url: 'http://insecure.example/arm64.apk', sha256: VALID_HASH_LOWER },
            },
            releaseNotes: '',
            sha256: VALID_HASH_LOWER,
            mandatory: false,
            publishedAt: '',
          })
        );
        assert.equal(deletedUris.length, 0, 'deleteAsync non deve essere chiamato per manifest rifiutati');
        assert.equal(requests.length, 0);

        // Valid download with build metadata '+' sanitized cleanly, headers only, strips worker-injected ?token=
        const uri = await UpdaterService.downloadApk({
          version: '1.2.3+build.4',
          versionCode: 12,
          apkUrl: 'https://example.com/universal.apk?token=apk-secret-token',
          apks: {
            'arm64-v8a': {
              url: 'https://example.com/arm64.apk?token=apk-secret-token&TOKEN=upper-leak&rev=2',
              sha256: VALID_HASH_UPPER,
            },
          },
          releaseNotes: '',
          sha256: '',
          mandatory: false,
          publishedAt: '',
        });
        assert.equal(uri, '/mock/documents/kurotv-v1.2.3_build.4-12-arm64-v8a.apk');
        assert.equal(requests.length, 1);
        assert.equal(requests[0].uri, 'https://example.com/arm64.apk?rev=2');
        assert.equal(requests[0].uri.toLowerCase().includes('token='), false);
        assert.equal(requests[0].headers.Authorization, 'Bearer apk-secret-token');
        assert.equal(requests[0].headers['X-OTA-Token'], 'apk-secret-token');
      });
    });
    resetMocks();
  });

  await test('downloadApk rejects HTTP status outside 200..299 (including NaN) and deletes partial file', async () => {
    for (const badStatus of [0, 302, 403, 404, 500, NaN, Infinity]) {
      resetMocks();
      const deleted: string[] = [];
      expoMock.setMockGetInfoAsyncHandler(async () => ({ exists: false }));
      expoMock.setMockDeleteAsyncHandler(async (uri: string) => {
        deleted.push(uri);
      });
      expoMock.setMockDownloadHandler((_uri: string, targetUri: string) => ({
        downloadAsync: async () => ({ uri: targetUri, status: badStatus }),
        pauseAsync: async () => ({ fileUri: targetUri }),
      }));

      await assert.rejects(
        () =>
          UpdaterService.downloadApk({
            version: '1.2.3',
            versionCode: 12,
            apkUrl: 'https://example.com/app.apk',
            releaseNotes: '',
            sha256: VALID_HASH_LOWER,
            mandatory: false,
            publishedAt: '',
          }),
        new RegExp(`HTTP ${String(badStatus)}`),
        `status ${String(badStatus)} deve essere rifiutato`
      );
      assert.equal(deleted.length, 1, `status ${String(badStatus)} deve eliminare il file parziale`);
      assert.equal(deleted[0], '/mock/documents/kurotv-v1.2.3-12.apk');
    }

    // Thrown downloadAsync and undefined result (native cancel) also delete partial file
    for (const mode of ['throw', 'undefined'] as const) {
      resetMocks();
      const deleted: string[] = [];
      expoMock.setMockGetInfoAsyncHandler(async () => ({ exists: false }));
      expoMock.setMockDeleteAsyncHandler(async (uri: string) => {
        deleted.push(uri);
      });
      expoMock.setMockDownloadHandler((_uri: string, targetUri: string) => ({
        downloadAsync: async () => {
          if (mode === 'throw') throw new Error('socket closed');
          return undefined;
        },
        pauseAsync: async () => ({ fileUri: targetUri }),
      }));
      await assert.rejects(() =>
        UpdaterService.downloadApk({
          version: '1.2.3',
          versionCode: 12,
          apkUrl: 'https://example.com/app.apk',
          releaseNotes: '',
          sha256: VALID_HASH_LOWER,
          mandatory: false,
          publishedAt: '',
        })
      );
      assert.equal(deleted.length, 1, `mode ${mode} deve eliminare il file parziale`);
      assert.equal(deleted[0], '/mock/documents/kurotv-v1.2.3-12.apk');
    }

    // 206 Partial Content (in 200..299) and undefined status (legacy mocks) succeed
    for (const okStatus of [200, 206, undefined]) {
      resetMocks();
      expoMock.setMockGetInfoAsyncHandler(async () => ({ exists: false }));
      expoMock.setMockDownloadHandler((_uri: string, targetUri: string) => ({
        downloadAsync: async () =>
          okStatus === undefined ? { uri: targetUri } : { uri: targetUri, status: okStatus },
        pauseAsync: async () => ({ fileUri: targetUri }),
      }));
      const out = await UpdaterService.downloadApk({
        version: '1.2.3',
        versionCode: 12,
        apkUrl: 'https://example.com/app.apk',
        releaseNotes: '',
        sha256: VALID_HASH_LOWER,
        mandatory: false,
        publishedAt: '',
      });
      assert.ok(out.endsWith('.apk'));
    }
    resetMocks();
  });

  await test('downloadApk enforces concurrency mutex BEFORE FileSystem.deleteAsync and cleans up in finally', async () => {
    resetMocks();
    let resolveFirst!: (val: { uri: string; status: number }) => void;
    let firstTarget = '';
    const deleteCalls: string[] = [];

    expoMock.setMockGetInfoAsyncHandler(async () => ({ exists: true }));
    expoMock.setMockDeleteAsyncHandler(async (uri: string) => {
      deleteCalls.push(uri);
    });
    expoMock.setMockDownloadHandler((_uri: string, targetUri: string) => {
      firstTarget = targetUri;
      return {
        downloadAsync: () =>
          new Promise<{ uri: string; status: number }>((resolve) => {
            resolveFirst = resolve;
          }),
        pauseAsync: async () => ({ fileUri: targetUri }),
      };
    });

    const manifest = {
      version: '1.5.0',
      versionCode: 15,
      apkUrl: 'https://example.com/app.apk',
      releaseNotes: '',
      sha256: VALID_HASH_LOWER,
      mandatory: false,
      publishedAt: '',
    };

    const p1 = UpdaterService.downloadApk(manifest);
    // Allow microtask for getInfoAsync/deleteAsync of p1 to complete
    await new Promise((r) => setTimeout(r, 10));
    const deleteCountAfterFirstStarted = deleteCalls.length;
    assert.equal(deleteCountAfterFirstStarted, 1);

    // Concurrent call MUST reject before touching FileSystem.deleteAsync
    await assert.rejects(() => UpdaterService.downloadApk(manifest), /già in corso/i);
    assert.equal(deleteCalls.length, deleteCountAfterFirstStarted, 'deleteAsync non deve scattare sul download concorrente');

    // cancelDownload keeps mutex locked until p1 settles AND causes p1 to reject & delete partial file
    await UpdaterService.cancelDownload();
    await assert.rejects(() => UpdaterService.downloadApk(manifest), /già in corso/i);
    assert.equal(deleteCalls.length, deleteCountAfterFirstStarted);

    // Finish p1 (even with HTTP 200 after cancel) -> must reject as cancelled and delete file
    resolveFirst({ uri: firstTarget, status: 200 });
    await assert.rejects(() => p1, /annullato/i);
    assert.equal(deleteCalls.length, deleteCountAfterFirstStarted + 1);

    // cancelDownload during getInfoAsync (before createDownloadResumable) aborts before starting transfer
    let resolveGetInfo!: (val: { exists: boolean }) => void;
    let downloadCreated = false;
    expoMock.setMockGetInfoAsyncHandler(
      () =>
        new Promise<{ exists: boolean }>((resolve) => {
          resolveGetInfo = resolve;
        })
    );
    expoMock.setMockDownloadHandler((_uri: string, targetUri: string) => {
      downloadCreated = true;
      return {
        downloadAsync: async () => ({ uri: targetUri, status: 200 }),
        pauseAsync: async () => ({ fileUri: targetUri }),
      };
    });
    const earlyCancelPromise = UpdaterService.downloadApk(manifest);
    await new Promise((r) => setTimeout(r, 10));
    await UpdaterService.cancelDownload();
    resolveGetInfo({ exists: false });
    await assert.rejects(() => earlyCancelPromise, /annullato/i);
    assert.equal(downloadCreated, false, 'cancelDownload durante getInfoAsync non deve avviare il download');
    expoMock.setMockGetInfoAsyncHandler(async () => ({ exists: true }));

    // Subsequent download after failure also releases mutex cleanly
    expoMock.setMockDownloadHandler((_uri: string, targetUri: string) => ({
      downloadAsync: async () => {
        throw new Error('network dropped');
      },
      pauseAsync: async () => ({ fileUri: targetUri }),
    }));
    await assert.rejects(() => UpdaterService.downloadApk(manifest), /network dropped/);

    expoMock.setMockDownloadHandler((_uri: string, targetUri: string) => ({
      downloadAsync: async () => ({ uri: targetUri, status: 200 }),
      pauseAsync: async () => ({ fileUri: targetUri }),
    }));
    const out2 = await UpdaterService.downloadApk(manifest);
    assert.equal(out2, firstTarget);
    resetMocks();
  });

  await test('verifyApkChecksum is fail-closed and uses native computeFileSha256', async () => {
    resetMocks();
    // Optional empty/undefined contract preserved
    assert.equal(await UpdaterService.verifyApkChecksum('/tmp/app.apk', ''), true);
    assert.equal(await UpdaterService.verifyApkChecksum('/tmp/app.apk', undefined), true);

    // Matching lowercase and uppercase digests succeed
    mockKuroDeviceControls.computeFileSha256 = async () => VALID_HASH_LOWER;
    assert.equal(await UpdaterService.verifyApkChecksum('file:///cache/app.apk', VALID_HASH_LOWER), true);
    assert.equal(await UpdaterService.verifyApkChecksum('file:///cache/app.apk', VALID_HASH_UPPER), true);
    mockKuroDeviceControls.computeFileSha256 = async () => VALID_HASH_UPPER;
    assert.equal(await UpdaterService.verifyApkChecksum('file:///cache/app.apk', VALID_HASH_LOWER), true);

    // Mismatch fails
    mockKuroDeviceControls.computeFileSha256 = async () => OTHER_HASH;
    assert.equal(await UpdaterService.verifyApkChecksum('file:///cache/app.apk', VALID_HASH_LOWER), false);

    // Invalid expected formats fail
    assert.equal(await UpdaterService.verifyApkChecksum('file:///cache/app.apk', 'short'), false);
    assert.equal(await UpdaterService.verifyApkChecksum('file:///cache/app.apk', 'z'.repeat(64)), false);
    assert.equal(await UpdaterService.verifyApkChecksum('', VALID_HASH_LOWER), false);

    // Non-string or malformed computed digest fails closed
    mockKuroDeviceControls.computeFileSha256 = async () => null;
    assert.equal(await UpdaterService.verifyApkChecksum('file:///cache/app.apk', VALID_HASH_LOWER), false);
    mockKuroDeviceControls.computeFileSha256 = async () => 'not-a-sha256';
    assert.equal(await UpdaterService.verifyApkChecksum('file:///cache/app.apk', VALID_HASH_LOWER), false);

    // Thrown native error fails closed
    mockKuroDeviceControls.computeFileSha256 = async () => {
      throw new Error('I/O failure');
    };
    assert.equal(await UpdaterService.verifyApkChecksum('file:///cache/app.apk', VALID_HASH_LOWER), false);

    // Missing verifier fails closed even for /mock/ path
    delete mockKuroDeviceControls.computeFileSha256;
    assert.equal(await UpdaterService.verifyApkChecksum('/mock/test.apk', VALID_HASH_LOWER), false);

    // downloadApk deletes file if checksum fails
    const deleted: string[] = [];
    expoMock.setMockGetInfoAsyncHandler(async () => ({ exists: false }));
    expoMock.setMockDeleteAsyncHandler(async (uri: string) => {
      deleted.push(uri);
    });
    expoMock.setMockDownloadHandler((_uri: string, targetUri: string) => ({
      downloadAsync: async () => ({ uri: targetUri, status: 200 }),
      pauseAsync: async () => ({ fileUri: targetUri }),
    }));
    mockKuroDeviceControls.computeFileSha256 = async () => OTHER_HASH;
    await assert.rejects(
      () =>
        UpdaterService.downloadApk({
          version: '1.6.0',
          versionCode: 16,
          apkUrl: 'https://example.com/app.apk',
          releaseNotes: '',
          sha256: VALID_HASH_LOWER,
          mandatory: false,
          publishedAt: '',
        }),
      /checksum SHA-256 fallita/i
    );
    assert.equal(deleted.length, 1);
    resetMocks();
  });

  await test('KuroDeviceControlsModule.kt implements streaming SHA-256 and getSupportedAbis', () => {
    const ktPath = path.resolve(
      process.cwd(),
      'modules/kuro-device-controls/android/src/main/java/expo/modules/kurodevicecontrols/KuroDeviceControlsModule.kt'
    );
    const ktSrc = fs.readFileSync(ktPath, 'utf-8');
    for (const token of [
      'Function("getSupportedAbis")',
      'Build.SUPPORTED_ABIS',
      'AsyncFunction("computeFileSha256") Coroutine',
      'Dispatchers.IO',
      'currentCoroutineContext().ensureActive()',
      'BufferedInputStream',
      'FileInputStream',
      'MessageDigest.getInstance("SHA-256")',
      'Uri.parse',
      'parsedPath.isEmpty()',
      "parsedPath.contains('\\u0000')",
      'file.isFile',
      'file.canRead()',
    ]) {
      assert.ok(ktSrc.includes(token), `KuroDeviceControlsModule.kt deve includere ${token}`);
    }
    assert.equal(ktSrc.includes('readBytes('), false, 'KuroDeviceControlsModule.kt non deve caricare il file intero in RAM');
  });

  console.log(`\nALL ${passed} UPDATER HARDENING TESTS PASSED.`);
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
