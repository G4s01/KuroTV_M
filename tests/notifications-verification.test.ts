import assert from 'node:assert/strict';
import { AppStorage } from '../src/services/storage/app-storage';
import { AnimeWorldScraper } from '../src/services/scraper';
import { UpdaterService, UpdateStore } from '../src/services/updater';
import {
  DEFAULT_NOTIFICATION_SETTINGS,
  NotificationsService,
  clearNotificationRuntimeHistory,
  computeBackgroundMinimumIntervalMinutes,
  isCheckDue,
  normalizeNotificationSettings,
  readNotificationSettings,
  readNotificationState,
  resolveNotificationTapRoute,
  runEpisodeNotificationCheck,
  runUpdateNotificationCheck,
  writeNotificationSettings,
  type NotificationPayloadData,
} from '../src/services/notifications';

const sentNotifications: Array<{
  title: string;
  body: string;
  channelId: string;
  data: NotificationPayloadData;
}> = [];

let permissionGranted = true;

NotificationsService.setAdapterForTest({
  getPermissionsAsync: async () => ({
    status: permissionGranted ? 'granted' : 'denied',
    canAskAgain: !permissionGranted,
    granted: permissionGranted,
  }),
  requestPermissionsAsync: async () => ({
    status: permissionGranted ? 'granted' : 'denied',
    canAskAgain: !permissionGranted,
    granted: permissionGranted,
  }),
  scheduleImmediate: async (input) => {
    sentNotifications.push(input);
    return `notif-${sentNotifications.length}`;
  },
  ensureChannelsAsync: async () => {},
  setForegroundHandler: () => {},
});

const originalGetAnimeDetail = AnimeWorldScraper.getAnimeDetail.bind(AnimeWorldScraper);
const originalCheckForUpdates = UpdaterService.checkForUpdates.bind(UpdaterService);

function resetAll() {
  sentNotifications.length = 0;
  permissionGranted = true;
  clearNotificationRuntimeHistory();
  writeNotificationSettings(DEFAULT_NOTIFICATION_SETTINGS);
  AppStorage.setObject('user.continueWatching', []);
  AppStorage.setObject('user.favorites', []);
  UpdateStore.clearUpdate();
}

