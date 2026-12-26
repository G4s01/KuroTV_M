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

export async function runHomeExploreDownloadsTests(): Promise<void> {
  // -----------------------------------------------------------------------------
  // 14. Verifica Ridefinizione Schermata Home & Scraper
  // -----------------------------------------------------------------------------
  console.log('\n[14/14] Verifica Ridefinizione Schermata Home & Scraper (Raccomandati, Play/Info, Caroselli, Upcoming)...');

  // 1. Verifica Metodi Scraper & Parser Home
  const { AnimeWorldScraper: AwScraper } = await import('../../src/services/scraper/index');
  const { parseHomePage: testParseHome } = await import('../../src/services/scraper/parsers/home.parser');

  assert.strictEqual(typeof AwScraper.getUpcoming, 'function', 'AnimeWorldScraper deve esporre getUpcoming');

  // Mock HTML di test che include la top 8 raccomandati, ongoing, upcoming e newAdded
  const mockHomeHtml = `
  <html>
    <body>
      <div id="swiper-container">
        <div class="items swiper-wrapper">
          <div class="item swiper-slide" style="background-image: url(https://img.animeworld.ac/slider/1.png)">
            <div class="info">
              <a class="name" href="/play/rec-1.abc">Recommended Anime 1</a>
              <p>Descrizione 1</p>
            </div>
          </div>
          <div class="item swiper-slide" style="background-image: url(https://img.animeworld.ac/slider/2.png)">
            <div class="info">
              <a class="name" href="/play/rec-2.def">Recommended Anime 2</a>
              <p>Descrizione 2</p>
            </div>
          </div>
          <div class="item swiper-slide" style="background-image: url(https://img.animeworld.ac/slider/3.png)">
            <div class="info">
              <a class="name" href="/play/rec-3.ghi">Recommended Anime 3</a>
              <p>Descrizione 3</p>
            </div>
          </div>
        </div>
      </div>
      <div class="widget hotnew">
        <div class="widget-body">
          <div class="content"><div class="item"><div class="inner"><a class="name" href="/play/latest-1.xyz">Latest Ep 1</a><img src="https://img/1.png"/></div></div></div>
          <div class="content"></div>
          <div class="content"></div>
          <div class="content"><div class="item"><div class="inner"><a class="name" href="/play/trend-1.xyz">Trending Anime 1</a><img src="https://img/t1.png"/></div></div></div>
        </div>
      </div>
      <div class="widget">
        <div class="widget-title"><a href="/ongoing">Guarda tutto</a><div class="title">Anime in corso</div></div>
        <div class="widget-body"><div class="film-list"><div class="item"><div class="inner"><a class="name" href="/play/ongoing-1.xyz">Ongoing Anime 1</a><img src="https://img/o1.png"/></div></div></div></div>
      </div>
      <div class="widget">
        <div class="widget-title"><a href="/upcoming/2027/winter">Guarda tutto</a><div class="title">Uscite Inverno 2027</div></div>
        <div class="widget-body"><div class="film-list"><div class="item"><div class="inner"><a class="name" href="/play/upcoming-1.xyz">Upcoming Anime 1</a><img src="https://img/u1.png"/></div></div></div></div>
      </div>
      <div class="widget simple-film-list">
        <div class="widget-title"><div class="title">Nuove aggiunte</div></div>
        <div class="widget-body"><div class="item"><a class="name" href="/play/new-1.xyz">New Anime 1</a><img src="https://img/n1.png"/></div></div>
      </div>
    </body>
  </html>
  `;

  const parsedHome = testParseHome(mockHomeHtml, 'https://www.animeworld.ac');
  assert.strictEqual(parsedHome.sliders.length, 3, 'Devono essere parsati 3 slider mock');
  assert.strictEqual(parsedHome.sliders[0].rank, '1', 'Primo slider deve avere rank 1');
  assert.strictEqual(parsedHome.sliders[1].rank, '2', 'Secondo slider deve avere rank 2');
  assert.strictEqual(parsedHome.sliders[0].image, 'https://img.animeworld.ac/slider/1.png', 'Primo slider deve contenere image estratta dallo style');
  assert.strictEqual(parsedHome.all.length, 1, 'Ultimi episodi deve contenere 1 item');
  assert.strictEqual(parsedHome.trending.length, 1, 'Tendenze deve contenere 1 item');
  assert.strictEqual(parsedHome.ongoing.length, 1, 'In corso deve contenere 1 item');
  assert.strictEqual(parsedHome.upcoming.length, 1, 'Upcoming deve contenere 1 item');
  assert.strictEqual(parsedHome.upcomingTitle, 'Uscite Inverno 2027', 'Titolo stagionale upcoming deve essere corretto');
  assert.strictEqual(parsedHome.newAdded.length, 1, 'Nuove aggiunte deve contenere 1 item');

  // 2. Verifica Scraper Upcoming & parseSearchPage (.film-listnext e prevenzione corruzione titolo)
  const { parseSearchPage: testParseSearch } = await import('../../src/services/scraper/parsers/search.parser');
  const mockUpcomingHtml = `
  <html>
    <body>
      <div class="film-listnext">
        <div class="item">
          <div class="inner">
            <a href="/play/im-looking-for-zombie.PuzK7" class="poster">
              <img src="https://img/zombie.jpg"/>
            </a>
            <a href="/play/im-looking-for-zombie.PuzK7" class="name">#I'm Looking For a Zombie</a>
          </div>
        </div>
        <div class="item">
          <div class="inner">
            <a href="/play/my-happy-marriage-special-ita.6vpuG" class="poster">
              <img src="https://img/marriage.jpg"/>
              <div class="status">
                <div class="dub">DUB</div>
                <div class="special">Special</div>
              </div>
            </a>
            <a href="/play/my-happy-marriage-special-ita.6vpuG" class="name">My Happy Marriage Special (ITA)</a>
          </div>
        </div>
      </div>
    </body>
  </html>
  `;
  const parsedUpcoming = testParseSearch(mockUpcomingHtml, 'https://www.animeworld.ac');
  assert.strictEqual(parsedUpcoming.items.length, 2, 'parseSearchPage deve supportare .film-listnext e trovare 2 item');
  assert.strictEqual(parsedUpcoming.items[0].title, "#I'm Looking For a Zombie", 'Primo titolo deve essere corretto');
  assert.strictEqual(parsedUpcoming.items[1].title, 'My Happy Marriage Special (ITA)', 'Il titolo del secondo item NON deve essere corrotto da badge DUB/Special dentro poster');
  assert.strictEqual(parsedUpcoming.items[1].id, 'my-happy-marriage-special-ita.6vpuG', 'Slug secondo item corretto');

  // 3. Verifica Codice Sorgente app/(tabs)/index.tsx (Bi-directional Sync, Snapping & Zero CLS)
  const indexSource = fs.readFileSync(path.resolve(process.cwd(), 'app/(tabs)/index.tsx'), 'utf-8');
  assert(indexSource.includes('RACCOMANDATI'), 'index.tsx deve contenere la sezione RACCOMANDATI');
  assert(indexSource.includes('handlePlayHero'), 'index.tsx deve implementare handlePlayHero per avviare la riproduzione dal banner');
  assert(indexSource.includes('RIPRODUCI'), 'index.tsx deve mostrare il pulsante RIPRODUCI nel banner hero');
  assert(indexSource.includes('INFO'), 'index.tsx deve mostrare il pulsante INFO nel banner hero');
  assert(indexSource.includes('handleSelectRecommended'), 'index.tsx deve gestire la selezione dal carosello raccomandati');
  assert(indexSource.includes('handleRecommendedScroll'), 'index.tsx deve sincronizzare il focus durante lo scorrimento del carosello');
  assert(indexSource.includes('handleHeroScroll'), 'index.tsx deve sincronizzare il carosello durante lo scorrimento del banner hero');
  assert(indexSource.includes('heroScrollRef'), 'index.tsx deve referenziare heroScrollRef per lo swiper orizzontale in testa');
  assert(indexSource.includes('snapToOffsets'), 'index.tsx deve implementare snapToOffsets per lo snapping touch pulito');
  assert(indexSource.includes('activeScrollSourceRef'), 'index.tsx deve usare activeScrollSourceRef per prevenire scroll loop infiniti');
  assert(indexSource.includes('paddingRight: Math.max(16, contentWidth - RECOMMENDED_ITEM_WIDTH - 16)') || indexSource.includes('paddingRight: Math.max(16, windowWidth - RECOMMENDED_ITEM_WIDTH - 16)'), 'index.tsx deve calcolare dynamic paddingRight per permettere a card #8 di raggiungere il focus');
  assert(indexSource.includes('ULTIMI EPISODI USCITI'), 'index.tsx deve contenere il carosello ULTIMI EPISODI USCITI');
  assert(indexSource.includes('TENDENZE'), 'index.tsx deve contenere il carosello TENDENZE');
  assert(indexSource.includes('ANIME IN CORSO'), 'index.tsx deve contenere il carosello ANIME IN CORSO');
  assert(indexSource.includes('PROSSIME USCITE'), 'index.tsx deve supportare il titolo dinamico per le uscite di stagione');
  assert(indexSource.includes('NUOVE AGGIUNTE'), 'index.tsx deve contenere il carosello NUOVE AGGIUNTE');
  assert(indexSource.includes('hasContinueWatching={continueWatching.length > 0}'), 'index.tsx deve sincronizzare continueWatching con HomeScreenSkeleton');

  // 4. Verifica Struttura HomeScreenSkeleton.tsx & Zero Layout Shift (CLS)
  const homeSkelSource = fs.readFileSync(path.resolve(process.cwd(), 'src/components/skeleton/HomeScreenSkeleton.tsx'), 'utf-8');
  assert(homeSkelSource.includes('const HERO_HEIGHT = 320;'), 'HomeScreenSkeleton deve avere HERO_HEIGHT = 320 per zero CLS con index.tsx');
  assert(homeSkelSource.includes('recommendedCardSkeleton'), 'HomeScreenSkeleton deve modellare il carosello dei raccomandati');
  assert(homeSkelSource.includes('heroActionsRow'), 'HomeScreenSkeleton deve modellare i due pulsanti Play e Info nel banner');
  assert(homeSkelSource.includes('hasContinueWatching'), 'HomeScreenSkeleton deve supportare hasContinueWatching');
  assert(homeSkelSource.includes('continueThumbWrapper'), 'HomeScreenSkeleton deve supportare continueThumbWrapper');

  console.log('✓ Ridefinizione Schermata Home & Scraper verificate con successo.');

  // -----------------------------------------------------------------------------
  // 15. Verifica Palinsesto / Schedule & Fix Aggiornamenti Manuali
  // -----------------------------------------------------------------------------
  console.log('\n[15/15] Verifica Palinsesto / Schedule & Fix Aggiornamenti Manuali...');

  // 1. Verifica Parser Palinsesto / Schedule
  const { parseSchedulePage } = await import('../../src/services/scraper/parsers/schedule.parser');
  const mockScheduleHtml = `
  <!DOCTYPE html>
  <html>
    <body>
      <div class="sch" id="sch">
        <section class="sch-hero" data-at="1794321000000">
          <a class="sch-ht" href="/play/nia-liston.VVpfI" data-jtitle="Kyouran Reijou">Nia Liston: The Merciless Maiden</a>
          <div class="sch-hm"><span class="sch-ep">Episodio 6</span></div>
          <div class="sch-hw"><span class="sch-hwt">Oggi · 15:30</span></div>
          <img class="sch-hbg" src="https://img/nia.jpg" />
        </section>

        <div class="sch-bar">
          <div class="sch-wk">Settimana <b>9 nov – 15 nov</b></div>
        </div>

        <div class="sch-days">
          <section class="sch-day" id="sch-d-mon" data-day="mon" data-name="Lunedì" data-label="9 nov">
            <div class="sch-dh">
              <h3 class="sch-hx">Lunedì <span>9 nov</span></h3>
              <span class="sch-dc">2 uscite</span>
            </div>
            <ul class="sch-tl">
              <li class="sch-row is-done" data-time="15:00">
                <span class="sch-time">15:00</span>
                <a class="sch-item" href="/play/witch-potion.AGegB">
                  <span class="sch-po"><img src="https://img/witch.jpg"/></span>
                  <span class="sch-cb">
                    <span class="sch-ct" data-jtitle="Doumo Suki">Love Potion</span>
                    <span class="sch-cm"><span class="sch-ep">Episodio 6</span><span class="sch-st">Uscito</span></span>
                  </span>
                </a>
              </li>
              <li class="sch-row is-pause" data-time="15:30" data-paused="1">
                <span class="sch-time">15:30</span>
                <a class="sch-item" href="/play/reborn-goblin.UC3Im">
                  <span class="sch-po"><img src="https://img/goblin.jpg"/></span>
                  <span class="sch-cb">
                    <span class="sch-ct">Reborn Goblin</span>
                    <span class="sch-cm"><span class="sch-ep">Episodio 7</span><span class="sch-st">In pausa</span></span>
                  </span>
                </a>
              </li>
            </ul>
          </section>
          <section class="sch-day is-today" id="sch-d-tue" data-day="tue" data-name="Martedì" data-label="10 nov">
            <ul class="sch-tl">
              <li class="sch-row" data-time="18:00">
                <span class="sch-time">18:00</span>
                <a class="sch-item" href="/play/mage-life.4SaIK">
                  <span class="sch-po"><img src="https://img/mage.jpg"/></span>
                  <span class="sch-cb">
                    <span class="sch-ct">Mage Life</span>
                    <span class="sch-cm"><span class="sch-ep">Episodio 5</span><span class="sch-st">Alle 18:00</span></span>
                  </span>
                </a>
              </li>
            </ul>
          </section>
        </div>

        <section class="sch-unk">
          <ul class="sch-ul">
            <li>
              <a class="sch-u" href="/play/one-piece-ita.d5nahE">
                <span class="sch-uq"><img src="https://img/op.jpg"/></span>
                <span class="sch-ub">
                  <span class="sch-ut">One Piece (ITA)</span>
                  <span class="sch-um"><span class="sch-uep">Ep. 947</span><span class="sch-tag">ITA</span></span>
                </span>
              </a>
            </li>
          </ul>
        </section>
      </div>
    </body>
  </html>
  `;

  const parsedSchedule = parseSchedulePage(mockScheduleHtml, 'https://www.animeworld.ac');
  assert.strictEqual(parsedSchedule.weekLabel, 'Settimana 9 nov – 15 nov', 'Week label deve essere corretta');
  assert(parsedSchedule.hero !== undefined, 'Hero deve essere presente');
  assert.strictEqual(parsedSchedule.hero?.title, 'Nia Liston: The Merciless Maiden', 'Hero title corretto');
  assert.strictEqual(parsedSchedule.hero?.id, 'nia-liston.VVpfI', 'Hero id corretto');
  assert.strictEqual(parsedSchedule.days.length, 2, 'Devono esserci 2 giorni');
  assert.strictEqual(parsedSchedule.days[0].items.length, 2, 'Lunedì deve avere 2 uscite');
  assert.strictEqual(parsedSchedule.days[0].items[0].isDone, true, 'Prima uscita Lunedì deve essere isDone');
  assert.strictEqual(parsedSchedule.days[0].items[1].isPause, true, 'Seconda uscita Lunedì deve essere isPause');
  assert.strictEqual(parsedSchedule.days[1].isToday, true, 'Martedì deve essere isToday');
  assert.strictEqual(parsedSchedule.unscheduled.length, 1, 'Unscheduled deve avere 1 elemento');
  assert.strictEqual(parsedSchedule.unscheduled[0].title, 'One Piece (ITA)', 'Titolo serie senza data fissa corretto');

  // 2. Storage Cache Palinsesto
  AppStorage.saveScheduleData(parsedSchedule);
  const cachedSchedule = AppStorage.getScheduleData();
  assert.strictEqual(cachedSchedule?.weekLabel, parsedSchedule.weekLabel, 'AppStorage deve memorizzare e recuperare scheduleData');

  // 3. Verifica Scraper & Query options
  const { AnimeWorldScraper } = await import('../../src/services/scraper/index');
  assert(typeof AnimeWorldScraper.getSchedule === 'function', 'AnimeWorldScraper deve esporre getSchedule');
  const { animeQueryKeys, scheduleQueryOptions } = await import('../../src/services/queries/anime-queries');
  assert.deepStrictEqual(animeQueryKeys.schedule(), ['anime', 'schedule'], 'animeQueryKeys.schedule deve essere definito');
  const schedOpts = scheduleQueryOptions();
  assert.strictEqual(typeof schedOpts.queryFn, 'function', 'scheduleQueryOptions deve avere queryFn');

  // 4. Verifica Skeleton Palinsesto
  const { ScheduleScreenSkeleton } = await import('../../src/components/skeleton/ScheduleScreenSkeleton');
  assert(typeof ScheduleScreenSkeleton === 'function', 'ScheduleScreenSkeleton deve essere esportato');

  // 5. Verifica Sorgente app/(tabs)/explore.tsx (Palinsesto / Programmazione)
  const exploreSource = fs.readFileSync(path.resolve(process.cwd(), 'app/(tabs)/explore.tsx'), 'utf-8');
  const exploreStylesSource = fs.readFileSync(path.resolve(process.cwd(), 'src/components/explore/explore.styles.ts'), 'utf-8');
  assert(exploreSource.includes('PALINSESTO'), 'explore.tsx deve mostrare il titolo PALINSESTO');
  assert(exploreSource.includes('scheduleQueryOptions'), 'explore.tsx deve invocare scheduleQueryOptions');
  assert(exploreSource.includes('ScheduleScreenSkeleton'), 'explore.tsx deve integrare ScheduleScreenSkeleton');
  assert(exploreSource.includes('FlashList'), 'explore.tsx deve virtualizzare le liste con FlashList');
  assert(exploreSource.includes('selectedDayId'), 'explore.tsx deve gestire lo stato del giorno selezionato');
  assert(!exploreSource.includes('SENZA DATA'), 'explore.tsx non deve avere la sezione SENZA DATA nel palinsesto');
  assert(exploreSource.includes('dayTabLabel'), 'explore.tsx deve usare dayTabLabel per il nome del giorno (es. SAB 14)');
  assert(!exploreSource.includes('dayTabBadge'), 'explore.tsx non deve mostrare il badge con il numero di uscite del giorno');
  assert(exploreSource.includes('heroBanner'), 'explore.tsx deve supportare il banner Hero Prossima Uscita');
  assert(exploreSource.includes('findTodayScheduleDay'), 'explore.tsx deve risolvere dinamicamente il giorno corrente con findTodayScheduleDay');
  assert(exploreSource.includes('findNextReleaseTarget'), 'explore.tsx deve calcolare la prossima uscita dalla lista con findNextReleaseTarget');
  assert(exploreSource.includes('scrollToIndex'), 'explore.tsx deve scorrere alla posizione esatta della prossima uscita nella lista');
  assert(exploreStylesSource.includes("flexDirection: 'column'") && exploreStylesSource.includes('heroBadgeRow'), 'explore.styles.ts deve disporre la data/ora di PROSSIMA USCITA a caporiga');
  assert(exploreStylesSource.includes('minWidth: 0') && exploreStylesSource.includes('flexShrink: 1'), 'explore.styles.ts deve evitare overflow orizzontale nel banner PROSSIMA USCITA');

  // 5b. Verifica Helper Schedule Utils (giorno corrente & prossima uscita)
  const {
    getDayIdFromDate,
    findTodayScheduleDay,
    findNextReleaseTarget,
  } = await import('../../src/components/explore/schedule-utils');
  const wedNight = new Date(2026, 11, 23, 20, 30, 18); // Mercoledì 23 dic 2026 20:30:18
  assert.strictEqual(getDayIdFromDate(wedNight), 'wed', 'Mercoledì deve mappare su wed');
  const weekDays = [
    {
      dayId: 'mon',
      dayName: 'Lunedì',
      dayLabel: '21 dic',
      count: 1,
      isToday: true, // flag cached stale
      items: [
        { id: 'mon-1', title: 'Monday Show', poster: '', time: '00:30', status: 'USCITO', isDone: true, link: '' },
      ],
    },
    {
      dayId: 'wed',
      dayName: 'Mercoledì',
      dayLabel: '23 dic',
      count: 3,
      isToday: false,
      items: [
        { id: 'wed-1', title: 'Past Show', poster: '', time: '18:00', status: 'ALLE 18:00', isDone: false, link: '' },
        { id: 'wed-2', title: 'Paused Later', poster: '', time: '21:00', status: 'IN PAUSA', isPause: true, link: '' },
        { id: 'wed-3', title: 'Next Today', poster: '', time: '22:15', status: 'ALLE 22:15', isDone: false, link: '' },
      ],
    },
    {
      dayId: 'thu',
      dayName: 'Giovedì',
      dayLabel: '24 dic',
      count: 2,
      isToday: false,
      items: [
        { id: 'thu-1', title: 'Paused Thu', poster: '', time: '00:10', status: 'IN PAUSA', isPause: true, link: '' },
        { id: 'thu-2', title: 'First Tomorrow', poster: '', time: '00:30', status: 'ALLE 00:30', isDone: false, link: '' },
      ],
    },
  ];
  const todayResolved = findTodayScheduleDay(weekDays, wedNight);
  assert.strictEqual(todayResolved?.day.dayId, 'wed', 'findTodayScheduleDay deve preferire la data reale del dispositivo rispetto a isToday stantio');
  const nextToday = findNextReleaseTarget(weekDays, wedNight);
  assert.strictEqual(nextToday?.isToday, true, 'Deve scegliere la prossima uscita di oggi se presente');
  assert.strictEqual(nextToday?.item.id, 'wed-3', 'Deve saltare i titoli passati e in pausa');
  assert.strictEqual(nextToday?.itemIndex, 2, 'Deve restituire l indice corretto nella lista del giorno');
  assert.strictEqual(nextToday?.timeLabel, 'OGGI · 22:15', 'Label oggi corretta');

  const wedLateNight = new Date(2026, 11, 23, 23, 0, 0);
  const nextTomorrow = findNextReleaseTarget(weekDays, wedLateNight);
  assert.strictEqual(nextTomorrow?.isToday, false, 'A fine giornata deve passare al giorno successivo');
  assert.strictEqual(nextTomorrow?.isTomorrow, true, 'Il giorno successivo deve avere isTomorrow=true');
  assert.strictEqual(nextTomorrow?.day.dayId, 'thu', 'Deve puntare a giovedì');
  assert.strictEqual(nextTomorrow?.item.id, 'thu-2', 'Deve puntare al primo titolo non in pausa del giorno successivo');
  assert.strictEqual(nextTomorrow?.itemIndex, 1, 'Deve restituire l indice corretto del giorno successivo');
  assert.strictEqual(nextTomorrow?.timeLabel, 'DOMANI, Giovedì 24 dic - 00:30', 'Label domani formattata correttamente');

  const sunLateNight = new Date(2026, 11, 27, 23, 30, 0);
  const sundayWrapDays = [
    {
      dayId: 'mon',
      dayName: 'Lunedì',
      dayLabel: '21 dic',
      count: 1,
      isToday: false,
      items: [
        { id: 'mon-wrap', title: 'Monday First', poster: '', time: '00:30', status: 'ALLE 00:30', isDone: false, link: '' },
      ],
    },
    {
      dayId: 'sun',
      dayName: 'Domenica',
      dayLabel: '27 dic',
      count: 1,
      isToday: true,
      items: [
        { id: 'sun-done', title: 'Sunday Done', poster: '', time: '18:00', status: 'USCITO', isDone: true, link: '' },
      ],
    },
  ];
  const wrappedNext = findNextReleaseTarget(sundayWrapDays, sunLateNight);
  assert.strictEqual(wrappedNext?.day.dayId, 'mon', 'Domenica sera deve puntare al primo titolo di lunedì');
  assert.strictEqual(wrappedNext?.isTomorrow, true, 'Lunedì dopo domenica deve avere isTomorrow=true');
  assert.strictEqual(wrappedNext?.timeLabel, 'DOMANI, Lunedì - 00:30', 'Quando si riparte da inizio settimana non deve mostrare la vecchia data');

  // 6. Verifica Bottom Tabs Layout
  const scheduleTabLayoutSource = fs.readFileSync(path.resolve(process.cwd(), 'app/(tabs)/_layout.tsx'), 'utf-8');
  assert(scheduleTabLayoutSource.includes('name="explore"'), 'TabLayout deve contenere lo screen explore');
  assert(scheduleTabLayoutSource.includes('calendar'), 'TabLayout deve usare l icona calendar per explore');
  assert(scheduleTabLayoutSource.includes('name="explore"') && scheduleTabLayoutSource.includes('href: null'), 'explore deve avere href: null nel TabLayout poichè il pulsante è stato spostato in Home');

  // 7. Verifica Fix Aggiornamenti Manuali in settings.tsx / about.tsx
  const settingsFixedSource = fs.existsSync(path.resolve(process.cwd(), 'app/settings/about.tsx'))
    ? fs.readFileSync(path.resolve(process.cwd(), 'app/settings/about.tsx'), 'utf-8')
    : fs.readFileSync(path.resolve(process.cwd(), 'app/(tabs)/settings.tsx'), 'utf-8');
  assert(settingsFixedSource.includes('onPress={() => handleStartDownloadUpdate()}'), 'settings/about deve non passare event a handleStartDownloadUpdate');
  assert(settingsFixedSource.includes('isManifest = (m: any): boolean =>'), 'settings/about deve validare che il manifest passato sia un UpdateManifest valido');
  assert(settingsFixedSource.includes("prev === 'idle' || prev === 'error' ? 'available' : prev"), 'settings/about deve recuperare dallo stato di errore al focus');

  console.log('✓ Palinsesto / Schedule & Fix Aggiornamenti Manuali verificati con successo.');

  // -----------------------------------------------------------------------------
  // 16. Verifica Ricerca, Cronologia Ricerche (Google Style) & Fix Filtri / Audio
  // -----------------------------------------------------------------------------
  console.log('\n[16/16] Verifica Cronologia Ricerche, Filtri Avanzati (Multi-Genere & Audio) & Fix Scraper...');

  // 1. Verifica Storage Cronologia Ricerca in AppStorage
  AppStorage.clearSearchHistory();
  assert.deepStrictEqual(AppStorage.getSearchHistory(), [], 'Cronologia ricerche deve iniziare vuota');

  AppStorage.addSearchHistory('Naruto');
  AppStorage.addSearchHistory('One Piece');
  AppStorage.addSearchHistory('Attack on Titan');
  // Inserimento duplicato: deve riposizionare in testa senza duplicare
  AppStorage.addSearchHistory('naruto');

  let searchHist = AppStorage.getSearchHistory();
  assert.strictEqual(searchHist.length, 3, 'Cronologia ricerche deve contenere 3 elementi unici');
  assert.strictEqual(searchHist[0].query, 'naruto', 'L ultimo elemento cercato deve essere in cima');

  // Rimozione singolo elemento
  AppStorage.removeSearchHistoryItem('one piece');
  searchHist = AppStorage.getSearchHistory();
  assert.strictEqual(searchHist.length, 2, 'Dopo rimozione di One Piece devono rimanere 2 ricerche');
  assert(!searchHist.some((h) => h.query.toLowerCase() === 'one piece'), 'One Piece non deve più essere presente');

  // Retention slider & spegnimento cronologia (OFF / -1)
  AppStorage.setSearchHistoryRetentionDays(-1);
  assert.strictEqual(AppStorage.isSearchHistoryEnabled(), false, 'Retention -1 deve disattivare la cronologia');
  assert.deepStrictEqual(AppStorage.getSearchHistory(), [], 'Con cronologia disattivata getSearchHistory deve restituire array vuoto');

  // Riattivazione retention a 90 giorni
  AppStorage.setSearchHistoryRetentionDays(90);
  assert.strictEqual(AppStorage.isSearchHistoryEnabled(), true, 'Retention 90 deve riattivare la cronologia ricerche');
  AppStorage.addSearchHistory('Bleach');
  assert.strictEqual(AppStorage.getSearchHistory().length, 1, 'Dopo riattivazione la nuova ricerca deve essere salvata');
  AppStorage.clearSearchHistory();
  assert.deepStrictEqual(AppStorage.getSearchHistory(), [], 'clearSearchHistory deve svuotare la cronologia');

  // Verifica filtraggio prefissi e ricerche incomplete (mantiene solo la ricerca più completa e finale)
  AppStorage.clearSearchHistory();
  AppStorage.addSearchHistory('One');
  AppStorage.addSearchHistory('One P');
  AppStorage.addSearchHistory('One Piece');
  let prefixHist = AppStorage.getSearchHistory();
  assert.strictEqual(prefixHist.length, 1, 'Deve rimanere solo la ricerca finale più completa');
  assert.strictEqual(prefixHist[0].query, 'One Piece', 'La ricerca salvata deve essere One Piece');

  AppStorage.addSearchHistory('Attack');
  AppStorage.addSearchHistory('Attack on');
  AppStorage.addSearchHistory('Attack on Titan');
  prefixHist = AppStorage.getSearchHistory();
  assert.strictEqual(prefixHist.length, 2, 'Devono essere presenti solo le due ricerche complete');
  assert.strictEqual(prefixHist[0].query, 'Attack on Titan', 'Attack on Titan deve essere in cima');
  assert.strictEqual(prefixHist[1].query, 'One Piece', 'One Piece deve rimanere al secondo posto');
  AppStorage.clearSearchHistory();

  // 2. Verifica buildFilterQuery & Mapping Parametri AnimeWorld
  const { buildFilterQuery } = await import('../../src/services/scraper/parsers/search.parser');

  // Test Type mapping (movie -> 4, tv -> 0, etc.)
  const queryMovie = buildFilterQuery({ type: 'movie' });
  assert(queryMovie.includes('type=4'), 'buildFilterQuery deve convertire type: movie in type=4 per AnimeWorld');
  const queryTv = buildFilterQuery({ type: 'tv' });
  assert(queryTv.includes('type=0'), 'buildFilterQuery deve convertire type: tv in type=0 per AnimeWorld');
  const queryDirectType = buildFilterQuery({ type: '4' });
  assert(queryDirectType.includes('type=4'), 'buildFilterQuery deve preservare type numerico 4');

  // Test Status mapping (ongoing -> 0, completed -> 1)
  const queryOngoing = buildFilterQuery({ status: 'ongoing' });
  assert(queryOngoing.includes('status=0'), 'buildFilterQuery deve convertire status: ongoing in status=0');
  const queryCompleted = buildFilterQuery({ status: 'completed' });
  assert(queryCompleted.includes('status=1'), 'buildFilterQuery deve convertire status: completed in status=1');

  // Test Sort mapping (recent / release_date -> 5, post_date -> 1, views -> 6, vote -> 7)
  const queryRecent = buildFilterQuery({ sort: 'recent' });
  assert(queryRecent.includes('sort=5'), 'buildFilterQuery deve mappare sort: recent su sort=5 (data di uscita)');
  const queryLatest = buildFilterQuery({ sort: 'latest' });
  assert(queryLatest.includes('sort=1'), 'buildFilterQuery deve mappare sort: latest su sort=1 (ultime aggiunte)');
  const queryPopular = buildFilterQuery({ sort: 'popular' });
  assert(queryPopular.includes('sort=6'), 'buildFilterQuery deve mappare sort: popular su sort=6 (più visti)');
  const queryRating = buildFilterQuery({ sort: 'rating' });
  assert(queryRating.includes('sort=7'), 'buildFilterQuery deve mappare sort: rating su sort=7 (meglio valutati)');

  // Test Dub / Audio filter (dubbed -> 1, subbed -> 0)
  const queryDub = buildFilterQuery({ dub: '1' });
  assert(queryDub.includes('dub=1'), 'buildFilterQuery deve gestire dub=1 per doppiati ITA');
  const querySub = buildFilterQuery({ dub: '0' });
  assert(querySub.includes('dub=0'), 'buildFilterQuery deve gestire dub=0 per sottotitolati SUB');
  const queryAudioIta = buildFilterQuery({ audio: 'ita' });
  assert(queryAudioIta.includes('dub=1'), 'buildFilterQuery audio: ita deve mappare su dub=1');

  // Test Multi-Genre & genre_mode=and
  const queryMultiGenre = buildFilterQuery({ genres: ['1', '9'] });
  assert(queryMultiGenre.includes('genre=1'), 'buildFilterQuery multi-genre deve includere genre=1');
  assert(queryMultiGenre.includes('genre=9'), 'buildFilterQuery multi-genre deve includere genre=9');
  assert(queryMultiGenre.includes('genre_mode=and'), 'buildFilterQuery multi-genre deve impostare genre_mode=and');

  // 3. Verifica parseSearchPage su HTML con zero risultati (Esclusione widget laterali da 6 elementi)
  const { parseSearchPage } = await import('../../src/services/scraper/parsers/search.parser');

  const mockHtmlNoResults = `
  <html>
  <body>
    <div id="main">
      <div class="content">
        <div class="alert alert-warning">Non ci sono anime con i filtri inseriti!</div>
        <div class="film-list"></div>
      </div>
    </div>
    <aside class="sidebar">
      <div class="widget simple-film-list">
        <div class="widget-body">
          <div class="item"><a class="name" href="/play/item-1">Item 1</a></div>
          <div class="item"><a class="name" href="/play/item-2">Item 2</a></div>
          <div class="item"><a class="name" href="/play/item-3">Item 3</a></div>
          <div class="item"><a class="name" href="/play/item-4">Item 4</a></div>
          <div class="item"><a class="name" href="/play/item-5">Item 5</a></div>
          <div class="item"><a class="name" href="/play/item-6">Item 6</a></div>
        </div>
      </div>
    </aside>
  </body>
  </html>
  `;
  const parsedNoResults = parseSearchPage(mockHtmlNoResults, 'https://www.animeworld.ac');
  assert.strictEqual(parsedNoResults.items.length, 0, 'parseSearchPage non deve raccogliere i 6 elementi dal widget laterale in assenza di risultati');

  // 4. Verifica Costanti e Componente FilterBottomSheet
  const {
    ANIME_GENRES,
    ANIME_DUB,
    ANIME_TYPES,
    ANIME_STATUSES,
    ANIME_SORTS,
  } = await import('../../src/components/FilterBottomSheet');

  assert(Array.isArray(ANIME_GENRES) && ANIME_GENRES.length >= 40, 'ANIME_GENRES deve contenere tutti i generi completi di AnimeWorld');
  assert(ANIME_GENRES.some((g: any) => g.id === '1' && g.label === 'Azione'), 'ANIME_GENRES deve contenere Azione con id 1');
  assert(ANIME_GENRES.some((g: any) => g.id === '49' && g.label === 'Isekai'), 'ANIME_GENRES deve contenere Isekai');

  assert(Array.isArray(ANIME_DUB) && ANIME_DUB.length === 2, 'ANIME_DUB deve contenere DOPPIATI e SOTTOTITOLATI');
  assert(ANIME_DUB.some((d: any) => d.value === '1' && d.label === 'DOPPIATI'), 'ANIME_DUB deve supportare Doppiati (1)');
  assert(ANIME_DUB.some((d: any) => d.value === '0' && d.label === 'SOTTOTITOLATI'), 'ANIME_DUB deve supportare Sottotitolati (0)');
  assert(!ANIME_DUB.some((d: any) => d.value === ''), 'ANIME_DUB non deve contenere valori vuoti TUTTI');
  assert(!ANIME_TYPES.some((t: any) => t.value === ''), 'ANIME_TYPES non deve contenere valori vuoti TUTTI');
  assert(!ANIME_STATUSES.some((s: any) => s.value === ''), 'ANIME_STATUSES non deve contenere valori vuoti TUTTI');
  assert(!ANIME_SORTS.some((s: any) => s.value === ''), 'ANIME_SORTS non deve contenere valori vuoti TUTTI');

  assert(ANIME_TYPES.some((t: any) => t.value === '4' && t.label === 'FILM ANIME'), 'ANIME_TYPES deve mappare FILM ANIME a 4');
  assert(ANIME_SORTS.some((s: any) => s.value === '5' && s.label.includes('RECENTI')), 'ANIME_SORTS deve mappare PIÙ RECENTI a 5');

  // 5. Verifica File Sorgente app/(tabs)/index.tsx e settings.tsx
  const homeSearchSource = fs.readFileSync(path.resolve(process.cwd(), 'app/(tabs)/index.tsx'), 'utf-8');
  assert(homeSearchSource.includes('RICERCHE RECENTI'), 'index.tsx deve contenere la sezione RICERCHE RECENTI in stile Google');
  assert(homeSearchSource.includes('time-outline'), 'index.tsx deve mostrare l icona orologio time-outline per le ricerche passate');
  assert(homeSearchSource.includes('handleDeleteSearchHistoryItem'), 'index.tsx deve permettere l eliminazione di singole ricerche');
  assert(homeSearchSource.includes('handleConfirmClearAllSearch'), 'index.tsx deve permettere di svuotare la cronologia con ConfirmModal');
  assert(!homeSearchSource.includes('SUGGERIMENTI RAPIDI'), 'index.tsx non deve più contenere i vecchi SUGGERIMENTI RAPIDI');
  assert(homeSearchSource.includes('ANIME_DUB'), 'index.tsx deve integrare il filtro AUDIO');
  assert(homeSearchSource.includes('removeGenre'), 'index.tsx deve supportare la rimozione di singoli generi selezionati');

  const settingsSearchSource = fs.existsSync(path.resolve(process.cwd(), 'app/settings/history.tsx'))
    ? fs.readFileSync(path.resolve(process.cwd(), 'app/settings/history.tsx'), 'utf-8')
    : fs.readFileSync(path.resolve(process.cwd(), 'app/(tabs)/settings.tsx'), 'utf-8');
  assert(settingsSearchSource.includes('CRONOLOGIA DI RICERCA'), 'history/settings deve contenere la sezione CRONOLOGIA DI RICERCA');
  assert(settingsSearchSource.includes('SEARCH_RETENTION_STEPS'), 'history/settings deve usare SEARCH_RETENTION_STEPS con HistorySlider');
  assert(settingsSearchSource.includes('isClearSearchHistoryConfirmOpen'), 'history/settings deve gestire la modale ConfirmModal per svuotare le ricerche');

  console.log('✓ Cronologia Ricerche, Filtri Avanzati (Multi-Genere & Audio) & Fix Scraper verificati con successo.');

  // -----------------------------------------------------------------------------
  // [17/17] Verifica Sincronizzazione Focus Carosello Raccomandati & Simmetria Filtri Touch-Native
  // -----------------------------------------------------------------------------
  console.log('\n[17/17] Verifica Sincronizzazione Focus Carosello Raccomandati & Simmetria Filtri Touch-Native...');

  // 1. Verifica Sincronizzazione Focus Settling in app/(tabs)/index.tsx
  assert(homeSearchSource.includes('lastSettledRecommendedIndexRef'), 'index.tsx deve tracciare lastSettledRecommendedIndexRef');
  assert(homeSearchSource.includes('lastSettledHeroIndexRef'), 'index.tsx deve tracciare lastSettledHeroIndexRef');
  assert(
    homeSearchSource.includes('heroScrollRef.current?.scrollTo({\n      x: targetIndex * windowWidth,') ||
    homeSearchSource.includes('heroScrollRef.current?.scrollTo({\n      x: targetIndex * contentWidth,'),
    'settleRecommendedScroll deve sincronizzare heroScrollRef allo settling dello scorrimento'
  );
  assert(
    homeSearchSource.includes('recommendedScrollRef.current?.scrollTo({\n      x: targetIndex * RECOMMENDED_ITEM_TOTAL,'),
    'settleHeroScroll deve sincronizzare recommendedScrollRef allo settling dello scorrimento'
  );

  // 2. Verifica Simmetria & Rimozione TUTTI in FilterBottomSheet.tsx
  const filterSheetSource = fs.readFileSync(path.resolve(process.cwd(), 'src/components/FilterBottomSheet.tsx'), 'utf-8');
  assert(!filterSheetSource.includes('TUTTI GLI AUDIO'), 'FilterBottomSheet non deve più mostrare TUTTI GLI AUDIO');
  assert(!filterSheetSource.includes('TUTTI I TIPI'), 'FilterBottomSheet non deve più mostrare TUTTI I TIPI');
  assert(!filterSheetSource.includes('TUTTI GLI STATI'), 'FilterBottomSheet non deve più mostrare TUTTI GLI STATI');
  assert(filterSheetSource.includes('genresGrid'), 'FilterBottomSheet deve usare una griglia simmetrica genresGrid per i generi');
  assert(filterSheetSource.includes('renderFilterButton'), 'FilterBottomSheet deve usare il render helper per layout simmetrico');

  // 3. Verifica SearchFilterChips.tsx con label generiche DOPPIATI e SOTTOTITOLATI
  const filterChipsSource = fs.readFileSync(path.resolve(process.cwd(), 'src/components/home/SearchFilterChips.tsx'), 'utf-8');
  assert(filterChipsSource.includes("AUDIO: {filterState.dub === '1' ? 'DOPPIATI' : 'SOTTOTITOLATI'}"), 'SearchFilterChips deve mostrare etichette generiche DOPPIATI e SOTTOTITOLATI');
  assert(!filterChipsSource.includes('DOPPIATI (ITA)'), 'SearchFilterChips non deve più mostrare DOPPIATI (ITA)');

  console.log('✓ Sincronizzazione Focus Carosello Raccomandati & Simmetria Filtri Touch-Native verificate con successo.');

  // -----------------------------------------------------------------------------
  // [18/18] Verifica Chiusura Menù Player Tramite Scorrimento (Swipe-Down Dismiss)
  // -----------------------------------------------------------------------------
  console.log('\n[18/18] Verifica Chiusura Menù Player Tramite Scorrimento (Swipe-Down Dismiss)...');

  // 1. Verifica Hook useBottomSheetDragDismiss
  const { useBottomSheetDragDismiss } = await import('../../src/components/useBottomSheetDragDismiss');
  assert(typeof useBottomSheetDragDismiss === 'function', 'useBottomSheetDragDismiss deve essere esportato come funzione');

  const hookSource = fs.readFileSync(path.resolve(process.cwd(), 'src/components/useBottomSheetDragDismiss.ts'), 'utf-8');
  assert(hookSource.includes('PanResponder.create'), 'useBottomSheetDragDismiss deve implementare PanResponder');
  assert(hookSource.includes('useNativeDriver: true'), 'useBottomSheetDragDismiss deve animare su driver nativo a 60/120 FPS');
  assert(hookSource.includes('translateY'), 'useBottomSheetDragDismiss deve esporre translateY');
  assert(hookSource.includes('panHandlers'), 'useBottomSheetDragDismiss deve esporre i panHandlers');
  assert(hookSource.includes('isDismissingRef'), 'useBottomSheetDragDismiss deve proteggere lo stato di chiusura con isDismissingRef');
  assert(
    !hookSource.includes('onClose();\n          translateY.setValue(0)'),
    'useBottomSheetDragDismiss non deve resettare translateY a 0 dopo onClose per evitare il rimbalzo prima della chiusura del Modal'
  );

  // 2. Verifica Integrazione in ServerBottomSheet.tsx (Opzioni di Riproduzione)
  const serverSheetSource = fs.readFileSync(path.resolve(process.cwd(), 'src/components/ServerBottomSheet.tsx'), 'utf-8');
  assert(serverSheetSource.includes('useBottomSheetDragDismiss'), 'ServerBottomSheet deve integrare useBottomSheetDragDismiss');
  assert(serverSheetSource.includes('Animated.View'), 'ServerBottomSheet container deve essere un Animated.View');
  assert(serverSheetSource.includes('transform: [{ translateY }]'), 'ServerBottomSheet deve applicare translateY');
  assert(serverSheetSource.includes('dragStripArea'), 'ServerBottomSheet deve applicare panHandlers all area intestazione dragStripArea');
  assert(serverSheetSource.includes('animationType="fade"'), 'ServerBottomSheet deve usare animationType="fade" per evitare doppio slide-out nativo Android');

  // 3. Verifica Integrazione in PlayerInfoSheet.tsx (Scheda Informazioni)
  const playerInfoSource = fs.readFileSync(path.resolve(process.cwd(), 'src/components/player/PlayerInfoSheet.tsx'), 'utf-8');
  assert(playerInfoSource.includes('useBottomSheetDragDismiss'), 'PlayerInfoSheet deve integrare useBottomSheetDragDismiss');
  assert(playerInfoSource.includes('Animated.View'), 'PlayerInfoSheet container deve essere un Animated.View');
  assert(playerInfoSource.includes('transform: [{ translateY }]'), 'PlayerInfoSheet deve applicare translateY');
  assert(playerInfoSource.includes('dragStripArea'), 'PlayerInfoSheet deve applicare panHandlers all area intestazione dragStripArea');
  assert(playerInfoSource.includes('animationType="fade"'), 'PlayerInfoSheet deve usare animationType="fade" per evitare doppio slide-out nativo Android');

  // 4. Verifica Integrazione in PlayerEpisodesCarouselSheet.tsx (Carosello Episodi)
  const carouselSheetSource = fs.readFileSync(path.resolve(process.cwd(), 'src/components/player/PlayerEpisodesCarouselSheet.tsx'), 'utf-8');
  assert(carouselSheetSource.includes('useBottomSheetDragDismiss'), 'PlayerEpisodesCarouselSheet deve integrare useBottomSheetDragDismiss');
  assert(carouselSheetSource.includes('Animated.View'), 'PlayerEpisodesCarouselSheet container deve essere un Animated.View');
  assert(carouselSheetSource.includes('transform: [{ translateY }]'), 'PlayerEpisodesCarouselSheet deve applicare translateY');
  assert(carouselSheetSource.includes('dragStripArea'), 'PlayerEpisodesCarouselSheet deve applicare panHandlers all area intestazione dragStripArea');
  assert(carouselSheetSource.includes('animationType="fade"'), 'PlayerEpisodesCarouselSheet deve usare animationType="fade" per evitare doppio slide-out nativo Android');

  // 5. Verifica animationType="fade" anche su BatchBottomSheet, DownloadOptionsSheet e FilterBottomSheet
  const batchModalSource = fs.readFileSync(path.resolve(process.cwd(), 'src/components/BatchBottomSheet.tsx'), 'utf-8');
  assert(batchModalSource.includes('animationType="fade"'), 'BatchBottomSheet deve usare animationType="fade" per evitare doppio slide-out');
  const downloadOptionsModalSource = fs.readFileSync(path.resolve(process.cwd(), 'src/components/anime/DownloadOptionsSheet.tsx'), 'utf-8');
  assert(downloadOptionsModalSource.includes('animationType="fade"'), 'DownloadOptionsSheet deve usare animationType="fade" per evitare doppio slide-out');
  const filterDragSource = fs.readFileSync(path.resolve(process.cwd(), 'src/components/FilterBottomSheet.tsx'), 'utf-8');
  assert(filterDragSource.includes('useBottomSheetDragDismiss'), 'FilterBottomSheet deve integrare useBottomSheetDragDismiss');
  assert(filterDragSource.includes('animationType="fade"'), 'FilterBottomSheet deve usare animationType="fade"');

  console.log('✓ Chiusura Menù Player Tramite Scorrimento (Swipe-Down Dismiss) verificata con successo.');

  // -----------------------------------------------------------------------------
  // [19/19] Verifica Gestione Anime in Corso 'IN PARI' & Sincronizzazione Ibrida Smart
  // -----------------------------------------------------------------------------
  console.log('\n[19/19] Verifica Gestione Anime in Corso \'IN PARI\' & Sincronizzazione Ibrida Smart...');

  const { syncCaughtUpWithHomeList, syncCaughtUpWithRemote } = await import('../../src/services/storage/continue-watching-sync');
  assert(typeof syncCaughtUpWithHomeList === 'function', 'syncCaughtUpWithHomeList deve essere esportato come funzione');
  assert(typeof syncCaughtUpWithRemote === 'function', 'syncCaughtUpWithRemote deve essere esportato come funzione');

  // 1. Test salvataggio completamento episodio per anime in corso (totale '?')
  AppStorage.clearWatchHistory();
  AppStorage.saveWatchProgress({
    animeId: 'one-piece-test',
    animeTitle: 'One Piece',
    episodeId: 'ep-1100',
    episodeNumber: 1100,
    totalEpisodes: '?',
    currentTime: 1440,
    duration: 1440,
    thumbnail: 'https://example.com/one-piece.jpg',
    // Nessun nextEpisode disponibile
  });

  let testContinueList = AppStorage.getContinueWatching();
  const caughtUpAnime = testContinueList.find((c) => c.animeId === 'one-piece-test');
  assert(caughtUpAnime !== undefined, 'L anime in corso con totale ? deve rimanere nel carosello Continua a Guardare');
  assert(caughtUpAnime.isCaughtUp === true, 'L anime in corso deve essere contrassegnato con isCaughtUp = true');
  assert(caughtUpAnime.episodeNumber === 1100, 'L episodio registrato deve essere 1100');

  // 2. Test avanzamento automatico al rilascio di un nuovo episodio
  const updated = AppStorage.updateContinueWatchingEpisode(
    'one-piece-test',
    { id: 'ep-1101', number: 1101, dataId: 'data-1101' },
    '?'
  );
  assert(updated === true, 'updateContinueWatchingEpisode deve restituire true');

  testContinueList = AppStorage.getContinueWatching();
  const promotedAnime = testContinueList[0];
  assert(promotedAnime.animeId === 'one-piece-test', 'L anime aggiornato deve essere promosso in cima al carosello');
  assert(promotedAnime.episodeNumber === 1101, 'Il nuovo episodio deve essere 1101');
  assert(promotedAnime.percentage === 0, 'La percentuale del nuovo episodio deve essere 0%');
  assert(promotedAnime.isCaughtUp === false, 'isCaughtUp deve tornare false');

  // 3. Test anime concluso con totale noto (es. 12 episodi, non contiene '?'): deve essere rimosso
  AppStorage.saveWatchProgress({
    animeId: 'concluded-anime-test',
    animeTitle: 'Anime Concluso',
    episodeId: 'ep-12',
    episodeNumber: 12,
    totalEpisodes: 12,
    currentTime: 1440,
    duration: 1440,
    thumbnail: 'https://example.com/concluded.jpg',
    // Nessun nextEpisode
  });

  testContinueList = AppStorage.getContinueWatching();
  const concludedInContinue = testContinueList.find((c) => c.animeId === 'concluded-anime-test');
  assert(concludedInContinue === undefined, 'Le serie concluse a totale noto senza episodi successivi non devono restare in Continua a Guardare');

  // 4. Verifica sorgenti UI
  const continueSectionSource = fs.readFileSync(path.resolve(process.cwd(), 'src/components/home/ContinueWatchingSection.tsx'), 'utf-8');
  assert(continueSectionSource.includes('item.isCaughtUp'), 'ContinueWatchingSection deve verificare isCaughtUp');
  assert(continueSectionSource.includes('IN PARI'), 'ContinueWatchingSection deve mostrare il badge e sottotitolo IN PARI');
  assert(continueSectionSource.includes('checkmark-done-circle'), 'ContinueWatchingSection deve mostrare icona checkmark per serie in pari');

  console.log('✓ Gestione Anime in Corso \'IN PARI\' & Sincronizzazione Ibrida Smart verificate con successo.');

  // -----------------------------------------------------------------------------
  // 20. Test Supporto Schermi Larghi, Tablet (sw600dp), Left Navigation Rail & Master-Detail
  // -----------------------------------------------------------------------------
  console.log('\n[20/20] Verifica Supporto Schermi Larghi, Tablet (sw600dp), Left Navigation Rail & Master-Detail...');

  // 1. Test standard sw600dp: Smartphone vs Tablet
  const phonePortrait = computeResponsiveLayout(390, 844);
  assert.strictEqual(phonePortrait.isTablet, false, 'Smartphone portrait non deve essere identificato come tablet');
  assert.strictEqual(phonePortrait.railWidth, 0, 'Smartphone non deve avere navigation rail laterale');
  assert.strictEqual(phonePortrait.numColumns, 2, 'Smartphone deve mantenere 2 colonne standard');
  assert.strictEqual(phonePortrait.isMasterDetail, false, 'Smartphone non deve usare master-detail');

  // Smartphone in landscape (es. 844 x 390): min dimension < 600 -> non è tablet
  const phoneLandscape = computeResponsiveLayout(844, 390);
  assert.strictEqual(phoneLandscape.isTablet, false, 'Smartphone in landscape non deve attivare layout tablet (min dimension < 600)');
  assert.strictEqual(phoneLandscape.railWidth, 0, 'Smartphone in landscape mantiene bottom tab bar');

  // Tablet in portrait (800 x 1280): min dimension 800 >= 600 -> isTablet = true
  const tabletPortrait = computeResponsiveLayout(800, 1280);
  assert.strictEqual(tabletPortrait.isTablet, true, 'Tablet portrait deve essere identificato come tablet');
  assert.strictEqual(tabletPortrait.railWidth, 76, 'Tablet deve avere navigation rail di 76dp');
  assert.strictEqual(tabletPortrait.contentWidth, 800 - 76, 'contentWidth deve sottrarre la rail laterale');
  assert(tabletPortrait.numColumns >= 3, 'Tablet portrait deve avere almeno 3 o 4 colonne');
  assert.strictEqual(tabletPortrait.isMasterDetail, false, 'Tablet portrait non deve dividersi a meta (colonna singola)');

  // Tablet in landscape (1280 x 800): min dimension 800 >= 600 -> isTablet = true
  const tabletLandscape = computeResponsiveLayout(1280, 800);
  assert.strictEqual(tabletLandscape.isTablet, true, 'Tablet landscape deve essere identificato come tablet');
  assert.strictEqual(tabletLandscape.railWidth, 76, 'Tablet landscape ha rail di 76dp');
  assert(tabletLandscape.numColumns >= 5, 'Tablet landscape deve avere almeno 5 o 6 colonne');
  assert.strictEqual(tabletLandscape.isMasterDetail, true, 'Tablet landscape deve supportare master-detail');
  assert(tabletLandscape.episodeColumns >= 6, 'Tablet landscape deve avere 6-8 colonne chip episodi');

  // Foldable aperto (700 x 830): min dimension 700 >= 600 -> isTablet = true
  const foldableOpen = computeResponsiveLayout(700, 830);
  assert.strictEqual(foldableOpen.isTablet, true, 'Foldable aperto deve essere identificato come tablet');

  // 2. Verifica sorgente TabLayout (Left Navigation Rail)
  const tabLayoutRespSource = fs.readFileSync(path.resolve(process.cwd(), 'app/(tabs)/_layout.tsx'), 'utf-8');
  assert(tabLayoutRespSource.includes("tabBarPosition: isTablet ? 'left' : 'bottom'"), 'TabLayout deve impostare tabBarPosition condizionale');
  assert(tabLayoutRespSource.includes('TabletNavigationRail'), 'TabLayout deve utilizzare TabletNavigationRail per la navigation rail');
  assert(tabLayoutRespSource.includes('handleProfilePress'), 'TabLayout deve connettere onProfilePress');
  assert(tabLayoutRespSource.includes('width: 76'), 'Navigation rail deve avere larghezza 76dp');
  assert(tabLayoutRespSource.includes('borderRightWidth: 1'), 'Navigation rail deve avere borderRightWidth');

  // 3. Verifica sorgente AnimeDetailScreen (Master-Detail)
  const respDetailSource = fs.readFileSync(path.resolve(process.cwd(), 'app/anime/[id].tsx'), 'utf-8');
  assert(respDetailSource.includes('isMasterDetail'), 'AnimeDetailScreen deve supportare isMasterDetail');
  assert(respDetailSource.includes('masterDetailContainer'), 'AnimeDetailScreen deve avere masterDetailContainer');
  assert(respDetailSource.includes('leftMasterColumn'), 'AnimeDetailScreen deve avere colonna sinistra master');
  assert(respDetailSource.includes('rightDetailColumn'), 'AnimeDetailScreen deve avere colonna destra detail');
  assert(respDetailSource.includes('masterDetailDivider'), 'AnimeDetailScreen deve avere divisore centrale');

  // 4. Verifica sorgente FavoritesScreen e SearchResultsGrid (Colonne dinamiche)
  const respFavoritesSource = fs.readFileSync(path.resolve(process.cwd(), 'app/(tabs)/favorites.tsx'), 'utf-8');
  assert(respFavoritesSource.includes('useResponsiveLayout'), 'FavoritesScreen deve utilizzare useResponsiveLayout');
  assert(respFavoritesSource.includes('numColumns={numColumns}'), 'FavoritesScreen deve passare numColumns dinamico');

  const respSearchGridSource = fs.readFileSync(path.resolve(process.cwd(), 'src/components/home/SearchResultsGrid.tsx'), 'utf-8');
  assert(respSearchGridSource.includes('numColumns?: number'), 'SearchResultsGrid deve supportare numColumns');
  assert(respSearchGridSource.includes('numColumns={numColumns}'), 'SearchResultsGrid deve passare numColumns a FlashList');

  // 5. Verifica Bottom Sheets & Modali (Max-width per schermi larghi)
  const respFilterSheetSource = fs.readFileSync(path.resolve(process.cwd(), 'src/components/FilterBottomSheet.tsx'), 'utf-8');
  assert(respFilterSheetSource.includes('maxWidth: 620'), 'FilterBottomSheet deve limitare maxWidth a 620 su tablet');

  const respServerSheetSource = fs.readFileSync(path.resolve(process.cwd(), 'src/components/ServerBottomSheet.tsx'), 'utf-8');
  assert(respServerSheetSource.includes('maxWidth: 580'), 'ServerBottomSheet deve limitare maxWidth a 580 su tablet');

  const respBatchSheetSource = fs.readFileSync(path.resolve(process.cwd(), 'src/components/BatchBottomSheet.tsx'), 'utf-8');
  assert(respBatchSheetSource.includes('maxWidth: 580'), 'BatchBottomSheet deve limitare maxWidth a 580 su tablet');
  assert(respBatchSheetSource.includes('useBottomSheetDragDismiss'), 'BatchBottomSheet deve supportare swipe-down dismiss tramite useBottomSheetDragDismiss');

  const respDownloadSheetSource = fs.readFileSync(path.resolve(process.cwd(), 'src/components/anime/DownloadOptionsSheet.tsx'), 'utf-8');
  assert(respDownloadSheetSource.includes('maxWidth: 580'), 'DownloadOptionsSheet deve limitare maxWidth a 580 su tablet');

  console.log('✓ Supporto Schermi Larghi, Tablet (sw600dp), Left Navigation Rail & Master-Detail verificati con successo.');

  // -----------------------------------------------------------------------------
  // [21/21] Verifica Sistema di Download Episodi, Storage SAF & Visione Offline
  // -----------------------------------------------------------------------------
  console.log('\n[21/21] Verifica Sistema di Download Episodi, Storage SAF & Visione Offline...');

  // 1. Verifica DownloadService e funzioni helper
  const { DownloadService, formatDownloadBytes, sanitizeFileName, DEFAULT_DOWNLOAD_SETTINGS } = await import('../../src/services/downloads');
  assert(typeof DownloadService.startDownload === 'function', 'DownloadService.startDownload deve essere una funzione');
  assert(typeof DownloadService.startBatchDownload === 'function', 'DownloadService.startBatchDownload deve essere una funzione');
  assert(typeof DownloadService.pauseDownload === 'function', 'DownloadService.pauseDownload deve essere una funzione');
  assert(typeof DownloadService.resumeDownload === 'function', 'DownloadService.resumeDownload deve essere una funzione');
  assert(typeof DownloadService.cancelDownload === 'function', 'DownloadService.cancelDownload deve essere una funzione');
  assert(typeof DownloadService.cancelAnimeDownloads === 'function', 'DownloadService.cancelAnimeDownloads deve essere una funzione');
  assert(typeof DownloadService.deleteDownload === 'function', 'DownloadService.deleteDownload deve essere una funzione');
  assert(typeof DownloadService.deleteAnimeDownloads === 'function', 'DownloadService.deleteAnimeDownloads deve essere una funzione');
  assert(typeof DownloadService.clearAllDownloads === 'function', 'DownloadService.clearAllDownloads deve essere una funzione');
  assert(typeof DownloadService.isEpisodeDownloaded === 'function', 'DownloadService.isEpisodeDownloaded deve essere una funzione');
  assert(typeof DownloadService.getDownloadedEpisodeUri === 'function', 'DownloadService.getDownloadedEpisodeUri deve essere una funzione');
  assert(typeof DownloadService.resolvePlayableLocalUri === 'function', 'DownloadService.resolvePlayableLocalUri deve essere una funzione');
  assert(typeof DownloadService.getDownloadedAnimeList === 'function', 'DownloadService.getDownloadedAnimeList deve essere una funzione');
  assert(typeof DownloadService.getStorageUsage === 'function', 'DownloadService.getStorageUsage deve essere una funzione');

  // 2. Test formatDownloadBytes & sanitizeFileName
  assert.strictEqual(formatDownloadBytes(0), '0 B');
  assert.strictEqual(formatDownloadBytes(1024), '1.0 KB');
  assert.strictEqual(formatDownloadBytes(1048576), '1.0 MB');
  assert.strictEqual(formatDownloadBytes(1073741824), '1.0 GB');

  assert.strictEqual(sanitizeFileName('Attack on Titan: Final Season!'), 'Attack_on_Titan__Final_Season_');

  // 3. Test DownloadSettings e persistenza
  assert.strictEqual(typeof DEFAULT_DOWNLOAD_SETTINGS.wifiOnly, 'boolean');
  assert.strictEqual(DEFAULT_DOWNLOAD_SETTINGS.wifiOnly, true);
  assert.strictEqual(DEFAULT_DOWNLOAD_SETTINGS.confirmSingleEpisodeDownload, false);
  DownloadService.setWifiOnly(true);
  assert.strictEqual(DownloadService.getSettings().wifiOnly, true);
  DownloadService.setConfirmSingleEpisodeDownload(true);
  assert.strictEqual(DownloadService.getSettings().confirmSingleEpisodeDownload, true);
  DownloadService.setConfirmSingleEpisodeDownload(false);
  assert.strictEqual(DownloadService.getSettings().confirmSingleEpisodeDownload, false);
  DownloadService.setCustomDirectoryUri(null);
  assert.strictEqual(DownloadService.getSettings().customDirectoryUri, null);

  // 4. Test enqueuing download
  const offlineTestAnime = { id: 'test-anime-offline', title: 'Test Anime Offline', thumbnail: 'https://example.com/thumb.jpg' };
  const offlineTestEp1 = { id: 'test-ep-1', number: 1, title: 'Episodio 1', dataId: '123', remoteUrl: 'https://example.com/ep1.mp4' };
  const offlineTestEp2 = { id: 'test-ep-2', number: 2, title: 'Episodio 2', dataId: '124', remoteUrl: 'https://example.com/ep2.mp4' };

  await DownloadService.startDownload(offlineTestAnime, offlineTestEp1 as any);
  assert(DownloadService.getDownloadItem('test-anime-offline-ep-1') !== undefined, 'Download item deve essere registrato');
  assert(['queued', 'downloading', 'completed'].includes(DownloadService.getEpisodeDownloadStatus('test-anime-offline', 1)), 'Stato episodio deve essere queued/downloading/completed');

  await DownloadService.startBatchDownload(offlineTestAnime, [offlineTestEp2 as any]);
  assert(DownloadService.getDownloadItem('test-anime-offline-ep-2') !== undefined, 'Batch download item deve essere registrato');

  // Cleanup test items
  await DownloadService.deleteDownload('test-anime-offline-ep-1');
  await DownloadService.deleteDownload('test-anime-offline-ep-2');

  // Verifica annullamento intenzionale download senza console.warn né stato error
  const originalWarn = console.warn;
  const capturedCancelWarns: string[] = [];
  console.warn = (...args: any[]) => {
    capturedCancelWarns.push(args.map(String).join(' '));
  };
  try {
    const cancelTestEp = { id: 'test-ep-3', number: 3, title: 'Episodio 3', dataId: '125', remoteUrl: 'https://example.com/ep3.mp4' };
    await DownloadService.startDownload(offlineTestAnime, cancelTestEp as any);
    await DownloadService.cancelDownload('test-anime-offline-ep-3');
    await new Promise((r) => setTimeout(r, 30));
  } finally {
    console.warn = originalWarn;
  }
  assert(
    !capturedCancelWarns.some((w) => w.includes('Download interrotto o non completato') || w.includes('Download failed')),
    'L annullamento manuale del download non deve generare warning di errore'
  );
  assert.strictEqual(
    DownloadService.getEpisodeDownloadStatus('test-anime-offline', 3),
    'none',
    'Dopo cancelDownload lo stato episodio deve tornare a none'
  );

  // Verifica annullamento intero raggruppamento download di una serie (cancelAnimeDownloads)
  const batchCancelAnime = { id: 'boruto-batch-cancel', title: 'Boruto Test', thumbnail: 'https://example.com/boruto.jpg' };
  const otherSeriesAnime = { id: 'other-series-keep', title: 'Other Series', thumbnail: 'https://example.com/other.jpg' };
  const batchCancelEps = [
    { id: 'b-ep-1', number: 1, title: 'Episodio 1', dataId: 'b1', remoteUrl: 'https://example.com/b1.mp4' },
    { id: 'b-ep-2', number: 2, title: 'Episodio 2', dataId: 'b2', remoteUrl: 'https://example.com/b2.mp4' },
    { id: 'b-ep-3', number: 3, title: 'Episodio 3', dataId: 'b3', remoteUrl: 'https://example.com/b3.mp4' },
  ];
  const otherSeriesEp = { id: 'o-ep-1', number: 1, title: 'Episodio 1', dataId: 'o1', remoteUrl: 'https://example.com/o1.mp4' };

  await DownloadService.startBatchDownload(batchCancelAnime, batchCancelEps as any);
  await DownloadService.startDownload(otherSeriesAnime, otherSeriesEp as any);
  const cancelledGroupCount = await DownloadService.cancelAnimeDownloads('boruto-batch-cancel');
  assert.strictEqual(cancelledGroupCount, 3, 'cancelAnimeDownloads deve annullare tutti e 3 gli episodi in download/coda della serie');
  assert.strictEqual(DownloadService.getEpisodeDownloadStatus('boruto-batch-cancel', 1), 'none');
  assert.strictEqual(DownloadService.getEpisodeDownloadStatus('boruto-batch-cancel', 2), 'none');
  assert.strictEqual(DownloadService.getEpisodeDownloadStatus('boruto-batch-cancel', 3), 'none');
  assert(DownloadService.getDownloadItem('other-series-keep-ep-1') !== undefined, 'cancelAnimeDownloads non deve annullare episodi di altre serie');
  await DownloadService.cancelDownload('other-series-keep-ep-1');

  const downloadServiceSource = fs.readFileSync(path.resolve(process.cwd(), 'src/services/downloads/download-service.ts'), 'utf-8');
  assert(downloadServiceSource.includes('cancelledItems') && downloadServiceSource.includes('pausedItems'), 'DownloadService deve tracciare interruzioni intenzionali con WeakSet dedicati');
  assert(downloadServiceSource.includes("item.animeId === animeId && item.status !== 'completed'"), 'cancelAnimeDownloads non deve eliminare episodi già completati della serie');

  // Verifica assenza Require Cycle su storage (app-storage.ts <- continue-watching-sync.ts <- index.ts)
  const storageIndexSource = fs.readFileSync(path.resolve(process.cwd(), 'src/services/storage/index.ts'), 'utf-8');
  const syncModuleSource = fs.readFileSync(path.resolve(process.cwd(), 'src/services/storage/continue-watching-sync.ts'), 'utf-8');
  const appStorageSource = fs.readFileSync(path.resolve(process.cwd(), 'src/services/storage/app-storage.ts'), 'utf-8');
  assert(storageIndexSource.includes("./app-storage") && storageIndexSource.includes("./continue-watching-sync"), 'storage/index.ts deve essere un barrel privo di cicli');
  assert(syncModuleSource.includes("./app-storage") && !syncModuleSource.includes("./index"), 'continue-watching-sync.ts deve importare da ./app-storage senza cicli con ./index');
  assert(!appStorageSource.includes('./continue-watching-sync'), 'app-storage.ts non deve importare o esportare continue-watching-sync');

  // 5. Verifica Esportazione Rotta Downloads (app/downloads/index.tsx)
  const downloadsRouteModule = await import('../../app/downloads/index');
  assert(typeof downloadsRouteModule.default === 'function', 'app/downloads/index.tsx deve esportare un componente React');

  // 6. Verifica Componenti Download e Settings
  const { DownloadSettingsCard } = await import('../../src/components/settings/DownloadSettingsCard');
  assert(typeof DownloadSettingsCard === 'function', 'DownloadSettingsCard deve essere esportata');

  const { StorageUsageBar, ActiveDownloadCard, ActiveDownloadGroupCard, DownloadedAnimeCard, DownloadedEpisodesSheet } = await import('../../src/components/downloads');
  assert(Boolean(StorageUsageBar), 'StorageUsageBar deve essere esportata');
  assert(Boolean(ActiveDownloadCard), 'ActiveDownloadCard deve essere esportata');
  assert(Boolean(ActiveDownloadGroupCard), 'ActiveDownloadGroupCard deve essere esportata');
  assert(Boolean(DownloadedAnimeCard), 'DownloadedAnimeCard deve essere esportata');
  assert(Boolean(DownloadedEpisodesSheet), 'DownloadedEpisodesSheet deve essere esportata');

  // 7. Verifica Integrazione in DownloadOptionsSheet, BatchBottomSheet, PlayerHeader, EpisodeItem, Player & Downloads
  const batchSource = fs.readFileSync(path.resolve(process.cwd(), 'src/components/BatchBottomSheet.tsx'), 'utf-8');
  assert(batchSource.includes('useBottomSheetDragDismiss'), 'BatchBottomSheet deve supportare chiusura swipe-down tramite useBottomSheetDragDismiss');
  assert(!batchSource.includes('onDownloadAll'), 'BatchBottomSheet deve rimanere focalizzato sulla selezione visuale delle batch senza comandi download sparsi');

  const downloadSheetSource = fs.readFileSync(path.resolve(process.cwd(), 'src/components/anime/DownloadOptionsSheet.tsx'), 'utf-8');
  assert(downloadSheetSource.includes('useBottomSheetDragDismiss'), 'DownloadOptionsSheet deve supportare chiusura swipe-down tramite useBottomSheetDragDismiss');
  assert(downloadSheetSource.includes('SCARICA TUTTI'), 'DownloadOptionsSheet deve esporre opzione pre-menù SCARICA TUTTI');
  assert(downloadSheetSource.includes('SCARICA PER BATCH'), 'DownloadOptionsSheet deve esporre opzione pre-menù SCARICA PER BATCH');
  assert(downloadSheetSource.includes('onDownloadBatches'), 'DownloadOptionsSheet deve supportare selezione multipla batch tramite onDownloadBatches');
  assert(downloadSheetSource.includes('onDownloadRange'), 'DownloadOptionsSheet deve supportare onDownloadRange per intervalli personalizzati');
  assert(downloadSheetSource.includes('INTERVALLO PERSONALIZZATO'), 'DownloadOptionsSheet deve esporre il selettore INTERVALLO PERSONALIZZATO');
  assert(downloadSheetSource.includes('TextInput'), 'DownloadOptionsSheet deve permettere inserimento numerico e steppers per intervallo episodi');

  const playerHeaderSource = fs.readFileSync(path.resolve(process.cwd(), 'src/components/player/PlayerHeader.tsx'), 'utf-8');
  assert(playerHeaderSource.includes('onDownloadPress'), 'PlayerHeader deve supportare onDownloadPress');
  assert(playerHeaderSource.includes('downloadStatus'), 'PlayerHeader deve supportare downloadStatus');
  assert(playerHeaderSource.includes('isOffline'), 'PlayerHeader deve supportare isOffline');

  const episodeItemSource = fs.readFileSync(path.resolve(process.cwd(), 'src/components/EpisodeItem.tsx'), 'utf-8');
  assert(episodeItemSource.includes('onDownloadPress'), 'EpisodeItem deve supportare onDownloadPress');
  assert(episodeItemSource.includes('downloadStatus'), 'EpisodeItem deve supportare downloadStatus');
  assert(episodeItemSource.includes('gridDownloadBtn'), 'EpisodeItem deve supportare download interattivo anche in vista griglia (gridDownloadBtn)');

  const controlsBarSource = fs.readFileSync(path.resolve(process.cwd(), 'src/components/anime/AnimeControlsBar.tsx'), 'utf-8');
  assert(!controlsBarSource.includes('downloadBatchBtn'), 'AnimeControlsBar non deve contenere il pulsante downloadBatchBtn spostato in intestazione');
  assert(controlsBarSource.includes("flexWrap: 'wrap'"), 'AnimeControlsBar deve abilitare flexWrap per prevenire overflow');
  assert(controlsBarSource.includes("marginLeft: 'auto'"), 'AnimeControlsBar deve mantenere controlsRight allineato a destra al wrapping');

  const animeDetailSource = fs.readFileSync(path.resolve(process.cwd(), 'app/anime/[id].tsx'), 'utf-8');
  assert(animeDetailSource.includes('DownloadService.cancelDownload'), 'Scheda anime deve annullare il download al secondo tap sull episodio');
  assert(animeDetailSource.includes('DownloadOptionsSheet'), 'Scheda anime deve montare DownloadOptionsSheet');
  assert(animeDetailSource.includes('onDownloadBatches={handleDownloadBatches}'), 'Scheda anime deve passare handleDownloadBatches per il download multi-batch');
  assert(animeDetailSource.includes('onDownloadRange={handleDownloadRange}'), 'Scheda anime deve passare handleDownloadRange a DownloadOptionsSheet');
  assert(animeDetailSource.includes('setIsDownloadSheetVisible(true)'), 'Intestazione scheda anime deve aprire DownloadOptionsSheet accanto a Preferiti e Condivisione');
  assert(animeDetailSource.includes('prev.get(item.episodeNumber) === item.status'), 'Scheda anime deve ignorare i tick di progresso quando lo stato episodio non cambia per evitare re-render continui');
  assert(animeDetailSource.includes('ListHeaderComponent={portraitHeaderElement}'), 'Scheda anime deve passare ListHeaderComponent come elemento memoizzato per evitare refresh continuo immagini durante il download');
  assert(animeDetailSource.includes('DownloadService.getSettings().confirmSingleEpisodeDownload'), 'Scheda anime deve rispettare il toggle confirmSingleEpisodeDownload per il download singolo episodio');
  assert(animeDetailSource.includes('visible={pendingDownloadEpisode !== null}'), 'Scheda anime deve mostrare ConfirmModal solo per la conferma opzionale del singolo episodio, mai dopo DownloadOptionsSheet');
  const downloadSettingsCardSource = fs.readFileSync(path.resolve(process.cwd(), 'src/components/settings/DownloadSettingsCard.tsx'), 'utf-8');
  assert(downloadSettingsCardSource.includes('onToggleConfirmSingleEpisodeDownload') && downloadSettingsCardSource.includes('CONFERMA DOWNLOAD'), 'DownloadSettingsCard deve esporre lo switch CONFERMA DOWNLOAD');
  const downloadsSettingsScreenSource = fs.readFileSync(path.resolve(process.cwd(), 'app/settings/downloads.tsx'), 'utf-8');
  assert(downloadsSettingsScreenSource.includes('setConfirmSingleEpisodeDownload'), 'Impostazioni > Download deve collegare setConfirmSingleEpisodeDownload');

  const animeHeaderBackdropSource = fs.readFileSync(path.resolve(process.cwd(), 'src/components/anime/AnimeHeaderBackdrop.tsx'), 'utf-8');
  assert(animeHeaderBackdropSource.includes('posterSource') && animeHeaderBackdropSource.includes('memory-disk'), 'AnimeHeaderBackdrop deve memoizzare posterSource con cache memory-disk per zero flickering');

  const downloadsScreenSource = fs.readFileSync(path.resolve(process.cwd(), 'app/downloads/index.tsx'), 'utf-8');
  assert(downloadsScreenSource.includes('SCARICATI'), 'Sezione router downloads deve avere titolo SCARICATI');
  assert(downloadsScreenSource.includes("scrollTo: 'downloads'"), 'Pulsante impostazioni in SCARICATI deve passare scrollTo: downloads');
  assert(downloadsScreenSource.includes('animeId: item.animeId') && downloadsScreenSource.includes('episodeNumber: String(item.episodeNumber)'), 'Riproduzione da SCARICATI deve passare animeId ed episodeNumber corretti al player');
  assert(
    downloadsScreenSource.indexOf('EPISODI SALVATI') < downloadsScreenSource.indexOf('IN CORSO & IN CODA'),
    'Sezione EPISODI SALVATI deve apparire prima di IN CORSO & IN CODA'
  );
  assert(downloadsScreenSource.includes('ActiveDownloadGroupCard'), 'Rotta SCARICATI deve usare ActiveDownloadGroupCard per raggruppare ed espandere serie/episodi in coda');
  assert(downloadsScreenSource.includes('aDownloading !== bDownloading'), 'Rotta SCARICATI deve mantenere sempre in cima l episodio in downloading prima dell ordine crescente');
  assert(downloadsScreenSource.includes('handleCancelGroup') && downloadsScreenSource.includes('cancelAnimeDownloads'), 'Rotta SCARICATI deve permettere annullamento dell intero gruppo in download tramite ConfirmModal');

  const activeGroupSource = fs.readFileSync(path.resolve(process.cwd(), 'src/components/downloads/ActiveDownloadGroupCard.tsx'), 'utf-8');
  assert(activeGroupSource.includes('isQueueExpanded') && activeGroupSource.includes('EPISODI IN CODA'), 'ActiveDownloadGroupCard deve racchiudere gli episodi in coda multipli in un elemento espandibile');
  assert(activeGroupSource.includes('onCancelGroup') && activeGroupSource.includes('ANNULLA TUTTI'), 'ActiveDownloadGroupCard deve esporre il comando ANNULLA TUTTI per annullare l intero raggruppamento di episodi');

  const playerOfflineSource = fs.readFileSync(path.resolve(process.cwd(), 'app/player/[id].tsx'), 'utf-8');
  assert(playerOfflineSource.includes('resolvePlayableLocalUri'), 'VideoPlayer deve verificare effettiva esistenza/integrità del file locale tramite resolvePlayableLocalUri');
  assert(playerOfflineSource.includes('useVideoPlayer(null'), 'VideoPlayer deve inizializzare useVideoPlayer(null) evitando race condition replaceAsync e lookup URI vuoti');
  assert(playerOfflineSource.includes('videoUrl && !sourceError'), 'VideoPlayer deve mostrare la schermata di errore se ExoPlayer segnala error dopo loadStream');

  const settingsScreenSource = fs.readFileSync(path.resolve(process.cwd(), 'app/(tabs)/settings.tsx'), 'utf-8');
  assert(settingsScreenSource.includes('scrollToDownloadsSection'), 'Settings deve supportare lo scroll automatico alla sezione SCARICATI');

  const downloadsStylesSource = fs.readFileSync(path.resolve(process.cwd(), 'src/components/downloads/downloads.styles.ts'), 'utf-8');
  assert(downloadsStylesSource.includes('minWidth: 0'), 'downloads.styles.ts deve includere minWidth: 0 per prevenire overflow di testo nelle card');

  const homeAppBarSource = fs.readFileSync(path.resolve(process.cwd(), 'src/components/home/HomeSearchHeader.tsx'), 'utf-8');
  assert(homeAppBarSource.includes('onDownloadsPress'), 'HomeAppBar deve supportare onDownloadsPress');
  assert(homeAppBarSource.includes('activeDownloadsCount'), 'HomeAppBar deve supportare activeDownloadsCount');

  console.log('✓ Sistema di Download Episodi, Storage SAF & Visione Offline verificati con successo.');

  // -----------------------------------------------------------------------------
  // [22/22] Verifica Selezione Multipla Preferiti/Cronologia & Cuore Rimozione Rapida
  // -----------------------------------------------------------------------------
  console.log('\n[22/22] Verifica Selezione Multipla Preferiti/Cronologia & Cuore Rimozione Rapida...');

  // 1. Verifica AppStorage.removeFavorites (rimozione multipla atomica)
  for (const existingFav of AppStorage.getFavorites()) {
    AppStorage.removeFavorite(existingFav.id);
  }
  AppStorage.toggleFavorite({ id: 'fav-multi-1', title: 'Fav Multi 1', thumbnail: '', genres: [], link: '' });
  AppStorage.toggleFavorite({ id: 'fav-multi-2', title: 'Fav Multi 2', thumbnail: '', genres: [], link: '' });
  AppStorage.toggleFavorite({ id: 'fav-multi-3', title: 'Fav Multi 3', thumbnail: '', genres: [], link: '' });
  assert.strictEqual(AppStorage.getFavorites().length, 3, 'Devono esserci 3 preferiti iniziali');

  const removedFavCount = AppStorage.removeFavorites(['fav-multi-1', 'fav-multi-3']);
  assert.strictEqual(removedFavCount, 2, 'removeFavorites deve restituire 2 elementi rimossi');
  assert.deepStrictEqual(
    AppStorage.getFavorites().map((f) => f.id),
    ['fav-multi-2'],
    'Solo fav-multi-2 deve restare nei preferiti'
  );
  assert.strictEqual(AppStorage.removeFavorites([]), 0, 'removeFavorites([]) deve restituire 0');
  AppStorage.removeFavorite('fav-multi-2');
  assert.strictEqual(AppStorage.getFavorites().length, 0, 'Tutti i preferiti di test devono essere puliti');

  // 2. Verifica AppStorage.removeWatchHistoryItems (rimozione multipla indipendente da continueWatching)
  AppStorage.remove(StorageKeys.CONTINUE_WATCHING);
  AppStorage.clearWatchHistory();
  AppStorage.saveWatchProgress({
    animeId: 'hist-multi-a',
    animeTitle: 'Anime Multi A',
    episodeId: 'ep-a-1',
    episodeNumber: 1,
    currentTime: 250,
    duration: 1200,
  });
  AppStorage.saveWatchProgress({
    animeId: 'hist-multi-a',
    animeTitle: 'Anime Multi A',
    episodeId: 'ep-a-2',
    episodeNumber: 2,
    currentTime: 500,
    duration: 1200,
  });
  AppStorage.saveWatchProgress({
    animeId: 'hist-multi-b',
    animeTitle: 'Anime Multi B',
    episodeId: 'ep-b-1',
    episodeNumber: 1,
    currentTime: 300,
    duration: 1200,
  });

  assert.strictEqual(AppStorage.getWatchHistory().length, 3, 'La cronologia deve avere 3 voci');
  const removedHistCount = AppStorage.removeWatchHistoryItems([
    { animeId: 'hist-multi-a', episodeId: 'ep-a-2', episodeNumber: 2 },
    { animeId: 'hist-multi-b', episodeId: 'ep-b-1', episodeNumber: 1 },
  ]);
  assert.strictEqual(removedHistCount, 2, 'removeWatchHistoryItems deve rimuovere 2 voci');

  const remainingHistAfterMulti = AppStorage.getWatchHistory();
  assert.strictEqual(remainingHistAfterMulti.length, 1, 'Deve restare 1 voce in cronologia');
  assert.strictEqual(remainingHistAfterMulti[0].animeId, 'hist-multi-a');
  assert.strictEqual(remainingHistAfterMulti[0].episodeNumber, 1);

  const continueAfterMulti = AppStorage.getContinueWatching();
  assert.strictEqual(continueAfterMulti.length, 2, 'La rimozione dalla cronologia NON deve rimuovere o alterare continueWatching');
  assert.strictEqual(
    continueAfterMulti.find((c) => c.animeId === 'hist-multi-a')?.episodeNumber,
    2,
    'continueWatching per hist-multi-a deve rimanere all episodio 2'
  );
  assert.strictEqual(
    continueAfterMulti.find((c) => c.animeId === 'hist-multi-b')?.episodeNumber,
    1,
    'hist-multi-b deve restare intatto in continueWatching'
  );
  assert(AppStorage.getWatchProgress('hist-multi-a', 2) !== undefined, 'Il progresso dell episodio attivo in continueWatching deve restare protetto');
  assert(AppStorage.getWatchProgress('hist-multi-a', 1) !== undefined, 'Progress key ep 1 non rimosso deve persistere');
  AppStorage.removeContinueWatching('hist-multi-a');
  AppStorage.removeContinueWatching('hist-multi-b');
  AppStorage.clearWatchHistory();

  // 3. Verifica esportazioni hook & componenti di selezione
  const { useMultiSelection } = await import('../../src/hooks/index');
  assert.strictEqual(typeof useMultiSelection, 'function', 'useMultiSelection deve essere esportato da src/hooks');
  const { SelectionAppBar } = await import('../../src/components/index');
  assert(Boolean(SelectionAppBar), 'SelectionAppBar deve essere esportata da src/components');

  // 4. Verifica AnimeCard, FavoritesScreen e HistoryScreen
  const animeCardSource = fs.readFileSync(path.resolve(process.cwd(), 'src/components/AnimeCard.tsx'), 'utf-8');
  assert(animeCardSource.includes('onLongPress'), 'AnimeCard deve supportare onLongPress');
  assert(animeCardSource.includes('onRemoveFavorite'), 'AnimeCard deve supportare onRemoveFavorite con cuore diretto');
  assert(animeCardSource.includes('selectionMode'), 'AnimeCard deve supportare selectionMode');
  assert(animeCardSource.includes('isSelected'), 'AnimeCard deve supportare isSelected');
  assert(animeCardSource.includes('favoriteBtn'), 'AnimeCard deve renderizzare il pulsante cuore in alto a destra');

  const favSelectionSource = fs.readFileSync(path.resolve(process.cwd(), 'app/(tabs)/favorites.tsx'), 'utf-8');
  assert(favSelectionSource.includes('SelectionAppBar'), 'FavoritesScreen deve usare SelectionAppBar');
  assert(favSelectionSource.includes('ConfirmModal'), 'FavoritesScreen deve confermare la rimozione multipla tramite ConfirmModal');
  assert(favSelectionSource.includes('useMultiSelection'), 'FavoritesScreen deve usare useMultiSelection');
  assert(favSelectionSource.includes('AppStorage.removeFavorites'), 'FavoritesScreen deve rimuovere i preferiti selezionati tramite AppStorage.removeFavorites');
  assert(favSelectionSource.includes('AppStorage.removeFavorite'), 'FavoritesScreen deve rimuovere il singolo preferito tramite AppStorage.removeFavorite');
  assert(favSelectionSource.includes('hardwareBackPress'), 'FavoritesScreen deve gestire il tasto Indietro Android per uscire dalla selezione');
  assert(favSelectionSource.includes('extraData={selectionExtraData}'), 'FavoritesScreen deve passare extraData a FlashList');
  assert(!favSelectionSource.includes('Alert.alert'), 'FavoritesScreen non deve usare Alert.alert');

  const histSelectionSource = fs.readFileSync(path.resolve(process.cwd(), 'app/(tabs)/history.tsx'), 'utf-8');
  assert(histSelectionSource.includes('SelectionAppBar'), 'HistoryScreen deve usare SelectionAppBar');
  assert(histSelectionSource.includes('useMultiSelection'), 'HistoryScreen deve usare useMultiSelection');
  assert(histSelectionSource.includes('AppStorage.removeWatchHistoryItems'), 'HistoryScreen deve rimuovere gli elementi selezionati tramite AppStorage.removeWatchHistoryItems');
  assert(histSelectionSource.includes("deleteTarget === 'selected'"), 'HistoryScreen deve gestire la conferma modale per selezione multipla');
  assert(histSelectionSource.includes('hardwareBackPress'), 'HistoryScreen deve gestire il tasto Indietro Android per uscire dalla selezione');
  assert(histSelectionSource.includes('extraData={selectionExtraData}'), 'HistoryScreen deve passare extraData a FlashList');
  assert(!histSelectionSource.includes('Alert.alert'), 'HistoryScreen non deve usare Alert.alert');

  console.log('✓ Selezione Multipla Preferiti/Cronologia & Cuore Rimozione Rapida verificati con successo.');

  // -----------------------------------------------------------------------------
  // [23/23] Verifica Tabs.Protected su Cronologia & Reattività Storage OFF/ON
  // -----------------------------------------------------------------------------
  console.log('\n[23/23] Verifica Tabs.Protected su Cronologia & Reattività Storage OFF/ON...');

  const protectedTabLayoutSource = fs.readFileSync(path.resolve(process.cwd(), 'app/(tabs)/_layout.tsx'), 'utf-8');
  assert(
    /<Tabs\.Protected\s+guard=\{isHistoryEnabled\}>[\s\S]*?<Tabs\.Screen[\s\S]*?name="history"[\s\S]*?<\/Tabs\.Protected>/.test(
      protectedTabLayoutSource
    ),
    'TabLayout deve racchiudere la schermata history dentro <Tabs.Protected guard={isHistoryEnabled}>'
  );
  assert(
    !protectedTabLayoutSource.includes("href: isHistoryEnabled ? '/(tabs)/history' : null"),
    'TabLayout non deve più usare il workaround href: null per nascondere history'
  );
  assert(
    protectedTabLayoutSource.includes('AppStorage.addSettingsListener') &&
      protectedTabLayoutSource.includes('setIsHistoryEnabled(AppStorage.isHistoryEnabled())'),
    'TabLayout deve restare sincronizzato in tempo reale con AppStorage.addSettingsListener'
  );

  const prevRetention = AppStorage.getHistoryRetentionDays();
  let settingsNotifications = 0;
  const observedEnabledStates: boolean[] = [];
  const unsubHistoryGuardTest = AppStorage.addSettingsListener(() => {
    settingsNotifications += 1;
    observedEnabledStates.push(AppStorage.isHistoryEnabled());
  });

  try {
    AppStorage.setHistoryRetentionDays(-1);
    assert.strictEqual(
      AppStorage.isHistoryEnabled(),
      false,
      'Impostare historyRetentionDays = -1 deve disabilitare isHistoryEnabled()'
    );
    AppStorage.setHistoryRetentionDays(90);
    assert.strictEqual(
      AppStorage.isHistoryEnabled(),
      true,
      'Ripristinare historyRetentionDays = 90 deve riabilitare isHistoryEnabled()'
    );
    assert.strictEqual(
      settingsNotifications,
      2,
      'addSettingsListener deve notificare sincronicamente entrambe le transizioni OFF/ON'
    );
    assert.deepStrictEqual(
      observedEnabledStates,
      [false, true],
      'Lo stato osservato dai listener durante OFF -> ON deve essere [false, true]'
    );
  } finally {
    unsubHistoryGuardTest();
    AppStorage.setHistoryRetentionDays(prevRetention);
  }

  console.log('✓ Tabs.Protected su Cronologia & Reattività Storage OFF/ON verificati con successo.');

  // -----------------------------------------------------------------------------
  // [24/24] Verifica AniSkip Ending 'PROSSIMO' & Post-Ending Sequenziale (Senza Coesistenza)
  // -----------------------------------------------------------------------------
  console.log("\n[24/24] Verifica AniSkip Ending 'PROSSIMO' & Post-Ending Sequenziale (Senza Coesistenza)...");

  assert.strictEqual(ENDING_COINCIDE_END_THRESHOLD_SECONDS, 5);
  assert.strictEqual(isEndingSkipType('ed'), true);
  assert.strictEqual(isEndingSkipType('mixed-ed'), true);
  assert.strictEqual(isEndingSkipType('op'), false);
  assert.strictEqual(isEndingSkipType('recap'), false);

  const endingAtEnd: AniSkipResult = {
    skipId: 'ed-end-1',
    skipType: 'ed',
    interval: { startTime: 1345, endTime: 1436 },
    episodeLength: 1440,
  };

  const endingWithPost: AniSkipResult = {
    skipId: 'ed-post-1',
    skipType: 'mixed-ed',
    interval: { startTime: 1300, endTime: 1390 },
    episodeLength: 1440,
  };

  const opForComparison: AniSkipResult = {
    skipId: 'op-cmp-1',
    skipType: 'op',
    interval: { startTime: 0, endTime: 90 },
    episodeLength: 1440,
  };

  assert.strictEqual(doesEndingCoincideWithEnd(endingAtEnd, 1440), true, 'Ending a 4s dalla fine deve coincidere con la fine (soglia 5s)');
  assert.strictEqual(doesEndingCoincideWithEnd({ ...endingAtEnd, interval: { startTime: 1345, endTime: 1435 } }, 1440), true, 'Ending esattamente a 5s dalla fine deve coincidere con la fine');
  assert.strictEqual(doesEndingCoincideWithEnd({ ...endingAtEnd, interval: { startTime: 1345, endTime: 1434.5 } }, 1440), false, 'Ending oltre 5s dalla fine indica contenuto post-ending');
  assert.strictEqual(doesEndingCoincideWithEnd(endingAtEnd, 0), true, 'Fallback a skip.episodeLength se episodeDuration non ancora nota');
  assert.strictEqual(doesEndingCoincideWithEnd({ ...endingAtEnd, episodeLength: 0 }, 0), false, 'Senza durata valida non assume coincidenza');
  assert.strictEqual(doesEndingCoincideWithEnd(opForComparison, 90), false, 'isEndingSkipType esclude le opening');

  const manual15s: AniSkipSettings = {
    mode: 'manual',
    enableOpening: true,
    enableEnding: true,
    enableRecap: true,
    buttonDuration: 15,
  };

  // Case A: Ending coincides with episode end -> 'SALTA' becomes 'PROSSIMO'
  const endManualWithNext = computeAniSkipOverlayState({
    currentTime: 1346,
    episodeDuration: 1440,
    skips: [endingAtEnd],
    settings: manual15s,
    hasNextEpisode: true,
  });
  assert.strictEqual(endManualWithNext.primarySkip?.action, 'next', 'Ending alla fine con episodio successivo deve proporre PROSSIMO al posto di SALTA');
  assert.strictEqual(endManualWithNext.separateNext, null, 'Non deve duplicare PROSSIMO quando sostituisce già SALTA');
  assert.strictEqual(endManualWithNext.autoAction, null);

  // Duration window expires after buttonDuration (1345 + 15 = 1360) and rewinds cleanly
  const endManualExpired = computeAniSkipOverlayState({
    currentTime: 1361,
    episodeDuration: 1440,
    skips: [endingAtEnd],
    settings: manual15s,
    hasNextEpisode: true,
  });
  assert.strictEqual(endManualExpired.primarySkip, null);
  assert.strictEqual(endManualExpired.separateNext, null);

  const endManualRewind = computeAniSkipOverlayState({
    currentTime: 1348,
    episodeDuration: 1440,
    skips: [endingAtEnd],
    settings: manual15s,
    hasNextEpisode: true,
  });
  assert.strictEqual(endManualRewind.primarySkip?.action, 'next', 'Rewind nella finestra ending deve riattivare PROSSIMO');

  // Case B: Last episode (!hasNextEpisode) -> never 'PROSSIMO'
  const endManualNoNext = computeAniSkipOverlayState({
    currentTime: 1346,
    episodeDuration: 1440,
    skips: [endingAtEnd],
    settings: manual15s,
    hasNextEpisode: false,
  });
  assert.strictEqual(endManualNoNext.primarySkip?.action, 'skip', 'Senza episodio successivo deve restare SALTA');
  assert.strictEqual(endManualNoNext.separateNext, null);

  // Case C: Auto mode when ending coincides with end
  const autoSettings: AniSkipSettings = {
    ...manual15s,
    mode: 'auto',
  };
  const endAutoWithNext = computeAniSkipOverlayState({
    currentTime: 1345,
    episodeDuration: 1440,
    skips: [endingAtEnd],
    settings: autoSettings,
    hasNextEpisode: true,
    autoSkippedIds: new Set(),
  });
  assert.strictEqual(endAutoWithNext.autoAction?.action, 'next', 'In AUTO, ending a fine episodio con next disponibile deve navigare al prossimo episodio');

  const endAutoAlreadySkipped = computeAniSkipOverlayState({
    currentTime: 1346,
    episodeDuration: 1440,
    skips: [endingAtEnd],
    settings: autoSettings,
    hasNextEpisode: true,
    autoSkippedIds: new Set(['ed-end-1']),
  });
  assert.strictEqual(endAutoAlreadySkipped.autoAction, null);

  const endAutoNoNext = computeAniSkipOverlayState({
    currentTime: 1345,
    episodeDuration: 1440,
    skips: [endingAtEnd],
    settings: autoSettings,
    hasNextEpisode: false,
    autoSkippedIds: new Set(),
  });
  assert.strictEqual(endAutoNoNext.autoAction?.action, 'skip', 'In AUTO sull ultimo episodio deve eseguire solo skip');

  // Case D: Ending WITH post-ending part (manual) -> ONLY 'SALTA' during ending, then ONLY 'PROSSIMO' in post-ending
  const postDuringEnding = computeAniSkipOverlayState({
    currentTime: 1302,
    episodeDuration: 1440,
    skips: [endingWithPost],
    settings: manual15s,
    hasNextEpisode: true,
  });
  assert.strictEqual(postDuringEnding.primarySkip?.action, 'skip', 'Durante ending con scena post-ending deve apparire solo SALTA');
  assert.strictEqual(postDuringEnding.separateNext, null, 'SALTA e PROSSIMO non devono coesistere durante la ending');

  for (const sampleT of [0, 1300, 1302, 1314.9, 1315, 1389, 1390, 1390.5, 1404.9, 1405, 1438]) {
    const probe = computeAniSkipOverlayState({
      currentTime: sampleT,
      episodeDuration: 1440,
      skips: [opForComparison, endingWithPost],
      settings: manual15s,
      hasNextEpisode: true,
    });
    assert(!(probe.primarySkip && probe.separateNext), `Al secondo ${sampleT}s non devono mai coesistere due pulsanti`);
  }

  // Inside post-ending window [1390, 1405) for buttonDuration=15 -> separate 'PROSSIMO' appears alone
  const postAfterEndingStart = computeAniSkipOverlayState({
    currentTime: 1390.5,
    episodeDuration: 1440,
    skips: [endingWithPost],
    settings: manual15s,
    hasNextEpisode: true,
  });
  assert.strictEqual(postAfterEndingStart.primarySkip, null);
  assert(postAfterEndingStart.separateNext !== null, 'All inizio della scena post-ending deve mostrare PROSSIMO per buttonDuration');
  assert.strictEqual(postAfterEndingStart.separateNext?.startTime, 1390);
  assert.strictEqual(postAfterEndingStart.separateNext?.endTime, 1440);

  const postAfterEndingExpired = computeAniSkipOverlayState({
    currentTime: 1406,
    episodeDuration: 1440,
    skips: [endingWithPost],
    settings: manual15s,
    hasNextEpisode: true,
  });
  assert.strictEqual(postAfterEndingExpired.separateNext, null, 'Il pulsante PROSSIMO post-ending deve rispettare buttonDuration (15s)');

  const postAfterEndingRewind = computeAniSkipOverlayState({
    currentTime: 1394,
    episodeDuration: 1440,
    skips: [endingWithPost],
    settings: manual15s,
    hasNextEpisode: true,
  });
  assert(postAfterEndingRewind.separateNext !== null, 'Rewind nella finestra post-ending deve riattivare PROSSIMO');

  // Case E: Auto mode with post-ending skips to 1390.5 and then exposes separate 'PROSSIMO'
  const postAutoTrigger = computeAniSkipOverlayState({
    currentTime: 1300,
    episodeDuration: 1440,
    skips: [endingWithPost],
    settings: autoSettings,
    hasNextEpisode: true,
    autoSkippedIds: new Set(),
  });
  assert.strictEqual(postAutoTrigger.autoAction?.action, 'skip');
  assert.strictEqual(postAutoTrigger.autoAction?.targetTime, 1390.5);

  const postAutoAfterJump = computeAniSkipOverlayState({
    currentTime: 1390.5,
    episodeDuration: 1440,
    skips: [endingWithPost],
    settings: autoSettings,
    hasNextEpisode: true,
    autoSkippedIds: new Set(['ed-post-1']),
  });
  assert(postAutoAfterJump.separateNext !== null, 'Anche dopo auto-skip di una ending con post-ending deve comparire PROSSIMO');

  // Case F: Infinite duration (buttonDuration = 0) & disabled/enableEnding=false
  const manualInfinite: AniSkipSettings = { ...manual15s, buttonDuration: 0 };
  const postInfiniteEnd = computeAniSkipOverlayState({
    currentTime: 1438,
    episodeDuration: 1440,
    skips: [endingWithPost],
    settings: manualInfinite,
    hasNextEpisode: true,
  });
  assert(postInfiniteEnd.separateNext !== null, 'Con buttonDuration=0 (∞) PROSSIMO deve restare visibile fino a fine episodio');

  const disabledEndingResult = computeAniSkipOverlayState({
    currentTime: 1346,
    episodeDuration: 1440,
    skips: [endingAtEnd, opForComparison],
    settings: { ...manual15s, enableEnding: false },
    hasNextEpisode: true,
  });
  assert.strictEqual(disabledEndingResult.primarySkip, null);
  assert.strictEqual(disabledEndingResult.separateNext, null);

  const openingAtStart = computeAniSkipOverlayState({
    currentTime: 0,
    episodeDuration: 1440,
    skips: [opForComparison],
    settings: manual15s,
    hasNextEpisode: true,
  });
  assert.strictEqual(openingAtStart.primarySkip?.action, 'skip', 'Intro che inizia a 0s deve attivare SALTA correttamente');

  // Case G: UI & Player Integration Checks (Mutually Exclusive Rendering)
  const aniSkipBtnCode = fs.readFileSync(path.resolve(process.cwd(), 'src/components/AniSkipButton.tsx'), 'utf-8');
  const playerScreenSource = fs.readFileSync(path.resolve(process.cwd(), 'app/player/[id].tsx'), 'utf-8');
  const settingsCodeFinal = fs.existsSync(path.resolve(process.cwd(), 'app/settings/playback.tsx'))
    ? fs.readFileSync(path.resolve(process.cwd(), 'app/settings/playback.tsx'), 'utf-8')
    : fs.readFileSync(path.resolve(process.cwd(), 'app/(tabs)/settings.tsx'), 'utf-8');
  assert(aniSkipBtnCode.includes("variant?: 'skip' | 'next'"), 'AniSkipButton deve esporre la prop variant');
  assert(aniSkipBtnCode.includes('play-skip-forward'), 'AniSkipButton variant=next deve usare icona play-skip-forward');
  assert(!aniSkipBtnCode.includes('inline?: boolean'), 'AniSkipButton non deve più usare rendering inline affiancato');
  assert(
    aniSkipBtnCode.includes("typeof endTime === 'number' && typeof startTime === 'number' && endTime > startTime"),
    'AniSkipButton deve gestire correttamente startTime === 0'
  );
  assert(
    playerScreenSource.includes('{primarySkipState ? (') &&
      playerScreenSource.includes(': separateNextState && (nextEpisode || nextEpisodeRef.current) ? ('),
    'Player deve renderizzare in mutua esclusione un solo pulsante AniSkip alla volta (SALTA oppure PROSSIMO)'
  );
  assert(playerScreenSource.includes('markCurrentCompleted: true'), 'Navigazione da AniSkip PROSSIMO deve marcare completato l episodio corrente');
  assert(
    settingsCodeFinal.includes('DURATA PULSANTI ANISKIP'),
    'Settings deve aggiornare la label della durata ai pulsanti AniSkip (SALTA / PROSSIMO)'
  );
  const durationSliderCode = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/AniSkipDurationSlider.tsx'),
    'utf-8'
  );
  assert(
    durationSliderCode.includes('DURATA PULSANTI ANISKIP'),
    'AniSkipDurationSlider deve avere accessibilityLabelPrefix aggiornato'
  );

  console.log("✓ AniSkip Ending 'PROSSIMO' & Post-Ending Sequenziale verificati con successo.");

}
