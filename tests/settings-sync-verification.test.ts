import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AppStorage, StorageKeys } from '../src/services/storage/app-storage';
import {
  DEFAULT_CONFIRM_SINGLE_EPISODE_DOWNLOAD,
  DEFAULT_NOTIFICATION_SETTINGS,
  SyncManager,
  mergeLocalAndRemote,
  mergeNotificationSettings,
  mergeThemeSettings,
  normalizeConfirmSingleEpisodeDownload,
  sanitizePushPayload,
  type LocalStorageState,
  type NotificationSettings,
  type RemotePullResponse,
  type ThemeSettings,
} from '../src/services/sync';
import {
  NotificationStore,
  readNotificationSettings,
  writeNotificationSettings,
} from '../src/services/notifications';
import { DownloadService } from '../src/services/downloads';
import { createCustomThemeEntry } from '../src/theme';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

console.log('=== KuroTV Mobile: Sync Settings (Theme / Notifications / Download) Verification ===');

function resetStorage() {
  AppStorage.clearAll();
  AppStorage.clearPendingSyncMutations();
  AppStorage.clearPendingSyncDeletions();
  AppStorage.clearKnownTombstones();
}

function makePull(
  sharedSettings: Record<string, any>,
  serverTime = 5000
): RemotePullResponse {
  return {
    serverTime,
    deltas: {
      favorites: [],
      continueWatching: [],
      watchHistory: [],
      watchProgress: [],
      sharedSettings,
      searchHistory: [],
    },
    tombstones: [],
  };
}

