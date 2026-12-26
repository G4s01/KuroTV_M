import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  AnimeWorldScraperService,
  CommentAuthError,
  HttpClient,
  isCommentAuthError,
  parseCommentsHtml,
  parseItalianDateTime,
  extractProfileId,
  sanitizeHttpUrl,
} from '../src/services/scraper';
import { resolveEpisodeCommentId } from '../src/services/queries/anime-queries';
import {
  extractCommentAuthors,
  filterAndSortComments,
  matchesAuthorFilter,
  normalizeAuthorName,
  splitHighlightMatches,
} from '../src/components/comments/comment-filters';
import {
  clampPipPosition,
  computeCommentsPipBounds,
  computeCommentsPipSize,
  computeCommentsPipWidthLimits,
  computeNearestPipCorner,
  computePinchPipScale,
  computeScaledPipTranslate,
  getPipCornerPosition,
  isTabletViewport,
  resolvePipCornerForKeyboard,
} from '../src/components/player/comments-pip';
import type { AnimeComment, AnimeDetail } from '../src/types';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

let passed = 0;

async function test(name: string, fn: () => void | Promise<void>) {
  await fn();
  passed++;
  console.log(`  PASS ${name}`);
}

const SAMPLE_COMMENTS_HTML = `
<div id="scrollover" class="comments-scroll-over comment-list">
  <div class="widget comment-wrapper comment-card comment-style" data-id="102">
    <div class="comment-card-body">
      <div class="comment-head">
        <a class="comment-avatar" href="/profile/200">
          <img class="comment-author-image" src="https://img.animeworld.ac/avatars/200.jpg" />
        </a>
        <div class="comment-meta">
          <div class="comment-author-name">
            <a href="/profile/200">Kiiro</a>
            <i class="fas fa-crown comment-premium" aria-label="Gumroad Supporter"></i>
          </div>
          <div class="comment-date">20/10/2026 20:48:28</div>
        </div>
      </div>
      <div class="comment-content">Capolavoro assoluto! <img class="emojione" alt="😭" title=":sob:" src="https://cdn.jsdelivr.net/emojione/assets/4.5/png/32/1f62d.png"/><script>alert("xss")</script><iframe src="https://evil.test"></iframe></div>
      <div class="comment-content-edit" style="display:none;"><textarea>HIDDEN EDIT</textarea></div>
    </div>
  </div>
  <div class="widget comment-wrapper comment-card comment-style" data-id="102">
    <div class="comment-content">Duplicato da scartare</div>
  </div>
  <div class="widget comment-wrapper comment-card comment-style" data-id="101">
    <div class="comment-card-body">
      <div class="comment-head">
        <div class="comment-author-name"><a href="/profile/100">Davion</a></div>
        <div class="comment-date">10/10/2026 14:15:00</div>
      </div>
      <div class="comment-content"><a class="user-tag" href="https://www.animeworld.ac/profile/200">@Kiiro</a> concordo (al 100%)!<img src="javascript:alert(1)" onerror="alert(2)"/></div>
    </div>
  </div>
</div>
`;

function makeMockComments(): AnimeComment[] {
  return [
    {
      id: '3',
      authorId: '10',
      authorName: 'Kiiro',
      isSupporter: true,
      supporterLabel: 'Gumroad Supporter',
      dateText: '20/10/2026 20:48:28',
      timestampMs: parseItalianDateTime('20/10/2026 20:48:28'),
      contentText: 'Episodio fantastico!',
      segments: [{ type: 'text', text: 'Episodio fantastico!' }],
    },
    {
      id: '2',
      authorId: '20',
      authorName: 'Davion',
      dateText: '15/10/2026 11:00:00',
      timestampMs: parseItalianDateTime('15/10/2026 11:00:00'),
      contentText: '@Kiiro animazione pazzesca (10/10)!',
      segments: [
        { type: 'mention', username: '@Kiiro', userId: '10' },
        { type: 'text', text: ' animazione pazzesca (10/10)!' },
      ],
    },
    {
      id: '1',
      authorId: '10',
      authorName: 'Kiiro',
      isSupporter: true,
      supporterLabel: 'Gumroad Supporter',
      dateText: '01/10/2026 09:30:00',
      timestampMs: parseItalianDateTime('01/10/2026 09:30:00'),
      contentText: 'Hype totale per il prossimo.',
      segments: [{ type: 'text', text: 'Hype totale per il prossimo.' }],
    },
  ];
}

