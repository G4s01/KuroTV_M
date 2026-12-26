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
  normalizePlayerTapDelayMs,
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

export async function runProfilesDeeplinksResilienceTests(): Promise<void> {
  // -----------------------------------------------------------------------------
  // [40/40] Verifica Creazione Profili In-App, Sync Device ID & Gestione Accessi Web/Dispositivi
  // -----------------------------------------------------------------------------
  console.log('\n[40/40] Verifica Creazione Profili In-App, SYNC_DEVICE_ID & Gestione Accessi Web/Dispositivi...');

  // 1. Verifica export componenti & palette OLED 8 colori
  assert(
    typeof SyncDevicesCard === 'function' || typeof SyncDevicesCard === 'object',
    'SyncDevicesCard deve essere un componente React valido'
  );
  assert(
    typeof ProfileColorPicker === 'function' || typeof ProfileColorPicker === 'object',
    'ProfileColorPicker deve essere un componente React valido'
  );
  assert.deepStrictEqual(
    [...PROFILE_AVATAR_COLORS],
    ['#E50914', '#3B82F6', '#10B981', '#F59E0B', '#8B5CF6', '#EC4899', '#14B8A6', '#64748B'],
    'PROFILE_AVATAR_COLORS deve corrispondere alla palette OLED di KuroTV_S'
  );

  // 2. Verifica runtime KuroSyncClient & SyncManager (creazione profili, SYNC_DEVICE_ID, CRUD dispositivi, error policy 401 vs 500)
  const savedFetch40 = globalThis.fetch;
  const resetSyncStorage40 = () => {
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
    AppStorage.remove('sync.last_timestamp.p1');
    AppStorage.remove('sync.last_timestamp.p2');
    AppStorage.remove(StorageKeys.SYNC_LAST_TIME);
    AppStorage.clearKnownTombstones();
    AppStorage.clearPendingSyncMutations();
    AppStorage.clearPendingSyncDeletions();
  };

  try {
    resetSyncStorage40();

    const recordedRequests: Array<{ method: string; url: string; body?: any; auth?: string }> = [];
    const serverProfiles40 = [
      { id: 'p1', name: 'Principale', avatarColor: '#E50914', createdAt: 1000 },
    ];
    const serverDevices40 = [
      {
        id: 'dev-mobile-1',
        profile_id: 'p1',
        profile_name: 'Principale',
        name: 'Pixel 9 Pro',
        device_type: 'mobile',
        platform: 'android',
        last_seen_at: 1750000100000,
        created_at: 1750000000000,
        revoked_at: null,
        is_current: true,
      },
      {
        id: 'dev-web-1',
        profile_id: 'p1',
        profile_name: 'Principale',
        name: 'Firefox Console',
        device_type: 'web',
        platform: 'linux',
        last_seen_at: 1750000200000,
        created_at: 1750000050000,
        revoked_at: null,
        is_current: false,
      },
      {
        id: 'dev-tv-revoked',
        profile_id: 'p1',
        profile_name: 'Principale',
        name: 'Shield TV Old',
        device_type: 'tv',
        platform: 'android-tv',
        last_seen_at: 1749999000000,
        created_at: 1749998000000,
        revoked_at: 1749999500000,
        is_current: false,
      },
    ];
    let forcedErrorStatus: number | null = null;

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const urlStr = typeof input === 'string' ? input : input.toString();
      const parsedUrl = new URL(urlStr);
      const method = (init?.method || 'GET').toUpperCase();
      const authHeader = (init?.headers as Record<string, string> | undefined)?.Authorization || '';
      const parsedBody = init?.body ? JSON.parse(String(init.body)) : undefined;
      recordedRequests.push({ method, url: parsedUrl.pathname + parsedUrl.search, body: parsedBody, auth: authHeader });

      if (forcedErrorStatus !== null) {
        return new Response(JSON.stringify({ error: `Forced HTTP ${forcedErrorStatus}` }), {
          status: forcedErrorStatus,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (parsedUrl.pathname === '/api/profiles' && method === 'GET') {
        return new Response(JSON.stringify({ ok: true, profiles: serverProfiles40 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (parsedUrl.pathname === '/api/auth/profiles' && method === 'POST') {
        return new Response(JSON.stringify({ ok: true, profiles: serverProfiles40 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (parsedUrl.pathname === '/api/auth/login' && method === 'POST') {
        return new Response(
          JSON.stringify({
            ok: true,
            token: 'tok-mobile-1',
            deviceToken: 'tok-mobile-1',
            deviceId: 'dev-mobile-1',
            profileId: serverProfiles40[0].id,
            profile: serverProfiles40[0],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (parsedUrl.pathname === '/api/auth/device-login' && method === 'POST') {
        const prof = serverProfiles40.find((p) => p.id === parsedBody?.profileId) || serverProfiles40[0];
        return new Response(
          JSON.stringify({
            ok: true,
            deviceToken: 'tok-mobile-1',
            deviceId: 'dev-mobile-1',
            profile: prof,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (parsedUrl.pathname === '/api/profiles' && method === 'POST') {
        const created = {
          id: 'p2',
          name: parsedBody.name,
          avatarColor: parsedBody.avatarColor || '#3B82F6',
          createdAt: 2000,
        };
        serverProfiles40.push(created);
        return new Response(JSON.stringify({ ok: true, profile: created }), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (parsedUrl.pathname === '/api/profiles/p2' && method === 'PUT') {
        return new Response(
          JSON.stringify({ ok: true, profile: { id: 'p2', name: parsedBody.name, avatarColor: parsedBody.avatarColor || '#10B981' } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (parsedUrl.pathname === '/api/profiles/p2' && method === 'DELETE') {
        return new Response(JSON.stringify({ ok: true, deletedId: 'p2' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (parsedUrl.pathname === '/api/auth/switch-profile' && method === 'POST') {
        const prof = serverProfiles40.find((p) => p.id === parsedBody?.profileId) || serverProfiles40[0];
        return new Response(JSON.stringify({ ok: true, profileId: prof.id, profile: prof }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (parsedUrl.pathname === '/api/sync/pull' && method === 'GET') {
        return new Response(
          JSON.stringify({
            serverTime: 1750000300000,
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
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (parsedUrl.pathname === '/api/sync/push' && method === 'POST') {
        return new Response(JSON.stringify({ ok: true, serverTime: 1750000300000, appliedCount: 0 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (parsedUrl.pathname === '/api/auth/logout' && method === 'POST') {
        return new Response(JSON.stringify({ ok: true, message: 'Logged out' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (parsedUrl.pathname === '/api/devices' && method === 'GET') {
        const typeFilter = parsedUrl.searchParams.get('deviceType');
        const filtered = typeFilter
          ? serverDevices40.filter((d) => d.device_type === typeFilter)
          : serverDevices40;
        return new Response(
          JSON.stringify({ ok: true, devices: filtered, currentDeviceId: 'dev-mobile-1' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (parsedUrl.pathname === '/api/devices/revoked' && method === 'DELETE') {
        return new Response(JSON.stringify({ ok: true, purgedCount: 1 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (parsedUrl.pathname === '/api/devices/revoke-web' && method === 'POST') {
        return new Response(JSON.stringify({ ok: true, revokedCount: 1, revokedAt: 1750000400000 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (parsedUrl.pathname === '/api/devices/dev-web-1' && method === 'PUT') {
        return new Response(
          JSON.stringify({
            ok: true,
            device: { ...serverDevices40[1], name: parsedBody.name },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (parsedUrl.pathname === '/api/devices/dev-web-1' && method === 'DELETE') {
        if (parsedUrl.searchParams.get('purge') === 'true') {
          return new Response(JSON.stringify({ ok: true, deletedId: 'dev-web-1', purged: true }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(
          JSON.stringify({ ok: true, revokedId: 'dev-web-1', revokedAt: 1750000500000 }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      throw new Error(`Unexpected request in [40/40]: ${method} ${parsedUrl.pathname}${parsedUrl.search}`);
    }) as typeof fetch;

    // Test QR pre-connection profile creation with explicit token while unconnected
    const qrCreateRes = await SyncManager.createProfile(
      { name: 'Ospiti QR', avatarColor: '#3B82F6' },
      { serverUrl: 'https://sync40.test', deviceToken: 'tok-qr-temp' }
    );
    assert.strictEqual(qrCreateRes.ok, true, 'createProfile deve funzionare in fase QR pre-login');
    assert.strictEqual(qrCreateRes.profile?.name, 'Ospiti QR');
    assert(
      recordedRequests.some((r) => r.method === 'POST' && r.url === '/api/profiles' && r.auth === 'Bearer tok-qr-temp'),
      'createProfile QR deve inviare Authorization con deviceToken temporaneo'
    );
    // Reset server profiles list before main login test
    serverProfiles40.splice(1);

    // Test connectWithPassword persisting SYNC_DEVICE_ID
    const passConn = await SyncManager.connectWithPassword('https://sync40.test', 'secret-pw');
    assert.strictEqual(passConn.ok, true, passConn.message || 'connectWithPassword deve riuscire');
    assert.strictEqual(
      AppStorage.getString(StorageKeys.SYNC_DEVICE_ID),
      'dev-mobile-1',
      'connectWithPassword deve salvare SYNC_DEVICE_ID in MMKV'
    );
    assert.strictEqual(SyncManager.getCurrentDeviceId(), 'dev-mobile-1');

    // Test createProfileAndSwitch while connected
    const createdSwitchRes = await SyncManager.createProfileAndSwitch({
      name: 'Salotto',
      avatarColor: '#10B981',
    });
    assert.strictEqual(createdSwitchRes.ok, true, 'createProfileAndSwitch deve creare e attivare il nuovo profilo');
    assert.strictEqual(AppStorage.getString(StorageKeys.SYNC_PROFILE_ID), 'p2');
    assert.strictEqual(AppStorage.getString(StorageKeys.SYNC_PROFILE_NAME), 'Salotto');

    // Test KuroSyncClient + SyncManager device operations & self-healing SYNC_DEVICE_ID
    AppStorage.remove(StorageKeys.SYNC_DEVICE_ID);
    const devListRes = await SyncManager.listDevices({ deviceType: 'web' });
    assert.strictEqual(devListRes.ok, true);
    assert.strictEqual(devListRes.devices.length, 1);
    assert.strictEqual(devListRes.devices[0].device_type, 'web');
    assert.strictEqual(devListRes.devices[0].profile_name, 'Principale');
    assert.strictEqual(
      AppStorage.getString(StorageKeys.SYNC_DEVICE_ID),
      'dev-mobile-1',
      'listDevices deve rigenerare SYNC_DEVICE_ID da currentDeviceId'
    );

    const updDevRes = await SyncManager.updateDevice('dev-web-1', { name: 'Chrome Casa' });
    assert.strictEqual(updDevRes.ok, true);
    assert.strictEqual(updDevRes.device?.name, 'Chrome Casa');

    const revDevRes = await SyncManager.revokeDevice('dev-web-1');
    assert.strictEqual(revDevRes.ok, true);
    assert.strictEqual(revDevRes.revokedId, 'dev-web-1');

    const delPermRes = await SyncManager.deleteDevicePermanently('dev-web-1');
    assert.strictEqual(delPermRes.ok, true);
    assert.strictEqual(delPermRes.purged, true);

    const purgeRes = await SyncManager.purgeRevokedDevices();
    assert.strictEqual(purgeRes.ok, true);
    assert.strictEqual(purgeRes.purgedCount, 1);

    const revWebRes = await SyncManager.revokeWebSessions();
    assert.strictEqual(revWebRes.ok, true);
    assert.strictEqual(revWebRes.revokedCount, 1);

    const rawClient = new KuroSyncClient({ baseUrl: 'https://sync40.test', deviceToken: 'tok-mobile-1' });
    const updProf = await rawClient.updateProfile('p2', { name: 'Salotto HD', avatarColor: '#8B5CF6' });
    assert.strictEqual(updProf.profile.name, 'Salotto HD');
    const delProf = await rawClient.deleteProfile('p2');
    assert.strictEqual(delProf.deletedId, 'p2');

    // Verify HTTP 500 does NOT trigger destructive logout on any new SyncManager operation or switchProfileWithRetries
    forcedErrorStatus = 500;
    const err500List = await SyncManager.listDevices();
    assert.strictEqual(err500List.ok, false);
    assert.strictEqual(err500List.wasLoggedOut, false, 'Errore 500 su listDevices non deve sloggare');
    const err500Create = await SyncManager.createProfile({ name: 'Test 500' });
    assert.strictEqual(err500Create.wasLoggedOut, false, 'Errore 500 su createProfile non deve sloggare');
    const err500Switch = await SyncManager.switchProfileWithRetries('p1', 'Principale', 0);
    assert.strictEqual(err500Switch.wasLoggedOut, false, 'Errore 500 su switchProfileWithRetries non deve sloggare');
    assert.strictEqual(SyncManager.isConnected(), true, 'Sessione locale intatta dopo errori 500');

    // Verify HTTP 401 DOES cleanly disconnect
    forcedErrorStatus = 401;
    const err401Devices = await SyncManager.listDevices();
    assert.strictEqual(err401Devices.ok, false);
    assert.strictEqual(err401Devices.wasLoggedOut, true, 'HTTP 401 su listDevices deve disconnettere il client');
    assert.strictEqual(SyncManager.isConnected(), false, 'HTTP 401 deve pulire il token dispositivo locale');
  } finally {
    resetSyncStorage40();
    globalThis.fetch = savedFetch40;
  }

  // 3. Verifica ordinamento/raggruppamento dispositivi (Profilo -> Piattaforma -> Nome A-Z)
  const groupedDevicesSample = groupAndSortDevices(
    [
      {
        id: 'd-z-web',
        profile_id: 'p-zeta',
        profile_name: 'Zeta',
        name: 'Safari Mac',
        device_type: 'web',
        platform: 'macos',
        last_seen_at: 1000,
        created_at: 1000,
        revoked_at: null,
      },
      {
        id: 'd-a-web-2',
        profile_id: 'p-alpha',
        profile_name: 'Alpha',
        name: 'firefox linux',
        device_type: 'web',
        platform: 'linux',
        last_seen_at: 2000,
        created_at: 2000,
        revoked_at: null,
      },
      {
        id: 'd-a-web-1',
        profile_id: 'p-alpha',
        profile_name: 'Alpha',
        name: 'Brave Windows',
        device_type: 'web',
        platform: 'windows',
        last_seen_at: 3000,
        created_at: 3000,
        revoked_at: null,
      },
      {
        id: 'd-b-mob-rev',
        profile_id: 'p-beta',
        profile_name: 'Beta',
        name: 'Asus Old',
        device_type: 'mobile',
        platform: 'android',
        last_seen_at: 1500,
        created_at: 1500,
        revoked_at: 1600,
      },
      {
        id: 'd-b-mob-curr',
        profile_id: 'p-beta',
        profile_name: 'Beta',
        name: 'Pixel 9 Pro',
        device_type: 'mobile',
        platform: 'android',
        last_seen_at: 4000,
        created_at: 4000,
        revoked_at: null,
        is_current: true,
      },
      {
        id: 'd-b-mob-gal',
        profile_id: 'p-beta',
        profile_name: 'Beta',
        name: 'Galaxy S24',
        device_type: 'mobile',
        platform: 'android',
        last_seen_at: 3500,
        created_at: 3500,
        revoked_at: null,
      },
      {
        id: 'd-b-tv',
        profile_id: 'p-beta',
        profile_name: 'Beta',
        name: 'Shield TV',
        device_type: 'tv',
        platform: 'android-tv',
        last_seen_at: 2500,
        created_at: 2500,
        revoked_at: null,
      },
    ],
    { activeProfileId: 'p-beta', activeProfileName: 'Beta', currentDeviceId: 'd-b-mob-curr' }
  );

  assert.deepStrictEqual(
    groupedDevicesSample.map((p) => p.profileName),
    ['Beta', 'Alpha', 'Zeta'],
    'I profili devono mettere il profilo attivo per primo e ordinare gli altri alfabeticamente'
  );
  assert.strictEqual(groupedDevicesSample[0].isActiveProfile, true);
  assert.deepStrictEqual(
    groupedDevicesSample[0].platforms.map((pl) => pl.label),
    ['MOBILE', 'TV'],
    'Le piattaforme nel profilo devono essere raggruppate e ordinate'
  );
  assert.deepStrictEqual(
    groupedDevicesSample[0].platforms[0].devices.map((d) => d.name),
    ['Galaxy S24', 'Pixel 9 Pro', 'Asus Old'],
    'I dispositivi attivi devono precedere i disconnessi ed essere ordinati alfabeticamente per nome'
  );
  assert.deepStrictEqual(
    groupedDevicesSample[1].platforms[0].devices.map((d) => d.name),
    ['Brave Windows', 'firefox linux'],
    'Ordinamento alfabetico case-insensitive su nomi dispositivi Web'
  );
  const summarySample = computeDeviceSummaryCounts(
    groupedDevicesSample.flatMap((g) => g.platforms.flatMap((pl) => pl.devices)),
    groupedDevicesSample.length
  );
  assert.deepStrictEqual(summarySample, {
    activeTotal: 6,
    revokedTotal: 1,
    activeWeb: 3,
    profileCount: 3,
  });
  const allSampleDevices = groupedDevicesSample.flatMap((g) =>
    g.platforms.flatMap((pl) => pl.devices)
  );
  const otherActiveSample = getOtherActiveDevices(allSampleDevices, 'd-b-mob-curr');
  assert.strictEqual(otherActiveSample.length, 5, 'Deve includere tutti i dispositivi attivi tranne il corrente');
  assert(
    !otherActiveSample.some((d) => d.id === 'd-b-mob-curr'),
    'getOtherActiveDevices deve escludere il dispositivo corrente'
  );
  assert(
    !otherActiveSample.some((d) => d.revoked_at !== null),
    'getOtherActiveDevices deve escludere dispositivi gia revocati'
  );

  // 4. Verifiche statiche AGENTS.md sui file UI & rotte creati/modificati
  const syncDevicesCardSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/settings/SyncDevicesCard.tsx'), 'utf-8');
  const syncDevicesUtilsSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/settings/sync-devices-utils.ts'), 'utf-8');
  const syncDevicesRouteSrc = fs.readFileSync(path.resolve(process.cwd(), 'app/settings/devices.tsx'), 'utf-8');
  const settingsStackLayoutSrc = fs.readFileSync(path.resolve(process.cwd(), 'app/settings/_layout.tsx'), 'utf-8');
  const syncSettingsCardLatestSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/settings/SyncSettingsCard.tsx'), 'utf-8');
  const syncProfileModalLatestSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/settings/SyncProfileModal.tsx'), 'utf-8');
  const syncConnectModalLatestSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/settings/SyncConnectModal.tsx'), 'utf-8');
  const authorizeTvModalLatestSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/settings/AuthorizeTvModal.tsx'), 'utf-8');
  const profileColorPickerSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/settings/ProfileColorPicker.tsx'), 'utf-8');
  const settingsStylesLatestSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/settings/settings.styles.ts'), 'utf-8');

  for (const [label, src] of [
    ['SyncDevicesCard.tsx', syncDevicesCardSrc],
    ['sync-devices-utils.ts', syncDevicesUtilsSrc],
    ['app/settings/devices.tsx', syncDevicesRouteSrc],
    ['SyncProfileModal.tsx', syncProfileModalLatestSrc],
    ['SyncConnectModal.tsx', syncConnectModalLatestSrc],
    ['AuthorizeTvModal.tsx', authorizeTvModalLatestSrc],
    ['ProfileColorPicker.tsx', profileColorPickerSrc],
  ]) {
    assert(!src.includes('Alert.alert'), `${label} non deve usare Alert.alert`);
    assert(!src.includes('@expo/ui'), `${label} non deve importare @expo/ui`);
    assert(!/from ['"]node:/.test(src), `${label} non deve importare moduli node:*`);
    assert(!/\bvalue=\{/.test(src), `${label} non deve usare TextInput controllati con value={...}`);
  }

  assert(syncProfileModalLatestSrc.includes('+ NUOVO PROFILO'), 'SyncProfileModal deve offrire creazione + NUOVO PROFILO');
  assert(syncProfileModalLatestSrc.includes('ProfileColorPicker'), 'SyncProfileModal deve integrare ProfileColorPicker');
  assert(syncProfileModalLatestSrc.includes('CREA E ATTIVA'), 'SyncProfileModal deve avere azione CREA E ATTIVA');
  assert(syncProfileModalLatestSrc.includes('defaultValue='), 'SyncProfileModal deve usare TextInput non controllato (defaultValue)');
  assert(syncConnectModalLatestSrc.includes('defaultValue='), 'SyncConnectModal deve usare TextInput non controllato (defaultValue)');
  assert(syncConnectModalLatestSrc.includes('ProfileColorPicker'), 'SyncConnectModal deve integrare creazione profilo QR');
  assert(authorizeTvModalLatestSrc.includes('defaultValue='), 'AuthorizeTvModal deve usare TextInput non controllato (defaultValue)');

  assert(syncDevicesCardSrc.includes('ConfirmModal'), 'SyncDevicesCard deve proteggere tutte le azioni con ConfirmModal');
  assert(!syncDevicesCardSrc.includes('refresh-outline'), 'SyncDevicesCard non deve avere il pulsante refresh manuale (c\'e\' pull-to-refresh)');
  assert(!syncDevicesCardSrc.includes('activeFilter'), 'SyncDevicesCard non deve avere filtri');
  assert(!syncDevicesCardSrc.includes('filterChips'), 'SyncDevicesCard non deve avere filterChips');
  assert(syncDevicesCardSrc.includes('groupAndSortDevices'), 'SyncDevicesCard deve raggruppare per profilo, piattaforma e nome');
  assert(syncDevicesCardSrc.includes('getOtherActiveDevices'), 'SyncDevicesCard deve filtrare i dispositivi attivi escluso il corrente');
  assert(syncDevicesCardSrc.includes('DISCONNETTI TUTTI'), 'SyncDevicesCard deve esporre il pulsante DISCONNETTI TUTTI');
  assert(!syncDevicesCardSrc.includes('DISCONNETTI TUTTI GLI ACCESSI WEB'), 'SyncDevicesCard non deve piu usare il vecchio pulsante solo-web in basso');
  assert(
    syncDevicesCardSrc.indexOf('accessibilityLabel="DISCONNETTI TUTTI"') > -1 &&
      syncDevicesCardSrc.indexOf('accessibilityLabel="DISCONNETTI TUTTI"') <
        syncDevicesCardSrc.indexOf('profileGroups.map'),
    'Il pulsante DISCONNETTI TUTTI deve trovarsi in cima prima della lista dispositivi'
  );
  assert(syncDevicesCardSrc.includes('PULISCI DISCONNESSI'), 'SyncDevicesCard deve includere pulizia record disconnessi');
  assert(syncDevicesCardSrc.includes('ELIMINA DEFINITIVAMENTE'), 'SyncDevicesCard deve includere eliminazione definitiva');
  assert(syncDevicesCardSrc.includes('QUESTO DISPOSITIVO'), 'SyncDevicesCard deve evidenziare il dispositivo corrente');
  assert(syncDevicesCardSrc.includes('SyncManager.disconnect()'), 'SyncDevicesCard deve eseguire disconnect su revoca di questo dispositivo');

  assert(syncDevicesRouteSrc.includes('SettingsHeader'), 'app/settings/devices.tsx deve usare SettingsHeader');
  assert(syncDevicesRouteSrc.includes('RefreshControl'), 'app/settings/devices.tsx deve supportare pull-to-refresh con RefreshControl');
  assert(syncDevicesRouteSrc.includes('onRefreshComplete'), 'app/settings/devices.tsx deve sincronizzare RefreshControl con onRefreshComplete');
  assert(syncDevicesRouteSrc.includes('useFocusEffect'), 'app/settings/devices.tsx deve gestire hardwareBackPress con useFocusEffect');
  assert(syncDevicesRouteSrc.includes('hardwareBackPress'), 'app/settings/devices.tsx deve intercettare hardwareBackPress');
  assert(syncDevicesRouteSrc.includes('<SyncDevicesCard'), 'app/settings/devices.tsx deve montare SyncDevicesCard');
  assert(settingsStackLayoutSrc.includes('name="devices"'), 'app/settings/_layout.tsx deve registrare la rotta devices');

  assert(syncSettingsCardLatestSrc.includes('/settings/devices'), 'SyncSettingsCard deve navigare verso /settings/devices');
  assert(syncSettingsCardLatestSrc.includes('GESTIONE ACCESSI'), 'SyncSettingsCard deve esporre il pulsante conciso GESTIONE ACCESSI');
  assert(
    !syncSettingsCardLatestSrc.includes('GESTISCI SESSIONI WEB, TV E TELEFONI'),
    'SyncSettingsCard non deve piu\' avere il sottotitolo prolisso'
  );
  assert(
    (syncSettingsCardLatestSrc.match(/setIsProfileModalOpen\(true\)/g) || []).length === 1,
    'SyncSettingsCard deve preservare esattamente un punto di apertura modale profili'
  );

  assert(settingsStylesLatestSrc.includes('minHeight: 44'), 'settings.styles.ts deve garantire touch target >= 44dp');
  assert(settingsStylesLatestSrc.includes('minWidth: 44'), 'settings.styles.ts deve garantire larghezza minima touch target >= 44dp');
  assert(settingsStylesLatestSrc.includes('minWidth: 0'), 'settings.styles.ts deve usare minWidth: 0 per prevenire sovrapposizioni testo');

  console.log('✓ Creazione Profili In-App, SYNC_DEVICE_ID & Accessi Web/Dispositivi verificati con successo.');

  // -----------------------------------------------------------------------------
  // 41. Deep-Link Web AnimeWorld (App Links, Dominio Agnostico & Avvio Diretto Player)
  // -----------------------------------------------------------------------------
  console.log('\n[41/41] Verifica Deep-Link Web AnimeWorld (Dominio Agnostico & Avvio Diretto Player)...');

  const sampleAwEpUrl = 'https://www.animeworld.ac/play/one-piece-subita.qzG-LE/HPKmX1';
  const sampleAwSeriesUrl = 'https://animeworld.so/play/one-piece-subita.qzG-LE/';
  const sampleAwFutureUrl = 'http://www.animeworld.xyz/play/frieren+ita.abc12/EpTok9?utm_source=tg#player';

  assert.strictEqual(isAnimeWorldDeepLink(sampleAwEpUrl), true, 'URL AnimeWorld episodio deve essere riconosciuto');
  assert.strictEqual(isAnimeWorldDeepLink(sampleAwSeriesUrl), true, 'URL AnimeWorld serie senza www deve essere riconosciuto');
  assert.strictEqual(isAnimeWorldDeepLink(sampleAwFutureUrl), true, 'URL AnimeWorld su TLD futuro deve essere riconosciuto');
  assert.strictEqual(isAnimeWorldDeepLink('https://myanimelist.net/anime/21'), false, 'Dominio esterno non AnimeWorld non deve corrispondere');
  assert.strictEqual(isAnimeWorldDeepLink('kurotv://anime/one-piece-subita.qzG-LE'), false, 'Custom scheme kurotv non deve essere classificato come URL web AnimeWorld');

  const parsedAwEp = parseAnimeWorldDeepLink(sampleAwEpUrl);
  assert(parsedAwEp !== null, 'parseAnimeWorldDeepLink deve estrarre slug ed episodio');
  assert.strictEqual(parsedAwEp.animeId, 'one-piece-subita.qzG-LE');
  assert.strictEqual(parsedAwEp.episodeToken, 'HPKmX1');
  assert.strictEqual(parsedAwEp.host, 'www.animeworld.ac');

  const parsedAwSeries = parseAnimeWorldDeepLink(sampleAwSeriesUrl);
  assert(parsedAwSeries !== null, 'parseAnimeWorldDeepLink deve estrarre slug serie anche senza episodio');
  assert.strictEqual(parsedAwSeries.animeId, 'one-piece-subita.qzG-LE');
  assert.strictEqual(parsedAwSeries.episodeToken, undefined);

  const parsedAwFuture = parseAnimeWorldDeepLink(sampleAwFutureUrl);
  assert(parsedAwFuture !== null, 'parseAnimeWorldDeepLink deve preservare + nel path e ignorare query/hash');
  assert.strictEqual(parsedAwFuture.animeId, 'frieren+ita.abc12');
  assert.strictEqual(parsedAwFuture.episodeToken, 'EpTok9');

  assert.strictEqual(parseAnimeWorldDeepLink('https://www.animeworld.ac/play/'), null, 'Path /play/ privo di slug deve restituire null');
  assert.strictEqual(parseAnimeWorldDeepLink('https://www.animeworld.ac/'), null, 'Homepage AnimeWorld senza /play/ deve restituire null');

  // Isolamento totale rispetto a KuroSync anche con parole chiave simili nei path/query
  const trickyAwUrl = 'https://www.animeworld.ac/play/pair-connect.xyz/token?server=9';
  assert.strictEqual(parseKuroSyncDeepLink(trickyAwUrl), null, 'URL AnimeWorld non deve mai essere interpretato come payload KuroSync');
  assert.strictEqual(isKuroSyncActionDeepLink(trickyAwUrl), false, 'URL AnimeWorld non deve mai attivare flussi azione KuroSync');

  // Routing Expo Router (+native-intent & resolveSystemDeepLinkPath)
  assert.strictEqual(
    redirectSystemPath({ path: sampleAwEpUrl, initial: true }),
    '/anime/one-piece-subita.qzG-LE?autoPlayEpisode=HPKmX1',
    'Cold-start su link episodio AnimeWorld deve instradare su /anime/<slug>?autoPlayEpisode=<token>'
  );
  assert.strictEqual(
    redirectSystemPath({ path: sampleAwEpUrl, initial: false }),
    '/anime/one-piece-subita.qzG-LE?autoPlayEpisode=HPKmX1',
    'Warm-start su link episodio AnimeWorld deve instradare su /anime/<slug>?autoPlayEpisode=<token>'
  );
  assert.strictEqual(
    redirectSystemPath({ path: sampleAwSeriesUrl, initial: true }),
    '/anime/one-piece-subita.qzG-LE',
    'Link serie AnimeWorld senza episodio deve instradare su /anime/<slug>'
  );
  assert.strictEqual(
    resolveSystemDeepLinkPath({ path: 'https://www.animeworld.ac/play/', initial: true }),
    '/',
    'Cold-start su /play/ vuoto deve ripiegare su / evitando +not-found'
  );
  assert.strictEqual(
    resolveSystemDeepLinkPath({ path: 'https://www.animeworld.ac/play/', initial: false }),
    null,
    'Warm-start su /play/ vuoto deve restituire null preservando la schermata attiva'
  );

  // Matching episodio tramite token URL, dataId, server secondari, case-insensitive e numero
  const awEpisodesSample = [
    {
      id: '9001',
      number: 1,
      dataId: '9001',
      referer: 'https://www.animeworld.so/play/one-piece-subita.qzG-LE/AbCdEf',
      servers: [
        { id: '9', name: 'AnimeWorld Server', dataId: '9001', referer: 'https://www.animeworld.so/play/one-piece-subita.qzG-LE/AbCdEf' },
        { id: '6', name: 'Server 2', dataId: '6001', referer: 'https://www.animeworld.so/play/one-piece-subita.qzG-LE/Srv2Ep1' },
      ],
    },
    {
      id: '11220',
      number: 1122,
      dataId: '11220',
      referer: 'https://www.animeworld.so/play/one-piece-subita.qzG-LE/HPKmX1',
      servers: [
        { id: '9', name: 'AnimeWorld Server', dataId: '11220', referer: 'https://www.animeworld.so/play/one-piece-subita.qzG-LE/HPKmX1' },
      ],
    },
  ];

  const matchByReferer = findEpisodeByDeepLinkToken(awEpisodesSample, 'HPKmX1');
  assert.strictEqual(matchByReferer?.episode.number, 1122, 'Deve risolvere HPKmX1 dall\'ultimo segmento del referer anche se dataId differisce');

  const matchByDataId = findEpisodeByDeepLinkToken(awEpisodesSample, '9001');
  assert.strictEqual(matchByDataId?.episode.number, 1, 'Deve risolvere match esatto su dataId prima del fallback numerico');

  const matchBySecondaryServer = findEpisodeByDeepLinkToken(awEpisodesSample, 'Srv2Ep1');
  assert.strictEqual(matchBySecondaryServer?.episode.number, 1);
  assert.strictEqual(matchBySecondaryServer?.matchedServerId, '6', 'Deve individuare anche il server secondario corrispondente');

  const matchCaseInsensitive = findEpisodeByDeepLinkToken(awEpisodesSample, 'hpkmx1');
  assert.strictEqual(matchCaseInsensitive?.episode.number, 1122, 'Deve gestire match case-insensitive del token episodio');

  const matchNumericFallback = findEpisodeByDeepLinkToken(awEpisodesSample, 'ep-1');
  assert.strictEqual(matchNumericFallback?.episode.number, 1, 'Deve supportare fallback numerico ep-N');

  assert.strictEqual(findEpisodeByDeepLinkToken(awEpisodesSample, 'NON_ESISTE'), null, 'Token inesistente deve restituire null senza errori');

  // Verifiche statiche app.json, AndroidManifest.xml, _layout.tsx, anime/[id].tsx & player/[id].tsx
  const appJsonParsed = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'app.json'), 'utf-8'));
  const awIntentFilter = (appJsonParsed.expo?.android?.intentFilters || []).find((f: any) =>
    Array.isArray(f?.data) && f.data.some((d: any) => d?.host === 'www.animeworld.ac')
  );
  assert(awIntentFilter, 'app.json deve definire intentFilters per i domini AnimeWorld');
  assert(!awIntentFilter.autoVerify, 'intentFilters AnimeWorld non deve impostare autoVerify senza assetlinks sul server terzo');
  assert(
    awIntentFilter.data.some((d: any) => d?.pathPrefix === '/play/'),
    'intentFilters AnimeWorld deve filtrare il prefisso /play/'
  );
  assert(
    awIntentFilter.data.some((d: any) => d?.host === 'www.animeworld.so') &&
    awIntentFilter.data.some((d: any) => d?.host === 'www.animeworld.tv'),
    'intentFilters AnimeWorld deve coprire i TLD candidati principali (.so, .ac, .tv)'
  );

  const manifestXmlSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'android/app/src/main/AndroidManifest.xml'),
    'utf-8'
  );
  assert(manifestXmlSrc.includes('<data android:scheme="kurotv"/>'), 'AndroidManifest.xml deve preservare lo scheme kurotv');
  assert(manifestXmlSrc.includes('<data android:scheme="kurosync"/>'), 'AndroidManifest.xml deve preservare lo scheme kurosync');
  assert(manifestXmlSrc.includes('<data android:host="www.animeworld.ac"/>'), 'AndroidManifest.xml deve registrare www.animeworld.ac');
  assert(manifestXmlSrc.includes('<data android:pathPrefix="/play/"/>'), 'AndroidManifest.xml deve includere pathPrefix /play/');

  const rootLayoutDeepLinkSrc = fs.readFileSync(path.resolve(process.cwd(), 'app/_layout.tsx'), 'utf-8');
  const mainActivitySrc = fs.readFileSync(
    path.resolve(process.cwd(), 'android/app/src/main/java/com/kurotv/mobile/MainActivity.kt'),
    'utf-8'
  );
  const mainActivityPatchSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'scripts/patches/MainActivity.kt'),
    'utf-8'
  );
  const backPluginSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'plugins/withAndroidBackPress.js'),
    'utf-8'
  );
  assert(rootLayoutDeepLinkSrc.includes('isAnimeWorldDeepLink'), 'app/_layout.tsx deve escludere i link AnimeWorld dal parsing KuroSync');

  const animeDetailDeepLinkSrc = fs.readFileSync(path.resolve(process.cwd(), 'app/anime/[id].tsx'), 'utf-8');
  assert(animeDetailDeepLinkSrc.includes('autoPlayEpisode'), 'app/anime/[id].tsx deve leggere autoPlayEpisode');
  assert(animeDetailDeepLinkSrc.includes('findEpisodeByDeepLinkToken'), 'app/anime/[id].tsx deve risolvere l\'episodio tramite findEpisodeByDeepLinkToken');
  assert(animeDetailDeepLinkSrc.includes('isPlaceholderData'), 'app/anime/[id].tsx deve attendere i dati reali prima di avviare il player');
  assert(animeDetailDeepLinkSrc.includes('autoPlayEpisode: undefined'), 'app/anime/[id].tsx deve ripulire autoPlayEpisode al lancio del player');

  const playerBlurSafeSrc = fs.readFileSync(path.resolve(process.cwd(), 'app/player/[id].tsx'), 'utf-8');
  assert(playerBlurSafeSrc.includes('wasBlurredRef'), 'app/player/[id].tsx deve gestire blur/ripristino focus in caso di deep-link a player aperto');
  assert(playerBlurSafeSrc.includes('ownOrientationRef'), 'app/player/[id].tsx deve tracciare ownOrientationRef per ripristinare l\'orientamento corretto');

  // Verifiche Share Target (ACTION_SEND text/plain) & Impostazioni Collegamenti Predefiniti
  const sendIntentFilter = (appJsonParsed.expo?.android?.intentFilters || []).find(
    (f: any) =>
      f?.action === 'SEND' &&
      Array.isArray(f?.data) &&
      f.data.some((d: any) => d?.mimeType === 'text/plain')
  );
  assert(sendIntentFilter, 'app.json deve registrare intentFilter ACTION_SEND per text/plain (Condividi → KuroTV)');
  assert(manifestXmlSrc.includes('<action android:name="android.intent.action.SEND"/>'), 'AndroidManifest.xml deve registrare ACTION_SEND');
  assert(manifestXmlSrc.includes('<data android:mimeType="text/plain"/>'), 'AndroidManifest.xml deve accettare mimeType text/plain per ACTION_SEND');

  for (const [label, src] of [
    ['android MainActivity.kt', mainActivitySrc],
    ['scripts/patches/MainActivity.kt', mainActivityPatchSrc],
    ['plugins/withAndroidBackPress.js', backPluginSrc],
  ]) {
    assert(src.includes('normalizeIncomingShareIntent'), `${label} deve normalizzare gli intent ACTION_SEND in ACTION_VIEW`);
    assert(src.includes('Intent.ACTION_SEND'), `${label} deve gestire Intent.ACTION_SEND`);
    assert(src.includes('Intent.EXTRA_TEXT'), `${label} deve leggere Intent.EXTRA_TEXT`);
  }

  assert.strictEqual(
    resolveSystemDeepLinkPath({ path: 'https://example.com/non-supported', initial: true }),
    '/',
    'Cold-start su link condiviso non supportato deve aprire Home senza finire in +not-found'
  );
  assert.strictEqual(
    resolveSystemDeepLinkPath({ path: 'https://example.com/non-supported', initial: false }),
    null,
    'Warm-start su link condiviso non supportato deve preservare la schermata attiva'
  );

  const defaultLinksCardSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/settings/DefaultLinksSettingsCard.tsx'),
    'utf-8'
  );
  assert(defaultLinksCardSrc.includes('APP_OPEN_BY_DEFAULT_SETTINGS'), 'DefaultLinksSettingsCard deve aprire APP_OPEN_BY_DEFAULT_SETTINGS su Android 12+');
  assert(defaultLinksCardSrc.includes('APPLICATION_DETAILS_SETTINGS'), 'DefaultLinksSettingsCard deve offrire fallback APPLICATION_DETAILS_SETTINGS');
  assert(defaultLinksCardSrc.includes('APRI COLLEGAMENTI PREDEFINITI'), 'DefaultLinksSettingsCard deve esporre il pulsante APRI COLLEGAMENTI PREDEFINITI');
  assert(defaultLinksCardSrc.includes('minHeight: 44'), 'DefaultLinksSettingsCard deve rispettare touch target >= 44dp');

  const sourceSettingsRouteSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'app/settings/source.tsx'),
    'utf-8'
  );
  assert(sourceSettingsRouteSrc.includes('<DefaultLinksSettingsCard'), 'app/settings/source.tsx deve integrare DefaultLinksSettingsCard');

  console.log('✓ Deep-Link Web AnimeWorld (App Links, Dominio Agnostico & Avvio Diretto Player) verificato con successo.');

  // -----------------------------------------------------------------------------
  // [42/42] Verifica Separazione Indipendente tra Cronologia & Currently Watching
  // -----------------------------------------------------------------------------
  console.log('\n[42/42] Verifica Separazione Indipendente tra Cronologia & Currently Watching...');

  AppStorage.remove(StorageKeys.CONTINUE_WATCHING);
  AppStorage.clearWatchHistory();
  AppStorage.clearPendingSyncDeletions();
  AppStorage.clearPendingSyncMutations();
  AppStorage.clearKnownTombstones();

  // 1. Con Cronologia OFF (-1), Continue Watching e resume progress continuano a funzionare normalmente
  AppStorage.setHistoryRetentionDays(-1);
  assert.strictEqual(AppStorage.isHistoryEnabled(), false);

  const savedWhileHistoryOff = AppStorage.saveWatchProgress({
    animeId: 'cw-off-series.1',
    animeTitle: 'Series While History Off',
    thumbnail: 'https://example.com/cw-off.jpg',
    episodeId: 'cw-off-ep-3',
    episodeNumber: 3,
    totalEpisodes: '?',
    currentTime: 620,
    duration: 1440,
    isOngoing: true,
  });
  assert(savedWhileHistoryOff !== null, 'saveWatchProgress deve salvare il progresso anche con cronologia OFF');
  assert.strictEqual(AppStorage.getWatchHistory().length, 0, 'Con cronologia OFF getWatchHistory deve restare vuoto');

  const cwWhileOff = AppStorage.getContinueWatching();
  assert.strictEqual(cwWhileOff.length, 1, 'Continue Watching deve contenere la serie anche con cronologia OFF');
  assert.strictEqual(cwWhileOff[0].animeId, 'cw-off-series.1');
  assert.strictEqual(cwWhileOff[0].episodeNumber, 3);
  assert.strictEqual(cwWhileOff[0].position, 620);

  const progWhileOff = AppStorage.getWatchProgress('cw-off-series.1', 3);
  assert(progWhileOff !== undefined && progWhileOff.currentTime === 620, 'getWatchProgress deve restituire il minutaggio di ripresa anche con cronologia OFF');
  const latestWhileOff = AppStorage.getLatestAnimeProgress('cw-off-series.1');
  assert(latestWhileOff !== undefined && latestWhileOff.episodeNumber === 3 && latestWhileOff.currentTime === 620);

  // Verifica che riattivando la cronologia, l'episodio visto in modalità OFF non compaia retroattivamente nello storico
  AppStorage.setHistoryRetentionDays(90);
  assert.strictEqual(
    AppStorage.getWatchHistory().some((h) => h.animeId === 'cw-off-series.1'),
    false,
    'Episodi visti con cronologia OFF non devono apparire nella cronologia alla riattivazione'
  );

  // 2. SyncManager.recordPlaybackProgress con cronologia OFF non deve accodare watchHistory
  AppStorage.setHistoryRetentionDays(-1);
  AppStorage.clearPendingSyncMutations();
  AppStorage.clearPendingSyncDeletions();
  AppStorage.setString(StorageKeys.SYNC_SERVER_URL, 'https://mock-sync.example.com');
  AppStorage.setString(StorageKeys.SYNC_DEVICE_TOKEN, 'mock-token-cw-sep');
  const prevFetchForCwSep = globalThis.fetch;
  (globalThis as any).fetch = async () => {
    throw new Error('offline');
  };
  try {
    await SyncManager.recordPlaybackProgress(
      {
        animeId: 'cw-off-series.1',
        animeTitle: 'Series While History Off',
        episodeId: 'cw-off-ep-3',
        episodeNumber: 3,
        totalEpisodes: '?',
        currentTime: 700,
        duration: 1440,
        isOngoing: true,
        isCompleted: false,
      },
      false
    );
    // Force commit into pending mutations while offline so pending queue can be inspected deterministically
    await SyncManager.flushPlaybackProgress().catch(() => {});
  } finally {
    (globalThis as any).fetch = prevFetchForCwSep;
    SyncManager.cancelAutoSync();
  }
  const mutsWhileHistoryOff = AppStorage.getPendingSyncMutations();
  assert(
    !Array.isArray(mutsWhileHistoryOff.watchHistory) || mutsWhileHistoryOff.watchHistory.length === 0,
    'SyncManager non deve accodare watchHistory quando la cronologia è OFF'
  );
  assert(
    Array.isArray(mutsWhileHistoryOff.continueWatching) &&
      mutsWhileHistoryOff.continueWatching.some((c: any) => c.animeId === 'cw-off-series.1'),
    'SyncManager deve continuare ad accodare continueWatching quando la cronologia è OFF'
  );
  assert(
    Array.isArray(mutsWhileHistoryOff.watchProgress) &&
      mutsWhileHistoryOff.watchProgress.some((p: any) => p.animeId === 'cw-off-series.1'),
    'SyncManager deve continuare ad accodare watchProgress quando la cronologia è OFF'
  );
  await SyncManager.disconnect();
  AppStorage.remove(StorageKeys.SYNC_SERVER_URL);
  AppStorage.remove('sync.server_url_backup');
  AppStorage.remove(StorageKeys.SYNC_DEVICE_TOKEN);

  // 3. clearWatchHistory() non deve cancellare Continue Watching, né i progressi delle serie in Continue Watching, né generare tombstones continue_watching
  AppStorage.setHistoryRetentionDays(90);
  AppStorage.clearPendingSyncDeletions();
  AppStorage.clearPendingSyncMutations();
  AppStorage.saveWatchProgress({
    animeId: 'cw-off-series.1',
    animeTitle: 'Series While History Off',
    episodeId: 'cw-off-ep-3',
    episodeNumber: 3,
    totalEpisodes: '?',
    currentTime: 750,
    duration: 1440,
    isOngoing: true,
  });
  AppStorage.saveWatchProgress({
    animeId: 'finished-only-history.1',
    animeTitle: 'Finished Show',
    episodeId: 'fin-ep-12',
    episodeNumber: 12,
    totalEpisodes: 12,
    currentTime: 1440,
    duration: 1440,
    isOngoing: false,
  });
  assert.strictEqual(AppStorage.getWatchHistory().length, 2, 'Entrambe le voci devono essere presenti in cronologia prima dello svuotamento');
  AppStorage.clearPendingSyncDeletions();
  AppStorage.clearWatchHistory();

  assert.strictEqual(AppStorage.getWatchHistory().length, 0, 'clearWatchHistory deve svuotare la cronologia');
  assert(
    AppStorage.getContinueWatching().some((c) => c.animeId === 'cw-off-series.1' && c.position === 750),
    'clearWatchHistory NON deve rimuovere le serie in Continue Watching'
  );
  assert(
    AppStorage.getWatchProgress('cw-off-series.1', 3) !== undefined,
    'clearWatchHistory deve proteggere il progresso delle serie presenti in Continue Watching'
  );
  assert.strictEqual(
    AppStorage.getWatchProgress('finished-only-history.1', 12),
    undefined,
    'clearWatchHistory deve comunque eliminare i progressi delle serie non presenti in Continue Watching'
  );
  const clearDels = AppStorage.getPendingSyncDeletions();
  assert(
    !clearDels.some((d) => d.type === 'continue_watching'),
    'clearWatchHistory NON deve generare tombstones continue_watching'
  );
  assert(
    clearDels.some((d) => d.type === 'watch_history' && d.key === 'cw-off-series.1:3'),
    'clearWatchHistory deve generare tombstones watch_history'
  );
  assert(
    !clearDels.some((d) => d.type === 'watch_progress' && d.key === 'cw-off-series.1:3'),
    'clearWatchHistory NON deve generare tombstones watch_progress per serie attive in Continue Watching'
  );
  assert(
    clearDels.some((d) => d.type === 'watch_progress' && d.key === 'finished-only-history.1:12'),
    'clearWatchHistory deve generare tombstone watch_progress per serie non in Continue Watching'
  );

  // 4. cleanupExpiredHistory() non deve rimuovere voci Continue Watching più vecchie della retention cronologia
  const fortyDaysAgo = Date.now() - 40 * 24 * 60 * 60 * 1000;
  const cwBeforeExpire = AppStorage.getContinueWatching().map((c) => ({ ...c, updatedAt: fortyDaysAgo }));
  AppStorage.setObject(StorageKeys.CONTINUE_WATCHING, cwBeforeExpire);
  AppStorage.setObject(StorageKeys.WATCH_HISTORY, [
    {
      animeId: 'expired-history.1',
      title: 'Expired History',
      thumbnail: '',
      episodeId: 'exp-1',
      episodeNumber: 1,
      position: 100,
      duration: 1400,
      progressPercent: 7,
      updatedAt: fortyDaysAgo,
    },
  ]);
  AppStorage.cleanupExpiredHistory(30);
  assert.strictEqual(AppStorage.getWatchHistory().length, 0, 'cleanupExpiredHistory(30) deve rimuovere la cronologia scaduta');
  assert.strictEqual(
    AppStorage.getContinueWatching().some((c) => c.animeId === 'cw-off-series.1'),
    true,
    'cleanupExpiredHistory(30) NON deve mai rimuovere serie da Continue Watching'
  );

  // 5. Verifica testi UI separazione in HistorySlider, settings/history.tsx e (tabs)/history.tsx
  const historySliderSrcCheck = fs.readFileSync(path.resolve(process.cwd(), 'src/components/HistorySlider.tsx'), 'utf-8');
  const settingsHistorySrcCheck = fs.readFileSync(path.resolve(process.cwd(), 'app/settings/history.tsx'), 'utf-8');
  const tabsHistorySrcCheck = fs.readFileSync(path.resolve(process.cwd(), 'app/(tabs)/history.tsx'), 'utf-8');
  assert(historySliderSrcCheck.includes('RIPRENDI A GUARDARE RESTA SEMPRE ATTIVO'), 'HistorySlider OFF deve chiarire che Riprendi a guardare resta attivo');
  assert(settingsHistorySrcCheck.includes('RIPRENDI A GUARDARE RESTERÀ INTATTA'), 'Settings history modal deve chiarire che Riprendi a guardare resterà intatta');
  assert(tabsHistorySrcCheck.includes('RIPRENDI A GUARDARE RESTERÀ INTATTA'), 'History tab modal deve chiarire che Riprendi a guardare resterà intatta');

  // Pulizia finale sandbox
  AppStorage.remove(StorageKeys.CONTINUE_WATCHING);
  AppStorage.clearWatchHistory();
  AppStorage.clearPendingSyncDeletions();
  AppStorage.clearPendingSyncMutations();
  AppStorage.clearKnownTombstones();

  console.log('✓ Separazione Indipendente Cronologia & Currently Watching verificata con successo.');

  // -----------------------------------------------------------------------------
  // [43/43] Verifica Flusso Scelta Login (QR / Manuale), Pulsante Manuale in QR Scanner & Uscita Diretta
  // -----------------------------------------------------------------------------
  console.log('\n[43/43] Verifica Flusso Scelta Login, Pulsante Manuale in QR & Uscita Diretta...');

  const qrScannerFlowSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/settings/QrScannerModal.tsx'),
    'utf-8'
  );
  const syncConnectFlowSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/settings/SyncConnectModal.tsx'),
    'utf-8'
  );
  const tabLayoutFlowSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'app/(tabs)/_layout.tsx'),
    'utf-8'
  );
  const settingsHubFlowSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'app/(tabs)/settings.tsx'),
    'utf-8'
  );
  const rootLayoutFlowSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'app/_layout.tsx'),
    'utf-8'
  );
  const syncSettingsFlowSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/settings/SyncSettingsCard.tsx'),
    'utf-8'
  );

  assert(qrScannerFlowSrc.includes('onSwitchToManual?: () => void'), 'QrScannerModal deve supportare la prop opzionale onSwitchToManual');
  assert(qrScannerFlowSrc.includes('PROCEDURA MANUALE'), 'QrScannerModal deve mostrare il pulsante PROCEDURA MANUALE in basso');
  assert(!qrScannerFlowSrc.includes('style={styles.qrScannerMaskBottom} pointerEvents="none"'), 'qrScannerMaskBottom non deve bloccare i tocchi con pointerEvents none');
  assert(qrScannerFlowSrc.includes('pointerEvents="box-none"'), 'qrScannerMaskBottom deve usare pointerEvents="box-none"');
  const barcodeBlockMatch = qrScannerFlowSrc.match(/const handleBarcodeScanned = [\s\S]*?\n  \};/);
  assert(barcodeBlockMatch && !barcodeBlockMatch[0].includes('onClose()'), 'handleBarcodeScanned non deve invocare onClose() per non interferire con la chiusura diretta su annulla');

  assert(syncConnectFlowSrc.includes("initialTab = 'choose'"), 'SyncConnectModal deve avere initialTab default "choose"');
  assert(syncConnectFlowSrc.includes("activeTab === 'choose'"), 'SyncConnectModal deve renderizzare la schermata iniziale di scelta a due pulsanti');
  assert(syncConnectFlowSrc.includes('ACCEDI CON QR CODE') && syncConnectFlowSrc.includes('ACCEDI MANUALMENTE'), 'La schermata di scelta deve mostrare i due pulsanti QR CODE e MANUALE');
  assert(syncConnectFlowSrc.includes('onClose={handleClose}'), 'Uscire da QrScannerModal deve invocare handleClose senza riaprire il menu di scelta');
  assert(syncConnectFlowSrc.includes('onSwitchToManual={() =>'), 'SyncConnectModal deve passare onSwitchToManual per passare da QR al modulo manuale');

  assert(tabLayoutFlowSrc.includes('initialTab="choose"'), 'app/(tabs)/_layout.tsx deve aprire SyncConnectModal in modalita scelta');
  assert(settingsHubFlowSrc.includes('initialTab="choose"'), 'app/(tabs)/settings.tsx deve aprire SyncConnectModal in modalita scelta');
  assert(rootLayoutFlowSrc.includes('initialTab="choose"'), 'app/_layout.tsx deve aprire SyncConnectModal in modalita scelta');
  assert(
    syncSettingsFlowSrc.includes("setConnectModalInitialTab('qr')") &&
      syncSettingsFlowSrc.includes("setConnectModalInitialTab('manual')"),
    'SyncSettingsCard deve preservare accesso diretto QR e Manuale dai suoi pulsanti dedicati'
  );

  console.log('✓ Flusso Scelta Login, Pulsante Manuale in QR & Uscita Diretta verificati con successo.');

  // -----------------------------------------------------------------------------
  // [44/44] Verifica Resilienza KuroSync su Blocchi Cloudflare/Proxy (403/HTML), Pausa Sync & Ignora Errore
  // -----------------------------------------------------------------------------
  console.log('\n[44/44] Verifica Resilienza KuroSync su Blocchi Cloudflare/Proxy, Pausa Sync & Ignora Errore...');

  // 1. Verifica classificazione KuroSyncHttpError su risposte Cloudflare HTML 403, Proxy HTML 401 e KuroTV_S JSON 401
  const { KuroSyncHttpError, isSyncAuthError, classifySyncError } = await import('../../src/services/sync');
  const cfClient = new KuroSyncClient({ baseUrl: 'https://my-local-sync.example.com', deviceToken: 'tok-vpn-1' });
  const savedFetchCf = (globalThis as any).fetch;
  try {
    // 1a. Cloudflare WAF Geo-Block (HTTP 403 + HTML + cf-ray)
    (globalThis as any).fetch = async () =>
      ({
        ok: false,
        status: 403,
        headers: {
          get: (h: string) => {
            const k = h.toLowerCase();
            if (k === 'server') return 'cloudflare';
            if (k === 'cf-ray') return '8f1234567890abcd-FRA';
            if (k === 'content-type') return 'text/html; charset=UTF-8';
            return null;
          },
        },
        text: async () =>
          '<!DOCTYPE html><html><head><title>Attention Required! | Cloudflare</title></head><body>Sorry, you have been blocked (error code: 1020)</body></html>',
      }) as any;

    let caughtCfErr: any = null;
    try {
      await cfClient.pullDelta(0);
    } catch (e) {
      caughtCfErr = e;
    }
    assert(caughtCfErr instanceof KuroSyncHttpError, 'KuroSyncClient deve lanciare KuroSyncHttpError su blocco Cloudflare');
    assert.strictEqual(caughtCfErr.status, 403);
    assert.strictEqual(caughtCfErr.isProxyBlock, true, 'Risposta 403 Cloudflare HTML deve impostare isProxyBlock=true');
    assert.strictEqual(caughtCfErr.isHtmlResponse, true, 'Risposta HTML deve impostare isHtmlResponse=true');
    assert.strictEqual(isSyncAuthError(caughtCfErr), false, 'Blocco Cloudflare 403 NON deve mai risultare auth error');
    assert.strictEqual(classifySyncError(caughtCfErr), 'proxy_blocked', 'classifySyncError deve restituire proxy_blocked');

    // 1b. Cloudflare Access / Reverse Proxy HTML 401
    (globalThis as any).fetch = async () =>
      ({
        ok: false,
        status: 401,
        headers: {
          get: (h: string) => (h.toLowerCase() === 'content-type' ? 'text/html' : null),
        },
        text: async () => '<html><body>Sign in to Cloudflare Access</body></html>',
      }) as any;

    let caughtHtml401: any = null;
    try {
      await cfClient.pullDelta(0);
    } catch (e) {
      caughtHtml401 = e;
    }
    assert(caughtHtml401 instanceof KuroSyncHttpError);
    assert.strictEqual(caughtHtml401.isProxyBlock, true, '401 HTML da proxy deve impostare isProxyBlock=true');
    assert.strictEqual(isSyncAuthError(caughtHtml401), false, '401 HTML da proxy NON deve sloggare il token KuroSync');

    // 1c. Risposta JSON reale KuroTV_S 401 (Invalid or revoked token)
    (globalThis as any).fetch = async () =>
      ({
        ok: false,
        status: 401,
        headers: {
          get: (h: string) => (h.toLowerCase() === 'content-type' ? 'application/json' : null),
        },
        text: async () => JSON.stringify({ error: 'Unauthorized', message: 'Invalid or revoked token' }),
      }) as any;

    let caughtReal401: any = null;
    try {
      await cfClient.pullDelta(0);
    } catch (e) {
      caughtReal401 = e;
    }
    assert(caughtReal401 instanceof KuroSyncHttpError);
    assert.strictEqual(caughtReal401.isProxyBlock, false);
    assert.strictEqual(caughtReal401.isKuroSyncJson, true);
    assert.strictEqual(isSyncAuthError(caughtReal401), true, '401 JSON KuroTV_S deve essere riconosciuto come auth error');
  } finally {
    (globalThis as any).fetch = savedFetchCf;
  }

  // 2. Verifica runtime SyncManager sotto blocco VPN/Cloudflare 403:
  //    - zero auto-logout, credenziali e coda mutazioni intatte
  //    - nessun retry inutile (1 solo tentativo)
  //    - attivazione automatica soppressione background + dismissError + setPaused
  SyncManager.cancelAutoSync();
  SyncManager.stopPeriodicSync();
  AppStorage.setString(StorageKeys.SYNC_SERVER_URL, 'https://vpn-blocked.example.com');
  AppStorage.setString('sync.server_url_backup', 'https://vpn-blocked.example.com');
  AppStorage.setString(StorageKeys.SYNC_DEVICE_TOKEN, 'tok-preserve-vpn-403');
  AppStorage.setString(StorageKeys.SYNC_PROFILE_ID, 'prof-vpn-1');
  AppStorage.setString(StorageKeys.SYNC_PROFILE_NAME, 'Marco');
  AppStorage.setSyncPaused(false);
  AppStorage.clearPendingSyncMutations();
  AppStorage.clearPendingSyncDeletions();
  AppStorage.clearKnownTombstones();
  AppStorage.setObject(StorageKeys.FAVORITES, []);

  // Accoda una mutazione locale prima del tentativo fallito
  AppStorage.toggleFavorite({
    id: 'vpn-fav-1',
    title: 'Test VPN Offline',
    thumbnail: '',
    link: '/play/vpn-fav-1',
    genres: [],
  });

  let cfFetchCalls = 0;
  const savedFetchVpn = (globalThis as any).fetch;
  (globalThis as any).fetch = async () => {
    cfFetchCalls += 1;
    return {
      ok: false,
      status: 403,
      headers: {
        get: (h: string) => {
          const k = h.toLowerCase();
          if (k === 'server') return 'cloudflare';
          if (k === 'cf-ray') return '9a1122334455-AMS';
          if (k === 'content-type') return 'text/html';
          return null;
        },
      },
      text: async () => '<html><body>Attention Required! | Cloudflare (error code: 1020)</body></html>',
    } as any;
  };

  try {
    // Startup sync con 403 Cloudflare: deve fallire al 1° tentativo senza retry e senza logout
    const startupVpnRes = await SyncManager.performFullSyncWithRetries(2, undefined, { manual: true });
    assert.strictEqual(startupVpnRes.ok, false);
    assert.strictEqual(startupVpnRes.wasLoggedOut, false, '403 Cloudflare NON deve disconnettere il dispositivo');
    assert.strictEqual(startupVpnRes.isProxyBlocked, true, '403 Cloudflare deve segnalare isProxyBlocked=true');
    assert.strictEqual(cfFetchCalls, 1, 'Su proxy_blocked deterministico non devono partire retry inutili');
    assert.strictEqual(SyncManager.isConnected(), true, 'Token e connessione devono restare attivi dopo blocco 403');
    assert.strictEqual(AppStorage.getString(StorageKeys.SYNC_DEVICE_TOKEN), 'tok-preserve-vpn-403');
    assert.strictEqual(SyncManager.isBackgroundSyncSuppressed(), true, 'Soppressione background deve attivarsi su blocco proxy');
    assert(
      AppStorage.getPendingSyncMutations().favorites?.some((f: any) => f.id === 'vpn-fav-1'),
      'Le mutazioni locali in coda devono essere preservate dopo il blocco 403'
    );

    // Con soppressione attiva, pullDeltaIfNeeded NON deve chiamare la rete
    const callsBeforePullSkip = cfFetchCalls;
    const skippedPull = await SyncManager.pullDeltaIfNeeded(0);
    assert.strictEqual(skippedPull.skipped, true, 'pullDeltaIfNeeded deve saltare la rete durante soppressione');
    assert.strictEqual(cfFetchCalls, callsBeforePullSkip, 'Nessuna chiamata fetch quando background sync è soppresso');

    // listProfilesWithRetries su 403 Cloudflare: nessun logout
    const profVpnRes = await SyncManager.listProfilesWithRetries(2);
    assert.strictEqual(profVpnRes.ok, false);
    assert.strictEqual(profVpnRes.wasLoggedOut, false, 'listProfilesWithRetries su 403 NON deve sloggare');
    assert.strictEqual(profVpnRes.isProxyBlocked, true);
    assert.strictEqual(SyncManager.isConnected(), true);

    // dismissError deve nascondere l'errore mantenendo la soppressione in background
    SyncManager.dismissError();
    const dismissedStatus = SyncManager.getStatus();
    assert.strictEqual(dismissedStatus.isErrorDismissed, true, 'dismissError deve marcare isErrorDismissed=true');
    assert.strictEqual(dismissedStatus.isAutoSyncSuppressed, true, 'dismissError deve mantenere isAutoSyncSuppressed=true');

    // Test Modalità Pausa Sync + salvataggio offline dei progressi playback nella coda MMKV
    SyncManager.setPaused(true);
    assert.strictEqual(SyncManager.isPaused(), true, 'setPaused(true) deve persistere la pausa in AppStorage');
    assert.strictEqual(AppStorage.isSyncPaused(), true);
    assert.strictEqual(SyncManager.getStatus().isPaused, true);

    const callsDuringPause = cfFetchCalls;
    await SyncManager.recordPlaybackProgress(
      {
        animeId: 'vpn-anime-play',
        animeTitle: 'Anime In VPN',
        thumbnail: '',
        episodeId: 'ep-vpn-3',
        episodeNumber: 3,
        currentTime: 320,
        duration: 1440,
      },
      true
    );
    assert.strictEqual(cfFetchCalls, callsDuringPause, 'In pausa sync NON deve inviare richieste di rete su playback flush');
    assert(
      AppStorage.getPendingSyncMutations().watchProgress?.some(
        (p: any) => p.animeId === 'vpn-anime-play' && p.episodeNumber === 3
      ),
      'In pausa sync i progressi playback devono comunque essere committati nella coda MMKV'
    );

    // Simulazione disattivazione VPN + ripresa sync
    let pushAfterResumeSeen = false;
    (globalThis as any).fetch = async (url: string) => {
      if (url.includes('/api/sync/pull')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            serverTime: 900000,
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
        pushAfterResumeSeen = true;
        return {
          ok: true,
          status: 200,
          json: async () => ({ ok: true, serverTime: 900001, appliedCount: 2 }),
        } as any;
      }
      return { ok: true, status: 200, json: async () => ({ ok: true }) } as any;
    };

    SyncManager.setPaused(false);
    assert.strictEqual(SyncManager.isPaused(), false);
    // Attendi il sync automatico attivato dalla ripresa
    await new Promise((resolve) => setTimeout(resolve, 60));
    SyncManager.stopPeriodicSync();
    assert.strictEqual(pushAfterResumeSeen, true, 'Alla ripresa della sync la coda accodata durante la pausa/VPN deve essere inviata');
    const resumedStatus = SyncManager.getStatus();
    assert.strictEqual(resumedStatus.lastError, null, 'Dopo sync riuscito lastError deve tornare null');
    assert.strictEqual(resumedStatus.isAutoSyncSuppressed, false, 'Dopo sync riuscito soppressione deve azzerarsi');
  } finally {
    (globalThis as any).fetch = savedFetchVpn;
    await SyncManager.disconnect();
  }

  // 3. Verifica statica UI per Pausa Sync, Ignora Errore e Prompt non distruttivo
  const syncCardVpnSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/settings/SyncSettingsCard.tsx'),
    'utf-8'
  );
  const syncProfileVpnSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/settings/SyncProfileModal.tsx'),
    'utf-8'
  );
  const rootLayoutVpnSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'app/_layout.tsx'),
    'utf-8'
  );
  const settingsHubVpnSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'app/(tabs)/settings.tsx'),
    'utf-8'
  );

  assert(syncCardVpnSrc.includes('PAUSA SINCRONIZZAZIONE'), 'SyncSettingsCard deve esporre il toggle PAUSA SINCRONIZZAZIONE');
  assert(!syncCardVpnSrc.includes('IGNORA'), 'SyncSettingsCard non deve duplicare pulsanti IGNORA dentro l avviso errore');
  assert(syncCardVpnSrc.includes('IN PAUSA'), 'SyncSettingsCard deve mostrare lo stato IN PAUSA');
  assert(syncCardVpnSrc.includes('ERRORE SYNC'), 'SyncSettingsCard deve usare la dicitura compatta ERRORE SYNC');
  assert(syncProfileVpnSrc.includes('isProxyBlocked'), 'SyncProfileModal deve gestire isProxyBlocked senza sloggare');
  assert(syncProfileVpnSrc.includes('ERRORE KUROSYNC'), 'SyncProfileModal deve mostrare titolo ERRORE KUROSYNC su errore caricamento profili');
  assert(syncProfileVpnSrc.includes('KUROSYNC IN PAUSA'), 'SyncProfileModal deve mostrare titolo KUROSYNC IN PAUSA quando sospeso');
  assert(syncProfileVpnSrc.includes('{!errorMsg ? ('), 'SyncProfileModal deve nascondere + NUOVO PROFILO quando presente un errore');
  assert(syncProfileVpnSrc.includes('RIPRENDI SYNC'), 'SyncProfileModal deve permettere di riprendere la sync se in pausa');
  assert(rootLayoutVpnSrc.includes('proxyBlockPrompt'), 'app/_layout.tsx deve mostrare proxyBlockPrompt non distruttivo');
  assert(rootLayoutVpnSrc.includes('isBackgroundSyncSuppressed'), 'app/_layout.tsx deve rispettare isBackgroundSyncSuppressed su AppState active');
  assert(settingsHubVpnSrc.includes('IN PAUSA'), 'settings.tsx Hub Hero deve mostrare stato IN PAUSA');

  console.log('✓ Resilienza KuroSync su Blocchi Cloudflare/Proxy, Pausa Sync & Ignora Errore verificati con successo.');

}
