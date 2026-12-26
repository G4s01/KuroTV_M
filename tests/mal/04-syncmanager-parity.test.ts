import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import * as WebBrowser from 'expo-web-browser';
import { AppStorage, StorageKeys } from '../../src/services/storage/app-storage';
import {
  addMalSettingsListener,
  MalAuthError,
  MalAuthService,
  MalClient,
  MalSyncService,
  addMalIgnoredAnimeIds,
  computeLocalAppToMalDiffSnapshot,
  getActiveMalProfileScope,
  getMalIgnoredAnimeIds,
  getMalScopedKey,
  getMalSettings,
  recordAnimeMalMapping,
  saveMalListCache,
  saveMalSettings,
  setStoredMalClientId,
} from '../../src/services/mal';
import { mergeLocalAndRemote } from '../../src/services/sync/merge';
import { normalizeMalSettings } from '../../src/services/sync/types';
import { SyncManager } from '../../src/services/sync/sync-manager';
import { TEST_CLIENT_ID, resetMalTestEnvironment, makeFakeMalEntry, makeFakeDetail } from './helpers';

export async function runMalSyncManagerParityTests(): Promise<void> {
  try {
    const projectRoot = process.cwd();
    const malSettingsModalSrc = fs.readFileSync(path.join(projectRoot, 'src/components/mal/MalSettingsModal.tsx'), 'utf-8');

    // -------------------------------------------------------------------------
    // 12. Parità Contrattuale _kurosync_ref & Flussi End-to-End SyncManager + MAL
    // -------------------------------------------------------------------------
    resetMalTestEnvironment();

    // 12a. Parità contrattuale e schema contro _KuroTV_S_ref
    const refRoot = fs.existsSync(path.join(projectRoot, '_KuroTV_S_ref'))
      ? path.join(projectRoot, '_KuroTV_S_ref')
      : path.join(projectRoot, '_kurosync_ref');
    if (fs.existsSync(refRoot)) {
      const mig003 = fs.readFileSync(path.join(refRoot, 'migrations/0003_mal_auth.sql'), 'utf-8');
      assert(mig003.includes('CREATE TABLE IF NOT EXISTS mal_auth'), '0003_mal_auth.sql deve creare mal_auth');
      assert(mig003.includes('server_updated_at'), '0003_mal_auth.sql deve includere server_updated_at');
      assert(mig003.includes('server_deleted_at'), '0003_mal_auth.sql deve preservare server_deleted_at su tombstones');
      assert(mig003.includes("'mal_auth'"), '0003_mal_auth.sql deve consentire entity_type mal_auth');

      const refTypes = fs.readFileSync(path.join(refRoot, 'packages/sync-client/src/types.ts'), 'utf-8').replace(/"/g, "'");
      const mobileTypesShim = fs.readFileSync(path.join(projectRoot, 'src/services/sync/types.ts'), 'utf-8');
      assert(mobileTypesShim.includes("'@kurotv/common/sync'"), 'KuroTV_M sync/types.ts deve re-esportare da @kurotv/common/sync');
      const commonTypes = fs
        .readFileSync(path.join(projectRoot, 'node_modules/@kurotv/common/src/sync/types.ts'), 'utf-8')
        .replace(/"/g, "'");
      for (const symbol of [
        'MalAuthSyncRecord',
        'malAuth?: MalAuthSyncRecord | null;',
        'normalizeMalSettings',
        'malSettings?: MalSettings;',
        "'mal_auth'",
        "'shared_settings'",
      ]) {
        assert(refTypes.includes(symbol), `_KuroTV_S_ref types.ts deve definire ${symbol}`);
        assert(commonTypes.includes(symbol), `@kurotv/common sync/types.ts deve allinearsi su ${symbol}`);
      }

      const refMerge = fs.readFileSync(path.join(refRoot, 'packages/sync-client/src/merge.ts'), 'utf-8');
      const mobileMergeShim = fs.readFileSync(path.join(projectRoot, 'src/services/sync/merge.ts'), 'utf-8');
      assert(mobileMergeShim.includes("'@kurotv/common/sync'"), 'KuroTV_M sync/merge.ts deve re-esportare da @kurotv/common/sync');
      const commonMerge = fs.readFileSync(path.join(projectRoot, 'node_modules/@kurotv/common/src/sync/merge.ts'), 'utf-8');
      assert(refMerge.includes('normalizeMalSettings'), '_KuroTV_S_ref merge.ts deve normalizzare sharedSettings.malSettings');
      assert(commonMerge.includes('normalizeMalSettings'), '@kurotv/common merge.ts deve normalizzare sharedSettings.malSettings');

      const refSyncRoute = fs.readFileSync(path.join(refRoot, 'src/worker/routes/sync.ts'), 'utf-8');
      assert(refSyncRoute.includes('malAuth,'), '_KuroTV_S_ref GET /api/sync/pull deve esporre sempre la chiave malAuth');
    }

    // 12b. mergeLocalAndRemote parity checks for all 'mal_auth' key variants & null preservation
    const sampleMalAuth = {
      profileId: 'prof-sync',
      clientId: TEST_CLIENT_ID,
      accessToken: 'acc-keep',
      refreshToken: 'ref-keep',
      expiresAt: 9_999_999_999_000,
      tokenType: 'Bearer',
      username: 'keep_user',
      updatedAt: 5000,
    };

    const mergeNullDeltaPreservesLocal = mergeLocalAndRemote(
      {
        favorites: [],
        continueWatching: [],
        watchHistory: [],
        watchProgress: [],
        sharedSettings: {},
        searchHistory: [],
        malAuth: sampleMalAuth,
      },
      {
        serverTime: 6000,
        deltas: {
          favorites: [],
          continueWatching: [],
          watchHistory: [],
          watchProgress: [],
          sharedSettings: {},
          searchHistory: [],
          malAuth: null,
        },
        tombstones: [],
      }
    );
    assert.strictEqual(
      mergeNullDeltaPreservesLocal.state.malAuth?.accessToken,
      'acc-keep',
      'deltas.malAuth === null senza tombstone deve preservare local.malAuth'
    );

    const mergeMaxAltTombWins = mergeLocalAndRemote(
      {
        favorites: [],
        continueWatching: [],
        watchHistory: [],
        watchProgress: [],
        sharedSettings: {},
        searchHistory: [],
        malAuth: { ...sampleMalAuth, updatedAt: 6000 },
      },
      {
        serverTime: 8000,
        deltas: {
          favorites: [],
          continueWatching: [],
          watchHistory: [],
          watchProgress: [],
          sharedSettings: {},
          searchHistory: [],
          malAuth: { ...sampleMalAuth, updatedAt: 6500 },
        },
        tombstones: [
          { type: 'mal_auth', key: 'default', deletedAt: 4000 },
          { type: 'mal_auth', key: 'malAuth', deletedAt: 7000 },
        ],
      }
    );
    assert.strictEqual(mergeMaxAltTombWins.state.malAuth, null, 'Il timestamp maggiore tra default e malAuth deve vincere');
    assert.strictEqual(mergeMaxAltTombWins.appliedDeletions, 1);

    // 12b-bis. mergeLocalAndRemote & normalizeMalSettings parity (no fabrication on legacy payload)
    const legacyMerge = mergeLocalAndRemote(
      {
        favorites: [],
        continueWatching: [],
        watchHistory: [],
        watchProgress: [],
        sharedSettings: { videoServer: 'AnimeWorld' },
        searchHistory: [],
      },
      {
        serverTime: 9000,
        deltas: {
          favorites: [],
          continueWatching: [],
          watchHistory: [],
          watchProgress: [],
          sharedSettings: { playbackSpeed: 1.25 },
          searchHistory: [],
        },
        tombstones: [],
      }
    );
    assert.strictEqual(
      'malSettings' in legacyMerge.state.sharedSettings,
      false,
      'Payload legacy privi di malSettings non devono fabbricare la chiave in sharedSettings'
    );

    const normalizedFromRemote = mergeLocalAndRemote(
      {
        favorites: [],
        continueWatching: [],
        watchHistory: [],
        watchProgress: [],
        sharedSettings: {
          malSettings: normalizeMalSettings({ autoSyncMode: 'off', watchingThresholdEpisodes: 3 }),
        },
        searchHistory: [],
      },
      {
        serverTime: 9100,
        deltas: {
          favorites: [],
          continueWatching: [],
          watchHistory: [],
          watchProgress: [],
          sharedSettings: {
            malSettings: {
              autoSyncOnComplete: true,
              watchingThresholdEnabled: true,
              watchingThresholdEpisodes: 99, // clamps to MAX (24)
              audioPreference: 'ita',
            } as any,
          },
          searchHistory: [],
        },
        tombstones: [],
      },
      [],
      {
        sharedSettings: {
          malSettings: {
            autoSyncMode: 'completed_only',
            watchingThresholdEpisodes: 6,
          },
        },
      }
    );
    const mergedMalSettings = normalizedFromRemote.state.sharedSettings.malSettings as
      | { autoSyncMode?: string; watchingThresholdEpisodes?: number }
      | undefined;
    assert.strictEqual(
      mergedMalSettings?.autoSyncMode,
      'completed_only',
      'Mutazione locale pendente sharedSettings.malSettings deve prevalere sul remoto'
    );
    assert.strictEqual(
      mergedMalSettings?.watchingThresholdEpisodes,
      6
    );
    const remoteClampCheck = normalizeMalSettings({
      autoSyncOnComplete: true,
      watchingThresholdEnabled: true,
      watchingThresholdEpisodes: 99,
      audioPreference: 'invalid' as any,
    });
    assert.strictEqual(remoteClampCheck.autoSyncMode, 'episodes');
    assert.strictEqual(remoteClampCheck.watchingThresholdEpisodes, 24);
    assert.strictEqual(remoteClampCheck.audioPreference, 'ask');

    // saveMalSettings mutation scoping & anti-loop guard
    resetMalTestEnvironment();
    saveMalSettings({ autoSyncMode: 'completed_only' }, 'local');
    assert.strictEqual(
      AppStorage.getPendingSyncMutations().sharedSettings,
      undefined,
      'saveMalSettings in scope local non deve registrare mutazioni KuroSync'
    );
    AppStorage.setString(StorageKeys.SYNC_SERVER_URL, 'https://kurosync.test');
    AppStorage.setString(StorageKeys.SYNC_DEVICE_TOKEN, 'dev-scope-tok');
    AppStorage.setString(StorageKeys.SYNC_PROFILE_ID, 'prof-1');
    let observedSettingsEvents = 0;
    const unsubSettings = addMalSettingsListener(() => {
      observedSettingsEvents += 1;
    });
    saveMalSettings({ autoSyncMode: 'episodes', watchingThresholdEnabled: true, watchingThresholdEpisodes: 5 }, 'prof-1');
    SyncManager.cancelAutoSync();
    assert.strictEqual(
      AppStorage.getPendingSyncMutations().sharedSettings?.malSettings?.autoSyncMode,
      'episodes',
      'saveMalSettings locale nello scope attivo connesso deve registrare sharedSettings.malSettings'
    );
    AppStorage.clearPendingSyncMutations();
    const beforeRemoteEvents = observedSettingsEvents;
    saveMalSettings({ autoSyncMode: 'completed_only', audioPreference: 'ita' }, 'prof-1', true);
    assert.strictEqual(
      AppStorage.getPendingSyncMutations().sharedSettings,
      undefined,
      'saveMalSettings con isRemoteSync=true non deve emettere mutazioni pendenti (zero loop)'
    );
    assert(observedSettingsEvents > beforeRemoteEvents, 'saveMalSettings con isRemoteSync=true deve notificare i listener UI');
    unsubSettings();

    // 12c. AppStorage tombstone variants ('default', 'malAuth', 'malauth') & deletion ordering
    AppStorage.clearKnownTombstones();
    AppStorage.clearPendingSyncMutations();
    AppStorage.clearPendingSyncDeletions();

    AppStorage.recordSyncDeletions([{ type: 'mal_auth', key: 'malAuth', deletedAt: 20000 }]);
    AppStorage.recordKnownTombstones([{ type: 'mal_auth', key: 'malauth', deletedAt: 20000 }]);

    AppStorage.recordSyncMutation('malAuth', {
      clientId: TEST_CLIENT_ID,
      accessToken: 'stale-acc',
      refreshToken: 'stale-ref',
      expiresAt: 99999,
      tokenType: 'Bearer',
      updatedAt: 15000,
    });
    assert.strictEqual(
      AppStorage.getPendingSyncMutations().malAuth,
      undefined,
      'recordSyncMutation(malAuth) con updatedAt <= tombstone malAuth/malauth deve essere scartata'
    );

    AppStorage.recordSyncMutation('malAuth', {
      clientId: TEST_CLIENT_ID,
      accessToken: 'fresh-acc',
      refreshToken: 'fresh-ref',
      expiresAt: 99999,
      tokenType: 'Bearer',
      updatedAt: 25000,
    });
    assert(AppStorage.getPendingSyncMutations().malAuth, 'Re-login > tombstone deve essere accettato');
    assert.strictEqual(
      AppStorage.getKnownTombstones().some((t) => t.type === 'mal_auth'),
      false,
      'Re-login malAuth deve ripulire tutte le varianti mal_auth da SYNC_KNOWN_TOMBSTONES'
    );
    assert.strictEqual(
      AppStorage.getPendingSyncDeletions().some((d) => d.type === 'mal_auth'),
      false,
      'Re-login malAuth deve ripulire tutte le varianti mal_auth da SYNC_PENDING_DELETIONS'
    );

    // Older deletion must NOT erase newer pending re-login
    AppStorage.recordSyncDeletions([{ type: 'mal_auth', key: 'default', deletedAt: 22000 }]);
    assert(
      AppStorage.getPendingSyncMutations().malAuth?.accessToken === 'fresh-acc',
      'recordSyncDeletions più vecchio della mutation malAuth non deve cancellarla'
    );
    AppStorage.recordSyncDeletions([{ type: 'mal_auth', key: 'default', deletedAt: 30000 }]);
    assert.strictEqual(
      AppStorage.getPendingSyncMutations().malAuth,
      undefined,
      'recordSyncDeletions >= updatedAt deve cancellare pendingMutations.malAuth'
    );

    // 12d. Full SyncManager + MalAuthService E2E with stateful _kurosync_ref mock server
    resetMalTestEnvironment();
    const originalFetch = globalThis.fetch;

    type MockServerProfileState = {
      id: string;
      name: string;
      malAuth: any | null;
      malServerUpdatedAt: number;
      sharedSettings: Record<string, any>;
      sharedSettingsUpdatedAt: number;
      tombstones: Array<{ type: string; key: string; deletedAt: number; serverDeletedAt: number }>;
    };

    const serverProfiles = new Map<string, MockServerProfileState>([
      [
        'prof-1',
        {
          id: 'prof-1',
          name: 'Marco',
          malAuth: null,
          malServerUpdatedAt: 0,
          sharedSettings: {},
          sharedSettingsUpdatedAt: 0,
          tombstones: [],
        },
      ],
      [
        'prof-2',
        {
          id: 'prof-2',
          name: 'Giulia',
          malAuth: null,
          malServerUpdatedAt: 0,
          sharedSettings: {},
          sharedSettingsUpdatedAt: 0,
          tombstones: [],
        },
      ],
    ]);
    const sessionBindings = new Map<string, string>([
      ['devA-tok', 'prof-1'],
      ['devB-tok', 'prof-1'],
    ]);
    const capturedPushPayloads: Array<{ profileId: string; payload: any }> = [];
    let legacyServerMode = false;
    let mockClock = 1_750_000_000_000;

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const urlStr = typeof input === 'string' ? input : input.toString();
      const parsedUrl = new URL(urlStr);
      const authHeader = (init?.headers as Record<string, string> | undefined)?.Authorization || '';
      const token = authHeader.replace(/^Bearer\s+/i, '').trim();
      const jsonBody = init?.body ? JSON.parse(String(init.body)) : {};

      if (parsedUrl.pathname === '/api/auth/device-login') {
        const pid = jsonBody.profileId || 'prof-1';
        const prof = serverProfiles.get(pid) || serverProfiles.get('prof-1')!;
        const tok = jsonBody.deviceName === 'DevB' ? 'devB-tok' : 'devA-tok';
        sessionBindings.set(tok, prof.id);
        return new Response(
          JSON.stringify({
            ok: true,
            deviceToken: tok,
            deviceId: tok === 'devB-tok' ? 'dev-b' : 'dev-a',
            profile: { id: prof.id, name: prof.name },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (parsedUrl.pathname === '/api/auth/switch-profile') {
        const targetId = jsonBody.profileId;
        const prof = serverProfiles.get(targetId);
        if (!prof) return new Response(JSON.stringify({ error: 'Not found' }), { status: 404 });
        if (token) sessionBindings.set(token, prof.id);
        return new Response(
          JSON.stringify({ ok: true, profileId: prof.id, profile: { id: prof.id, name: prof.name, avatarColor: '#E50914' } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (parsedUrl.pathname === '/api/auth/logout') {
        return new Response(JSON.stringify({ ok: true, message: 'Logged out' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (parsedUrl.pathname === '/api/auth/exchange') {
        const pid = sessionBindings.get(jsonBody.token) || 'prof-1';
        return new Response(
          JSON.stringify({
            ok: true,
            deviceToken: jsonBody.token,
            deviceId: jsonBody.token === 'devB-tok' ? 'dev-b' : 'dev-a',
            profileId: pid,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (parsedUrl.pathname === '/api/profiles') {
        return new Response(
          JSON.stringify({
            ok: true,
            profiles: Array.from(serverProfiles.values()).map((p) => ({
              id: p.id,
              name: p.name,
              avatarColor: '#E50914',
            })),
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (parsedUrl.pathname === '/api/sync/pull') {
        const pid = sessionBindings.get(token) || 'prof-1';
        const prof = serverProfiles.get(pid)!;
        const since = Number(parsedUrl.searchParams.get('since') || 0);
        const now = ++mockClock;
        const malDelta =
          prof.malAuth && (since <= 0 || prof.malServerUpdatedAt > since || prof.malAuth.updatedAt > since)
            ? prof.malAuth
            : null;
        const activeTombs = prof.tombstones
          .filter((t) => since <= 0 || t.serverDeletedAt > since || t.deletedAt > since)
          .map((t) => ({ type: t.type, key: t.key, deletedAt: t.deletedAt }));
        const sharedDelta =
          Object.keys(prof.sharedSettings).length > 0 && (since <= 0 || prof.sharedSettingsUpdatedAt > since)
            ? prof.sharedSettings
            : {};
        const deltas: any = {
          favorites: [],
          continueWatching: [],
          watchHistory: [],
          watchProgress: [],
          sharedSettings: sharedDelta,
          searchHistory: [],
        };
        if (!legacyServerMode) {
          deltas.malAuth = malDelta;
        }
        return new Response(
          JSON.stringify({
            serverTime: now,
            profile: { id: prof.id, name: prof.name },
            deltas,
            tombstones: activeTombs,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (parsedUrl.pathname === '/api/sync/push') {
        const pid = sessionBindings.get(token) || 'prof-1';
        const prof = serverProfiles.get(pid)!;
        const now = ++mockClock;
        capturedPushPayloads.push({ profileId: pid, payload: jsonBody });

        if (legacyServerMode) {
          if (Array.isArray(jsonBody.deletions) && jsonBody.deletions.some((d: any) => d.type === 'mal_auth')) {
            return new Response(JSON.stringify({ error: 'SQLITE_CONSTRAINT' }), { status: 500 });
          }
        }

        if (Array.isArray(jsonBody.deletions)) {
          for (const del of jsonBody.deletions) {
            if (del.type === 'mal_auth') {
              const delKey = del.key || 'default';
              const delAt = typeof del.deletedAt === 'number' ? del.deletedAt : now;
              prof.tombstones = prof.tombstones.filter((t) => !(t.type === 'mal_auth' && t.key === delKey));
              prof.tombstones.push({ type: 'mal_auth', key: delKey, deletedAt: delAt, serverDeletedAt: now });
              if (prof.malAuth && (prof.malAuth.updatedAt || 0) <= delAt) {
                prof.malAuth = null;
                prof.malServerUpdatedAt = 0;
              }
            }
          }
        }

        if (jsonBody.sharedSettings && typeof jsonBody.sharedSettings === 'object' && Object.keys(jsonBody.sharedSettings).length > 0) {
          prof.sharedSettings = {
            ...prof.sharedSettings,
            ...jsonBody.sharedSettings,
          };
          prof.sharedSettingsUpdatedAt = now;
        }

        if (jsonBody.malAuth && typeof jsonBody.malAuth === 'object') {
          const incoming = jsonBody.malAuth;
          if (!incoming.clientId || !incoming.accessToken || !incoming.refreshToken) {
            return new Response(JSON.stringify({ error: 'Invalid malAuth' }), { status: 400 });
          }
          const incomingAt = typeof incoming.updatedAt === 'number' ? incoming.updatedAt : now;
          const maxTomb = prof.tombstones
            .filter((t) => t.type === 'mal_auth')
            .reduce((mx, t) => Math.max(mx, t.deletedAt), -1);
          if (maxTomb < 0 || incomingAt > maxTomb) {
            prof.tombstones = prof.tombstones.filter((t) => t.type !== 'mal_auth');
            if (!prof.malAuth || incomingAt >= (prof.malAuth.updatedAt || 0)) {
              prof.malAuth = { ...incoming, profileId: pid, updatedAt: incomingAt };
              prof.malServerUpdatedAt = Math.max(now, incomingAt);
            }
          }
        }

        return new Response(JSON.stringify({ ok: true, serverTime: now, appliedCount: 1 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      throw new Error(`Unexpected fetch URL in E2E mock: ${urlStr}`);
    }) as typeof fetch;

    try {
      // Save an unlinked 'local' MAL user BEFORE connecting KuroSync
      setStoredMalClientId(TEST_CLIENT_ID, 'local');
      AppStorage.setObject(getMalScopedKey(StorageKeys.MAL_AUTH_SESSION, 'local'), {
        accessToken: 'local-preserve-acc',
        refreshToken: 'local-preserve-ref',
        expiresAt: mockClock + 3_600_000,
        tokenType: 'Bearer',
        username: 'local_safe_user',
        updatedAt: mockClock,
      });

      // Helper to simulate switching between Device A and Device B clean MMKV states
      const snapshotDeviceState = (): Record<string, string | undefined> => {
        const out: Record<string, string | undefined> = {};
        const keys = [
          StorageKeys.SYNC_SERVER_URL,
          'sync.server_url_backup',
          StorageKeys.SYNC_DEVICE_TOKEN,
          StorageKeys.SYNC_DEVICE_ID,
          StorageKeys.SYNC_PROFILE_ID,
          StorageKeys.SYNC_PROFILE_NAME,
          StorageKeys.SYNC_LAST_TIMESTAMP,
          'sync.last_timestamp.prof-1',
          'sync.last_timestamp.prof-2',
          StorageKeys.SYNC_PENDING_MUTATIONS,
          StorageKeys.SYNC_PENDING_DELETIONS,
          StorageKeys.SYNC_KNOWN_TOMBSTONES,
          StorageKeys.SYNC_SERVER_SUPPORTS_MAL_AUTH,
          StorageKeys.SYNC_IS_ENABLED,
          getMalScopedKey(StorageKeys.MAL_CLIENT_ID, 'prof-1'),
          getMalScopedKey(StorageKeys.MAL_AUTH_SESSION, 'prof-1'),
          getMalScopedKey(StorageKeys.MAL_SETTINGS, 'prof-1'),
          getMalScopedKey(StorageKeys.MAL_CLIENT_ID, 'prof-2'),
          getMalScopedKey(StorageKeys.MAL_AUTH_SESSION, 'prof-2'),
          getMalScopedKey(StorageKeys.MAL_SETTINGS, 'prof-2'),
        ];
        for (const k of keys) {
          out[k] = AppStorage.getString(k);
        }
        return out;
      };
      const restoreDeviceState = (snap: Record<string, string | undefined>): void => {
        for (const [k, v] of Object.entries(snap)) {
          if (v === undefined) AppStorage.remove(k);
          else AppStorage.setString(k, v);
        }
        MalAuthService.handleSyncScopeChanged();
        MalSyncService.handleSyncScopeChanged();
      };

      // Device A connects to KuroSync prof-1 ("Marco") -> links MAL -> pushes malAuth ONLY
      const connA = await SyncManager.loginDeviceWithProfile({
        serverUrl: 'https://kurosync.test',
        password: 'master-pass',
        profileId: 'prof-1',
        profileName: 'Marco',
      });
      assert.strictEqual(connA.ok, true);
      SyncManager.cancelAutoSync();

      setStoredMalClientId(TEST_CLIENT_ID);
      MalAuthService.setHttpClientForTest({
        post: async (_url: string, body: string) => {
          const form = new URLSearchParams(body);
          const grantType = form.get('grant_type');
          if (grantType === 'refresh_token') {
            return {
              data: {
                access_token: 'devA-rotated-acc',
                refresh_token: 'devA-rotated-ref',
                expires_in: 3600,
                token_type: 'Bearer',
              },
            };
          }
          return {
            data: {
              access_token: 'devA-initial-acc',
              refresh_token: 'devA-initial-ref',
              expires_in: 10, // short expiry so next check / force refresh can test rotation
              token_type: 'Bearer',
            },
          };
        },
        get: async () => ({
          data: { id: 777, name: 'devA_mal', picture: 'https://cdn.example/a.png' },
        }),
      } as any);
      (WebBrowser as any).setMockOpenAuthSessionHandler(async (authUrl: string) => {
        const stateParam = new URL(authUrl).searchParams.get('state');
        return { type: 'success', url: `kurotv://mal-callback?code=codeA&state=${stateParam}` };
      });

      const loginDevA = await MalAuthService.startLogin(TEST_CLIENT_ID);
      assert.strictEqual(loginDevA.ok, true);
      saveMalSettings({
        autoSyncMode: 'completed_only',
        watchingThresholdEnabled: true,
        watchingThresholdEpisodes: 7,
        audioPreference: 'ita',
      });
      saveMalListCache({
        updatedAt: mockClock,
        watching: [{ malId: 1, title: 'Local Only', watchedEpisodes: 1, numEpisodes: 12, status: 'watching', score: 8, updatedAt: '' }],
        plan_to_watch: [],
        completed: [],
      });
      addMalIgnoredAnimeIds(['anime-local-9999']);
      SyncManager.cancelAutoSync();
      const pushDevA = await SyncManager.pushPending(true);
      assert.strictEqual(pushDevA.ok, true, 'Device A deve fare push di malAuth e sharedSettings.malSettings su prof-1');

      const pushedA = capturedPushPayloads[capturedPushPayloads.length - 1];
      assert.strictEqual(pushedA.payload.malAuth?.accessToken, 'devA-initial-acc');
      assert.strictEqual(pushedA.payload.malAuth?.username, 'devA_mal');
      assert.strictEqual(pushedA.payload.sharedSettings?.malSettings?.autoSyncMode, 'completed_only');
      assert.strictEqual(pushedA.payload.sharedSettings?.malSettings?.watchingThresholdEnabled, true);
      assert.strictEqual(pushedA.payload.sharedSettings?.malSettings?.watchingThresholdEpisodes, 7);
      assert.strictEqual(pushedA.payload.sharedSettings?.malSettings?.audioPreference, 'ita');
      assert.strictEqual(
        'malSettings' in AppStorage.getSettings(),
        false,
        'AppStorage.getSettings() (APP_SETTINGS) non deve duplicare malSettings'
      );
      assert(!('malListCache' in pushedA.payload), 'Payload push non deve mai contenere liste MAL');
      assert(!('malWatchedHighwater' in pushedA.payload), 'Payload push non deve mai contenere highwater MAL');
      assert(!('malIdMap' in pushedA.payload), 'Payload push non deve mai contenere idMap MAL');
      assert(!('malPendingUpdates' in pushedA.payload), 'Payload push non deve mai contenere coda MAL');
      assert(!('malIgnoredAnimeIds' in pushedA.payload), 'Payload push non deve mai contenere anime ignorati MAL');

      // Snapshot Device A, wipe sync/profile storage to simulate fresh Device B connecting to prof-1
      const snapA = snapshotDeviceState();
      restoreDeviceState(Object.fromEntries(Object.keys(snapA).map((k) => [k, undefined])));

      // Simulate Device B using loginWithToken for prof-1 (already linked on server by DevA)
      const connB = await SyncManager.connectWithToken('https://kurosync.test', 'devB-tok', 'prof-1', 'Marco');
      assert.strictEqual(connB.ok, true);
      SyncManager.cancelAutoSync();
      assert.strictEqual(MalAuthService.isConnected(), true, 'Device B su prof-1 deve idratarsi automaticamente con account MAL di DevA');
      assert.strictEqual(MalAuthService.getStatus().username, 'devA_mal');
      assert.strictEqual(MalAuthService.getSession()?.accessToken, 'devA-initial-acc');
      const devBMalSettings = getMalSettings('prof-1');
      assert.strictEqual(devBMalSettings.autoSyncMode, 'completed_only', 'Bootstrap since=0 deve idratare malSettings remote senza sovrascriverle coi default');
      assert.strictEqual(devBMalSettings.watchingThresholdEpisodes, 7);
      assert.strictEqual(devBMalSettings.audioPreference, 'ita');
      assert.strictEqual(
        AppStorage.getPendingSyncMutations().sharedSettings,
        undefined,
        'Applicazione malSettings remote su Device B non deve generare loop di mutazioni'
      );
      assert.strictEqual(
        serverProfiles.get('prof-1')?.sharedSettings?.malSettings?.autoSyncMode,
        'completed_only',
        'Bootstrap Device B non deve sovrascrivere le impostazioni remote già sul server'
      );

      // Incremental pull when deltas.malAuth === null (unchanged since watermark) preserves DevB session
      const incPullB = await SyncManager.pullDelta();
      assert.strictEqual(incPullB.ok, true);
      assert.strictEqual(MalAuthService.getSession()?.accessToken, 'devA-initial-acc', 'Incremental pull null senza tombstone deve preservare sessione MAL');

      const snapB = snapshotDeviceState();

      // Switch back to Device A: perform forced token refresh -> pushes rotated token -> Device B pulls it via LWW
      restoreDeviceState(snapA);
      // Ensure refresh timestamp strictly advances past initial login timestamp
      await new Promise((r) => setTimeout(r, 15));
      const refreshedTokA = await MalAuthService.getValidAccessToken(true);
      assert.strictEqual(refreshedTokA, 'devA-rotated-acc');
      SyncManager.cancelAutoSync();
      await SyncManager.pushPending(true);
      const snapAAfterRefresh = snapshotDeviceState();

      restoreDeviceState(snapB);
      await SyncManager.pullDelta();
      assert.strictEqual(
        MalAuthService.getSession()?.accessToken,
        'devA-rotated-acc',
        'Device B deve adottare il refresh token ruotato da Device A via LWW'
      );

      // Token refresh 500/offline preserves session; 400 invalid_grant clears local only without tombstone
      const snapBBeforeRevokeCheck = snapshotDeviceState();
      MalAuthService.setHttpClientForTest({
        post: async () => {
          const e: any = new Error('Server 503');
          e.response = { status: 503, data: { error: 'temporarily_unavailable' } };
          throw e;
        },
      } as any);
      await assert.rejects(() => MalAuthService.getValidAccessToken(true), (e: any) => e instanceof MalAuthError && !e.isRevoked);
      assert.strictEqual(MalAuthService.isConnected(), true, 'Errore 503 su refresh MAL non deve sloggare localmente');

      MalAuthService.setHttpClientForTest({
        post: async () => {
          const e: any = new Error('Invalid grant');
          e.response = { status: 400, data: { error: 'invalid_grant' } };
          throw e;
        },
      } as any);
      await assert.rejects(() => MalAuthService.getValidAccessToken(true), (e: any) => e instanceof MalAuthError && e.isRevoked);
      assert.strictEqual(MalAuthService.isConnected(), false, '400 invalid_grant deve invalidare solo localmente');
      assert.strictEqual(
        AppStorage.getPendingSyncDeletions().some((d) => d.type === 'mal_auth'),
        false,
        'invalid_grant locale non deve emettere tombstone mal_auth distruttivo verso altri device'
      );

      // Restore valid Device B and test explicit logout on Device A -> propagates tombstone to Device B
      restoreDeviceState(snapBBeforeRevokeCheck);
      const snapBValid = snapshotDeviceState();

      restoreDeviceState(snapAAfterRefresh);
      await new Promise((r) => setTimeout(r, 15));
      MalAuthService.logout();
      SyncManager.cancelAutoSync();
      await SyncManager.pushPending(true);
      assert.strictEqual(serverProfiles.get('prof-1')?.malAuth, null, 'Push logout A deve cancellare mal_auth su server');

      restoreDeviceState(snapBValid);
      await SyncManager.pullDelta();
      assert.strictEqual(
        MalAuthService.isConnected(),
        false,
        'Pull del tombstone mal_auth su Device B deve sloggare Device B'
      );

      // Re-login on Device B -> clears tombstone -> propagates to Device A!
      await new Promise((r) => setTimeout(r, 15));
      MalAuthService.setHttpClientForTest({
        post: async () => ({
          data: { access_token: 'devB-relogin-acc', refresh_token: 'devB-relogin-ref', expires_in: 3600, token_type: 'Bearer' },
        }),
        get: async () => ({
          data: { id: 888, name: 'devB_relogin', picture: 'https://cdn.example/b.png' },
        }),
      } as any);
      (WebBrowser as any).setMockOpenAuthSessionHandler(async (authUrl: string) => {
        const stateParam = new URL(authUrl).searchParams.get('state');
        return { type: 'success', url: `kurotv://mal-callback?code=codeB&state=${stateParam}` };
      });
      const reloginRes = await MalAuthService.startLogin(TEST_CLIENT_ID);
      assert.strictEqual(reloginRes.ok, true);
      SyncManager.cancelAutoSync();

      // SwitchProfile pre-switch flush test: right after prof-2 links MAL, switching before debounce pushes prof-2!
      const switchedToP2 = await SyncManager.switchProfile('prof-2', 'Giulia');
      assert.strictEqual(switchedToP2, true);
      assert.strictEqual(serverProfiles.get('prof-1')?.malAuth?.username, 'devB_relogin', 'switchProfile deve fare flush best-effort di prof-1 prima del cambio');
      assert.strictEqual(MalAuthService.isConnected(), false, 'prof-2 non deve ereditare malAuth o tombstones da prof-1');

      // Link different MAL account on prof-2 -> immediately switch back to prof-1 without manual push
      MalAuthService.setHttpClientForTest({
        post: async () => ({
          data: { access_token: 'p2-acc', refresh_token: 'p2-ref', expires_in: 3600, token_type: 'Bearer' },
        }),
        get: async () => ({
          data: { id: 202, name: 'giulia_profile_mal' },
        }),
      } as any);
      const loginP2 = await MalAuthService.startLogin(TEST_CLIENT_ID);
      assert.strictEqual(loginP2.ok, true);
      saveMalSettings({
        autoSyncMode: 'episodes',
        watchingThresholdEnabled: false,
        watchingThresholdEpisodes: 2,
        audioPreference: 'sub',
      });
      SyncManager.cancelAutoSync();

      const switchedBackToP1 = await SyncManager.switchProfile('prof-1', 'Marco');
      assert.strictEqual(switchedBackToP1, true);
      assert.strictEqual(MalAuthService.getStatus().username, 'devB_relogin', 'Ritornando a prof-1 si ripristina l account MAL di prof-1');
      assert.strictEqual(getMalSettings('prof-1').audioPreference, 'ita', 'prof-1 deve preservare le proprie impostazioni MAL');
      assert.strictEqual(serverProfiles.get('prof-2')?.malAuth?.username, 'giulia_profile_mal', 'prof-2 deve aver salvato il proprio account MAL su server');
      assert.strictEqual(serverProfiles.get('prof-2')?.sharedSettings?.malSettings?.audioPreference, 'sub', 'prof-2 deve aver salvato le proprie impostazioni MAL su server');

      // SyncManager.disconnect() wipes synced prof-1 tokens & returns cleanly to untouched 'local' scope
      await SyncManager.disconnect();
      assert.strictEqual(getActiveMalProfileScope(), 'local');
      assert.strictEqual(MalAuthService.getStatus().username, 'local_safe_user', 'Disconnect KuroSync deve ripristinare scope local intatto');
      assert.strictEqual(
        AppStorage.getObject(getMalScopedKey(StorageKeys.MAL_AUTH_SESSION, 'prof-1')),
        null,
        'Disconnect KuroSync deve rimuovere la sessione MAL synced di prof-1'
      );

      // Legacy server (without 'malAuth' in deltas) compatibility: never push malAuth or 'mal_auth' tombstone
      legacyServerMode = true;
      await SyncManager.connectWithToken('https://legacy-kurosync.test', 'devA-tok', 'prof-1', 'Marco');
      SyncManager.cancelAutoSync();
      assert.strictEqual(
        AppStorage.getSyncServerSupportsMalAuth('https://legacy-kurosync.test'),
        false,
        'Server legacy senza chiave malAuth deve impostare capability flag a false'
      );
      setStoredMalClientId(TEST_CLIENT_ID);
      const loginLegacy = await MalAuthService.startLogin(TEST_CLIENT_ID);
      assert.strictEqual(loginLegacy.ok, true);
      SyncManager.cancelAutoSync();
      MalAuthService.logout();
      SyncManager.cancelAutoSync();
      const beforeLegacyPushLen = capturedPushPayloads.length;
      const legacyPushRes = await SyncManager.pushPending(false);
      assert.strictEqual(legacyPushRes.ok, true, 'Push verso server legacy deve filtrare mal_auth senza fallire 500');
      assert.strictEqual(
        capturedPushPayloads.length,
        beforeLegacyPushLen,
        'Nessuna richiesta push inutile se il server legacy non supporta mal_auth'
      );
      assert(
        AppStorage.getPendingSyncDeletions().some((d) => d.type === 'mal_auth'),
        'La deletion mal_auth resta preservata finché il server non viene aggiornato'
      );

      // -------------------------------------------------------------------------
      // 12. Rimozione dalla coda MAL (senza ignorare la serie) & Auto-Sync Ep 9 / Retry Auth
      // -------------------------------------------------------------------------
      resetMalTestEnvironment();
      setStoredMalClientId(TEST_CLIENT_ID);
      AppStorage.setObject(StorageKeys.MAL_AUTH_SESSION, {
        accessToken: 'queue-tok',
        refreshToken: 'queue-ref',
        expiresAt: Date.now() + 3600_000,
        tokenType: 'Bearer',
        username: 'queue_user',
      });
      saveMalSettings({
        autoSyncMode: 'episodes',
        watchingThresholdEnabled: true,
        watchingThresholdEpisodes: 3,
      });

      // 12a. Accidental Ep 1 watch -> removeProposalFromQueue clears it without ignoring the series
      recordAnimeMalMapping(
        makeFakeDetail({ id: 'accidental.1', title: 'Accidental Show', malId: 91001, totalEpisodes: 12 })
      );
      AppStorage.saveWatchProgress({
        animeId: 'accidental.1',
        episodeId: 'acc-ep-1',
        episodeNumber: 1,
        animeTitle: 'Accidental Show',
        currentTime: 1380,
        duration: 1440,
        totalEpisodes: 12,
        nextEpisode: { id: 'acc-ep-2', number: 2 },
      });
      let qDiff = computeLocalAppToMalDiffSnapshot({
        watching: [],
        plan_to_watch: [],
        completed: [],
        updatedAt: Date.now(),
      });
      const accProp = qDiff.proposals.find((p) => p.malId === 91001);
      assert(accProp, 'Episodio accidentale deve comparire nella diff MAL');

      const removedAcc = MalSyncService.removeProposalFromQueue(accProp!);
      assert.strictEqual(removedAcc, true, 'removeProposalFromQueue deve rimuovere i progressi locali');
      assert.strictEqual(
        getMalIgnoredAnimeIds().includes('accidental.1'),
        false,
        'La serie non deve essere aggiunta alla lista Ignorati'
      );
      qDiff = computeLocalAppToMalDiffSnapshot({
        watching: [],
        plan_to_watch: [],
        completed: [],
        updatedAt: Date.now(),
      });
      assert.strictEqual(
        qDiff.proposals.find((p) => p.malId === 91001),
        undefined,
        'Dopo la rimozione dalla coda la proposta non deve più riapparire'
      );

      // Re-watching Ep 1 genuinely later MUST reappear cleanly
      AppStorage.saveWatchProgress({
        animeId: 'accidental.1',
        episodeId: 'acc-ep-1',
        episodeNumber: 1,
        animeTitle: 'Accidental Show',
        currentTime: 1390,
        duration: 1440,
        totalEpisodes: 12,
      });
      qDiff = computeLocalAppToMalDiffSnapshot({
        watching: [],
        plan_to_watch: [],
        completed: [],
        updatedAt: Date.now(),
      });
      assert(qDiff.proposals.find((p) => p.malId === 91001), 'Nuova visione successiva deve rientrare in coda');

      // 12b. Watching Ep 8 on MAL + accidental Ep 9 -> removeProposalFromQueue caps at 8 and clears session dedup
      recordAnimeMalMapping(
        makeFakeDetail({ id: 'ep9-series.1', title: 'Ep9 Series', malId: 91002, totalEpisodes: 12 })
      );
      AppStorage.saveWatchProgress({
        animeId: 'ep9-series.1',
        episodeId: 'ep9-8',
        episodeNumber: 8,
        currentTime: 1380,
        duration: 1440,
        totalEpisodes: 12,
      });
      AppStorage.saveWatchProgress({
        animeId: 'ep9-series.1',
        episodeId: 'ep9-9',
        episodeNumber: 9,
        currentTime: 1380,
        duration: 1440,
        totalEpisodes: 12,
      });
      const ep9Lists = {
        watching: [
          makeFakeMalEntry({ malId: 91002, title: 'Ep9 Series', status: 'watching', watchedEpisodes: 8, numEpisodes: 12 }),
        ],
        plan_to_watch: [],
        completed: [],
        updatedAt: Date.now(),
      };
      saveMalListCache(ep9Lists);
      const ep9Prop = computeLocalAppToMalDiffSnapshot(ep9Lists).proposals.find((p) => p.malId === 91002);
      assert(ep9Prop && ep9Prop.currentMalEpisodes === 8 && ep9Prop.targetEpisodes === 9);
      MalSyncService.removeProposalFromQueue(ep9Prop!);
      assert.strictEqual(
        AppStorage.getMalWatchedHighwaterForAnime('ep9-series.1'),
        8,
        'Highwater deve essere riallineato a currentMalEpisodes (8)'
      );
      assert.strictEqual(
        computeLocalAppToMalDiffSnapshot(ep9Lists).proposals.find((p) => p.malId === 91002),
        undefined,
        'Ep 9 accidentale deve scomparire dalla diff MAL'
      );

      // 12c. Auto-sync Ep 9 with threshold 3 (and auth_error must NOT poison dedupKey)
      let ep9PatchHits = 0;
      let forceAuthErrorOnce = true;
      MalClient.setAxiosInstanceForTest({
        request: async (cfg: any) => {
          if (forceAuthErrorOnce) {
            forceAuthErrorOnce = false;
            const e: any = new Error('Token expired');
            e.response = { status: 401, data: { error: 'invalid_token' } };
            throw e;
          }
          ep9PatchHits++;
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
      MalAuthService.setHttpClientForTest({
        post: async () => {
          const e: any = new Error('Unauthorized');
          e.response = { status: 401, data: { error: 'invalid_grant' } };
          throw e;
        },
      } as any);

      const authErrEp9 = await MalSyncService.maybeAutoSyncOnEpisodeComplete({
        animeId: 'ep9-series.1',
        malId: 91002,
        episodeNumber: 9,
        title: 'Ep9 Series',
        totalEpisodes: 12,
      });
      assert.strictEqual(authErrEp9.status, 'auth_error');

      // Re-restore session after auth failure and retry Ep 9 -> MUST NOT be deduped
      AppStorage.setObject(StorageKeys.MAL_AUTH_SESSION, {
        accessToken: 'queue-tok-2',
        refreshToken: 'queue-ref-2',
        expiresAt: Date.now() + 3600_000,
        tokenType: 'Bearer',
        username: 'queue_user',
        updatedAt: Date.now(),
      });
      const syncedEp9 = await MalSyncService.maybeAutoSyncOnEpisodeComplete({
        animeId: 'ep9-series.1',
        malId: 91002,
        episodeNumber: 9,
        title: 'Ep9 Series',
        totalEpisodes: 12,
      });
      assert.strictEqual(syncedEp9.status, 'synced', 'Ep 9 con soglia 3 deve sincronizzarsi automaticamente');
      assert.strictEqual(syncedEp9.targetEpisodes, 9);
      assert.strictEqual(ep9PatchHits, 1);

      // Static UI/Parser checks for new controls & completion alignment
      const diffModalSrc = fs.readFileSync(path.join(projectRoot, 'src/components/mal/MalSyncDiffModal.tsx'), 'utf-8');
      assert(
        diffModalSrc.includes('removeProposalFromQueue') &&
          diffModalSrc.includes('trash-outline') &&
          diffModalSrc.includes('RIMUOVI DALLA CODA MAL'),
        'MalSyncDiffModal deve esporre il pulsante rimuovi dalla coda accanto a Ignora con ConfirmModal'
      );
      assert(
        malSettingsModalSrc.includes("autoSyncMode === 'off' ? { autoSyncMode: 'episodes' }"),
        'MalSettingsModal deve attivare automaticamente modalità episodi se si abilita la soglia da OFF'
      );
      const updatedPlayerSrc = fs.readFileSync(path.join(projectRoot, 'app/player/[id].tsx'), 'utf-8');
      assert(
        updatedPlayerSrc.includes('triggerMalAutoSyncIfCompleted') &&
          updatedPlayerSrc.includes('pct >= 90'),
        'VideoPlayer deve allineare soglia completamento 90% (round) e gestire il retry/resolution differita di malId'
      );
      const detailParserSrc = fs.readFileSync(
        path.join(projectRoot, 'src/services/scraper/parsers/detail.parser.ts'),
        'utf-8'
      );
      assert(
        detailParserSrc.includes("a[href*='myanimelist.net/anime/']"),
        'detail.parser deve avere fallback selettore link MyAnimeList'
      );
    } finally {
      SyncManager.cancelAutoSync();
      SyncManager.stopPeriodicSync();
      globalThis.fetch = originalFetch;
    }

  } finally {
    resetMalTestEnvironment();
  }
}