async function run() {
  console.log('\n=== Comments & In-App Floating PiP Verification ===\n');

  await test('parseCommentsHtml strips XSS, converts emojione to unicode, extracts mentions and deduplicates IDs', () => {
    const parsed = parseCommentsHtml(SAMPLE_COMMENTS_HTML, 'https://www.animeworld.ac');
    assert.equal(parsed.length, 2);

    assert.equal(parsed[0].id, '102');
    assert.equal(parsed[0].authorId, '200');
    assert.equal(parsed[0].authorName, 'Kiiro');
    assert.equal(parsed[0].isSupporter, true);
    assert.equal(parsed[0].supporterLabel, 'Gumroad Supporter');
    assert.equal(parsed[0].avatarUrl, 'https://img.animeworld.ac/avatars/200.jpg');
    assert.equal(parsed[0].contentText, 'Capolavoro assoluto! 😭');
    assert.equal(parsed[0].contentText.includes('alert'), false);
    assert.equal(parsed[0].contentText.includes('HIDDEN EDIT'), false);
    assert.equal(parsed[0].timestampMs, parseItalianDateTime('20/10/2026 20:48:28'));

    assert.equal(parsed[1].id, '101');
    assert.equal(parsed[1].authorId, '100');
    assert.equal(parsed[1].contentText, '@Kiiro concordo (al 100%)!');
    assert.deepEqual(parsed[1].segments[0], {
      type: 'mention',
      username: '@Kiiro',
      userId: '200',
      profileUrl: 'https://www.animeworld.ac/profile/200',
    });
  });

  await test('parseCommentsHtml handles empty state and raises CommentAuthError on CSRF/HTML failure', () => {
    assert.deepEqual(
      parseCommentsHtml(
        '<div id="scrollover"><div class="no-comments comment-empty">Non ci sono ancora commenti</div></div>',
        'https://www.animeworld.ac'
      ),
      []
    );
    assert.deepEqual(parseCommentsHtml('   ', 'https://www.animeworld.ac'), []);

    assert.throws(
      () => parseCommentsHtml('<html><body>Invalid CSRF token</body></html>', 'https://www.animeworld.ac'),
      (err: unknown) => isCommentAuthError(err) && err instanceof CommentAuthError
    );
  });

  await test('date, profileId and URL sanitization helpers handle edge cases safely', () => {
    assert.equal(typeof parseItalianDateTime('05/03/2026 09:07:12'), 'number');
    assert.equal(parseItalianDateTime('31/13/2026 10:00:00'), undefined);
    assert.equal(parseItalianDateTime('ieri'), undefined);
    assert.equal(extractProfileId('/profile/4567?tab=comments'), '4567');
    assert.equal(extractProfileId('/about'), undefined);
    assert.equal(sanitizeHttpUrl('javascript:alert(1)', 'https://www.animeworld.ac'), undefined);
    assert.equal(sanitizeHttpUrl('data:text/html,<script>', 'https://www.animeworld.ac'), undefined);
    assert.equal(
      sanitizeHttpUrl('/avatars/1.png', 'https://www.animeworld.ac'),
      'https://www.animeworld.ac/avatars/1.png'
    );
  });

  await test('AnimeWorldScraperService captures redirected finalUrl and maps Axios 403/419 to CommentAuthError', async () => {
    const calls: Array<{ url: string; method: string; headers: Record<string, string> }> = [];

    const mockHttp = {
      get: async (url: string) => {
        calls.push({ url, method: 'GET', headers: {} });
        return {
          status: 200,
          headers: { 'content-type': 'text/html' },
          finalUrl: 'https://www.animeworld.ac/play/frieren.kbcPv/ep1tok',
          data: `
            <html>
              <head><meta id="csrf-token" content="live-csrf-tok" /></head>
              <body>
                <div id="animeId" data-id="kbcPv"></div>
                <div id="player" data-anime-id="4594"></div>
                <h2 class="title">Frieren</h2>
                <div class="server" data-name="9">
                  <a data-id="d-1" data-episode-id="76205" data-episode-num="1" href="/play/frieren.kbcPv/ep1tok">1</a>
                </div>
              </body>
            </html>
          `,
        };
      },
      post: async (url: string, _data: unknown, config: { headers: Record<string, string> }) => {
        calls.push({ url, method: 'POST', headers: config.headers });
        if (url.endsWith('/4594/76205')) {
          return {
            status: 200,
            headers: { 'content-type': 'text/html' },
            finalUrl: url,
            data: SAMPLE_COMMENTS_HTML,
          };
        }
        const axiosErr = new Error('Request failed with status code 403') as Error & {
          response: { status: number };
        };
        axiosErr.response = { status: 403 };
        throw axiosErr;
      },
    } as unknown as HttpClient;

    const scraper = new AnimeWorldScraperService(mockHttp);
    const detail = await scraper.getAnimeDetail('frieren.kbcPv');
    assert.deepEqual(detail.commentInfo, {
      token: 'live-csrf-tok',
      commentId: '4594',
      referer: 'https://www.animeworld.ac/play/frieren.kbcPv/ep1tok',
    });

    const epComments = await scraper.getComments({
      commentInfo: detail.commentInfo!,
      scope: 'episode',
      episodeCommentId: detail.episodes[0].commentId,
    });
    assert.equal(epComments.length, 2);

    const postReq = calls[1];
    assert.equal(postReq.method, 'POST');
    assert.equal(postReq.url, 'https://www.animeworld.ac/api/comments/anime/get/4594/76205');
    assert.equal(postReq.headers['CSRF-Token'], 'live-csrf-tok');
    assert.equal(postReq.headers['X-Requested-With'], 'XMLHttpRequest');
    assert.equal(postReq.headers.Origin, 'https://www.animeworld.ac');
    assert.equal(postReq.headers.Referer, 'https://www.animeworld.ac/play/frieren.kbcPv/ep1tok');

    await assert.rejects(
      () =>
        scraper.getComments({
          commentInfo: detail.commentInfo!,
          scope: 'anime',
        }),
      (err: unknown) => isCommentAuthError(err)
    );

    await assert.rejects(
      () =>
        scraper.getComments({
          commentInfo: detail.commentInfo!,
          scope: 'episode',
        }),
      /episodeCommentId is required/
    );
  });

  await test('resolveEpisodeCommentId falls back across secondary servers', () => {
    const detail = {
      id: 'x',
      title: 'X',
      thumbnail: '',
      link: '/play/x',
      genres: [],
      episodes: [{ id: 'ep1', number: 1 }],
      servers: [
        {
          id: '6',
          name: 'Server 2',
          episodes: [{ id: 'ep1-s2', number: 1, commentId: '99887' }],
        },
      ],
    } as AnimeDetail;
    assert.equal(resolveEpisodeCommentId(detail, 1), '99887');
    assert.equal(resolveEpisodeCommentId(detail, 1, '12345'), '12345');
    assert.equal(resolveEpisodeCommentId(detail, 99), undefined);
  });

  await test('comment-filters extracts sorted authors, filters, sorts and highlights safely', () => {
    const comments = makeMockComments();
    assert.equal(normalizeAuthorName('  @@Kiiro '), 'kiiro');
    assert.deepEqual(extractCommentAuthors(comments), [
      { key: 'id:10', name: 'Kiiro', id: '10', count: 2 },
      { key: 'id:20', name: 'Davion', id: '20', count: 1 },
    ]);
    assert.equal(matchesAuthorFilter(comments[0], { name: '@kiiro' }), true);
    assert.deepEqual(
      filterAndSortComments(comments, {
        authorFilter: { name: '@Kiiro' },
        searchQuery: 'hype',
      }).map((c) => c.id),
      ['1']
    );
    assert.deepEqual(
      filterAndSortComments(comments, { sortOrder: 'oldest' }).map((c) => c.id),
      ['1', '2', '3']
    );
    assert.deepEqual(splitHighlightMatches('Voto (10/10) ottimo', '(10/10)'), [
      { text: 'Voto ', isMatch: false },
      { text: '(10/10)', isMatch: true },
      { text: ' ottimo', isMatch: false },
    ]);
  });

  await test('comments-pip calculates 16:9 sizes, safe bounds, keyboard relocation and velocity-aware corner snap', () => {
    assert.equal(isTabletViewport(390, 844), false);
    assert.equal(isTabletViewport(844, 390), false);
    assert.equal(isTabletViewport(768, 1024), true);

    const phonePortraitSize = computeCommentsPipSize({ width: 390, height: 844, isTablet: false });
    assert.equal(phonePortraitSize.width, 172);
    assert.equal(phonePortraitSize.height, 97);

    const tabletSize = computeCommentsPipSize({ width: 1024, height: 768, isTablet: true });
    assert.equal(tabletSize.width, 307);
    assert.equal(tabletSize.height, 173);

    const bounds = computeCommentsPipBounds({
      width: 390,
      height: 844,
      pipWidth: 172,
      pipHeight: 97,
      insets: { top: 44, bottom: 24, left: 0, right: 0 },
      keyboardHeight: 0,
      margin: 12,
      topSafeOffset: 58,
    });
    assert.equal(bounds.minX, 12);
    assert.equal(bounds.maxX, 206);
    assert.equal(bounds.minY, 114);
    assert.equal(bounds.maxY, 711);

    const kbBounds = computeCommentsPipBounds({
      width: 390,
      height: 844,
      pipWidth: 172,
      pipHeight: 97,
      insets: { top: 44, bottom: 24, left: 0, right: 0 },
      keyboardHeight: 320,
      margin: 12,
      topSafeOffset: 58,
    });
    assert.equal(kbBounds.maxY, 844 - 97 - 332);

    assert.deepEqual(clampPipPosition(-50, 9999, bounds), { x: 12, y: 711 });
    assert.deepEqual(getPipCornerPosition('bottom-right', bounds), { x: 206, y: 711 });
    assert.equal(
      computeNearestPipCorner({ x: 80, y: 200, vx: 2.0, vy: 0, bounds }),
      'top-right'
    );
    assert.equal(resolvePipCornerForKeyboard('bottom-right', 300), 'top-right');
    assert.equal(resolvePipCornerForKeyboard('bottom-left', 300), 'top-left');
    assert.equal(resolvePipCornerForKeyboard('bottom-right', 0), 'bottom-right');
  });

  await test('comments-pip pinch-to-resize clamps limits cleanly and keeps visual box inside bounds', () => {
    const limits = computeCommentsPipWidthLimits({ width: 390, height: 844, isTablet: false });
    assert.equal(limits.defaultWidth, 172);
    assert.equal(limits.minWidth, 132);
    assert.equal(limits.maxWidth, 366);

    const grown = computeCommentsPipSize({ width: 390, height: 844, isTablet: false, scale: 1.5 });
    assert.equal(grown.width, 258);
    assert.equal(grown.height, 145);

    const tooBig = computePinchPipScale({ startWidth: 172, pinchRatio: 5, limits });
    assert.equal(tooBig.hitLimit, true);
    assert.equal(tooBig.committedScaleFactor, limits.maxWidth / limits.defaultWidth);

    const tooSmall = computePinchPipScale({ startWidth: 172, pinchRatio: 0.2, limits });
    assert.equal(tooSmall.hitLimit, true);
    assert.equal(tooSmall.committedScaleFactor, limits.minWidth / limits.defaultWidth);

    const translate = computeScaledPipTranslate({
      startCenterX: 390 - 12 - 86,
      startCenterY: 844 - 36 - 48.5,
      baseWidth: 172,
      baseHeight: 97,
      visualScale: 2,
      containerWidth: 390,
      containerHeight: 844,
      insets: { top: 44, bottom: 24, left: 0, right: 0 },
      margin: 12,
      topSafeOffset: 58,
    });
    const visualRight = translate.x - (172 * 2 - 172) / 2 + 172 * 2;
    assert.equal(visualRight <= 390 - 12 + 0.01, true);
    const visualBottom = translate.y - (97 * 2 - 97) / 2 + 97 * 2;
    assert.equal(visualBottom <= 844 - 36 + 0.01, true);
  });

  await test('AGENTS.md guardrails: FlashList v2, uncontrolled search input, stable VideoView key & textureView, orientation policy', () => {
    const toolbarSrc = fs.readFileSync(
      path.join(rootDir, 'src/components/comments/CommentsToolbar.tsx'),
      'utf-8'
    );
    assert.equal(toolbarSrc.includes('defaultValue='), true);
    assert.equal(/\bvalue=\{/.test(toolbarSrc), false);
    assert.equal(toolbarSrc.includes('disableFullscreenUI={true}'), true);
    assert.equal(toolbarSrc.includes('Alert.'), false);

    const panelSrc = fs.readFileSync(
      path.join(rootDir, 'src/components/comments/CommentsPanel.tsx'),
      'utf-8'
    );
    assert.equal(panelSrc.includes('FlashList'), true);
    assert.equal(panelSrc.includes('<Modal'), false);
    assert.equal(panelSrc.includes('Alert.'), false);

    const playerSrc = fs.readFileSync(path.join(rootDir, 'app/player/[id].tsx'), 'utf-8');
    assert.equal(playerSrc.includes('surfaceType="textureView"'), true);
    assert.equal(playerSrc.includes('<Animated.View\n        key="kuro-video-container"'), true);
    assert.equal(playerSrc.includes('if (!tablet && prevOrient === \'landscape\')'), true);
    assert.equal(playerSrc.includes('BackHandler.addEventListener'), true);

    const pipOverlaySrc = fs.readFileSync(
      path.join(rootDir, 'src/components/player/PlayerMiniPipOverlay.tsx'),
      'utf-8'
    );
    assert.equal(pipOverlaySrc.includes('onMoveShouldSetPanResponderCapture'), true);
    assert.equal(pipOverlaySrc.includes('onStartShouldSetPanResponderCapture'), true);
    assert.equal(pipOverlaySrc.includes('computePinchPipScale'), true);
  });

  console.log(`\nPassed ${passed} comment & PiP checks.\n`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
