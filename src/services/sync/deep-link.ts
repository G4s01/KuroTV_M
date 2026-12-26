export interface ParsedKuroSyncDeepLink {
  url?: string;
  token?: string;
  profile?: string;
  code?: string;
}

export interface ParsedAnimeWorldDeepLink {
  animeId: string;
  episodeToken?: string;
  host: string;
}

const CUSTOM_SCHEME_REGEX = /^([a-zA-Z][a-zA-Z0-9+.-]*):\/\/\/*/;
const ACTION_HOSTS_AND_SEGMENTS = new Set(['sync', 'connect', 'pair', 'kurosync']);
const ANIMEWORLD_HOST_REGEX = /^(?:[a-z0-9-]+\.)*animeworld\.[a-z]{2,}(?:\.[a-z]{2,})?$/i;
const KUROSYNC_WEB_ACTION_PATH_REGEX = /^\/(?:pair|connect)\/?$/i;

function pickFirstNonEmptyString(...values: unknown[]): string {
  for (const val of values) {
    if (typeof val === 'string') {
      const trimmed = val.trim();
      if (trimmed) return trimmed;
    }
  }
  return '';
}

function sanitizeHttpUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || !/^https?:\/\//i.test(trimmed)) return undefined;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return undefined;
    if (!parsed.hostname) return undefined;
    return trimmed;
  } catch {
    return undefined;
  }
}

function safeDecodeParam(value: string): string {
  try {
    return decodeURIComponent(value.replace(/\+/g, ' '));
  } catch {
    return value;
  }
}

function safeDecodePathSegment(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function parseHttpUrlParts(rawUrl: string): { host: string; pathname: string } | null {
  const trimmed = rawUrl.trim();
  if (!/^https?:\/\//i.test(trimmed)) return null;

  try {
    const parsed = new URL(trimmed);
    return {
      host: parsed.hostname.toLowerCase(),
      pathname: parsed.pathname || '/',
    };
  } catch {
    const match = trimmed.match(/^https?:\/\/([^/?#:]+)(?::\d+)?([^?#]*)/i);
    if (!match) return null;
    return {
      host: match[1].toLowerCase(),
      pathname: match[2] || '/',
    };
  }
}

/**
 * Returns true when an incoming HTTP/HTTPS URL belongs to an AnimeWorld domain (any TLD).
 */
export function isAnimeWorldDeepLink(rawUrl: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.includes('expo-development-client')) return false;

  const parts = parseHttpUrlParts(trimmed);
  if (!parts) return false;
  return ANIMEWORLD_HOST_REGEX.test(parts.host);
}

/**
 * Extracts domain-agnostic AnimeWorld anime slug and optional episode token from
 * URLs like `https://www.animeworld.ac/play/one-piece-subita.qzG-LE/HPKmX1`.
 */
export function parseAnimeWorldDeepLink(rawUrl: string): ParsedAnimeWorldDeepLink | null {
  if (!isAnimeWorldDeepLink(rawUrl)) return null;
  const parts = parseHttpUrlParts(rawUrl);
  if (!parts) return null;

  const segments = parts.pathname.split('/').filter(Boolean);
  if (segments.length < 2) return null;

  const firstSegment = segments[0].toLowerCase();
  if (firstSegment !== 'play' && firstSegment !== 'anime') {
    return null;
  }

  const animeId = safeDecodePathSegment(segments[1]).trim();
  if (!animeId) return null;

  const rawEpToken = segments.length >= 3 ? safeDecodePathSegment(segments[2]).trim() : '';
  return {
    animeId,
    episodeToken: rawEpToken || undefined,
    host: parts.host,
  };
}

function getSchemeName(rawUrl: string): string | null {
  const match = rawUrl.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):\/\//);
  return match ? match[1].toLowerCase() : null;
}