async function runTests() {
  // 1. Do NOT fabricate the 3 new keys on legacy payloads
  {
    resetStorage();
    const local: LocalStorageState = {
      favorites: [],
      continueWatching: [],
      watchHistory: [],
      watchProgress: [],
      sharedSettings: { autoplayNext: true },
      searchHistory: [],
    };
    const merged = mergeLocalAndRemote(local, makePull({ preferredQuality: '1080p' }));
    assert.equal('themeSettings' in merged.state.sharedSettings, false);
    assert.equal('notificationSettings' in merged.state.sharedSettings, false);
    assert.equal('confirmSingleEpisodeDownload' in merged.state.sharedSettings, false);
    assert.equal(merged.state.sharedSettings.autoplayNext, true);
    assert.equal(merged.state.sharedSettings.preferredQuality, '1080p');
    console.log('✓ Legacy payloads do not fabricate theme/notification/download keys');
  }

  // 2. mergeThemeSettings: customPalettes partial preserve + explicit reset + modes + customThemes
  {
    const themeA = createCustomThemeEntry({
      id: 'user-nord-custom',
      name: 'NORD CUSTOM',
      mode: 'dark',
      colors: { primary: '#88C0D0', background: '#11161E' },
      createdAt: 100,
      updatedAt: 200,
    });
    const themeB = createCustomThemeEntry({
      id: 'user-sun-custom',
      name: 'SUN CUSTOM',
      mode: 'light',
      colors: { primary: '#D97706', background: '#FFFBEB' },
      createdAt: 300,
      updatedAt: 400,
    });

    const localTheme = {
      family: 'custom' as const,
      mode: 'dark' as const,
      presetId: null,
      modes: { oled: 'dark', pikachu: 'light', orchid: 'dark', rainbow: 'dark', custom: 'dark' },
      customPalettes: {
        dark: { primary: '#FF5500' },
        light: { primary: '#047857' },
      },
      customThemes: [themeA],
    };

    // Remote updates ONLY light palette and omits customThemes -> dark & themeA preserved
    const partialMerged = mergeThemeSettings(localTheme, {
      modes: { oled: 'light', orchid: 'light' },
      customPalettes: { light: { primary: '#C2185B' } },
    });
    assert.deepEqual(partialMerged.customPalettes.dark, { primary: '#FF5500' });
    assert.deepEqual(partialMerged.customPalettes.light, { primary: '#C2185B' });
    assert.equal(partialMerged.modes.oled, 'light');
    assert.equal(partialMerged.modes.pikachu, 'light');
    assert.equal(partialMerged.modes.orchid, 'light');
    assert.equal(partialMerged.customThemes.length, 1);
    assert.equal(partialMerged.customThemes[0].id, themeA.id);

    // Explicit reset `{ dark: {} }` clears dark while preserving light
    const resetDarkMerged = mergeThemeSettings(partialMerged, {
      customPalettes: { dark: {} },
    });
    assert.deepEqual(resetDarkMerged.customPalettes.dark, {});
    assert.deepEqual(resetDarkMerged.customPalettes.light, { primary: '#C2185B' });

    // Remote supplies customThemes: [themeB] -> replaces list
    const withRemoteTheme = mergeThemeSettings(
      { ...localTheme, family: 'oled', presetId: themeA.id, mode: 'dark' },
      { customThemes: [themeB] }
    );
    assert.equal(withRemoteTheme.customThemes.length, 1);
    assert.equal(withRemoteTheme.customThemes[0].id, themeB.id);
    // Active themeA was removed -> presetId resets to null preserving mode
    assert.equal(withRemoteTheme.presetId, null);
    assert.equal(withRemoteTheme.family, 'oled');
    assert.equal(withRemoteTheme.mode, 'dark');

    // Remote supplies customThemes: [] -> propagates deletion and clears active presetId
    const emptyDeletion = mergeThemeSettings(
      { ...localTheme, family: 'oled', presetId: themeA.id, mode: 'dark' },
      { customThemes: [] }
    );
    assert.deepEqual(emptyDeletion.customThemes, []);
    assert.equal(emptyDeletion.presetId, null);
    assert.equal(emptyDeletion.mode, 'dark');

    // Legacy modes.default maps cleanly to oled
    const legacyModes = mergeThemeSettings(undefined, {
      family: 'default',
      mode: 'light',
      modes: { default: 'light' },
    });
    assert.equal(legacyModes.family, 'oled');
    assert.equal(legacyModes.modes.oled, 'light');
    console.log('✓ mergeThemeSettings (palettes, explicit reset, modes, customThemes deletion) OK');
  }

  // 3. mergeNotificationSettings & confirmSingleEpisodeDownload preserve false booleans
  {
    const mergedNotif = mergeNotificationSettings(
      {
        ...DEFAULT_NOTIFICATION_SETTINGS,
        enabled: true,
        episodesEnabled: true,
        includeFavorites: true,
        updatesEnabled: true,
      },
      {
        enabled: false,
        episodesEnabled: false,
        includeFavorites: false,
        episodeCheckIntervalMinutes: 999 as any,
        updatesEnabled: false,
        updateCheckIntervalMinutes: 1440,
      }
    );
    assert.deepEqual(mergedNotif, {
      enabled: false,
      episodesEnabled: false,
      includeFavorites: false,
      episodeCheckIntervalMinutes: 60,
      updatesEnabled: false,
      updateCheckIntervalMinutes: 1440,
    });

    assert.equal(DEFAULT_CONFIRM_SINGLE_EPISODE_DOWNLOAD, false);
    assert.equal(normalizeConfirmSingleEpisodeDownload(false), false);
    assert.equal(normalizeConfirmSingleEpisodeDownload(true), true);
    assert.equal(normalizeConfirmSingleEpisodeDownload('true'), false);
    assert.equal(normalizeConfirmSingleEpisodeDownload(null), false);
    console.log('✓ mergeNotificationSettings & confirmSingleEpisodeDownload preserve false OK');
  }

  // 4. Priority local -> remote -> localPendingMutations.sharedSettings
  {
    const pendingTheme = createCustomThemeEntry({
      id: 'user-pending-local',
      name: 'PENDING LOCAL',
      mode: 'dark',
      colors: { primary: '#22C55E' },
      createdAt: 1000,
      updatedAt: 9999,
    });

    const merged = mergeLocalAndRemote(
      {
        favorites: [],
        continueWatching: [],
        watchHistory: [],
        watchProgress: [],
        sharedSettings: {
          themeSettings: { family: 'oled', mode: 'dark', presetId: null, customThemes: [] },
          notificationSettings: { ...DEFAULT_NOTIFICATION_SETTINGS, enabled: true },
          confirmSingleEpisodeDownload: false,
        },
        searchHistory: [],
      },
      makePull({
        themeSettings: { family: 'oled', mode: 'light', presetId: 'sakura-light', customThemes: [] },
        notificationSettings: { ...DEFAULT_NOTIFICATION_SETTINGS, enabled: false, updatesEnabled: false },
        confirmSingleEpisodeDownload: true,
      }),
      [],
      {
        sharedSettings: {
          themeSettings: {
            family: 'oled',
            mode: 'dark',
            presetId: pendingTheme.id,
            customThemes: [pendingTheme],
          },
          notificationSettings: { enabled: true, includeFavorites: true },
          confirmSingleEpisodeDownload: false,
        },
      }
    );

    const mergedTheme = merged.state.sharedSettings.themeSettings as ThemeSettings;
    const mergedNotif = merged.state.sharedSettings.notificationSettings as NotificationSettings;
    assert.equal(mergedTheme.presetId, pendingTheme.id);
    assert.equal(mergedTheme.customThemes[0].id, pendingTheme.id);
    assert.equal(mergedNotif.enabled, true);
    assert.equal(mergedNotif.updatesEnabled, false);
    assert.equal(mergedNotif.includeFavorites, true);
    assert.equal(merged.state.sharedSettings.confirmSingleEpisodeDownload, false);
    console.log('✓ Priority local -> remote -> localPendingMutations.sharedSettings OK');
  }

  // 5. Anti-loop checks for storage, notifications, and downloads
  {
    resetStorage();

    // Theme anti-loop
    AppStorage.applyThemeSettingsSnapshot(
      { family: 'oled', mode: 'light', presetId: 'nord-light', customThemes: [] },
      true
    );
    assert.deepEqual(AppStorage.getPendingSyncMutations(), {});
    AppStorage.saveCustomThemes([], true);
    AppStorage.setCustomThemePalette('dark', { primary: '#123456' }, true);
    AppStorage.resetCustomThemePalette('dark', true);
    assert.deepEqual(AppStorage.getPendingSyncMutations(), {});

    // Local theme write DOES record mutation
    AppStorage.setCustomThemePalette('dark', { primary: '#654321' }, false);
    assert.equal(
      AppStorage.getPendingSyncMutations().sharedSettings?.themeSettings?.customPalettes?.dark?.primary,
      '#654321'
    );

    // Notifications anti-loop
    AppStorage.clearPendingSyncMutations();
    writeNotificationSettings({ enabled: false, includeFavorites: true }, true);
    assert.deepEqual(AppStorage.getPendingSyncMutations(), {});
    assert.equal(readNotificationSettings().enabled, false);
    assert.equal(readNotificationSettings().includeFavorites, true);

    let notifHookFired = 0;
    const unsubNotif = NotificationStore.subscribeSettings(() => {
      notifHookFired++;
    });
    NotificationStore.applyRemoteSettings({
      ...DEFAULT_NOTIFICATION_SETTINGS,
      episodesEnabled: false,
      updatesEnabled: false,
    });
    unsubNotif();
    assert.equal(notifHookFired, 1);
    assert.deepEqual(AppStorage.getPendingSyncMutations(), {});
    assert.equal(readNotificationSettings().episodesEnabled, false);

    NotificationStore.updateSettings({ includeFavorites: true });
    assert.equal(
      AppStorage.getPendingSyncMutations().sharedSettings?.notificationSettings?.includeFavorites,
      true
    );

    // Downloads anti-loop + preserving local customDirectoryUri & wifiOnly
    AppStorage.clearPendingSyncMutations();
    DownloadService.setCustomDirectoryUri('content://com.android.externalstorage/tree/primary');
    DownloadService.setWifiOnly(false);
    AppStorage.clearPendingSyncMutations();

    let dlListenerFired = 0;
    const unsubDl = DownloadService.addSettingsListener(() => {
      dlListenerFired++;
    });
    DownloadService.applyRemoteConfirmSingleEpisodeDownload(true);
    assert.deepEqual(AppStorage.getPendingSyncMutations(), {});
    assert.equal(DownloadService.getSettings().confirmSingleEpisodeDownload, true);
    assert.equal(
      DownloadService.getSettings().customDirectoryUri,
      'content://com.android.externalstorage/tree/primary'
    );
    assert.equal(DownloadService.getSettings().wifiOnly, false);
    assert(dlListenerFired >= 2, 'Listener download deve essere notificato su update remoto');

    DownloadService.applyRemoteConfirmSingleEpisodeDownload(false);
    assert.deepEqual(AppStorage.getPendingSyncMutations(), {});
    assert.equal(DownloadService.getSettings().confirmSingleEpisodeDownload, false);
    unsubDl();

    DownloadService.setConfirmSingleEpisodeDownload(true);
    assert.equal(
      AppStorage.getPendingSyncMutations().sharedSettings?.confirmSingleEpisodeDownload,
      true
    );
    console.log('✓ Zero recordSyncMutation loops on isRemoteSync=true & local SAF/wifiOnly preserved OK');
  }

  // 6. sanitizePushPayload preserves 3 new keys & blocks all local-only keys
  {
    const userTheme = createCustomThemeEntry({
      id: 'user-cyber',
      name: 'CYBER USER',
      mode: 'dark',
      colors: { primary: '#00F5D4' },
      createdAt: 100,
      updatedAt: 200,
    });
    const sanitized = sanitizePushPayload({
      sharedSettings: {
        themeSettings: {
          family: 'oled',
          mode: 'dark',
          presetId: userTheme.id,
          customThemes: [userTheme],
        },
        notificationSettings: {
          ...DEFAULT_NOTIFICATION_SETTINGS,
          enabled: false,
          episodesEnabled: false,
        },
        confirmSingleEpisodeDownload: false,
        NOTIFICATION_STATE: { lastEpisodeCheckAt: 12345 },
        customDirectoryUri: 'content://local/saf',
        wifiOnly: true,
        'player.brightness': 0.4,
        navBarMode: 'auto-hide',
        batteryPromptSilenced: true,
        lastEpisodeCheckAt: 1,
        lastUpdateCheckAt: 2,
        notifiedEpisodes: { foo: 1 },
        lastNotifiedUpdateVersionCode: 99,
      },
    });

    const ss = sanitized.sharedSettings!;
    const ssTheme = ss.themeSettings as ThemeSettings | undefined;
    const ssNotif = ss.notificationSettings as NotificationSettings | undefined;
    assert.equal(ssTheme?.presetId, userTheme.id);
    assert.equal(ssTheme?.customThemes?.length, 1);
    assert.equal(ssNotif?.enabled, false);
    assert.equal(ssNotif?.episodesEnabled, false);
    assert.equal(ss.confirmSingleEpisodeDownload, false);

    for (const blocked of [
      'NOTIFICATION_STATE',
      'customDirectoryUri',
      'wifiOnly',
      'player.brightness',
      'navBarMode',
      'batteryPromptSilenced',
      'lastEpisodeCheckAt',
      'lastUpdateCheckAt',
      'notifiedEpisodes',
      'lastNotifiedUpdateVersionCode',
    ]) {
      assert.equal(blocked in ss, false, `${blocked} deve essere rimosso da sanitizePushPayload`);
    }
    console.log('✓ sanitizePushPayload preserves 3 new keys & blocks all local-only keys OK');
  }

  // 7. End-to-end SyncManager.performFullSync & switchProfile round-trip
  {
    resetStorage();
    AppStorage.setString(StorageKeys.SYNC_SERVER_URL, 'https://mock-sync.example');
    AppStorage.setString(StorageKeys.SYNC_DEVICE_TOKEN, 'dev-tok');
    AppStorage.setString(StorageKeys.SYNC_PROFILE_ID, 'prof-a');
    AppStorage.setString(StorageKeys.SYNC_PROFILE_NAME, 'Profilo A');
    AppStorage.setBoolean(StorageKeys.SYNC_IS_ENABLED, true);
    AppStorage.setProfileLastSyncTimestamp('prof-a', 100);

    // Local device-only values that must never leave device or be overwritten
    AppStorage.setNotificationStateRaw({ lastEpisodeCheckAt: 99999, notifiedEpisodes: { ep1: 5 } });
    AppStorage.setPlayerBrightness(0.33);
    AppStorage.setNavBarMode('auto-hide');
    DownloadService.setCustomDirectoryUri('content://local/keep');
    DownloadService.setWifiOnly(false);
    AppStorage.clearPendingSyncMutations();

    const remoteCreatedTheme = createCustomThemeEntry({
      id: 'user-from-kurosync',
      name: 'FROM KUROSYNC',
      mode: 'light',
      colors: { primary: '#9333EA', background: '#FAF5FF' },
      createdAt: 1000,
      updatedAt: 2000,
    });

    const client = SyncManager.getClient();
    const origPull = client.pullDelta.bind(client);
    const origPush = client.pushDelta.bind(client);
    const origSwitch = client.switchProfile.bind(client);

    let lastPushed: any = null;
    client.pullDelta = async () =>
      makePull(
        {
          themeSettings: {
            family: 'oled',
            mode: 'light',
            presetId: remoteCreatedTheme.id,
            modes: { oled: 'light', pikachu: 'dark', orchid: 'dark', rainbow: 'dark', custom: 'dark' },
            customPalettes: { dark: {}, light: {} },
            customThemes: [remoteCreatedTheme],
          },
          notificationSettings: {
            enabled: false,
            episodesEnabled: true,
            includeFavorites: true,
            episodeCheckIntervalMinutes: 30,
            updatesEnabled: false,
            updateCheckIntervalMinutes: 1440,
          },
          confirmSingleEpisodeDownload: true,
        },
        6000
      );
    client.pushDelta = async (payload) => {
      lastPushed = payload;
      return { ok: true, serverTime: 6500, appliedCount: 1 };
    };
    client.switchProfile = async (id) => ({
      ok: true,
      profileId: id,
      profile: { id, name: 'Profilo B', avatarColor: '#3B82F6' },
    });

    try {
      const pullRes = await SyncManager.performFullSync(undefined, true, { manual: true });
      assert.equal(pullRes.ok, true);
      // Applied remotely without re-queuing pending mutations
      assert.deepEqual(AppStorage.getPendingSyncMutations(), {});
      assert.equal(AppStorage.getThemePresetId(), remoteCreatedTheme.id);
      assert.equal(AppStorage.getCustomThemes()[0]?.id, remoteCreatedTheme.id);
      assert.equal(readNotificationSettings().enabled, false);
      assert.equal(readNotificationSettings().includeFavorites, true);
      assert.equal(readNotificationSettings().episodeCheckIntervalMinutes, 30);
      assert.equal(readNotificationSettings().updatesEnabled, false);
      assert.equal(DownloadService.getSettings().confirmSingleEpisodeDownload, true);
      // Local-only untouched
      assert.equal(DownloadService.getSettings().customDirectoryUri, 'content://local/keep');
      assert.equal(DownloadService.getSettings().wifiOnly, false);
      assert.equal(AppStorage.getNavBarMode(), 'auto-hide');
      assert.equal(AppStorage.getPlayerBrightness(), 0.33);
      assert.equal(AppStorage.getNotificationStateRaw()?.lastEpisodeCheckAt, 99999);

      // Bootstrap push (since === 0) must include the 3 new keys and exclude local-only keys
      lastPushed = null;
      client.pullDelta = async () => makePull({}, 7000);
      const bootRes = await SyncManager.performFullSync(0, true, { manual: true });
      assert.equal(bootRes.ok, true);
      assert(lastPushed?.sharedSettings?.themeSettings, 'bootstrap deve inviare themeSettings');
      assert(
        lastPushed?.sharedSettings?.notificationSettings,
        'bootstrap deve inviare notificationSettings'
      );
      assert.equal(lastPushed?.sharedSettings?.confirmSingleEpisodeDownload, true);
      assert.equal('NOTIFICATION_STATE' in (lastPushed?.sharedSettings || {}), false);
      assert.equal('customDirectoryUri' in (lastPushed?.sharedSettings || {}), false);
      assert.equal('wifiOnly' in (lastPushed?.sharedSettings || {}), false);
      assert.equal('player.brightness' in (lastPushed?.sharedSettings || {}), false);
      assert.equal('navBarMode' in (lastPushed?.sharedSettings || {}), false);

      // switchProfile applying remote deletion (`customThemes: []`) & false booleans
      client.pullDelta = async () =>
        makePull(
          {
            themeSettings: {
              family: 'oled',
              mode: 'dark',
              presetId: remoteCreatedTheme.id,
              customThemes: [],
            },
            notificationSettings: {
              enabled: true,
              episodesEnabled: false,
              includeFavorites: false,
              episodeCheckIntervalMinutes: 60,
              updatesEnabled: false,
              updateCheckIntervalMinutes: 720,
            },
            confirmSingleEpisodeDownload: false,
          },
          8000
        );
      const switched = await SyncManager.switchProfile('prof-b', 'Profilo B');
      assert.equal(switched, true);
      assert.deepEqual(AppStorage.getPendingSyncMutations(), {});
      assert.deepEqual(AppStorage.getCustomThemes(), []);
      assert.equal(AppStorage.getThemePresetId(), undefined);
      assert.equal(readNotificationSettings().episodesEnabled, false);
      assert.equal(DownloadService.getSettings().confirmSingleEpisodeDownload, false);

      // switchProfile to an empty profile (no remote sharedSettings) preserves device preferences
      client.pullDelta = async () => makePull({}, 9000);
      const switchedEmpty = await SyncManager.switchProfile('prof-empty', 'Nuovo Profilo');
      assert.equal(switchedEmpty, true);
      assert.equal(readNotificationSettings().episodesEnabled, false);
      assert.equal(DownloadService.getSettings().confirmSingleEpisodeDownload, false);
      assert.deepEqual(AppStorage.getFavorites(), []);
    } finally {
      client.pullDelta = origPull;
      client.pushDelta = origPush;
      client.switchProfile = origSwitch;
    }

    // Static check: sync-manager must never read NOTIFICATION_STATE into sharedSettings
    const syncManagerSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/services/sync/sync-manager.ts'),
      'utf-8'
    );
    assert(
      !syncManagerSrc.includes('getNotificationStateRaw'),
      'sync-manager non deve mai leggere NOTIFICATION_STATE'
    );
    assert(
      !syncManagerSrc.includes('setNotificationStateRaw'),
      'sync-manager non deve mai scrivere NOTIFICATION_STATE'
    );
    console.log('✓ End-to-end SyncManager performFullSync & switchProfile round-trip OK');
  }

  console.log('\n🎉 TUTTI I TEST SETTINGS SYNC VERIFICATION SUPERATI!\n');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
