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

export async function runPlayerUxAndScrubbingTests(): Promise<void> {
  // -----------------------------------------------------------------------------
  // [36/36] Verifica Preservazione Orientamento Player & Contromisure Anti-Duplicazione Tastiere Terze
  // -----------------------------------------------------------------------------
  console.log('\n[36/36] Verifica Preservazione Orientamento Player & Contromisure Anti-Duplicazione Tastiere Terze...');

  // 1. Verifica Player: Preservazione Orientamento tra Episodi (Landscape & Portrait)
  const playerOrientationSrc =
    fs.readFileSync(path.resolve(process.cwd(), 'app/player/[id].tsx'), 'utf-8') +
    '\n' +
    fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/player/hooks/usePlayerOrientation.ts'),
      'utf-8'
    );
  assert(playerOrientationSrc.includes('lastPlayerOrientation'), 'Il player deve tracciare lastPlayerOrientation a livello di modulo');
  assert(playerOrientationSrc.includes("orientation?: 'landscape' | 'portrait'"), 'I parametri rotta del player devono supportare orientation');
  assert(playerOrientationSrc.includes('targetOrientation === \'portrait\''), 'Il player deve preservare la modalita verticale (PORTRAIT_UP) se l\'utente era in portrait');
  assert(playerOrientationSrc.includes('targetOrientation === \'landscape\''), 'Il player deve preservare la modalita orizzontale (LANDSCAPE) se l\'utente era in landscape');
  assert(
    playerOrientationSrc.includes('setLastPlayerOrientation(activeOrientation)'),
    'handleNavigateToEpisode deve aggiornare lastPlayerOrientation'
  );
  assert(playerOrientationSrc.includes('orientation: activeOrientation'), 'handleNavigateToEpisode deve passare orientation nei parametri di navigazione');
  assert(playerOrientationSrc.includes('toggleOrientationFullscreen'), 'toggleOrientationFullscreen deve aggiornare lastPlayerOrientation');
  assert(playerOrientationSrc.includes('hasNavigatedRef.current = false'), 'Il player deve resettare hasNavigatedRef al cambio episodio per preservare la corretta uscita su unmount');
  assert(
    playerOrientationSrc.includes("getLastPlayerOrientation() || (curW > curH ? 'landscape' : 'portrait')"),
    'handleNavigateToEpisode deve dare precedenza all\'orientamento esplicito lastPlayerOrientation'
  );

  // 2. Verifica Search: Contromisure Anti-Duplicazione Tastiere Terze (Fleksy, SwiftKey, Emoji Keyboard / Ekatox)
  const homeSearchHeaderSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/home/HomeSearchHeader.tsx'), 'utf-8');
  const homeStylesSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/home/home.styles.ts'), 'utf-8');

  // A. Assenza di textTransform su TextInput per prevenire desincronizzazione del buffer di composizione
  const searchInputStyleMatch = homeStylesSrc.match(/searchInput:\s*\{([^}]+)\}/);
  assert(searchInputStyleMatch, 'searchInput style deve essere presente in home.styles.ts');
  assert(!searchInputStyleMatch[1].includes('textTransform'), 'searchInput NON deve contenere textTransform per evitare conflitti con IME Android');

  // B. Parametri TextInput nativi anti-conflitto per IME Android
  assert(homeSearchHeaderSrc.includes('autoCapitalize="none"'), 'TextInput deve avere autoCapitalize="none" per prevenire duplicazione prime lettere su SwiftKey');
  assert(homeSearchHeaderSrc.includes('autoCorrect={false}'), 'TextInput deve avere autoCorrect={false}');
  assert(homeSearchHeaderSrc.includes('spellCheck={false}'), 'TextInput deve avere spellCheck={false}');
  assert(homeSearchHeaderSrc.includes('autoComplete="off"'), 'TextInput deve avere autoComplete="off"');
  assert(homeSearchHeaderSrc.includes('textContentType="none"'), 'TextInput deve avere textContentType="none"');
  assert(homeSearchHeaderSrc.includes('importantForAutofill="no"'), 'TextInput deve avere importantForAutofill="no"');
  assert(homeSearchHeaderSrc.includes('inputMode="search"'), 'TextInput deve specificare inputMode="search"');
  assert(homeSearchHeaderSrc.includes('disableFullscreenUI={true}'), 'TextInput deve disabilitare la fullscreen UI su Android');

  // C. Sincronizzazione locale e buffering con React.memo per eliminare il feedback loop asincrono
  assert(homeSearchHeaderSrc.includes('React.memo'), 'HomeSearchHeader deve essere memoizzato con React.memo');
  assert(homeSearchHeaderSrc.includes('lastNativeTextRef'), 'HomeSearchHeader deve tracciare il testo nativo con lastNativeTextRef');
  assert(homeSearchHeaderSrc.includes('localText'), 'HomeSearchHeader deve gestire il testo locale separato dal rendering della Home');
  assert(homeSearchHeaderSrc.includes('debounceTimerRef'), 'HomeSearchHeader deve disaccoppiare la digitazione dal rendering genitore tramite debounceTimerRef');

  console.log('✓ Preservazione Orientamento Player & Contromisure Anti-Duplicazione Tastiere Terze verificate con successo.');

  // -----------------------------------------------------------------------------
  // [37/37] Verifica TextInput Decoupled Anti-Drop, Changelog Esclusivo da Build & Allineamento Schema D1 KuroSync
  // -----------------------------------------------------------------------------
  console.log('\n[37/37] Verifica TextInput Decoupled Anti-Drop, Changelog Esclusivo da Build & Allineamento Schema D1 KuroSync...');

  // 1. Verifica TextInput Decoupled Anti-Drop per tastiere terze Android (Fleksy, SwiftKey, Samsung Keyboard, Ekatox)
  assert(!homeSearchHeaderSrc.includes('value={localText}'), 'TextInput non deve vincolare value={localText} per evitare reset forzati del buffer IME nativo durante la digitazione veloce');
  assert(homeSearchHeaderSrc.includes('defaultValue={lastNativeTextRef.current}'), 'TextInput deve usare defaultValue={lastNativeTextRef.current}');
  assert(homeSearchHeaderSrc.includes('key={inputKey}'), 'TextInput deve usare key={inputKey} per rimontare esclusivamente al cambio query esterno');
  assert(homeSearchHeaderSrc.includes('prev.length === 0 && text.length > 0'), 'HomeSearchHeader deve limitare setLocalText alle transizioni vuoto/non-vuoto azzerando re-render su ogni tasto');
  assert(homeSearchHeaderSrc.includes('lastPropagatedQueryRef'), 'HomeSearchHeader deve tracciare lastPropagatedQueryRef per distinguere echi interni da mutazioni esterne');
  assert(homeSearchHeaderSrc.includes('isTypingRef'), 'HomeSearchHeader deve tracciare isTypingRef per inibire sovrascritture durante digitazione continua');
  assert(!homeSearchHeaderSrc.includes('setLocalText(lastNativeTextRef.current)'), 'HomeSearchHeader non deve invocare setLocalText nel timer di debounce per azzerare re-render durante la digitazione');

  // Simulazione Algoritmica Race Condition Digitazione Veloce
  {
    let currentKey: number = 0;
    let nativeBuffer: string = '';
    let lastPropagated: string = '';
    let isTyping: boolean = false;
    let sentQueryToParent: string = '';

    const simulateType = (text: string) => {
      nativeBuffer = text;
      isTyping = true;
    };

    const simulateDebounceFire = () => {
      lastPropagated = nativeBuffer;
      isTyping = false;
      sentQueryToParent = nativeBuffer;
    };

    const simulateParentPropUpdate = (incomingProp: string) => {
      if (incomingProp === nativeBuffer || incomingProp === lastPropagated || isTyping) {
        return; // Safe!
      }
      currentKey++;
      nativeBuffer = incomingProp;
    };

    // Keystrokes 1..3
    simulateType('a');
    simulateType('ab');
    simulateType('abc');
    // Debounce fires and sends 'abc' to parent
    simulateDebounceFire();
    // While parent is batching/rendering, user immediately continues spamming keystrokes 4..6
    simulateType('abcd');
    simulateType('abcde');
    simulateType('abcdef');
    // Parent commits render and sends down incomingProp = 'abc'
    simulateParentPropUpdate(sentQueryToParent);
    // Verify: nativeBuffer is NOT wiped out back to 'abc' and key is NOT incremented!
    assert(nativeBuffer === 'abcdef', 'La digitazione veloce non deve essere sovrascritta dal commit ritardato del genitore');
    assert(currentKey === 0, 'La key del TextInput non deve essere incrementata durante la digitazione continua');

    // External selection (e.g. user taps "NARUTO" in history)
    isTyping = false;
    simulateParentPropUpdate('NARUTO');
    assert((nativeBuffer as string) === 'NARUTO', 'La selezione esterna deve aggiornare il buffer nativo');
    assert((currentKey as number) === 1, 'La selezione esterna deve incrementare la key per sincronizzare il TextInput');
  }

  // 2. Verifica Changelog Esclusivo generato da build-release.sh
  const buildReleaseSrc = fs.readFileSync(path.resolve(process.cwd(), 'scripts/build-release.sh'), 'utf-8');
  assert(buildReleaseSrc.includes('CHANGELOG_TS='), 'build-release.sh deve aggiornare src/constants/changelog.ts durante il rilascio');
  assert(buildReleaseSrc.includes('CURRENT_CHANGELOG: ChangelogEntry'), 'build-release.sh deve generare CURRENT_CHANGELOG');
  assert(CURRENT_CHANGELOG.releaseNotes != null && CURRENT_CHANGELOG.releaseNotes.length > 0, 'CURRENT_CHANGELOG deve contenere releaseNotes');
  const formattedCurrentChangelog = formatChangelog(CURRENT_CHANGELOG);
  assert(formattedCurrentChangelog.includes('1.0.0'), 'formatChangelog deve includere la versione corrente');
  assert(
    formattedCurrentChangelog === formattedCurrentChangelog.toUpperCase(),
    'formatChangelog deve restituire le note di rilascio in maiuscolo'
  );

  // 3. Verifica Allineamento Schema D1 KuroSync (server_deleted_at & server_updated_at)
  const cursorMigrationPath = fs.existsSync(path.resolve(process.cwd(), '_KuroTV_S_ref/migrations/0002_server_replication_cursor.sql'))
    ? path.resolve(process.cwd(), '_KuroTV_S_ref/migrations/0002_server_replication_cursor.sql')
    : path.resolve(process.cwd(), '_kurosync_ref/migrations/0002_server_replication_cursor.sql');
  if (fs.existsSync(cursorMigrationPath)) {
    const migrationCursorSrc = fs.readFileSync(cursorMigrationPath, 'utf-8');
    assert(migrationCursorSrc.includes('ALTER TABLE tombstones ADD COLUMN server_deleted_at'), 'La migrazione D1 deve aggiungere server_deleted_at a tombstones');
    assert(migrationCursorSrc.includes('ALTER TABLE favorites ADD COLUMN server_updated_at'), 'La migrazione D1 deve aggiungere server_updated_at a favorites');
    assert(migrationCursorSrc.includes('ALTER TABLE continue_watching ADD COLUMN server_updated_at'), 'La migrazione D1 deve aggiungere server_updated_at a continue_watching');
  }

  console.log('✓ TextInput Decoupled Anti-Drop, Changelog Esclusivo da Build & Allineamento Schema D1 KuroSync verificati con successo.');

  // -----------------------------------------------------------------------------
  // [38/38] Verifica Live Keyframe Scrubbing, Time-Scrubbing HUD OLED & Quantizzazione Thumbnail
  // -----------------------------------------------------------------------------
  console.log('\n[38/38] Verifica Live Keyframe Scrubbing, Time-Scrubbing HUD OLED & Quantizzazione Thumbnail...');

  // 1. Verifica formatDeltaTime
  const positiveDelta = formatDeltaTime(165);
  assert(positiveDelta !== null, 'formatDeltaTime per +165s non deve essere null');
  assert.strictEqual(positiveDelta.text, '+02:45', 'formatDeltaTime(+165) deve restituire +02:45');
  assert.strictEqual(positiveDelta.color, '#4ADE80', 'formatDeltaTime positivo deve avere colore verde #4ADE80');

  const negativeDelta = formatDeltaTime(-70);
  assert(negativeDelta !== null, 'formatDeltaTime per -70s non deve essere null');
  assert.strictEqual(negativeDelta.text, '-01:10', 'formatDeltaTime(-70) deve restituire -01:10');
  assert.strictEqual(negativeDelta.color, '#F87171', 'formatDeltaTime negativo deve avere colore rosso #F87171');

  const zeroDelta = formatDeltaTime(0);
  assert.strictEqual(zeroDelta, null, 'formatDeltaTime(0) deve restituire null (nessun delta visualizzato)');

  const subSecondDelta = formatDeltaTime(0.4);
  assert.strictEqual(subSecondDelta, null, 'formatDeltaTime(0.4) deve restituire null');

  const longMovieDelta = formatDeltaTime(3665);
  assert(longMovieDelta !== null, 'formatDeltaTime per +3665s non deve essere null');
  assert.strictEqual(longMovieDelta.text, '+1:01:05', 'formatDeltaTime(+3665) deve supportare ore');

  // Robustezza Edge Cases formatDeltaTime & formatTime
  assert.strictEqual(formatDeltaTime(NaN), null, 'formatDeltaTime(NaN) deve restituire null');
  assert.strictEqual(formatDeltaTime(Infinity), null, 'formatDeltaTime(Infinity) deve restituire null');
  assert.strictEqual(formatDeltaTime(-Infinity), null, 'formatDeltaTime(-Infinity) deve restituire null');
  assert.strictEqual(formatTime(NaN), '00:00', 'formatTime(NaN) deve restituire 00:00');
  assert.strictEqual(formatTime(Infinity), '00:00', 'formatTime(Infinity) deve restituire 00:00');
  assert.strictEqual(formatTime(-10), '00:00', 'formatTime(-10) deve restituire 00:00');

  // 2. Verifica getAniSkipChapterBadge
  const testChapterSkips = [
    {
      skipId: 'op-1',
      skipType: 'op' as const,
      interval: { startTime: 0, endTime: 90 },
      episodeLength: 1440,
    },
    {
      skipId: 'recap-1',
      skipType: 'recap' as const,
      interval: { startTime: 90, endTime: 150 },
      episodeLength: 1440,
    },
    {
      skipId: 'ed-1',
      skipType: 'ed' as const,
      interval: { startTime: 1200, endTime: 1290 },
      episodeLength: 1440,
    },
  ];

  const badgeOp = getAniSkipChapterBadge(45, 1440, testChapterSkips);
  assert.strictEqual(badgeOp.label, '[SIGLA INIZIALE]', 'A 45s deve restituire [SIGLA INIZIALE]');
  assert.strictEqual(badgeOp.color, '#FBBF24', 'Badge OP deve avere colore giallo #FBBF24');

  const badgeRecap = getAniSkipChapterBadge(120, 1440, testChapterSkips);
  assert.strictEqual(badgeRecap.label, '[RECAP]', 'A 120s deve restituire [RECAP]');
  assert.strictEqual(badgeRecap.color, '#38BDF8', 'Badge Recap deve avere colore blu #38BDF8');

  const badgeEp = getAniSkipChapterBadge(500, 1440, testChapterSkips);
  assert.strictEqual(badgeEp.label, '[EPISODIO]', 'A 500s deve restituire [EPISODIO]');

  const badgeEd = getAniSkipChapterBadge(1250, 1440, testChapterSkips);
  assert.strictEqual(badgeEd.label, '[SIGLA FINALE]', 'A 1250s deve restituire [SIGLA FINALE]');
  assert.strictEqual(badgeEd.color, '#A78BFA', 'Badge ED deve avere colore viola #A78BFA');

  const badgePostCredits = getAniSkipChapterBadge(1350, 1440, testChapterSkips);
  assert.strictEqual(badgePostCredits.label, '[POST-CREDITS]', 'A 1350s (dopo ED con durata 1440s) deve restituire [POST-CREDITS]');
  assert.strictEqual(badgePostCredits.color, '#34D399', 'Badge Post-credits deve avere colore verde smeraldo #34D399');

  const badgeNoSkips = getAniSkipChapterBadge(300, 1440, []);
  assert.strictEqual(badgeNoSkips.label, '[EPISODIO]', 'Senza intervalli registrati deve restituire [EPISODIO]');

  // Robustezza getAniSkipChapterBadge con input malformati o null
  const badgeWithNull = getAniSkipChapterBadge(50, 1440, [null as any, { skipId: 'x' } as any]);
  assert.strictEqual(badgeWithNull.label, '[EPISODIO]', 'Con elementi null in skips non deve crashare e deve restituire [EPISODIO]');
  const badgeWithInvalidInterval = getAniSkipChapterBadge(50, 1440, [{ skipType: 'op', interval: null } as any]);
  assert.strictEqual(badgeWithInvalidInterval.label, '[EPISODIO]', 'Con interval null non deve crashare e deve restituire [EPISODIO]');

  // 3. Verifica Integrazione PlayerTimeline.tsx
  const timelineSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/player/PlayerTimeline.tsx'), 'utf-8');
  assert(timelineSrc.includes('scrubbingModeOptions'), 'PlayerTimeline deve impostare scrubbingModeOptions su player');
  assert(timelineSrc.includes('increaseCodecOperatingRate: true'), 'PlayerTimeline deve abilitare increaseCodecOperatingRate');
  assert(timelineSrc.includes('enableDynamicScheduling: true'), 'PlayerTimeline deve abilitare enableDynamicScheduling');
  assert(timelineSrc.includes('useDecodeOnlyFlag: true'), 'PlayerTimeline deve abilitare useDecodeOnlyFlag');
  assert(timelineSrc.includes('allowSkippingMediaCodecFlush: true'), 'PlayerTimeline deve abilitare allowSkippingMediaCodecFlush');
  assert(timelineSrc.includes('toleranceBefore: 4'), 'PlayerTimeline deve impostare seekTolerance rilassata a 4s durante lo scrubbing');
  assert(timelineSrc.includes('toleranceBefore: 0'), 'PlayerTimeline deve ripristinare seekTolerance a 0s al rilascio');
  assert(timelineSrc.includes('scrubStartTimeRef'), 'PlayerTimeline deve usare scrubStartTimeRef per calcolare il vero delta relativo');
  assert(timelineSrc.includes('isLocalSource'), 'PlayerTimeline deve condizionare le thumbnail video ai soli file locali');
  assert(timelineSrc.includes('BUCKET_SIZE = 5'), 'PlayerTimeline deve quantizzare le thumbnail locali a bucket di 5 secondi');
  assert(timelineSrc.includes('thumbnailCache.current.size >= 50'), 'PlayerTimeline deve limitare la cache a 50 thumbnail con logica LRU');
  assert(timelineSrc.includes('thumbnailCache.current.clear()'), 'PlayerTimeline deve svuotare la cache thumbnail al cambio sorgente videoUrl');
  assert(!timelineSrc.includes('source={{ uri: thumbnail }}'), 'PlayerTimeline non deve mostrare la finta locandina statica durante lo scrubbing');
  assert(timelineSrc.includes('previewTimeRow') && timelineSrc.includes('chapterBadge'), 'PlayerTimeline deve renderizzare il Time-Scrubbing HUD OLED');

  // 4. Verifica Integrazione PlayerFooter.tsx
  const footerSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/player/PlayerFooter.tsx'), 'utf-8');
  assert(footerSrc.includes('aniSkipResults={aniSkipResults}'), 'PlayerFooter deve inoltrare aniSkipResults a PlayerTimeline');
  assert(footerSrc.includes('isLocalSource={isLocalSource}'), 'PlayerFooter deve inoltrare isLocalSource a PlayerTimeline');
  assert(footerSrc.includes('videoUrl={videoUrl}'), 'PlayerFooter deve inoltrare videoUrl a PlayerTimeline');
  assert(footerSrc.includes('!isScrubbingRef.current'), 'PlayerFooter deve inibire timeUpdate durante lo scrubbing per prevenire flutter');

  // 5. Verifica Integrazione app/player/[id].tsx
  const playerRouteSrc = fs.readFileSync(path.resolve(process.cwd(), 'app/player/[id].tsx'), 'utf-8');
  assert(playerRouteSrc.includes('aniSkipResults={aniSkipResults}'), 'app/player/[id].tsx deve passare aniSkipResults a PlayerFooter');
  assert(playerRouteSrc.includes('isLocalSource='), 'app/player/[id].tsx deve passare isLocalSource a PlayerFooter');
  assert(playerRouteSrc.includes('videoUrl={videoUrl || undefined}'), 'app/player/[id].tsx deve passare videoUrl a PlayerFooter');
  assert(playerRouteSrc.includes('!isScrubbingRef.current'), 'app/player/[id].tsx deve proteggere il watchdog di buffering durante lo scrubbing');
  assert(playerRouteSrc.includes('!isScrubbingRef.current && Math.abs(time - lastSavedTimeRef.current) >= 4'), 'app/player/[id].tsx deve inibire il salvataggio progress periodico durante lo scrubbing');
  assert(playerRouteSrc.includes('!isScrubbingRef.current && aniSkipResultsRef.current.length > 0'), 'app/player/[id].tsx deve inibire l\'auto-skip di AniSkip durante lo scrubbing');
  assert(playerRouteSrc.includes('userWantsPlaybackRef.current && !player.playing'), 'app/player/[id].tsx deve riprendere playback al rilascio se richiesto');

  console.log('✓ Live Keyframe Scrubbing, Time-Scrubbing HUD OLED & Quantizzazione Thumbnail verificati con successo.');

  // -----------------------------------------------------------------------------
  // [39/39] Verifica Visualizzazione Capitoli sulla Timeline (Segmenti YouTube, Gaps, Colori OLED & Haptics)
  // -----------------------------------------------------------------------------
  console.log('\n[39/39] Verifica Visualizzazione Capitoli sulla Timeline (Segmenti YouTube, Gaps, Colori OLED & Haptics)...');

  // 1. Verifica computeTimelineChapters con episodio anime standard (OP, ED, Post-credits)
  const standardSkips: AniSkipResult[] = [
    {
      skipId: 'op-std',
      skipType: 'op',
      interval: { startTime: 90, endTime: 180 },
      episodeLength: 1440,
    },
    {
      skipId: 'ed-std',
      skipType: 'ed',
      interval: { startTime: 1300, endTime: 1390 },
      episodeLength: 1440,
    },
  ];

  const stdChapters = computeTimelineChapters(1440, standardSkips, '#10B981');
  assert.strictEqual(stdChapters.length, 5, 'Episodio con OP ed ED deve generare esattamente 5 capitoli (Ep, OP, Ep, ED, Post-Credits)');
  assert.strictEqual(stdChapters[0].type, 'episode');
  assert.strictEqual(stdChapters[0].startTime, 0);
  assert.strictEqual(stdChapters[0].endTime, 90);
  assert.strictEqual(stdChapters[0].playedColor, '#10B981');

  assert.strictEqual(stdChapters[1].type, 'op');
  assert.strictEqual(stdChapters[1].label, '[SIGLA INIZIALE]');
  assert.strictEqual(stdChapters[1].startTime, 90);
  assert.strictEqual(stdChapters[1].endTime, 180);
  assert.strictEqual(stdChapters[1].playedColor, '#FBBF24');
  assert.strictEqual(stdChapters[1].unplayedColor, 'rgba(251, 191, 36, 0.28)');

  assert.strictEqual(stdChapters[2].type, 'episode');
  assert.strictEqual(stdChapters[2].startTime, 180);
  assert.strictEqual(stdChapters[2].endTime, 1300);

  assert.strictEqual(stdChapters[3].type, 'ed');
  assert.strictEqual(stdChapters[3].label, '[SIGLA FINALE]');
  assert.strictEqual(stdChapters[3].startTime, 1300);
  assert.strictEqual(stdChapters[3].endTime, 1390);
  assert.strictEqual(stdChapters[3].playedColor, '#A78BFA');
  assert.strictEqual(stdChapters[3].unplayedColor, 'rgba(167, 139, 250, 0.28)');

  assert.strictEqual(stdChapters[4].type, 'post-credits');
  assert.strictEqual(stdChapters[4].label, '[POST-CREDITS]');
  assert.strictEqual(stdChapters[4].startTime, 1390);
  assert.strictEqual(stdChapters[4].endTime, 1440);
  assert.strictEqual(stdChapters[4].playedColor, '#34D399');
  assert.strictEqual(stdChapters[4].unplayedColor, 'rgba(52, 211, 153, 0.28)');

  // 2. Verifica computeTimelineChapters con Recap a inizio video (t=0) e no gaps
  const recapSkips: AniSkipResult[] = [
    {
      skipId: 'recap-0',
      skipType: 'recap',
      interval: { startTime: 0, endTime: 60 },
      episodeLength: 1440,
    },
    {
      skipId: 'op-0',
      skipType: 'mixed-op',
      interval: { startTime: 60, endTime: 150 },
      episodeLength: 1440,
    },
    {
      skipId: 'ed-0',
      skipType: 'mixed-ed',
      interval: { startTime: 1320, endTime: 1410 },
      episodeLength: 1440,
    },
  ];

  const recapChapters = computeTimelineChapters(1440, recapSkips, '#3B82F6');
  assert.strictEqual(recapChapters.length, 5);
  assert.strictEqual(recapChapters[0].type, 'recap', 'Primo capitolo deve essere recap a t=0 senza segmento episodio vuoto');
  assert.strictEqual(recapChapters[0].label, '[RECAP]');
  assert.strictEqual(recapChapters[0].startTime, 0);
  assert.strictEqual(recapChapters[0].endTime, 60);
  assert.strictEqual(recapChapters[0].playedColor, '#38BDF8');
  assert.strictEqual(recapChapters[0].unplayedColor, 'rgba(56, 189, 248, 0.28)');

  assert.strictEqual(recapChapters[1].type, 'op');
  assert.strictEqual(recapChapters[1].startTime, 60);
  assert.strictEqual(recapChapters[1].endTime, 150);

  // 3. Verifica estensione ED se termina entro 5 secondi dalla fine
  const edNearEndSkips: AniSkipResult[] = [
    {
      skipId: 'ed-end',
      skipType: 'ed',
      interval: { startTime: 1300, endTime: 1438 },
      episodeLength: 1440,
    },
  ];
  const edEndChapters = computeTimelineChapters(1440, edNearEndSkips);
  assert.strictEqual(edEndChapters.length, 2, 'ED che termina a 2s dalla fine deve estendersi fino al termine (2 capitoli)');
  assert.strictEqual(edEndChapters[1].endTime, 1440, 'ED deve terminare esattamente a duration (1440)');

  // 4. Verifica ordinamento e gestione overlap intervalli disordinati
  const messySkips: AniSkipResult[] = [
    {
      skipId: 'ed-mess',
      skipType: 'ed',
      interval: { startTime: 1200, endTime: 1290 },
      episodeLength: 1440,
    },
    {
      skipId: 'op-mess',
      skipType: 'op',
      interval: { startTime: 100, endTime: 190 },
      episodeLength: 1440,
    },
    {
      skipId: 'overlap-mess',
      skipType: 'recap',
      interval: { startTime: 180, endTime: 250 }, // Overlaps with OP end 190
      episodeLength: 1440,
    },
  ];
  const messyChapters = computeTimelineChapters(1440, messySkips);
  assert(messyChapters.length >= 4, 'Intervalli disordinati e sovrapposti devono essere ordinati e ripartiti');
  assert.strictEqual(messyChapters[0].type, 'episode');
  assert.strictEqual(messyChapters[1].type, 'op');
  assert.strictEqual(messyChapters[2].type, 'recap');
  assert.strictEqual(messyChapters[2].startTime, 190, 'L\'intervallo sovrapposto deve partire dopo la fine del precedente (190)');

  // 5. Verifica robustezza input invalidi o assenti, clamp tempi negativi e skip sconosciuti
  assert.deepStrictEqual(computeTimelineChapters(0, standardSkips), [], 'duration 0 deve restituire []');
  assert.deepStrictEqual(computeTimelineChapters(-10, standardSkips), [], 'duration negativa deve restituire []');
  assert.deepStrictEqual(computeTimelineChapters(NaN, standardSkips), [], 'duration NaN deve restituire []');
  assert.deepStrictEqual(computeTimelineChapters(Infinity, standardSkips), [], 'duration Infinity deve restituire []');
  assert.deepStrictEqual(computeTimelineChapters(1440, []), [], 'aniSkipResults vuoto deve restituire []');
  assert.deepStrictEqual(computeTimelineChapters(1440, undefined), [], 'aniSkipResults undefined deve restituire []');
  assert.deepStrictEqual(
    computeTimelineChapters(1440, [{ skipId: 'x', skipType: 'op', interval: { startTime: 2000, endTime: 2100 }, episodeLength: 1440 }]),
    [],
    'Intervallo oltre duration deve restituire []'
  );

  // 5b. Verifica clamping tempi di inizio negativi (metadata broadcast/sigla a inizio video)
  const negStartSkips: AniSkipResult[] = [
    { skipId: 'op-neg', skipType: 'op', interval: { startTime: -2.5, endTime: 90 }, episodeLength: 1440 },
    { skipId: 'ed-neg', skipType: 'ed', interval: { startTime: 1300, endTime: 1390 }, episodeLength: 1440 },
  ];
  const negStartChapters = computeTimelineChapters(1440, negStartSkips);
  assert.strictEqual(negStartChapters[0].type, 'op', 'Inizio negativo deve essere clampato a 0 come sigla');
  assert.strictEqual(negStartChapters[0].startTime, 0);
  assert.strictEqual(negStartChapters[0].endTime, 90);

  // 5c. Verifica unione di skip consecutivi dello stesso tipo (es. op + mixed-op contigui)
  const adjacentSkips: AniSkipResult[] = [
    { skipId: 'op-part1', skipType: 'op', interval: { startTime: 60, endTime: 120 }, episodeLength: 1440 },
    { skipId: 'op-part2', skipType: 'mixed-op', interval: { startTime: 120, endTime: 150 }, episodeLength: 1440 },
    { skipId: 'ed-adj', skipType: 'ed', interval: { startTime: 1300, endTime: 1390 }, episodeLength: 1440 },
  ];
  const adjacentChapters = computeTimelineChapters(1440, adjacentSkips);
  const opMerged = adjacentChapters.find((c) => c.type === 'op');
  assert(opMerged, 'Deve esistere capitolo OP unificato');
  assert.strictEqual(opMerged.startTime, 60);
  assert.strictEqual(opMerged.endTime, 150, 'Skip contigui dello stesso tipo devono fondersi senza split/gap intermedi');

  // 5d. Verifica scarto di skipType sconosciuti senza frammentare l\'episodio
  const unknownTypeSkips: AniSkipResult[] = [
    { skipId: 'unknown-1', skipType: 'custom' as any, interval: { startTime: 100, endTime: 200 }, episodeLength: 1440 },
    { skipId: 'op-valid', skipType: 'op', interval: { startTime: 300, endTime: 390 }, episodeLength: 1440 },
  ];
  const filteredChapters = computeTimelineChapters(1440, unknownTypeSkips);
  assert.strictEqual(filteredChapters.filter((c) => c.type === 'episode').length, 2, 'Skip non riconosciuti non devono frammentare l\'episodio canonico');

  // 5e. Sincronizzazione getAniSkipChapterBadge con estensione ED entro 5s da duration
  const syncBadgeNearEnd = getAniSkipChapterBadge(1439, 1440, edNearEndSkips);
  assert.strictEqual(syncBadgeNearEnd.label, '[SIGLA FINALE]', 'Badge a 1439s deve essere [SIGLA FINALE] per ED che termina a 1438s');

  // 6. Verifica findChapterAtTime
  assert.strictEqual(findChapterAtTime(45, stdChapters)?.type, 'episode');
  assert.strictEqual(findChapterAtTime(90, stdChapters)?.type, 'op');
  assert.strictEqual(findChapterAtTime(150, stdChapters)?.type, 'op');
  assert.strictEqual(findChapterAtTime(500, stdChapters)?.type, 'episode');
  assert.strictEqual(findChapterAtTime(1350, stdChapters)?.type, 'ed');
  assert.strictEqual(findChapterAtTime(1400, stdChapters)?.type, 'post-credits');
  assert.strictEqual(findChapterAtTime(1440, stdChapters)?.type, 'post-credits', 'Al confine finale deve restituire ultimo capitolo');
  assert.strictEqual(findChapterAtTime(-10, stdChapters)?.type, 'episode', 'A tempo negativo deve restituire primo capitolo');
  assert.strictEqual(findChapterAtTime(50, []), null, 'Lista vuota deve restituire null');
  assert.strictEqual(findChapterAtTime(NaN, stdChapters), null, 'findChapterAtTime con NaN deve restituire null');

  // 7. Verifica Struttura, Accessibilità e Rendering PlayerTimeline.tsx
  const updatedTimelineSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/player/PlayerTimeline.tsx'), 'utf-8');
  assert(updatedTimelineSrc.includes('computeTimelineChapters'), 'PlayerTimeline deve contenere computeTimelineChapters');
  assert(updatedTimelineSrc.includes('findChapterAtTime'), 'PlayerTimeline deve contenere findChapterAtTime');
  assert(updatedTimelineSrc.includes('timelineTrackChapters'), 'PlayerTimeline deve avere lo stile timelineTrackChapters');
  assert(updatedTimelineSrc.includes('timelineTrackChaptersActive'), 'PlayerTimeline deve avere lo stile timelineTrackChaptersActive');
  assert(updatedTimelineSrc.includes('chapterSegment'), 'PlayerTimeline deve avere lo stile chapterSegment');
  assert(updatedTimelineSrc.includes('chapterSegmentBar'), 'PlayerTimeline deve avere lo stile chapterSegmentBar');
  assert(updatedTimelineSrc.includes('chapterSegmentBarActive'), 'PlayerTimeline deve avere lo stile chapterSegmentBarActive');
  assert(updatedTimelineSrc.includes('gap: 2.5'), 'PlayerTimeline deve supportare i gap in stile YouTube a 2.5dp');
  assert(updatedTimelineSrc.includes('gap: 3'), 'PlayerTimeline deve espandere i gap a 3dp durante lo scrubbing attivo');
  assert(updatedTimelineSrc.includes('chapters.length > 1'), 'PlayerTimeline deve condizionare i segmenti a chapters.length > 1');
  assert(updatedTimelineSrc.includes('Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)'), 'PlayerTimeline deve fornire feedback aptico Light al cambio capitolo');
  assert(updatedTimelineSrc.includes('lastChapterHapticTimeRef'), 'PlayerTimeline deve proteggere il feedback aptico da vibrazioni jitter');
  assert(updatedTimelineSrc.includes('accessibilityValue'), 'PlayerTimeline deve supportare accessibilityValue TalkBack');
  assert(updatedTimelineSrc.includes('accessibilityActions'), 'PlayerTimeline deve supportare accessibilityActions increment/decrement');
  assert(updatedTimelineSrc.includes('thumbColor'), 'PlayerTimeline deve adattare il colore del thumb al capitolo attivo');

  console.log('✓ Visualizzazione Capitoli sulla Timeline (Segmenti YouTube, Gaps, Colori OLED & Haptics) verificata con successo.');

  // -----------------------------------------------------------------------------
  // Verifica Resume Ultimo Episodio Visto & Timeline in Anime Detail
  // -----------------------------------------------------------------------------
  console.log('\n[Extra] Verifica Resume Ultimo Episodio Visto in Anime Detail...');

  const sampleEpisodes = [
    { id: 'ep-1', number: 1, title: 'Episodio 1' },
    { id: 'ep-2', number: 2, title: 'Episodio 2' },
    { id: 'ep-3', number: 3, title: 'Episodio 3' },
    { id: 'ep-4', number: 4, title: 'Episodio 4' },
    { id: 'ep-5', number: 5, title: 'Episodio 5' },
  ];

  // 1. Nessun progresso -> Episodio 1 a 0s
  const emptyProgress = sampleEpisodes.map((ep) => ({
    episode: ep,
    progress: 0,
    currentTime: 0,
    updatedAt: 0,
    isCompleted: false,
  }));
  const targetNone = resolveAnimePlayTarget(sampleEpisodes, emptyProgress, undefined);
  assert.strictEqual(targetNone.episode?.number, 1, 'Senza progressi deve avviare Episodio 1');
  assert.strictEqual(targetNone.resumePosition, 0);
  assert.strictEqual(targetNone.hasStartedWatching, false);

  // 2. Episodio 4 visto fino a 725s mentre Episodio 1 non è completato -> deve avviare Ep 4 a 725s
  const ep4InProgressList = sampleEpisodes.map((ep) => ({
    episode: ep,
    progress: ep.number === 4 ? 50 : 0,
    currentTime: ep.number === 4 ? 725 : 0,
    updatedAt: ep.number === 4 ? 5000 : 0,
    isCompleted: false,
  }));
  const targetEp4 = resolveAnimePlayTarget(sampleEpisodes, ep4InProgressList, {
    animeId: 'anime-x',
    animeTitle: 'Anime X',
    thumbnail: '',
    episodeId: 'ep-4',
    episodeNumber: 4,
    currentTime: 725,
    duration: 1450,
    percentage: 50,
    isCompleted: false,
    updatedAt: 5000,
  });
  assert.strictEqual(targetEp4.episode?.number, 4, 'Deve riprendere Episodio 4 anche se Ep 1 non è completato');
  assert.strictEqual(targetEp4.resumePosition, 725, 'Deve mantenere la timeline salvata di Ep 4');
  assert.strictEqual(targetEp4.hasStartedWatching, true);

  // 3. Episodio 1 in pausa (300s) ma Episodio 3 visto più di recente (640s) -> deve avviare Ep 3 a 640s
  const multiInProgressList = sampleEpisodes.map((ep) => ({
    episode: ep,
    progress: ep.number === 1 ? 20 : ep.number === 3 ? 45 : 0,
    currentTime: ep.number === 1 ? 300 : ep.number === 3 ? 640 : 0,
    updatedAt: ep.number === 1 ? 1000 : ep.number === 3 ? 8000 : 0,
    isCompleted: false,
  }));
  const targetEp3Latest = resolveAnimePlayTarget(sampleEpisodes, multiInProgressList, undefined);
  assert.strictEqual(targetEp3Latest.episode?.number, 3, 'Deve scegliere ultimo episodio visto per updatedAt');
  assert.strictEqual(targetEp3Latest.resumePosition, 640);
  assert.strictEqual(targetEp3Latest.hasStartedWatching, true);

  // 4. Episodio 3 completato (>= 90%) -> deve avanzare al successivo non completato (Ep 4)
  const ep3CompletedList = sampleEpisodes.map((ep) => ({
    episode: ep,
    progress: ep.number === 3 ? 95 : 0,
    currentTime: ep.number === 3 ? 1350 : 0,
    updatedAt: ep.number === 3 ? 9000 : 0,
    isCompleted: ep.number === 3,
  }));
  const targetAfterEp3 = resolveAnimePlayTarget(sampleEpisodes, ep3CompletedList, {
    animeId: 'anime-x',
    animeTitle: 'Anime X',
    thumbnail: '',
    episodeId: 'ep-3',
    episodeNumber: 3,
    currentTime: 1350,
    duration: 1420,
    percentage: 95,
    isCompleted: true,
    updatedAt: 9000,
  });
  assert.strictEqual(targetAfterEp3.episode?.number, 4, 'Dopo Ep 3 completato deve proporre Ep 4');
  assert.strictEqual(targetAfterEp3.resumePosition, 0);

  // 5. ContinueWatching remoto senza WATCH_PROGRESS_PREFIX locale -> usa timeline di latestProgress e fallback getWatchProgress
  const targetFromContinue = resolveAnimePlayTarget(sampleEpisodes, emptyProgress, {
    animeId: 'anime-sync-cw',
    animeTitle: 'Anime Sync CW',
    thumbnail: '',
    episodeId: 'ep-5',
    episodeNumber: 5,
    currentTime: 412,
    duration: 1400,
    percentage: 29,
    isCompleted: false,
    updatedAt: 12000,
  });
  assert.strictEqual(targetFromContinue.episode?.number, 5);
  assert.strictEqual(targetFromContinue.resumePosition, 412);
  assert.strictEqual(targetFromContinue.hasStartedWatching, true);

  AppStorage.setObject(StorageKeys.CONTINUE_WATCHING, [
    {
      animeId: 'anime-cw-fallback',
      title: 'Anime CW Fallback',
      thumbnail: '',
      episodeId: 'ep-4',
      episodeNumber: 4,
      position: 518,
      duration: 1440,
      percentage: 36,
      updatedAt: Date.now(),
    },
  ]);
  const cwFallbackProg = AppStorage.getWatchProgress('anime-cw-fallback', 4);
  assert(cwFallbackProg, 'getWatchProgress deve recuperare il progresso da CONTINUE_WATCHING se assente altrove');
  assert.strictEqual(cwFallbackProg.currentTime, 518);

  const animeDetailPlaySrc = fs.readFileSync(path.resolve(process.cwd(), 'app/anime/[id].tsx'), 'utf-8');
  assert(animeDetailPlaySrc.includes('resolveAnimePlayTarget'), 'app/anime/[id].tsx deve usare resolveAnimePlayTarget');
  assert(animeDetailPlaySrc.includes('getLatestAnimeProgress'), 'app/anime/[id].tsx deve consultare getLatestAnimeProgress');

  console.log('✓ Resume Ultimo Episodio Visto & Timeline in Anime Detail verificati con successo.');

  // -----------------------------------------------------------------------------
  // Verifica State Machine Playback, Pausa Esterna & Stall Recovery del Player
  // -----------------------------------------------------------------------------
  console.log('\n[Extra] Verifica Playback State Machine & Stall Recovery...');

  // 1. Pausa esterna (es. AudioFocus loss / background nativo) con userWantsPlayback=true e status='readyToPlay'
  const extPause = resolvePlayingChangeState({
    playing: false,
    status: 'readyToPlay',
    userWantsPlayback: true,
    hasEnded: false,
    isScrubbing: false,
  });
  assert.strictEqual(extPause.isPlaying, false, 'Pausa esterna non deve lasciare isPlaying=true');
  assert.strictEqual(extPause.isBuffering, false, 'Pausa esterna su readyToPlay non deve mostrare buffering infinito');
  assert.strictEqual(extPause.userWantsPlayback, false, 'Pausa esterna deve allineare userWantsPlayback=false');

  // 2. Buffering reale durante riproduzione (playing=false, status='loading', userWantsPlayback=true)
  const realBuffering = resolvePlayingChangeState({
    playing: false,
    status: 'loading',
    userWantsPlayback: true,
    hasEnded: false,
    isScrubbing: false,
  });
  assert.strictEqual(realBuffering.isPlaying, true);
  assert.strictEqual(realBuffering.isBuffering, true);
  assert.strictEqual(realBuffering.userWantsPlayback, true);

  // 3. statusChange -> readyToPlay mentre il player è in pausa (playerPlaying=false) deve azzerare buffering
  const readyWhilePaused = resolveStatusChangeState({
    status: 'readyToPlay',
    hasError: false,
    playerPlaying: false,
    userWantsPlayback: false,
    hasEnded: false,
    isScrubbing: false,
  });
  assert.strictEqual(readyWhilePaused.isBuffering, false, 'readyToPlay in pausa deve sempre azzerare isBuffering');
  assert.strictEqual(readyWhilePaused.isPlaying, false);

  // 4. syncPlayerSnapshot al rientro da background con ExoPlayer in pausa
  const fgPaused = syncPlayerSnapshot({
    playerPlaying: false,
    playerStatus: 'readyToPlay',
    userWantsPlayback: true,
    hasEnded: false,
    isScrubbing: false,
  });
  assert.strictEqual(fgPaused.isBuffering, false);
  assert.strictEqual(fgPaused.isPlaying, false);
  assert.strictEqual(fgPaused.userWantsPlayback, false);

  // 5. syncPlayerSnapshot al rientro con ExoPlayer in riproduzione
  const fgPlaying = syncPlayerSnapshot({
    playerPlaying: true,
    playerStatus: 'readyToPlay',
    userWantsPlayback: false,
    hasEnded: false,
    isScrubbing: false,
  });
  assert.strictEqual(fgPlaying.isBuffering, false);
  assert.strictEqual(fgPlaying.isPlaying, true);
  assert.strictEqual(fgPlaying.userWantsPlayback, true);

  // 6. Escalation watchdog su stall (1.2s buffering -> 5s soft_kick -> 6s manual reload -> 11s reload_stream)
  const stallT0 = 10_000;
  const stallAt1500 = evaluatePlaybackStall({
    time: 320,
    duration: 1400,
    lastAdvanceTime: 320,
    lastAdvanceTimestamp: stallT0,
    now: stallT0 + STALL_BUFFERING_THRESHOLD_MS + 300,
    userWantsPlayback: true,
    hasEnded: false,
    isScrubbing: false,
    playerPlaying: false,
    playerStatus: 'loading',
    isBuffering: false,
    softKickAttempted: false,
    reloadAttempts: 0,
  });
  assert.strictEqual(stallAt1500.nextIsBuffering, true);
  assert.strictEqual(stallAt1500.showManualReload, false);
  assert.strictEqual(stallAt1500.recoveryAction, 'none');

  const stallAt5200 = evaluatePlaybackStall({
    time: 320,
    duration: 1400,
    lastAdvanceTime: 320,
    lastAdvanceTimestamp: stallT0,
    now: stallT0 + STALL_SOFT_KICK_THRESHOLD_MS + 200,
    userWantsPlayback: true,
    hasEnded: false,
    isScrubbing: false,
    playerPlaying: false,
    playerStatus: 'loading',
    isBuffering: true,
    softKickAttempted: false,
    reloadAttempts: 0,
  });
  assert.strictEqual(stallAt5200.recoveryAction, 'soft_kick');
  assert.strictEqual(stallAt5200.showManualReload, false);

  const stallAt6500 = evaluatePlaybackStall({
    time: 320,
    duration: 1400,
    lastAdvanceTime: 320,
    lastAdvanceTimestamp: stallT0,
    now: stallT0 + STALL_MANUAL_RELOAD_THRESHOLD_MS + 500,
    userWantsPlayback: true,
    hasEnded: false,
    isScrubbing: false,
    playerPlaying: false,
    playerStatus: 'loading',
    isBuffering: true,
    softKickAttempted: true,
    reloadAttempts: 0,
  });
  assert.strictEqual(stallAt6500.showManualReload, true);
  assert.strictEqual(stallAt6500.recoveryAction, 'none');

  const stallAt11500 = evaluatePlaybackStall({
    time: 320,
    duration: 1400,
    lastAdvanceTime: 320,
    lastAdvanceTimestamp: stallT0,
    now: stallT0 + STALL_AUTO_RELOAD_THRESHOLD_MS + 500,
    userWantsPlayback: true,
    hasEnded: false,
    isScrubbing: false,
    playerPlaying: false,
    playerStatus: 'loading',
    isBuffering: true,
    softKickAttempted: true,
    reloadAttempts: 0,
  });
  assert.strictEqual(stallAt11500.recoveryAction, 'reload_stream');

  // 7. Verifica presenza patch native expo-video e integrazione in app/player/[id].tsx
  const playerScreenSrc = fs.readFileSync(path.resolve(process.cwd(), 'app/player/[id].tsx'), 'utf-8');
  assert(playerScreenSrc.includes('resolvePlayingChangeState'), 'app/player/[id].tsx deve usare resolvePlayingChangeState');
  assert(playerScreenSrc.includes('resolveStatusChangeState'), 'app/player/[id].tsx deve usare resolveStatusChangeState');
  assert(playerScreenSrc.includes('syncPlayerStateFromNative'), 'app/player/[id].tsx deve risincronizzare lo stato al rientro in foreground');
  assert(playerScreenSrc.includes('RICARICA STREAM'), 'app/player/[id].tsx deve offrire RICARICA STREAM su stall prolungato');

  const applyPatchesSrc = fs.readFileSync(path.resolve(process.cwd(), 'scripts/apply-patches.mjs'), 'utf-8');
  assert(applyPatchesSrc.includes('DataSourceUtils.kt'), 'apply-patches.mjs deve applicare DataSourceUtils.kt');
  assert(applyPatchesSrc.includes('VideoManager.kt'), 'apply-patches.mjs deve applicare VideoManager.kt');

  console.log('✓ Playback State Machine, Stall Recovery & Patch ExpoVideo verificati con successo.');

  // -----------------------------------------------------------------------------
  // Verifica Gesture Adattive, Volume Sistema & Luminosità Confinata al Player
  // -----------------------------------------------------------------------------
  console.log('\n[Extra] Verifica Gesture Adattive, Volume Sistema & Luminosità Window...');

  const landscapeTravel = computeVerticalGestureTravelRange(360, 0, 0);
  assert(
    landscapeTravel >= 130 && landscapeTravel <= 180,
    `Travel range landscape 360dp deve consentire swipe 100%->0% in un gesto (got ${landscapeTravel})`
  );
  const portraitTravel = computeVerticalGestureTravelRange(844, 36, 24);
  assert.strictEqual(portraitTravel, 260, 'Travel range su schermi alti deve essere limitato a 260dp');

  const volDownFull = computeSystemVolumeGesture(1.0, -1.0, 15);
  assert.strictEqual(volDownFull.stepIndex, 0);
  assert.strictEqual(volDownFull.percentage, 0);

  const volUpFull = computeSystemVolumeGesture(0.0, 1.0, 15);
  assert.strictEqual(volUpFull.stepIndex, 15);
  assert.strictEqual(volUpFull.percentage, 100);

  const volFineStep = computeSystemVolumeGesture(0.15, 0.35, 100);
  assert.strictEqual(volFineStep.stepIndex, 50);
  assert.strictEqual(volFineStep.percentage, 50);

  const brightZero = computeWindowBrightnessGesture(1.0, -1.0);
  assert.strictEqual(brightZero.isAuto, false);
  assert.strictEqual(brightZero.hudValue, 0);
  assert.strictEqual(brightZero.brightness, 0.005);

  const brightAuto = computeWindowBrightnessGesture(1.0, -1.05);
  assert.strictEqual(brightAuto.isAuto, true);
  assert.strictEqual(brightAuto.hudValue, 'AUTOMATICA');
  assert.strictEqual(brightAuto.brightness, -1);

  const brightMax = computeWindowBrightnessGesture(0.2, 0.9);
  assert.strictEqual(brightMax.isAuto, false);
  assert.strictEqual(brightMax.hudValue, 100);
  assert.strictEqual(brightMax.brightness, 1);

  assert(playerScreenSrc.includes('KuroDeviceControls'), 'app/player/[id].tsx deve usare KuroDeviceControls');
  assert(playerScreenSrc.includes('restoreSystemBrightness'), 'app/player/[id].tsx deve ripristinare la luminosità di sistema fuori dal player');
  assert(playerScreenSrc.includes('computeVerticalGestureTravelRange'), 'app/player/[id].tsx deve usare computeVerticalGestureTravelRange');
  assert(playerScreenSrc.includes('getPlayerBrightness'), 'app/player/[id].tsx deve caricare la luminosità salvata da AppStorage');
  assert(playerScreenSrc.includes('setPlayerBrightness'), 'app/player/[id].tsx deve salvare la luminosità su AppStorage');

  assert.strictEqual(AppStorage.getPlayerBrightness(), -1, 'Default player brightness deve essere -1 (AUTOMATICA)');
  AppStorage.setPlayerBrightness(0.42);
  assert.strictEqual(AppStorage.getPlayerBrightness(), 0.42, 'Luminosità player salvata deve persistere su MMKV');
  AppStorage.setPlayerBrightness(0);
  assert.strictEqual(AppStorage.getPlayerBrightness(), 0.005, 'Luminosità 0 deve essere normalizzata al minimo sicuro 0.005');
  AppStorage.setPlayerBrightness(-1);
  assert.strictEqual(AppStorage.getPlayerBrightness(), -1, 'Luminosità -1 deve ripristinare AUTOMATICA');

  const nativeDeviceModuleSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'modules/kuro-device-controls/android/src/main/java/expo/modules/kurodevicecontrols/KuroDeviceControlsModule.kt'),
    'utf-8'
  );
  assert(nativeDeviceModuleSrc.includes('AudioManager.STREAM_MUSIC'), 'KuroDeviceControlsModule.kt deve controllare AudioManager.STREAM_MUSIC');
  assert(nativeDeviceModuleSrc.includes('BRIGHTNESS_OVERRIDE_NONE'), 'KuroDeviceControlsModule.kt deve supportare BRIGHTNESS_OVERRIDE_NONE per uscita player e AUTOMATICA');

  const playbackServicePatchSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'scripts/patches/expo-video/ExpoVideoPlaybackService.kt'),
    'utf-8'
  );
  assert(
    playbackServicePatchSrc.includes('class KuroPlayerListenerWrapper'),
    'ExpoVideoPlaybackService.kt deve usare KuroPlayerListenerWrapper esplicito invece di delegate by listener'
  );
  for (const methodName of [
    'onEvents(',
    'onTimelineChanged(',
    'onMediaItemTransition(',
    'onPlaybackStateChanged(',
    'onIsPlayingChanged(',
    'onPositionDiscontinuity(',
    'onPlayWhenReadyChanged(',
    'onAvailableCommandsChanged(',
  ]) {
    assert(
      playbackServicePatchSrc.includes(methodName),
      `KuroPlayerListenerWrapper deve inoltrare esplicitamente ${methodName}`
    );
  }

  const pipManagerPatchSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'scripts/patches/expo-video/PictureInPictureManager.kt'),
    'utf-8'
  );
  assert(
    pipManagerPatchSrc.includes('pauseViewsAfterPiPDismiss'),
    'PictureInPictureManager.kt deve pausare nativamente il player alla chiusura PiP in background'
  );
  assert(
    pipManagerPatchSrc.includes('showNowPlayingNotification = false'),
    'PictureInPictureManager.kt deve nascondere la notifica alla chiusura volontaria del PiP'
  );

  assert(
    applyPatchesSrc.includes('PictureInPictureManager.kt'),
    'scripts/apply-patches.mjs deve applicare la patch PictureInPictureManager.kt'
  );
  assert(
    applyPatchesSrc.includes('MediaSessionUtils.kt'),
    'scripts/apply-patches.mjs deve applicare la patch MediaSessionUtils.kt'
  );

  const mediaSessionUtilsPatchSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'scripts/patches/expo-video/MediaSessionUtils.kt'),
    'utf-8'
  );
  for (const token of [
    'createPlayerLaunchPendingIntent',
    'getLaunchIntentForPackage',
    'FLAG_ACTIVITY_NEW_TASK',
    'FLAG_ACTIVITY_SINGLE_TOP',
    'FLAG_IMMUTABLE',
    'setSessionActivity',
  ]) {
    assert(
      mediaSessionUtilsPatchSrc.includes(token),
      `MediaSessionUtils.kt deve includere ${token} per riportare il tap della notifica su KuroTV_M`
    );
  }

  for (const token of [
    'createPlayerLaunchPendingIntent',
    'setSessionActivity',
    'setContentIntent',
  ]) {
    assert(
      playbackServicePatchSrc.includes(token),
      `ExpoVideoPlaybackService.kt deve impostare ${token} per la notifica multimediale`
    );
  }
  const contentIntentMatches = playbackServicePatchSrc.match(/setContentIntent\(/g) || [];
  assert(
    contentIntentMatches.length >= 2,
    'ExpoVideoPlaybackService.kt deve impostare setContentIntent sia sulla notifica iniziale sia su quella aggiornata con artwork'
  );
  assert(
    !playerScreenSrc.includes('if (!player.playing) {\n                    player.play();'),
    'onPictureInPictureStop JS non deve forzare player.play() se la PiP è stata chiusa nativamente'
  );

  console.log('✓ Gesture Adattive, Volume Sistema, Luminosità Window, Timeline Notifica & Chiusura PiP verificati con successo.');

  // -----------------------------------------------------------------------------
  // [Extra] Verifica Impostazioni Risparmio Energetico ('Nessuna restrizione'), Priorità Update & Silenziabilità
  // -----------------------------------------------------------------------------
  console.log('\n[Extra] Verifica Risparmio Energetico, Priorità Update & Verifica Applicazione...');

  assert(
    typeof BatteryOptimizationModal === 'function' || typeof BatteryOptimizationModal === 'object',
    'BatteryOptimizationModal deve essere un componente React'
  );
  assert(
    typeof BatterySettingsCard === 'function' || typeof BatterySettingsCard === 'object',
    'BatterySettingsCard deve essere un componente React'
  );

  // 1. Persistenza MMKV silenziamento
  AppStorage.setBatteryPromptSilenced(false);
  assert.strictEqual(AppStorage.isBatteryPromptSilenced(), false, 'Il prompt batteria non deve essere silenziato di default');
  AppStorage.setBatteryPromptSilenced(true);
  assert.strictEqual(AppStorage.isBatteryPromptSilenced(), true, 'setBatteryPromptSilenced(true) deve persistere in MMKV');
  AppStorage.setBatteryPromptSilenced(false);

  // 2. Priorità startup rispetto ad UpdateStore
  UpdateStore.resetStartupPriorityState();
  assert.strictEqual(UpdateStore.isStartupCheckFinished(), false);
  assert.strictEqual(UpdateStore.isUpdateFlowAccepted(), false);
  UpdateStore.setStartupCheckFinished(true);
  assert.strictEqual(UpdateStore.isStartupCheckFinished(), true);
  UpdateStore.setAutoDownloadRequested(true);
  assert.strictEqual(UpdateStore.isUpdateFlowAccepted(), true);
  UpdateStore.clearUpdate();
  UpdateStore.resetStartupPriorityState();

  // 3. State machine BatteryService & BatteryStore con adapter simulato
  let mockRestricted = true;
  let requestedMethodCalled: string | null = null;
  let nativeStatusListener: ((status: any) => void) | null = null;

  BatteryService.setAdapterForTest({
    getBatteryOptimizationStatus: () => ({
      isSupported: true,
      isIgnoringBatteryOptimizations: !mockRestricted,
      isBackgroundRestricted: false,
      isUnrestricted: !mockRestricted,
      manufacturer: 'Xiaomi',
      sdkInt: 34,
    }),
    requestIgnoreBatteryOptimizations: () => {
      requestedMethodCalled = 'request_dialog';
      return { launched: true, alreadyUnrestricted: false, method: 'request_dialog' };
    },
    openBatteryOptimizationSettings: () => {
      requestedMethodCalled = 'app_details';
      return { launched: true, alreadyUnrestricted: false, method: 'app_details' };
    },
    addStatusListener: (listener) => {
      nativeStatusListener = listener;
      return () => {
        nativeStatusListener = null;
      };
    },
  });

  BatteryStore.resetForTest();
  assert.strictEqual(
    BatteryStore.shouldShowStartupModal({
      startupUpdateCheckFinished: false,
      hasVisibleUpdateModal: false,
      isUpdateFlowActive: false,
      currentPathname: '/',
    }),
    false,
    'Il popup batteria non deve apparire prima della fine del check update'
  );
  assert.strictEqual(
    BatteryStore.shouldShowStartupModal({
      startupUpdateCheckFinished: true,
      hasVisibleUpdateModal: true,
      isUpdateFlowActive: false,
      currentPathname: '/',
    }),
    false,
    'Il popup batteria deve avere priorità secondaria rispetto a UpdateModal visibile'
  );
  assert.strictEqual(
    BatteryStore.shouldShowStartupModal({
      startupUpdateCheckFinished: true,
      hasVisibleUpdateModal: false,
      isUpdateFlowActive: true,
      currentPathname: '/',
    }),
    false,
    'Il popup batteria non deve apparire se l\'utente ha avviato l\'aggiornamento'
  );
  assert.strictEqual(
    BatteryStore.shouldShowStartupModal({
      startupUpdateCheckFinished: true,
      hasVisibleUpdateModal: false,
      isUpdateFlowActive: false,
      currentPathname: '/player/123',
    }),
    false,
    'Il popup batteria non deve apparire sopra il video player'
  );
  assert.strictEqual(
    BatteryStore.shouldShowStartupModal({
      startupUpdateCheckFinished: true,
      hasVisibleUpdateModal: false,
      isUpdateFlowActive: false,
      currentPathname: '/',
    }),
    true,
    'Il popup batteria deve apparire dopo il check update se il risparmio è attivo'
  );

  // Simula apertura modale all'avvio -> richiesta sistema -> ritorno senza applicazione -> apertura impostazioni app -> verifica positiva
  BatteryStore.setStartupModalPresented(true);
  const reqLaunch = BatteryStore.startUnrestrictedRequest();
  assert.strictEqual(reqLaunch.launched, true);
  assert.strictEqual(requestedMethodCalled, 'request_dialog');
  assert.strictEqual(BatteryStore.getState().verificationState, 'awaiting_return');

  const notAppliedStatus = BatteryStore.verifyAfterReturn();
  assert.strictEqual(notAppliedStatus.isUnrestricted, false);
  assert.strictEqual(BatteryStore.getState().verificationState, 'not_applied', 'Se l\'utente non applica la modifica, deve entrare in stato not_applied');

  // Verifica che dopo not_applied sia comunque possibile rilanciare startUnrestrictedRequest()
  requestedMethodCalled = null;
  const retryReqLaunch = BatteryStore.startUnrestrictedRequest();
  assert.strictEqual(retryReqLaunch.launched, true);
  assert.strictEqual(requestedMethodCalled, 'request_dialog');
  assert.strictEqual(BatteryStore.getState().verificationState, 'awaiting_return');
  BatteryStore.verifyAfterReturn();
  assert.strictEqual(BatteryStore.getState().verificationState, 'not_applied');

  const settingsLaunch = BatteryStore.openSystemSettings();
  assert.strictEqual(settingsLaunch.launched, true);
  assert.strictEqual(requestedMethodCalled, 'app_details');
  assert.strictEqual(BatteryStore.getState().verificationState, 'awaiting_return');

  // Test evento nativo OnActivityResult / OnActivityEntersForeground
  const unsubNativeTest = BatteryService.subscribeNativeStatusChange((s) => {
    BatteryStore.applyNativeStatusUpdate(s);
  });
  const capturedNativeListener = nativeStatusListener as ((status: any) => void) | null;
  assert(typeof capturedNativeListener === 'function', 'subscribeNativeStatusChange deve registrare il listener nativo');
  mockRestricted = false;
  capturedNativeListener!({
    isSupported: true,
    isIgnoringBatteryOptimizations: true,
    isBackgroundRestricted: false,
    isUnrestricted: true,
    manufacturer: 'Xiaomi',
    sdkInt: 34,
  });
  assert.strictEqual(BatteryStore.getState().verificationState, 'verified');
  unsubNativeTest();
  assert.strictEqual(nativeStatusListener, null, 'unsubscribe deve rimuovere il listener nativo');

  mockRestricted = true;
  BatteryStore.resetForTest();
  BatteryStore.setStartupModalPresented(true);
  BatteryStore.startUnrestrictedRequest();

  // L'utente imposta 'Nessuna restrizione' nelle impostazioni di sistema e rientra
  mockRestricted = false;
  const verifiedStatus = BatteryStore.verifyAfterReturn();
  assert.strictEqual(verifiedStatus.isUnrestricted, true);
  assert.strictEqual(BatteryStore.getState().verificationState, 'verified', 'Al rientro deve verificare l\'effettiva applicazione di Nessuna restrizione');
  assert.strictEqual(
    BatteryStore.shouldShowStartupModal({
      startupUpdateCheckFinished: true,
      hasVisibleUpdateModal: false,
      isUpdateFlowActive: false,
      currentPathname: '/',
    }),
    true,
    'Il modale resta visibile nello stato verified per mostrare la conferma prima della chiusura'
  );

  // Verifica che startUnrestrictedRequest() resti attivo anche dopo l'abilitazione (isUnrestricted=true)
  mockRestricted = false;
  BatteryStore.refreshStatus();
  requestedMethodCalled = null;
  const recheckLaunch = BatteryStore.startUnrestrictedRequest();
  assert.strictEqual(recheckLaunch.launched, true);
  assert.strictEqual(requestedMethodCalled, 'request_dialog');
  assert.strictEqual(BatteryStore.getState().verificationState, 'verified');

  BatteryStore.dismissForSession();
  assert.strictEqual(
    BatteryStore.shouldShowStartupModal({
      startupUpdateCheckFinished: true,
      hasVisibleUpdateModal: false,
      isUpdateFlowActive: false,
      currentPathname: '/',
    }),
    false
  );

  // Riapertura app dopo "Più tardi": resetta isDismissedForSession così il popup riappare
  mockRestricted = true;
  BatteryStore.resetForTest();
  BatteryStore.setStartupModalPresented(true);
  BatteryStore.dismissForSession();
  assert.strictEqual(BatteryStore.getState().isDismissedForSession, true);
  assert.strictEqual(
    BatteryStore.shouldShowStartupModal({
      startupUpdateCheckFinished: true,
      hasVisibleUpdateModal: false,
      isUpdateFlowActive: false,
      currentPathname: '/',
    }),
    false
  );
  BatteryStore.resetDismissedOnAppReopen();
  assert.strictEqual(BatteryStore.getState().isDismissedForSession, false);
  assert.strictEqual(BatteryStore.getState().verificationState, 'idle');
  assert.strictEqual(
    BatteryStore.shouldShowStartupModal({
      startupUpdateCheckFinished: true,
      hasVisibleUpdateModal: false,
      isUpdateFlowActive: false,
      currentPathname: '/',
    }),
    true,
    'Dopo aver premuto Più tardi, alla riapertura dell\'app il popup deve tornare eleggibile'
  );

  // Non deve alterare awaiting_return se il modale è attivamente in attesa dalle impostazioni
  BatteryStore.setStartupModalPresented(true);
  BatteryStore.startUnrestrictedRequest();
  assert.strictEqual(BatteryStore.getState().verificationState, 'awaiting_return');
  BatteryStore.resetDismissedOnAppReopen();
  assert.strictEqual(
    BatteryStore.getState().verificationState,
    'awaiting_return',
    'resetDismissedOnAppReopen non deve azzerare awaiting_return mentre il modale è aperto'
  );

  // Silenziamento permanente
  mockRestricted = true;
  BatteryStore.resetForTest();
  BatteryStore.silencePrompt(true);
  assert.strictEqual(AppStorage.isBatteryPromptSilenced(), true);
  BatteryStore.resetDismissedOnAppReopen();
  BatteryStore.resetForTest();
  assert.strictEqual(
    BatteryStore.shouldShowStartupModal({
      startupUpdateCheckFinished: true,
      hasVisibleUpdateModal: false,
      isUpdateFlowActive: false,
      currentPathname: '/',
    }),
    false,
    'Il prompt silenziato non deve riapparire ai nuovi avvii'
  );
  AppStorage.setBatteryPromptSilenced(false);
  BatteryService.setAdapterForTest(null);
  BatteryStore.resetForTest();

  // 4. Verifiche statiche manifest, modulo nativo, layout e conformità AGENTS.md
  const appJsonBatterySrc = fs.readFileSync(path.resolve(process.cwd(), 'app.json'), 'utf-8');
  assert(
    appJsonBatterySrc.includes('android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS'),
    'app.json deve dichiarare REQUEST_IGNORE_BATTERY_OPTIMIZATIONS'
  );
  const manifestBatterySrc = fs.readFileSync(
    path.resolve(process.cwd(), 'android/app/src/main/AndroidManifest.xml'),
    'utf-8'
  );
  assert(
    manifestBatterySrc.includes('android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS'),
    'AndroidManifest.xml deve dichiarare REQUEST_IGNORE_BATTERY_OPTIMIZATIONS'
  );
  const moduleManifestBatterySrc = fs.readFileSync(
    path.resolve(process.cwd(), 'modules/kuro-device-controls/android/src/main/AndroidManifest.xml'),
    'utf-8'
  );
  for (const queryToken of [
    'com.miui.powerkeeper',
    'android.settings.VIEW_ADVANCED_POWER_USAGE_DETAIL',
    'android.settings.IGNORE_BATTERY_OPTIMIZATION_SETTINGS',
  ]) {
    assert(
      moduleManifestBatterySrc.includes(queryToken),
      `modules/kuro-device-controls AndroidManifest.xml deve dichiarare <queries> per ${queryToken}`
    );
  }

  const updatedDeviceControlsKt = fs.readFileSync(
    path.resolve(process.cwd(), 'modules/kuro-device-controls/android/src/main/java/expo/modules/kurodevicecontrols/KuroDeviceControlsModule.kt'),
    'utf-8'
  );
  for (const token of [
    'isIgnoringBatteryOptimizations',
    'isBackgroundRestricted',
    'ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS',
    'ACTION_APPLICATION_DETAILS_SETTINGS',
    'ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS',
    'HiddenAppsConfigActivity',
    'POWER_HIDE_MODE_APP_LIST',
    'VIEW_ADVANCED_POWER_USAGE_DETAIL',
    'APP_BATTERY_SETTINGS',
    'OnActivityEntersForeground',
    'OnActivityResult',
    'onBatteryOptimizationStatusChanged',
  ]) {
    assert(
      updatedDeviceControlsKt.includes(token),
      `KuroDeviceControlsModule.kt deve implementare ${token}`
    );
  }
  const openBatteryFnStart = updatedDeviceControlsKt.indexOf('private fun openBatteryOptimizationSettingsInternal');
  const openBatteryFnSlice = updatedDeviceControlsKt.slice(openBatteryFnStart);
  const perAppFnStart = updatedDeviceControlsKt.indexOf('private fun openPerAppBatterySettingsInternal');
  const perAppFnSlice = updatedDeviceControlsKt.slice(perAppFnStart, openBatteryFnStart);
  assert(
    perAppFnSlice.includes('HiddenAppsConfigActivity') &&
      perAppFnSlice.includes('VIEW_ADVANCED_POWER_USAGE_DETAIL') &&
      perAppFnSlice.includes('APP_BATTERY_SETTINGS') &&
      openBatteryFnSlice.includes('openPerAppBatterySettingsInternal(ctx)') &&
      openBatteryFnSlice.indexOf('openPerAppBatterySettingsInternal(ctx)') < openBatteryFnSlice.indexOf('ACTION_APPLICATION_DETAILS_SETTINGS') &&
      openBatteryFnSlice.indexOf('ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS') < openBatteryFnSlice.indexOf('ACTION_APPLICATION_DETAILS_SETTINGS'),
    'openBatteryOptimizationSettingsInternal deve provare prima il menu per-app di KuroTV rispetto ad ACTION_APPLICATION_DETAILS_SETTINGS'
  );
  const reqIgnoreStart = updatedDeviceControlsKt.indexOf('Function("requestIgnoreBatteryOptimizations")');
  const reqIgnoreEnd = updatedDeviceControlsKt.indexOf('Function("openBatteryOptimizationSettings")');
  const reqIgnoreSlice = updatedDeviceControlsKt.slice(reqIgnoreStart, reqIgnoreEnd);
  assert(
    reqIgnoreSlice.includes('allowAllAppsListFallback = false') &&
      !reqIgnoreSlice.includes('ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS'),
    'requestIgnoreBatteryOptimizations non deve aprire la lista globale di tutte le app, ma il menu specifico di KuroTV'
  );

  const batteryModalSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/BatteryOptimizationModal.tsx'),
    'utf-8'
  );
  assert(!batteryModalSrc.includes('Alert.alert'), 'BatteryOptimizationModal non deve usare Alert.alert');
  assert(batteryModalSrc.includes('getContrastTextColor'), 'BatteryOptimizationModal deve usare getContrastTextColor');
  assert(batteryModalSrc.includes('NESSUNA RESTRIZIONE'), 'BatteryOptimizationModal deve riferirsi esplicitamente a Nessuna restrizione');
  assert(batteryModalSrc.includes('resetDismissedOnAppReopen'), 'BatteryOptimizationModal deve resettare dismissForSession alla riapertura da background');
  assert(batteryModalSrc.includes('wentToBackgroundRef'), 'BatteryOptimizationModal deve distinguere background->active da transizioni transienti');
  assert(
    batteryModalSrc.includes('onPress={handleSetUnrestricted}') &&
      !batteryModalSrc.includes("isNotApplied || isAwaiting\n      ? 'APRI IMPOSTAZIONI"),
    'BatteryOptimizationModal deve mantenere sempre visibile IMPOSTA NESSUNA RESTRIZIONE anche dopo tentativi, tocchi o abilitazione'
  );

  const batteryCardSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/settings/BatterySettingsCard.tsx'),
    'utf-8'
  );
  assert(!batteryCardSrc.includes('Alert.alert'), 'BatterySettingsCard non deve usare Alert.alert');
  assert(batteryCardSrc.includes('NESSUNA RESTRIZIONE'), 'BatterySettingsCard deve mostrare lo stato Nessuna restrizione');
  assert(
    batteryCardSrc.includes('canLaunchUnrestrictedPrompt') &&
      batteryCardSrc.includes('!isUnrestricted && !batteryState.status.isIgnoringBatteryOptimizations') &&
      batteryCardSrc.includes('onPress={handleSetUnrestricted}') &&
      batteryCardSrc.includes('onPress={handleOpenBatterySettings}') &&
      !batteryCardSrc.includes('verificationState === \'not_applied\' ?'),
    'BatterySettingsCard deve mostrare IMPOSTA NESSUNA RESTRIZIONE solo finché non è già abilitata/equivalente a IMPOSTAZIONI BATTERIA'
  );

  const rootLayoutBatterySrc = fs.readFileSync(path.resolve(process.cwd(), 'app/_layout.tsx'), 'utf-8');
  assert(rootLayoutBatterySrc.includes('<BatteryOptimizationModal'), 'app/_layout.tsx deve montare BatteryOptimizationModal');
  assert(rootLayoutBatterySrc.includes('setStartupCheckFinished(true)'), 'app/_layout.tsx deve segnalare il completamento del check update iniziale');

  const aboutBatterySrc = fs.readFileSync(path.resolve(process.cwd(), 'app/settings/about.tsx'), 'utf-8');
  assert(aboutBatterySrc.includes('<BatterySettingsCard'), 'app/settings/about.tsx deve includere BatterySettingsCard');
  assert(
    aboutBatterySrc.indexOf('<BatterySettingsCard') < aboutBatterySrc.indexOf('INFORMAZIONI SCHEDA TECNICA'),
    'BatterySettingsCard deve precedere la card Informazioni/Updater per preservare scrollToEnd'
  );

  console.log('✓ Risparmio Energetico (Nessuna restrizione, Priorità Update, Verifica & Silenziamento) verificato con successo.');

  // -----------------------------------------------------------------------------
  // [Extra] Verifica Deep-Link Routing Expo Router (+native-intent, +not-found, MainActivity onNewIntent & CSRF Guard)
  // -----------------------------------------------------------------------------
  console.log('\n[Extra] Verifica Deep-Link Routing Expo Router (+native-intent, +not-found, MainActivity onNewIntent & CSRF Guard)...');

  // 1. +native-intent redirectSystemPath non deve instradare azioni KuroSync verso *not-found
  assert.strictEqual(
    redirectSystemPath({
      path: 'kurosync://connect?url=https%3A%2F%2Fmy-sync.workers.dev&token=tok-123&profile=prof-1',
      initial: true,
    }),
    '/',
    'Cold-start su kurosync://connect deve reindirizzare Expo Router su / (Home)'
  );
  assert.strictEqual(
    redirectSystemPath({
      path: 'kurosync://connect?url=https%3A%2F%2Fmy-sync.workers.dev&token=tok-123&profile=prof-1',
      initial: false,
    }),
    null,
    'Warm-start su kurosync://connect deve restituire null per preservare la schermata attiva'
  );
  assert.strictEqual(
    redirectSystemPath({ path: 'kurosync://pair?code=K7X9P2', initial: true }),
    '/',
    'Cold-start su kurosync://pair deve aprire Home invece di Unmatched Route'
  );
  assert.strictEqual(
    redirectSystemPath({ path: 'kurosync://pair?code=K7X9P2', initial: false }),
    null,
    'Warm-start su kurosync://pair deve preservare la schermata attiva'
  );
  assert.strictEqual(
    redirectSystemPath({
      path: 'kurotv://sync?token=qr_ephemeral123&endpoint=https%3A%2F%2Fcustom.workers.dev',
      initial: true,
    }),
    '/',
    'Cold-start su kurotv://sync deve aprire Home invece di Unmatched Route'
  );
  assert.strictEqual(
    redirectSystemPath({
      path: 'kurotv://sync?token=qr_ephemeral123&endpoint=https%3A%2F%2Fcustom.workers.dev',
      initial: false,
    }),
    null,
    'Warm-start su kurotv://sync deve preservare la schermata attiva'
  );
  assert.strictEqual(
    redirectSystemPath({ path: 'kurotv://sync', initial: false }),
    null,
    'Warm-start su kurotv://sync incompleto deve essere intercettato senza Unmatched Route'
  );
  assert.strictEqual(
    redirectSystemPath({ path: 'kurosync:///connect?url=https%3A%2F%2Fmy-sync.workers.dev&token=abc', initial: true }),
    '/',
    'Cold-start con triplo slash kurosync:///connect deve risolvere su /'
  );

  // 2. Deep-link di navigazione in-app standard
  assert.strictEqual(
    redirectSystemPath({ path: 'kurotv://anime/solo-leveling-ita?title=Solo', initial: true }),
    '/anime/solo-leveling-ita?title=Solo',
    'Deep-link kurotv://anime/<id> deve risolvere alla scheda dettagli anime'
  );
  assert.strictEqual(
    redirectSystemPath({ path: 'kurotv://downloads', initial: false }),
    '/downloads',
    'Deep-link kurotv://downloads deve risolvere alla sezione Scaricati'
  );
  assert.strictEqual(
    redirectSystemPath({ path: 'kurotv://settings/about', initial: false }),
    '/settings/about',
    'Deep-link kurotv://settings/about deve risolvere alle info app'
  );
  assert.strictEqual(
    redirectSystemPath({ path: 'kurotv:///', initial: true }),
    '/',
    'Avvio root kurotv:/// deve risolvere su /'
  );
  const devLauncherUrl = 'exp+kurotv-mobile://expo-development-client/?url=http%3A%2F%2F192.168.1.5%3A8081';
  assert.strictEqual(
    redirectSystemPath({ path: devLauncherUrl, initial: true }),
    devLauncherUrl,
    'URL Expo Dev Client devono restare inalterati'
  );

  // 3. Hardening parseKuroSyncDeepLink & isKuroSyncActionDeepLink
  assert.strictEqual(
    parseKuroSyncDeepLink('kurotv://anime/solo-leveling-ita'),
    null,
    'parseKuroSyncDeepLink deve restituire null per route anime standard anziché {}'
  );
  assert.strictEqual(
    parseKuroSyncDeepLink('kurotv://sync'),
    null,
    'parseKuroSyncDeepLink deve restituire null per link sync privo di parametri'
  );
  assert.strictEqual(
    parseKuroSyncDeepLink(devLauncherUrl),
    null,
    'parseKuroSyncDeepLink deve ignorare URL expo-development-client'
  );
  const percentTokenParsed = parseKuroSyncDeepLink(
    'KUROSYNC://connect?url=https%3A%2F%2Fmy-sync.workers.dev&token=tok%25abc'
  );
  assert.strictEqual(
    percentTokenParsed?.token,
    'tok%abc',
    'parseKuroSyncDeepLink deve gestire scheme maiuscoli e caratteri % nei token senza lanciare URIError'
  );
  assert.strictEqual(isKuroSyncActionDeepLink('kurotv://anime/naruto'), false);
  assert.strictEqual(isKuroSyncActionDeepLink('kurotv://sync'), true);
  assert.strictEqual(isKuroSyncActionDeepLink('kurosync://unknown'), true);

  // 4. Verifiche statiche MainActivity.kt, plugin Prebuild, _layout.tsx & +not-found.tsx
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
  for (const [label, src] of [
    ['android MainActivity.kt', mainActivitySrc],
    ['scripts/patches/MainActivity.kt', mainActivityPatchSrc],
    ['plugins/withAndroidBackPress.js', backPluginSrc],
  ]) {
    assert(src.includes('override fun onNewIntent(intent: Intent)'), `${label} deve fare override di onNewIntent`);
    assert(src.includes('setIntent(intent)'), `${label} deve invocare setIntent(intent) in onNewIntent`);
  }

  const rootLayoutDeepLinkSrc = fs.readFileSync(path.resolve(process.cwd(), 'app/_layout.tsx'), 'utf-8');
  assert(rootLayoutDeepLinkSrc.includes('isKuroSyncActionDeepLink'), '_layout.tsx deve usare isKuroSyncActionDeepLink');
  assert(rootLayoutDeepLinkSrc.includes('lastDeepLinkRef'), '_layout.tsx deve deduplicare eventi deep-link ravvicinati');
  assert(rootLayoutDeepLinkSrc.includes('<Stack.Screen\n          name="+not-found"'), '_layout.tsx deve registrare +not-found nello Stack');

  const notFoundSrc = fs.readFileSync(path.resolve(process.cwd(), 'app/+not-found.tsx'), 'utf-8');
  assert(!notFoundSrc.includes('Alert.alert'), 'app/+not-found.tsx non deve usare Alert.alert');
  assert(notFoundSrc.includes('TORNA ALLA HOME'), 'app/+not-found.tsx deve offrire il ritorno esplicito alla Home');

  assert.strictEqual(
    resolveSystemDeepLinkPath({ path: 'kurotv://explore', initial: false }),
    '/explore',
    'resolveSystemDeepLinkPath deve normalizzare route tab standard'
  );

  console.log('✓ Deep-Link Routing Expo Router (+native-intent, +not-found, MainActivity onNewIntent & CSRF Guard) verificato con successo.');

  // -----------------------------------------------------------------------------
  // 39. Player Instant Tap Overlay & Immersive System Navigation Bar
  // -----------------------------------------------------------------------------
  console.log('\n[39b] Verifica Player Instant Tap Overlay & Navbar Immersiva a Comparsa...');

  assert.strictEqual(resolveTapSide(100, 800), 'left');
  assert.strictEqual(resolveTapSide(450, 800), 'right');

  // 0. Verifica zona centrale ristretta alla sola larghezza del pulsante Play (72dp)
  //    così i tasti episodio precedente/successivo restano fuori dalla safe zone
  assert.strictEqual(CENTER_PLAY_BUTTON_SIZE, 72);
  assert.strictEqual(CENTER_PLAY_EXCLUSION_WIDTH, 72);
  // Landscape 844dp (centro 422 ± 36 => [386..458]); prev/next (~300..346 / 498..546) restano nelle fasce skip
  assert.strictEqual(resolveTapZone(320, 844), 'left');
  assert.strictEqual(resolveTapZone(385, 844), 'left');
  assert.strictEqual(resolveTapZone(386, 844), 'center');
  assert.strictEqual(resolveTapZone(422, 844), 'center');
  assert.strictEqual(resolveTapZone(458, 844), 'center');
  assert.strictEqual(resolveTapZone(459, 844), 'right');
  assert.strictEqual(resolveTapZone(520, 844), 'right');
  // Portrait 390dp (centro 195 ± 36 => [159..231]); prev/next (~87..135 / 255..303) restano nelle fasce skip
  assert.strictEqual(resolveTapZone(120, 390), 'left');
  assert.strictEqual(resolveTapZone(159, 390), 'center');
  assert.strictEqual(resolveTapZone(231, 390), 'center');
  assert.strictEqual(resolveTapZone(265, 390), 'right');
  assert.strictEqual(resolveTapZone(100, 0), 'center');

  // 1. Con delay configurabile (default 200ms):
  //    - Il centro (35..65%) apre SEMPRE subito a 0ms e NON fa mai skip (nemmeno durante skip cumulativo)
  const centerOpenTap = resolvePlayerTapAction({
    zone: 'center',
    tapDelayMs: 200,
    now: 1000,
    accumulatedSkip: { direction: 'right', seconds: 20 },
    pendingLateralTap: { time: 950, side: 'right' },
    lastOverlayOpenTap: null,
  });
  assert.deepStrictEqual(centerOpenTap, { type: 'open_overlay_immediate', zone: 'center' });

  //    - Il 1° tap laterale schedula l'apertura dopo tapDelayMs senza flashare subito l'overlay
  const scheduledLateralTap = resolvePlayerTapAction({
    zone: 'right',
    tapDelayMs: 200,
    now: 1000,
    accumulatedSkip: null,
    pendingLateralTap: null,
    lastOverlayOpenTap: null,
  });
  assert.deepStrictEqual(scheduledLateralTap, {
    type: 'schedule_open_overlay',
    side: 'right',
    delayMs: 200,
  });

  //    - Il 2° tap sullo stesso lato entro 200ms skippa direttamente senza mostrare l'overlay
  const delayedDoubleTapSeek = resolvePlayerTapAction({
    zone: 'right',
    tapDelayMs: 200,
    now: 1180,
    accumulatedSkip: null,
    pendingLateralTap: { time: 1000, side: 'right' },
    lastOverlayOpenTap: null,
  });
  assert.deepStrictEqual(delayedDoubleTapSeek, { type: 'double_tap_seek', side: 'right' });

  //    - Tap su lato opposto non fa double-tap errato e rischedula sul nuovo lato
  const oppositePendingTap = resolvePlayerTapAction({
    zone: 'left',
    tapDelayMs: 200,
    now: 1120,
    accumulatedSkip: null,
    pendingLateralTap: { time: 1000, side: 'right' },
    lastOverlayOpenTap: null,
  });
  assert.deepStrictEqual(oppositePendingTap, {
    type: 'schedule_open_overlay',
    side: 'left',
    delayMs: 200,
  });

  // 2. Modalità OFF (0ms): apertura immediata anche sui lati con finestra di grazia per sfondo OSD
  const openTap = resolvePlayerTapAction({
    zone: 'right',
    tapDelayMs: 0,
    now: 1000,
    accumulatedSkip: null,
    pendingLateralTap: null,
    lastOverlayOpenTap: null,
  });
  assert.deepStrictEqual(openTap, { type: 'open_overlay_immediate', zone: 'right' });

  // 3. Sfondo OSD: secondo tap laterale entro DOUBLE_TAP_WINDOW_MS -> double-tap seek
  const rapidOverlayTap = resolveOverlayBackgroundTapAction({
    zone: 'right',
    pressTime: 1000 + DOUBLE_TAP_WINDOW_MS - 40,
    lastOverlayOpenTap: { time: 1000, side: 'right' },
  });
  assert.deepStrictEqual(rapidOverlayTap, { type: 'double_tap_seek', side: 'right' });

  // 4. Sfondo OSD al centro -> chiude sempre l'overlay, MAI skip accidentale anche dentro la finestra
  const centerOverlayTap = resolveOverlayBackgroundTapAction({
    zone: 'center',
    pressTime: 1000 + 80,
    lastOverlayOpenTap: { time: 1000, side: 'right' },
  });
  assert.deepStrictEqual(centerOverlayTap, { type: 'close_overlay' });

  // 5. Secondo tap sul lato opposto -> chiusura overlay anziché seek errato
  const oppositeOverlayTap = resolveOverlayBackgroundTapAction({
    zone: 'left',
    pressTime: 1000 + 120,
    lastOverlayOpenTap: { time: 1000, side: 'right' },
  });
  assert.deepStrictEqual(oppositeOverlayTap, { type: 'close_overlay' });

  // 6. Secondo tap dopo la finestra di grazia -> normale chiusura overlay
  const lateOverlayTap = resolveOverlayBackgroundTapAction({
    zone: 'right',
    pressTime: 1000 + DOUBLE_TAP_WINDOW_MS + 50,
    lastOverlayOpenTap: { time: 1000, side: 'right' },
  });
  assert.deepStrictEqual(lateOverlayTap, { type: 'close_overlay' });

  // 7. Tap singolo laterale durante skip cumulativo attivo -> avanza skip cumulativo
  const cumulativeTap = resolvePlayerTapAction({
    zone: 'right',
    tapDelayMs: 200,
    now: 1500,
    accumulatedSkip: { direction: 'right', seconds: 10 },
    pendingLateralTap: null,
    lastOverlayOpenTap: null,
  });
  assert.deepStrictEqual(cumulativeTap, { type: 'advance_cumulative', side: 'right' });

  // 8. Persistenza MMKV playerTapDelayMs (default 200ms) e sync sharedSettings KuroSync
  assert.strictEqual(DEFAULT_PLAYER_TAP_DELAY_MS, 200);
  assert.deepStrictEqual([...PLAYER_TAP_DELAY_VALUES], [0, 100, 150, 200, 250]);
  assert.strictEqual(normalizePlayerTapDelayMs(150), 150);
  assert.strictEqual(normalizePlayerTapDelayMs(999), 200);
  assert.strictEqual(normalizePlayerTapDelayMs(undefined), 200);

  const prevTapDelay = AppStorage.getPlayerTapDelayMs();
  assert.strictEqual(prevTapDelay, 200, 'playerTapDelayMs predefinito deve essere 200 ms');
  AppStorage.setPlayerTapDelayMs(150);
  assert.strictEqual(AppStorage.getPlayerTapDelayMs(), 150);
  const tapDelayPendingMutations = AppStorage.getPendingSyncMutations();
  assert.strictEqual(
    tapDelayPendingMutations.sharedSettings?.playerTapDelayMs,
    150,
    'setPlayerTapDelayMs deve accodare playerTapDelayMs nelle pending mutations sharedSettings di KuroSync'
  );
  const mergeTapDelayResult = mergeLocalAndRemote(
    {
      favorites: [],
      continueWatching: [],
      watchHistory: [],
      watchProgress: [],
      sharedSettings: { playerTapDelayMs: 150 },
      searchHistory: [],
    },
    {
      serverTime: Date.now(),
      deltas: {
        favorites: [],
        continueWatching: [],
        watchHistory: [],
        watchProgress: [],
        sharedSettings: { playerTapDelayMs: 0 },
        searchHistory: [],
      },
      tombstones: [],
    },
    [],
    { sharedSettings: { playerTapDelayMs: 150 } }
  );
  assert.strictEqual(
    mergeTapDelayResult.state.sharedSettings.playerTapDelayMs,
    150,
    'mergeLocalAndRemote deve preservare playerTapDelayMs pendente in sharedSettings'
  );
  AppStorage.setPlayerTapDelayMs(prevTapDelay);

  // 9. UI Slider PlayerTapDelaySlider & integrazione Settings
  assert(
    typeof PlayerTapDelaySlider === 'function' || typeof PlayerTapDelaySlider === 'object',
    'PlayerTapDelaySlider deve essere esportato'
  );
  assert.deepStrictEqual(
    PLAYER_TAP_DELAY_STEPS.map((s) => s.value),
    [0, 100, 150, 200, 250]
  );
  const playbackSettingsSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'app/settings/playback.tsx'),
    'utf-8'
  );
  assert(
    playbackSettingsSrc.includes('PlayerTapDelaySlider'),
    'app/settings/playback.tsx deve mostrare PlayerTapDelaySlider'
  );
  const settingsTabSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'app/(tabs)/settings.tsx'),
    'utf-8'
  );
  assert(
    settingsTabSrc.includes('getPlayerTapDelayMs'),
    'app/(tabs)/settings.tsx deve esporre il delay tap nel sottotitolo Player'
  );

  // 10. Verifiche statiche player: nessun pointerEvents bloccante sul tasto Play/Pause, 3 fasce & Stack NavigationBar
  const playerUxSrc = fs.readFileSync(path.resolve(process.cwd(), 'app/player/[id].tsx'), 'utf-8');
  assert(
    !playerUxSrc.includes('Gesture.Exclusive(doubleTap, singleTap)'),
    'app/player/[id].tsx non deve bloccare singleTap con Gesture.Exclusive'
  );
  assert(
    !playerUxSrc.includes('isDoubleTapGrace'),
    'app/player/[id].tsx non deve bloccare pointerEvents su osdControlsLayer impedendo il Play/Pause al volo'
  );
  assert(
    playerUxSrc.includes('resolveTapZone') &&
      playerUxSrc.includes('resolvePlayerTapAction') &&
      playerUxSrc.includes('resolveOverlayBackgroundTapAction') &&
      playerUxSrc.includes('clearPendingTapOpen'),
    'app/player/[id].tsx deve usare la state machine a 3 fasce e delay configurabile'
  );
  assert(
    playerUxSrc.includes('<NavigationBar.NavigationBar hidden={true} style="light" />'),
    'app/player/[id].tsx deve montare NavigationBar.NavigationBar hidden={true} nello stack'
  );
  assert(
    playerUxSrc.includes('setImmersiveMode'),
    'app/player/[id].tsx deve invocare KuroDeviceControls.setImmersiveMode'
  );

  const rootNavLayoutSrc = fs.readFileSync(path.resolve(process.cwd(), 'app/_layout.tsx'), 'utf-8');
  assert(
    rootNavLayoutSrc.includes('isPlayerRouteRef.current'),
    'app/_layout.tsx non deve ripristinare la navbar visibile quando il player è attivo'
  );

  const immersiveKtSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'modules/kuro-device-controls/android/src/main/java/expo/modules/kurodevicecontrols/KuroDeviceControlsModule.kt'),
    'utf-8'
  );
  for (const token of [
    'setImmersiveMode',
    'BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE',
    'WindowInsetsCompat.Type.systemBars()',
    'OnWindowFocusChangeListener',
    'DisplayManager.DisplayListener',
    'refreshImmersiveSystemBarsForRotation',
    'syncImmersiveBarsOrRefreshRotation',
    'clearPendingRotationRefreshes',
    'decorView.requestLayout()',
    'ViewCompat.requestApplyInsets',
  ]) {
    assert(
      immersiveKtSrc.includes(token),
      `KuroDeviceControlsModule.kt deve includere ${token} per la navbar a comparsa nel player`
    );
  }

  console.log('✓ Player Instant Tap Overlay & Navbar Immersiva a Comparsa verificati con successo.');

}