function normalizeUrlForRouteExtraction(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '/';

  if (/^exps?:\/\//i.test(trimmed)) {
    const expoGoMatch = trimmed.match(/^exps?:\/\/[^/]*\/--\/(.*)$/i);
    if (expoGoMatch) {
      return `/${expoGoMatch[1].replace(/^\/+/, '')}`;
    }
    const queryIdx = trimmed.indexOf('?');
    return queryIdx !== -1 ? `/${trimmed.slice(queryIdx)}` : '/';
  }

  const scheme = getSchemeName(trimmed);
  if (scheme && scheme !== 'http' && scheme !== 'https') {
    const stripped = trimmed.replace(CUSTOM_SCHEME_REGEX, '');
    return stripped ? `/${stripped}` : '/';
  }

  if (/^https?:\/\//i.test(trimmed)) {
    const match = trimmed.match(/^https?:\/\/[^/?#]+(.*)$/i);
    const tail = match?.[1] || '/';
    return tail.startsWith('/') ? tail : `/${tail}`;
  }

  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
}

function getFirstRouteSegment(normalizedRoutePath: string): string {
  const pathOnly = normalizedRoutePath.split(/[?#]/)[0] || '';
  const cleaned = pathOnly.replace(/^\/+/, '');
  if (!cleaned) return '';
  return cleaned.split('/')[0].toLowerCase();
}

/**
 * Parses deep links, Web Console links, and QR JSON payloads for KuroSync & Android TV pairing.
 * Pure Hermes-safe implementation with zero native or storage imports.
 */
export function parseKuroSyncDeepLink(deepLink: string): ParsedKuroSyncDeepLink | null {
  if (!deepLink) return null;
  const cleanLink = deepLink.trim();
  if (!cleanLink || cleanLink.includes('expo-development-client')) return null;
  if (isAnimeWorldDeepLink(cleanLink)) return null;

  // 1. Support JSON payloads from QR codes
  if (cleanLink.startsWith('{') && cleanLink.endsWith('}')) {
    try {
      const data = JSON.parse(cleanLink);
      if (data && typeof data === 'object') {
        const trimmedRawUrl = pickFirstNonEmptyString(data.url, data.serverUrl, data.baseUrl);
        const url = trimmedRawUrl ? sanitizeHttpUrl(trimmedRawUrl) : undefined;
        if (trimmedRawUrl && !url) {
          return null;
        }
        const token = pickFirstNonEmptyString(data.token, data.deviceToken) || undefined;
        const profile = pickFirstNonEmptyString(data.profile, data.profileId) || undefined;
        const rawCode = pickFirstNonEmptyString(data.code, data.pairCode);
        const code = rawCode ? rawCode.toUpperCase() : undefined;
        if (url || token || code || profile) {
          return { url, token, profile, code };
        }
      }
    } catch {
      // Ignore JSON error and proceed to URL parsing
    }
  }

  // 2. Validate prefix: allow KuroSync/KuroTV custom schemes or strict HTTP(S) /pair|/connect web console links
  const scheme = getSchemeName(cleanLink);
  const isCustomScheme = scheme === 'kurosync' || scheme === 'kurotv';
  const isStandardUrl = scheme === 'http' || scheme === 'https';

  if (!isCustomScheme && !isStandardUrl) {
    return null;
  }

  try {
    const urlToParse = isStandardUrl
      ? cleanLink
      : cleanLink.replace(CUSTOM_SCHEME_REGEX, 'https://dummy.local/');

    const parsed = new URL(urlToParse);
    const rawExplicitUrl = pickFirstNonEmptyString(
      parsed.searchParams.get('url'),
      parsed.searchParams.get('endpoint'),
      parsed.searchParams.get('server'),
      parsed.searchParams.get('serverUrl'),
      parsed.searchParams.get('baseUrl')
    );

    let url: string | undefined;
    if (rawExplicitUrl) {
      url = sanitizeHttpUrl(rawExplicitUrl);
      if (!url) {
        return null;
      }
    }

    const token =
      pickFirstNonEmptyString(
        parsed.searchParams.get('token'),
        parsed.searchParams.get('qrToken'),
        parsed.searchParams.get('exchangeToken')
      ) || undefined;
    const profile =
      pickFirstNonEmptyString(
        parsed.searchParams.get('profile'),
        parsed.searchParams.get('profileId')
      ) || undefined;
    const rawCode = pickFirstNonEmptyString(
      parsed.searchParams.get('code'),
      parsed.searchParams.get('pairCode')
    );
    const code = rawCode ? rawCode.toUpperCase() : undefined;

    if (isStandardUrl) {
      const normalizedPath = (parsed.pathname || '/').toLowerCase();
      if (!KUROSYNC_WEB_ACTION_PATH_REGEX.test(normalizedPath)) {
        return null;
      }
      const isPairPath = normalizedPath.startsWith('/pair');
      const isConnectPath = normalizedPath.startsWith('/connect');
      if (isPairPath && !code) return null;
      if (isConnectPath && !token) return null;
      if (!url && parsed.origin && parsed.origin !== 'null') {
        url = sanitizeHttpUrl(parsed.origin);
      }
    }

    if (!url && !token && !profile && !code) {
      return null;
    }

    return { url, token, profile, code };
  } catch {
    // Fallback regex parsing
    const urlMatch = cleanLink.match(/[?&](?:url|endpoint|server|baseUrl|serverUrl)=([^&]+)/i);
    const rawExplicitUrl = urlMatch ? safeDecodeParam(urlMatch[1]).trim() : '';
    let url: string | undefined;
    if (rawExplicitUrl) {
      url = sanitizeHttpUrl(rawExplicitUrl);
      if (!url) {
        return null;
      }
    }

    const tokenMatch = cleanLink.match(/[?&](?:token|qrToken|exchangeToken)=([^&]+)/i);
    const profileMatch = cleanLink.match(/[?&](?:profile|profileId)=([^&]+)/i);
    const codeMatch = cleanLink.match(/[?&](?:code|pairCode)=([^&]+)/i);

    const token = tokenMatch ? safeDecodeParam(tokenMatch[1]).trim() || undefined : undefined;
    const profile = profileMatch
      ? safeDecodeParam(profileMatch[1]).trim() || undefined
      : undefined;
    const rawCode = codeMatch ? safeDecodeParam(codeMatch[1]).trim() : '';
    const code = rawCode ? rawCode.toUpperCase() : undefined;

    if (isStandardUrl) {
      const parts = parseHttpUrlParts(cleanLink);
      if (!parts || !KUROSYNC_WEB_ACTION_PATH_REGEX.test(parts.pathname)) {
        return null;
      }
      const lowerPath = parts.pathname.toLowerCase();
      if (lowerPath.startsWith('/pair') && !code) return null;
      if (lowerPath.startsWith('/connect') && !token) return null;
      if (!url) {
        const originMatch = cleanLink.match(/^(https?:\/\/[^/?#]+)/i);
        if (originMatch) url = sanitizeHttpUrl(originMatch[1]);
      }
    }

    if (!url && !token && !profile && !code) {
      return null;
    }

    return { url, token, profile, code };
  }
}

/**
 * Determines whether an incoming URL is an OAuth callback deep link for MyAnimeList
 * (`kurotv://mal-callback?code=...&state=...`).
 */
export function isMalAuthCallbackDeepLink(rawUrl: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.includes('expo-development-client')) {
    return false;
  }

  const lower = trimmed.toLowerCase();
  if (lower.startsWith('kurotv://mal-callback') || lower.startsWith('kurotv:///mal-callback')) {
    return true;
  }

  const routePath = normalizeUrlForRouteExtraction(trimmed).toLowerCase();
  return /^\/mal-callback(?:[/?#]|$)/.test(routePath);
}

/**
 * Determines whether an incoming URL is an action deep link for KuroSync / TV pairing
 * (handled via RootNavigation's ConfirmModal flow rather than Expo Router screen navigation).
 */
export function isKuroSyncActionDeepLink(rawUrl: string): boolean {
  if (!rawUrl) return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.includes('expo-development-client')) {
    return false;
  }
  if (isAnimeWorldDeepLink(trimmed)) {
    return false;
  }

  if (parseKuroSyncDeepLink(trimmed) !== null) {
    return true;
  }

  const scheme = getSchemeName(trimmed);
  if (scheme === 'kurosync') {
    return true;
  }

  if (scheme === 'http' || scheme === 'https') {
    return false;
  }

  const routePath = normalizeUrlForRouteExtraction(trimmed);
  const firstSegment = getFirstRouteSegment(routePath);
  return ACTION_HOSTS_AND_SEGMENTS.has(firstSegment);
}

/**
 * Resolves incoming OS/system URLs for Expo Router `+native-intent.tsx`.
 * - KuroSync action links (`kurosync://connect`, `kurosync://pair`, `kurotv://sync`, etc.):
 *   redirect cold starts to `'/'` (so RootLayout mounts instead of Unmatched Route) and return
 *   `null` on warm starts so Expo Router stays on the active screen while `RootNavigation`
 *   presents the confirmation `ConfirmModal`.
 * - Standard navigation deep links (`kurotv://anime/...`, `kurotv://downloads`, etc.):
 *   normalize to clean internal app routes.
 */
export function resolveSystemDeepLinkPath({
  path,
  initial,
}: {
  path: string;
  initial: boolean;
}): string | null {
  try {
    if (!path || typeof path !== 'string') {
      return initial ? '/' : null;
    }

    const trimmed = path.trim();
    if (!trimmed) {
      return initial ? '/' : null;
    }

    // Preserve Expo Dev Launcher deep links cleanly
    if (trimmed.includes('expo-development-client')) {
      return path;
    }

    if (isMalAuthCallbackDeepLink(trimmed)) {
      return initial ? '/' : null;
    }

    if (isKuroSyncActionDeepLink(trimmed)) {
      return initial ? '/' : null;
    }

    const animeWorldParsed = parseAnimeWorldDeepLink(trimmed);
    if (animeWorldParsed) {
      const encodedAnimeId = encodeURIComponent(animeWorldParsed.animeId);
      if (animeWorldParsed.episodeToken) {
        return `/anime/${encodedAnimeId}?autoPlayEpisode=${encodeURIComponent(animeWorldParsed.episodeToken)}`;
      }
      return `/anime/${encodedAnimeId}`;
    }

    if (isAnimeWorldDeepLink(trimmed)) {
      return initial ? '/' : null;
    }

    if (/^https?:\/\//i.test(trimmed)) {
      return initial ? '/' : null;
    }

    return normalizeUrlForRouteExtraction(trimmed);
  } catch {
    return initial ? '/' : null;
  }
}
