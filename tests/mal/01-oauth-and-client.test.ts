import assert from 'node:assert';
import path from 'node:path';
import * as WebBrowser from 'expo-web-browser';
import { AppStorage, StorageKeys } from '../../src/services/storage/app-storage';
import {
  MalAuthError,
  MalAuthService,
  MalClient,
  buildMalAuthorizeUrl,
  generateOAuthState,
  generatePkceCodeVerifier,
  getEffectiveMalClientId,
  getMalListCache,
  isValidMalClientId,
  parseMalCallbackUrl,
  saveMalListCache,
  setStoredMalClientId,
  shouldRevokeMalSessionOnRefreshError,
} from '../../src/services/mal';
import { isMalAuthCallbackDeepLink, resolveSystemDeepLinkPath } from '../../src/services/sync/deep-link';
import { redirectSystemPath } from '../../app/+native-intent';
import { TEST_CLIENT_ID, resetMalTestEnvironment, makeFakeMalEntry } from './helpers';

export async function runMalOauthAndClientTests(): Promise<void> {
  try {
    // -------------------------------------------------------------------------
    // 1. Client ID config & zero hardcoding
    // -------------------------------------------------------------------------
    resetMalTestEnvironment();
    assert.strictEqual(
      getEffectiveMalClientId(),
      process.env.EXPO_PUBLIC_MAL_CLIENT_ID ? process.env.EXPO_PUBLIC_MAL_CLIENT_ID.trim() : '',
      'Nessun Client ID hardcoded di default quando MMKV è vuoto'
    );
    assert.strictEqual(isValidMalClientId('short123'), false);
    assert.strictEqual(isValidMalClientId('invalid space client id 12345'), false);
    assert.strictEqual(isValidMalClientId(TEST_CLIENT_ID), true);

    setStoredMalClientId(`  ${TEST_CLIENT_ID}  `);
    assert.strictEqual(getEffectiveMalClientId(), TEST_CLIENT_ID, 'Client ID salvato deve essere trimmato');

    // -------------------------------------------------------------------------
    // 2. PKCE 'plain', CSRF state, happy-path OAuth, idempotenza & race Linking
    // -------------------------------------------------------------------------
    const verifier = generatePkceCodeVerifier(64);
    assert.strictEqual(verifier.length, 64);
    assert.match(verifier, /^[A-Za-z0-9\-._~]+$/);

    const state = generateOAuthState(32);
    assert.strictEqual(state.length, 32);
    assert.match(state, /^[A-Za-z0-9]+$/);

    const authUrlStr = buildMalAuthorizeUrl({
      clientId: TEST_CLIENT_ID,
      codeVerifier: verifier,
      state,
    });
    const parsedAuthUrl = new URL(authUrlStr);
    assert.strictEqual(parsedAuthUrl.searchParams.get('response_type'), 'code');
    assert.strictEqual(parsedAuthUrl.searchParams.get('client_id'), TEST_CLIENT_ID);
    assert.strictEqual(parsedAuthUrl.searchParams.get('code_challenge'), verifier, 'MAL richiede PKCE plain');
    assert.strictEqual(parsedAuthUrl.searchParams.get('code_challenge_method'), 'plain');
    assert.strictEqual(parsedAuthUrl.searchParams.get('state'), state);
    assert.strictEqual(parsedAuthUrl.searchParams.get('redirect_uri'), 'kurotv://mal-callback');

    assert.strictEqual(parseMalCallbackUrl('not-a-valid-url://??'), null);
    const parsedCb = parseMalCallbackUrl('kurotv://mal-callback?code=abc123&state=xyz789');
    assert.deepStrictEqual(parsedCb, {
      code: 'abc123',
      state: 'xyz789',
      error: undefined,
      errorDescription: undefined,
    });

    AppStorage.remove(StorageKeys.MAL_CLIENT_ID);
    const noIdRes = await MalAuthService.startLogin('bad');
    assert.strictEqual(noIdRes.ok, false);

    let tokenExchangeCalls = 0;
    let lastTokenPostBody = '';
    MalAuthService.setHttpClientForTest({
      post: async (_url: string, body: string) => {
        tokenExchangeCalls++;
        lastTokenPostBody = body;
        return {
          data: {
            access_token: 'mal_access_token_1',
            refresh_token: 'mal_refresh_token_1',
            expires_in: 3600,
            token_type: 'Bearer',
          },
        };
      },
      get: async () => ({
        data: { id: 777, name: 'KuroReviewer', picture: 'https://cdn.myanimelist.net/u/777.jpg' },
      }),
    } as any);

    let capturedCallbackUrl = '';
    (WebBrowser as any).setMockOpenAuthSessionHandler(async (openUrl: string) => {
      const u = new URL(openUrl);
      assert.strictEqual(u.searchParams.get('code_challenge_method'), 'plain');
      const sentState = u.searchParams.get('state');
      const sentVerifier = u.searchParams.get('code_challenge');
      assert(sentState && sentState.length >= 16);
      assert(sentVerifier && sentVerifier.length >= 43);
      capturedCallbackUrl = `kurotv://mal-callback?code=auth_code_999&state=${sentState}`;
      return { type: 'success', url: capturedCallbackUrl };
    });

    const loginRes = await MalAuthService.startLogin(TEST_CLIENT_ID);
    assert.strictEqual(loginRes.ok, true, 'OAuth PKCE happy path deve riuscire');
    assert.strictEqual(tokenExchangeCalls, 1);
    const tokenParams = new URLSearchParams(lastTokenPostBody);
    assert.strictEqual(tokenParams.get('grant_type'), 'authorization_code');
    assert.strictEqual(tokenParams.get('client_id'), TEST_CLIENT_ID);
    assert.strictEqual(tokenParams.get('code'), 'auth_code_999');
    assert.strictEqual(tokenParams.get('redirect_uri'), 'kurotv://mal-callback');
    assert.strictEqual(MalAuthService.isConnected(), true);
    assert.strictEqual(MalAuthService.getStatus().username, 'KuroReviewer');
    assert.strictEqual(AppStorage.getObject(StorageKeys.MAL_OAUTH_PENDING), null, 'Pending OAuth pulito post-login');

    const dupRes = await MalAuthService.handleCallbackUrl(capturedCallbackUrl);
    assert.strictEqual(dupRes.ok, true);
    assert.strictEqual(dupRes.alreadyHandled, true);
    assert.strictEqual(tokenExchangeCalls, 1, 'Callback duplicato non deve ripetere POST /token');

    MalAuthService.logout();
    (WebBrowser as any).setMockOpenAuthSessionHandler(async () => {
      return { type: 'success', url: 'kurotv://mal-callback?code=evil_code&state=WRONG_STATE' };
    });
    const csrfRes = await MalAuthService.startLogin(TEST_CLIENT_ID);
    assert.strictEqual(csrfRes.ok, false);
    assert.match(csrfRes.error || '', /CSRF/i);
    assert.strictEqual(MalAuthService.isConnected(), false);

    (WebBrowser as any).setMockOpenAuthSessionHandler(async (openUrl: string) => {
      const s = new URL(openUrl).searchParams.get('state');
      return { type: 'success', url: `kurotv://mal-callback?error=access_denied&state=${s}` };
    });
    const deniedRes = await MalAuthService.startLogin(TEST_CLIENT_ID);
    assert.strictEqual(deniedRes.ok, false);
    assert.strictEqual(deniedRes.cancelled, true);

    tokenExchangeCalls = 0;
    (WebBrowser as any).setMockOpenAuthSessionHandler(async (openUrl: string) => {
      const s = new URL(openUrl).searchParams.get('state');
      await MalAuthService.handleCallbackUrl(
        `kurotv://mal-callback?code=race_code&state=${s}`
      );
      return { type: 'dismiss' };
    });
    const raceLoginRes = await MalAuthService.startLogin(TEST_CLIENT_ID);
    assert.strictEqual(raceLoginRes.ok, true, 'Se Linking ha completato il login, dismiss del browser non deve segnalare cancellazione');
    assert.strictEqual(tokenExchangeCalls, 1);

    // Failed concurrent Linking + openAuthSessionAsync race MUST return real error (not false expiry/cancel)
    MalAuthService.logout();
    MalAuthService.setHttpClientForTest({
      post: async () => {
        const err: any = new Error('Invalid Client');
        err.response = { status: 401, data: { error: 'invalid_client', message: 'Invalid client ID' } };
        throw err;
      },
    } as any);
    (WebBrowser as any).setMockOpenAuthSessionHandler(async (openUrl: string) => {
      const s = new URL(openUrl).searchParams.get('state');
      await MalAuthService.handleCallbackUrl(
        `kurotv://mal-callback?code=fail_code&state=${s}`
      );
      return { type: 'success', url: `kurotv://mal-callback?code=fail_code&state=${s}` };
    });
    const failedRaceRes = await MalAuthService.startLogin(TEST_CLIENT_ID);
    assert.strictEqual(failedRaceRes.ok, false);
    assert(!/SCADUTA/i.test(failedRaceRes.error || ''), 'Errore reale dello scambio token non deve essere mascherato da SESSIONE SCADUTA');
    assert.match(failedRaceRes.error || '', /INVALID CLIENT/i);

    // -------------------------------------------------------------------------
    // 3. Single-flight Refresh & Offline Resilience vs Auth Revocation
    // -------------------------------------------------------------------------
    AppStorage.setObject(StorageKeys.MAL_AUTH_SESSION, {
      accessToken: 'expired_access_token',
      refreshToken: 'mal_refresh_token_1',
      expiresAt: Date.now() - 5000,
      tokenType: 'Bearer',
      username: 'KuroReviewer',
    });

    let refreshPostCount = 0;
    MalAuthService.setHttpClientForTest({
      post: async (_url: string, body: string) => {
        const p = new URLSearchParams(body);
        assert.strictEqual(p.get('grant_type'), 'refresh_token');
        refreshPostCount++;
        await new Promise((r) => setTimeout(r, 15));
        return {
          data: {
            access_token: 'mal_access_token_refreshed',
            refresh_token: 'mal_refresh_token_2',
            expires_in: 3600,
          },
        };
      },
      get: async () => ({ data: { id: 777, name: 'KuroReviewer' } }),
    } as any);

    const currentSess = MalAuthService.getSession()!;
    assert.strictEqual(currentSess.username, 'KuroReviewer');

    const [t1, t2, t3] = await Promise.all([
      MalAuthService.getValidAccessToken(),
      MalAuthService.getValidAccessToken(),
      MalAuthService.getValidAccessToken(),
    ]);
    assert.strictEqual(t1, 'mal_access_token_refreshed');
    assert.strictEqual(t2, 'mal_access_token_refreshed');
    assert.strictEqual(t3, 'mal_access_token_refreshed');
    assert.strictEqual(refreshPostCount, 1, 'Refresh concorrenti devono condividere un solo single-flight POST');

    assert.strictEqual(shouldRevokeMalSessionOnRefreshError(undefined, 'ECONNRESET'), false);
    assert.strictEqual(shouldRevokeMalSessionOnRefreshError(500, undefined), false);
    assert.strictEqual(shouldRevokeMalSessionOnRefreshError(503, undefined), false);
    assert.strictEqual(shouldRevokeMalSessionOnRefreshError(429, undefined), false);
    assert.strictEqual(shouldRevokeMalSessionOnRefreshError(400, 'invalid_request'), false);
    assert.strictEqual(shouldRevokeMalSessionOnRefreshError(401, undefined), true);
    assert.strictEqual(shouldRevokeMalSessionOnRefreshError(403, undefined), false);
    assert.strictEqual(shouldRevokeMalSessionOnRefreshError(403, 'access_denied'), false);
    assert.strictEqual(shouldRevokeMalSessionOnRefreshError(403, 'invalid_grant'), true);
    assert.strictEqual(shouldRevokeMalSessionOnRefreshError(403, 'invalid_client'), true);
    assert.strictEqual(shouldRevokeMalSessionOnRefreshError(400, 'invalid_grant'), true);
    assert.strictEqual(shouldRevokeMalSessionOnRefreshError(400, 'invalid_client'), true);

    MalAuthService.setHttpClientForTest({
      post: async () => {
        const err: any = new Error('Network Error');
        err.code = 'ECONNRESET';
        throw err;
      },
    } as any);
    await assert.rejects(
      () => MalAuthService.getValidAccessToken(true),
      (err: any) => err instanceof MalAuthError && err.isRevoked === false
    );
    assert.strictEqual(MalAuthService.isConnected(), true, 'Errore di rete offline non deve disconnettere sessione MAL');

    MalAuthService.setHttpClientForTest({
      post: async () => {
        const err: any = new Error('Service Unavailable');
        err.response = { status: 503, data: {} };
        throw err;
      },
    } as any);
    await assert.rejects(
      () => MalAuthService.getValidAccessToken(true),
      (err: any) => err instanceof MalAuthError && err.isRevoked === false
    );
    assert.strictEqual(MalAuthService.isConnected(), true, 'HTTP 503 non deve disconnettere sessione MAL');

    MalAuthService.setHttpClientForTest({
      post: async () => {
        const err: any = new Error('Bad Request');
        err.response = { status: 400, data: { error: 'invalid_grant' } };
        throw err;
      },
    } as any);
    await assert.rejects(
      () => MalAuthService.getValidAccessToken(true),
      (err: any) => err instanceof MalAuthError && err.isRevoked === true
    );
    assert.strictEqual(MalAuthService.isConnected(), false, 'invalid_grant deve revocare sessione MAL');

    // -------------------------------------------------------------------------
    // 4. Deep-Link Routing (+native-intent & deep-link.ts)
    // -------------------------------------------------------------------------
    assert.strictEqual(isMalAuthCallbackDeepLink('kurotv://mal-callback?code=abc&state=123'), true);
    assert.strictEqual(isMalAuthCallbackDeepLink('kurotv://mal'), false);
    assert.strictEqual(
      resolveSystemDeepLinkPath({ path: 'kurotv://mal-callback?code=abc&state=123', initial: true }),
      '/'
    );
    assert.strictEqual(
      resolveSystemDeepLinkPath({ path: 'kurotv://mal-callback?code=abc&state=123', initial: false }),
      null
    );
    assert.strictEqual(resolveSystemDeepLinkPath({ path: 'kurotv://mal', initial: false }), '/mal');
    assert.strictEqual(
      redirectSystemPath({ path: 'kurotv://mal-callback?code=abc&state=123', initial: true }),
      '/'
    );
    assert.strictEqual(
      redirectSystemPath({ path: 'kurotv://mal-callback?code=abc&state=123', initial: false }),
      null
    );
    assert.strictEqual(redirectSystemPath({ path: 'kurotv://mal', initial: false }), '/mal');

    // -------------------------------------------------------------------------
    // 5. MalClient: GET list pagination, GET status, PATCH form-urlencoded, DELETE, 401 retry
    // -------------------------------------------------------------------------
    resetMalTestEnvironment();
    setStoredMalClientId(TEST_CLIENT_ID);
    AppStorage.setObject(StorageKeys.MAL_AUTH_SESSION, {
      accessToken: 'initial_token',
      refreshToken: 'valid_refresh',
      expiresAt: Date.now() + 3600_000,
      tokenType: 'Bearer',
      username: 'TestUser',
    });

    let authRefreshHitInClientTest = 0;
    MalAuthService.setHttpClientForTest({
      post: async () => {
        authRefreshHitInClientTest++;
        return {
          data: {
            access_token: 'fresh_token_after_401',
            refresh_token: 'valid_refresh_2',
            expires_in: 3600,
          },
        };
      },
    } as any);

    const requestLog: Array<{ method: string; url: string; data?: any; authHeader?: string; contentType?: string }> = [];
    let forceSingle401OnMe = true;
    MalClient.setAxiosInstanceForTest({
      request: async (cfg: any) => {
        const method = String(cfg.method || 'GET').toUpperCase();
        const url = String(cfg.url || '');
        const authHeader = cfg.headers?.Authorization;
        const contentType = cfg.headers?.['Content-Type'];
        requestLog.push({ method, url, data: cfg.data, authHeader, contentType });

        if (url.includes('/users/@me') && !url.includes('/animelist')) {
          if (forceSingle401OnMe) {
            forceSingle401OnMe = false;
            const e: any = new Error('Unauthorized');
            e.response = { status: 401, data: { error: 'invalid_token' } };
            throw e;
          }
          return { data: { id: 101, name: 'RefreshedUser' } };
        }

        if (url.includes('/users/@me/animelist') && url.includes('status=watching')) {
          if (!url.includes('offset=2')) {
            return {
              data: {
                data: [
                  {
                    node: {
                      id: 52991,
                      title: 'Sousou no Frieren',
                      num_episodes: 28,
                      status: 'finished_airing',
                    },
                    list_status: {
                      status: 'watching',
                      score: 9,
                      num_episodes_watched: 10,
                    },
                  },
                ],
                paging: {
                  next: 'https://api.myanimelist.net/v2/users/@me/animelist?status=watching&offset=2',
                },
              },
            };
          }
          return {
            data: {
              data: [
                {
                  node: { id: 52991, title: 'Sousou no Frieren Duplicate', num_episodes: 28 },
                  list_status: { status: 'watching', num_episodes_watched: 10 },
                },
                {
                  node: { id: 21, title: 'One Piece', num_episodes: 0, status: 'currently_airing' },
                  list_status: { status: 'watching', num_episodes_watched: 1120 },
                },
              ],
              paging: {
                next: 'https://evil.example.com/steal-token',
              },
            },
          };
        }

        if (url.includes('/users/@me/animelist')) {
          return { data: { data: [], paging: {} } };
        }

        if (url.endsWith('/my_list_status') && method === 'PATCH') {
          return {
            data: {
              status: 'watching',
              num_episodes_watched: 14,
              score: 9,
              updated_at: '2026-11-25T18:00:00Z',
            },
          };
        }

        if (url.endsWith('/my_list_status') && method === 'DELETE') {
          return { data: {} };
        }

        if (url.includes('/anime/52991')) {
          return {
            data: {
              id: 52991,
              title: 'Sousou no Frieren',
              num_episodes: 28,
              status: 'finished_airing',
              my_list_status: { status: 'watching', num_episodes_watched: 14, score: 9 },
            },
          };
        }

        return { data: {} };
      },
    } as any);

    const me = await MalClient.getCurrentUser();
    assert.strictEqual(me.name, 'RefreshedUser');
    assert.strictEqual(authRefreshHitInClientTest, 1, '401 singolo deve eseguire refresh automatico e retry');

    const lists = await MalClient.fetchAllTrackedLists();
    assert.strictEqual(lists.watching.length, 2, 'Paginazione & dedup devono produrre 2 entry');
    assert.strictEqual(lists.watching[0].watchedEpisodes, 10, 'Deve leggere num_episodes_watched dalle GET MAL');
    assert(
      !requestLog.some((r) => r.url.includes('evil.example.com')),
      'URL paging.next esterni non MAL devono essere ignorati'
    );

    const patchResult = await MalClient.updateAnimeListStatus(52991, {
      status: 'watching',
      numWatchedEpisodes: 14,
      score: 9,
      animeSnapshot: { malId: 52991, title: 'Sousou no Frieren', numEpisodes: 28 },
    });
    assert.strictEqual(patchResult.watchedEpisodes, 14);
    const patchReq = requestLog.find((r) => r.method === 'PATCH');
    assert(patchReq, 'Deve inviare richiesta PATCH');
    assert.strictEqual(patchReq!.contentType, 'application/x-www-form-urlencoded');
    const patchBody = new URLSearchParams(patchReq!.data);
    assert.strictEqual(patchBody.get('num_watched_episodes'), '14', 'PATCH MAL deve usare num_watched_episodes');
    assert.strictEqual(patchBody.get('num_episodes_watched'), null);

    const cachedWatching = getMalListCache()?.watching || [];
    assert.strictEqual(
      cachedWatching.find((e) => e.malId === 52991)?.watchedEpisodes,
      14,
      'Cache locale aggiornata subito dopo PATCH'
    );

    const details = await MalClient.getAnimeUserStatus(52991);
    assert.strictEqual(details.numEpisodes, 28);
    assert.strictEqual(details.listEntry?.watchedEpisodes, 14);

    await MalClient.deleteAnimeListEntry(52991);
    assert.strictEqual(
      getMalListCache()?.watching.find((e) => e.malId === 52991),
      undefined,
      'Entry rimossa dalla cache dopo DELETE'
    );

    // getAnimeUserStatus returning my_list_status: null MUST prune stale cache entry
    saveMalListCache({
      watching: [makeFakeMalEntry({ malId: 52991, title: 'Stale Entry', status: 'watching', watchedEpisodes: 5 })],
      plan_to_watch: [],
      completed: [],
      updatedAt: Date.now(),
    });
    MalClient.setAxiosInstanceForTest({
      request: async () => ({
        data: { id: 52991, title: 'Sousou no Frieren', num_episodes: 28, status: 'finished_airing' },
      }),
    } as any);
    const removedRemoteStatus = await MalClient.getAnimeUserStatus(52991);
    assert.strictEqual(removedRemoteStatus.listEntry, null);
    assert.strictEqual(
      getMalListCache()?.watching.find((e) => e.malId === 52991),
      undefined,
      'getAnimeUserStatus senza my_list_status deve rimuovere la voce obsoleta da MAL_LIST_CACHE'
    );

  } finally {
    resetMalTestEnvironment();
  }
}