async function runTests() {
  let passed = 0;
  async function test(name: string, fn: () => void | Promise<void>) {
    resetAll();
    try {
      await fn();
      passed += 1;
      console.log(`PASS: ${name}`);
    } catch (err) {
      console.error(`FAIL: ${name}`);
      throw err;
    }
  }

  await test('normalizeNotificationSettings handles defaults and invalid intervals', () => {
    assert.deepEqual(normalizeNotificationSettings(null), DEFAULT_NOTIFICATION_SETTINGS);
    const normalized = normalizeNotificationSettings({
      enabled: false,
      episodesEnabled: true,
      includeFavorites: true,
      episodeCheckIntervalMinutes: 999 as any,
      updatesEnabled: true,
      updateCheckIntervalMinutes: -5 as any,
    });
    assert.equal(normalized.enabled, false);
    assert.equal(normalized.includeFavorites, true);
    assert.equal(normalized.episodeCheckIntervalMinutes, 60);
    assert.equal(normalized.updateCheckIntervalMinutes, 720);
  });

  await test('computeBackgroundMinimumIntervalMinutes picks smallest active interval', () => {
    assert.equal(
      computeBackgroundMinimumIntervalMinutes({
        ...DEFAULT_NOTIFICATION_SETTINGS,
        enabled: false,
      }),
      null
    );
    assert.equal(
      computeBackgroundMinimumIntervalMinutes({
        ...DEFAULT_NOTIFICATION_SETTINGS,
        episodesEnabled: false,
        updatesEnabled: false,
      }),
      null
    );
    assert.equal(
      computeBackgroundMinimumIntervalMinutes({
        ...DEFAULT_NOTIFICATION_SETTINGS,
        episodesEnabled: true,
        episodeCheckIntervalMinutes: 30,
        updatesEnabled: true,
        updateCheckIntervalMinutes: 720,
      }),
      30
    );
    assert.equal(
      computeBackgroundMinimumIntervalMinutes({
        ...DEFAULT_NOTIFICATION_SETTINGS,
        episodesEnabled: false,
        updatesEnabled: true,
        updateCheckIntervalMinutes: 360,
      }),
      360
    );
  });

  await test('isCheckDue honors interval and grace window', () => {
    const t0 = 1_700_000_000_000;
    assert.equal(isCheckDue(0, 60, t0), true);
    assert.equal(isCheckDue(t0, 60, t0 + 30 * 60_000), false);
    assert.equal(isCheckDue(t0, 60, t0 + 60 * 60_000), true);
    assert.equal(isCheckDue(t0, 60, t0 + 60 * 60_000 - 5_000), true);
  });

  await test('resolveNotificationTapRoute maps payloads safely', () => {
    assert.deepEqual(
      resolveNotificationTapRoute({ type: 'episode', animeId: 'one-piece.abc', episodeNumber: 12 }),
      { pathname: '/anime/[id]', params: { id: 'one-piece.abc' } }
    );
    assert.deepEqual(
      resolveNotificationTapRoute({ type: 'update', version: '2.0.0', versionCode: 99 }),
      { pathname: '/settings/about', params: { scrollTo: 'update' } }
    );
    assert.equal(resolveNotificationTapRoute({ type: 'test' }), null);
    assert.equal(resolveNotificationTapRoute(null), null);
  });

  await test('episode check notifies new episode on caught-up item and avoids duplicates', async () => {
    AppStorage.setObject('user.continueWatching', [
      {
        animeId: 'frieren.123',
        title: 'Frieren',
        thumbnail: '',
        episodeId: 'ep-5',
        episodeNumber: 5,
        totalEpisodes: '?',
        position: 100,
        duration: 100,
        percentage: 100,
        updatedAt: 1,
        isCaughtUp: true,
      },
    ]);

    (AnimeWorldScraper as any).getAnimeDetail = async () => ({
      id: 'frieren.123',
      title: 'Frieren',
      totalEpisodes: '?',
      status: 'In corso',
      episodes: [
        { id: 'ep-5', number: 5 },
        { id: 'ep-6', number: 6, dataId: 'd6' },
      ],
    });

    const t1 = 1_700_000_000_000;
    const first = await runEpisodeNotificationCheck({ now: t1 });
    assert.equal(first.skipped, false);
    assert.equal(first.summary.foundCount, 1);
    assert.equal(first.summary.notifiedCount, 1);
    assert.equal(sentNotifications.length, 1);
    assert.equal(sentNotifications[0].channelId, 'episodes');
    assert.match(sentNotifications[0].body, /Frieren — Episodio 6/);

    const cw = AppStorage.getContinueWatching();
    assert.equal(cw[0].episodeNumber, 6);
    assert.equal(cw[0].isCaughtUp, false);

    // Not due yet -> skipped
    const skipped = await runEpisodeNotificationCheck({ now: t1 + 10 * 60_000 });
    assert.equal(skipped.skipped, true);
    assert.equal(sentNotifications.length, 1);

    // Even if forced, same episode must not notify again
    AppStorage.setObject('user.continueWatching', [
      {
        animeId: 'frieren.123',
        title: 'Frieren',
        thumbnail: '',
        episodeId: 'ep-5',
        episodeNumber: 5,
        totalEpisodes: '?',
        position: 100,
        duration: 100,
        percentage: 100,
        updatedAt: 1,
        isCaughtUp: true,
      },
    ]);
    const forced = await runEpisodeNotificationCheck({ force: true, now: t1 + 120 * 60_000 });
    assert.equal(forced.summary.foundCount, 0);
    assert.equal(sentNotifications.length, 1);
  });

  await test('favorites baseline seeds silently then notifies subsequent releases', async () => {
    writeNotificationSettings({ includeFavorites: true });
    AppStorage.setObject('user.favorites', [
      { id: 'dandadan.99', title: 'Dandadan', image: '', url: '' },
    ]);

    let latestEp = 4;
    (AnimeWorldScraper as any).getAnimeDetail = async () => ({
      id: 'dandadan.99',
      title: 'Dandadan',
      totalEpisodes: '?',
      status: 'In corso',
      episodes: Array.from({ length: latestEp }, (_, idx) => ({
        id: `ep-${idx + 1}`,
        number: idx + 1,
      })),
    });

    const t1 = 1_700_000_000_000;
    const seedRun = await runEpisodeNotificationCheck({ now: t1 });
    assert.equal(seedRun.summary.foundCount, 0);
    assert.equal(sentNotifications.length, 0);

    latestEp = 5;
    const releaseRun = await runEpisodeNotificationCheck({ now: t1 + 61 * 60_000 });
    assert.equal(releaseRun.summary.foundCount, 1);
    assert.equal(sentNotifications.length, 1);
    assert.match(sentNotifications[0].body, /Dandadan — Episodio 5/);
  });

  await test('batches 4+ new episodes into one summary notification', async () => {
    AppStorage.setObject('user.continueWatching', [
      { animeId: 'a1', title: 'Anime 1', thumbnail: '', episodeId: '1', episodeNumber: 1, position: 1, duration: 1, percentage: 100, updatedAt: 1, isCaughtUp: true },
      { animeId: 'a2', title: 'Anime 2', thumbnail: '', episodeId: '1', episodeNumber: 1, position: 1, duration: 1, percentage: 100, updatedAt: 1, isCaughtUp: true },
      { animeId: 'a3', title: 'Anime 3', thumbnail: '', episodeId: '1', episodeNumber: 1, position: 1, duration: 1, percentage: 100, updatedAt: 1, isCaughtUp: true },
      { animeId: 'a4', title: 'Anime 4', thumbnail: '', episodeId: '1', episodeNumber: 1, position: 1, duration: 1, percentage: 100, updatedAt: 1, isCaughtUp: true },
    ]);

    (AnimeWorldScraper as any).getAnimeDetail = async (id: string) => ({
      id,
      title: id,
      totalEpisodes: '?',
      status: 'In corso',
      episodes: [
        { id: '1', number: 1 },
        { id: '2', number: 2 },
      ],
    });

    const res = await runEpisodeNotificationCheck({ force: true });
    assert.equal(res.summary.foundCount, 4);
    assert.equal(sentNotifications.length, 1);
    assert.match(sentNotifications[0].title, /4 nuovi episodi/);
  });

  await test('update check notifies once per versionCode and again on newer release', async () => {
    let remoteVersionCode = 90;
    let remoteVersion = '1.1.0';
    (UpdaterService as any).checkForUpdates = async () => ({
      isUpdateAvailable: true,
      currentVersion: '1.0.0',
      currentVersionCode: 89,
      manifest: {
        version: remoteVersion,
        versionCode: remoteVersionCode,
        apkUrl: 'https://example.com/app.apk',
        releaseNotes: 'Nuovo sistema notifiche',
        sha256: '',
        mandatory: false,
        publishedAt: new Date().toISOString(),
      },
    });

    const t1 = 1_700_000_000_000;
    const first = await runUpdateNotificationCheck({ now: t1 });
    assert.equal(first.summary.isUpdateAvailable, true);
    assert.equal(first.summary.notified, true);
    assert.equal(sentNotifications.length, 1);
    assert.equal(sentNotifications[0].channelId, 'updates');
    assert.equal(readNotificationState().lastNotifiedUpdateVersionCode, 90);
    assert.equal(UpdateStore.getPendingUpdate()?.manifest?.versionCode, 90);

    // Same versionCode after interval -> should NOT re-notify
    const second = await runUpdateNotificationCheck({ now: t1 + 13 * 60 * 60_000 });
    assert.equal(second.summary.notified, false);
    assert.equal(sentNotifications.length, 1);

    // Newer versionCode -> notifies again
    remoteVersionCode = 91;
    remoteVersion = '1.1.1';
    const third = await runUpdateNotificationCheck({ now: t1 + 26 * 60 * 60_000 });
    assert.equal(third.summary.notified, true);
    assert.equal(sentNotifications.length, 2);
    assert.equal(readNotificationState().lastNotifiedUpdateVersionCode, 91);
  });

  await test('readNotificationSettings persists changes across updates', () => {
    writeNotificationSettings({
      enabled: true,
      episodeCheckIntervalMinutes: 30,
      updateCheckIntervalMinutes: 1440,
      includeFavorites: true,
    });
    const saved = readNotificationSettings();
    assert.equal(saved.episodeCheckIntervalMinutes, 30);
    assert.equal(saved.updateCheckIntervalMinutes, 1440);
    assert.equal(saved.includeFavorites, true);
  });

  (AnimeWorldScraper as any).getAnimeDetail = originalGetAnimeDetail;
  (UpdaterService as any).checkForUpdates = originalCheckForUpdates;
  console.log(`\nALL ${passed} NOTIFICATION TESTS PASSED.`);
}

runTests().catch((err) => {
  (AnimeWorldScraper as any).getAnimeDetail = originalGetAnimeDetail;
  (UpdaterService as any).checkForUpdates = originalCheckForUpdates;
  console.error(err);
  process.exit(1);
});
