import { parseWatchItemCompoundKey } from '@/services/storage/schema';
import type { PendingSyncSnapshot } from '@/services/sync/sync-manager';
import { EXCLUDED_SHARED_SETTING_KEYS, isPlainObject } from '@/services/sync/payload-sanitizer';

export type PendingSyncAction = 'upsert' | 'delete';
export type PendingSyncFilter = 'all' | 'upsert' | 'delete';

export type PendingSyncCategoryKey =
  | 'favorites'
  | 'continueWatching'
  | 'watchHistory'
  | 'watchProgress'
  | 'searchHistory'
  | 'sharedSettings'
  | 'malAuth'
  | 'other';

export interface PendingSyncEntry {
  id: string;
  category: PendingSyncCategoryKey;
  action: PendingSyncAction;
  title: string;
  subtitle: string;
  badgeLabel: string;
  thumbnail?: string;
  timestamp: number;
  rawKey?: string;
  details?: string[];
}

export interface BuildPendingSyncResult {
  entries: PendingSyncEntry[];
  mutationCount: number;
  deletionCount: number;
  totalCount: number;
}

function normalizeTimestampMs(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) return 0;
  return raw > 10_000_000_000 ? raw : raw * 1000;
}

export function formatPendingTimestamp(timestamp?: number): string {
  const ms = normalizeTimestampMs(timestamp);
  if (!ms) return 'IN CODA';
  const date = new Date(ms);
  const now = new Date();
  const isToday =
    date.getDate() === now.getDate() &&
    date.getMonth() === now.getMonth() &&
    date.getFullYear() === now.getFullYear();

  const timeStr = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (isToday) {
    return `OGGI ALLE ${timeStr}`;
  }
  const dateStr = date.toLocaleDateString([], {
    day: '2-digit',
    month: '2-digit',
  });
  return `${dateStr} • ${timeStr}`;
}

export function formatDurationClock(seconds?: number): string {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) return '00:00';
  const totalSec = Math.floor(seconds);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hrs > 0) {
    return `${hrs}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}

export function humanizeAnimeSlug(animeId: string): string {
  const trimmed = (animeId || '').trim();
  if (!trimmed) return 'ANIME';
  const withoutHash = trimmed.replace(/\.[a-z0-9_-]{3,16}$/i, '');
  const cleaned = withoutHash.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
  return (cleaned || trimmed).toUpperCase();
}

function formatRetentionDays(raw: unknown): string {
  if (raw === -1) return 'OFF';
  if (raw === 0) return 'SEMPRE';
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return `${raw} GG`;
  return String(raw ?? '').toUpperCase();
}

function formatGenericSettingKey(key: string): string {
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

export function formatSharedSettingKey(key: string): string {
  switch (key) {
    case 'aniSkipSettings':
      return 'IMPOSTAZIONI ANISKIP';
    case 'endingThresholdSeconds':
      return 'SOGLIA FINALE';
    case 'preferredQuality':
      return 'QUALITÀ PREFERITA';
    case 'autoplayNext':
      return 'AUTOPLAY PROSSIMO';
    case 'defaultServer':
      return 'SERVER PREDEFINITO';
    case 'tld':
      return 'DOMINIO SORGENTE';
    case 'customDomain':
      return 'DOMINIO PERSONALIZZATO';
    case 'historyRetentionDays':
      return 'RITENZIONE CRONOLOGIA';
    case 'searchHistoryRetentionDays':
      return 'RITENZIONE RICERCHE';
    case 'playerTapDelayMs':
      return 'RITARDO TAP PLAYER';
    case 'themeSettings':
      return 'TEMA E PALETTE';
    case 'notificationSettings':
      return 'NOTIFICHE';
    case 'confirmSingleEpisodeDownload':
      return 'CONFERMA DOWNLOAD SINGOLO';
    case 'malSettings':
      return 'IMPOSTAZIONI MYANIMELIST';
    default:
      return formatGenericSettingKey(key);
  }
}

export function formatSharedSettingDetails(sharedSettings: Record<string, any>): string[] {
  const details: string[] = [];
  for (const [key, value] of Object.entries(sharedSettings)) {
    if (value === undefined || EXCLUDED_SHARED_SETTING_KEYS.has(key)) continue;

    switch (key) {
      case 'endingThresholdSeconds':
        details.push(
          `SOGLIA FINALE: ${value === 0 ? 'OFF' : `${String(value)}S`}`
        );
        break;
      case 'preferredQuality':
        details.push(`QUALITÀ PREFERITA: ${String(value).toUpperCase()}`);
        break;
      case 'autoplayNext':
        details.push(`AUTOPLAY PROSSIMO: ${value ? 'ON' : 'OFF'}`);
        break;
      case 'defaultServer':
        details.push(`SERVER PREDEFINITO: ${String(value).toUpperCase()}`);
        break;
      case 'tld':
        details.push(`DOMINIO SORGENTE: .${String(value).replace(/^\.+/, '').toUpperCase()}`);
        break;
      case 'customDomain': {
        const cleanDomain = String(value || '').trim().replace(/^https?:\/\//i, '');
        details.push(
          cleanDomain
            ? `DOMINIO PERSONALIZZATO: ${cleanDomain.toUpperCase()}`
            : 'DOMINIO PERSONALIZZATO: RIMOSSO'
        );
        break;
      }
      case 'historyRetentionDays':
        details.push(`RITENZIONE CRONOLOGIA: ${formatRetentionDays(value)}`);
        break;
      case 'searchHistoryRetentionDays':
        details.push(`RITENZIONE RICERCHE: ${formatRetentionDays(value)}`);
        break;
      case 'playerTapDelayMs':
        details.push(`RITARDO TAP PLAYER: ${String(value)}MS`);
        break;
      case 'confirmSingleEpisodeDownload':
        details.push(`CONFERMA DOWNLOAD SINGOLO: ${value ? 'ON' : 'OFF'}`);
        break;
      case 'aniSkipSettings': {
        if (isPlainObject(value)) {
          const parts: string[] = [];
          if (typeof value.introMode === 'string') parts.push(`INTRO ${value.introMode.toUpperCase()}`);
          if (typeof value.outroMode === 'string') parts.push(`OUTRO ${value.outroMode.toUpperCase()}`);
          if (typeof value.recapMode === 'string') parts.push(`RECAP ${value.recapMode.toUpperCase()}`);
          details.push(parts.length > 0 ? `ANISKIP: ${parts.join(', ')}` : 'IMPOSTAZIONI ANISKIP');
        } else {
          details.push('IMPOSTAZIONI ANISKIP');
        }
        break;
      }
      case 'themeSettings': {
        if (isPlainObject(value)) {
          const family = typeof value.family === 'string' ? value.family.toUpperCase() : '';
          const mode = typeof value.mode === 'string' ? value.mode.toUpperCase() : '';
          const customCount = Array.isArray(value.customThemes) ? value.customThemes.length : 0;
          const summaryParts: string[] = [];
          if (family) summaryParts.push(mode ? `${family} (${mode})` : family);
          if (customCount > 0) summaryParts.push(`${customCount} CUSTOM`);
          details.push(
            summaryParts.length > 0 ? `TEMA: ${summaryParts.join(' • ')}` : 'TEMA E PALETTE'
          );
        } else {
          details.push('TEMA E PALETTE');
        }
        break;
      }
      case 'notificationSettings': {
        if (isPlainObject(value) && typeof value.enabled === 'boolean') {
          details.push(`NOTIFICHE: ${value.enabled ? 'ON' : 'OFF'}`);
        } else {
          details.push('NOTIFICHE');
        }
        break;
      }
      case 'malSettings': {
        if (isPlainObject(value) && typeof value.autoSyncMode === 'string') {
          details.push(`MYANIMELIST: AUTO-SYNC ${value.autoSyncMode.toUpperCase()}`);
        } else {
          details.push('IMPOSTAZIONI MYANIMELIST');
        }
        break;
      }
      default:
        details.push(formatSharedSettingKey(key));
        break;
    }
  }
  return details;
}

function formatEpisodeProgressSubtitle(params: {
  episodeNumber?: number;
  totalEpisodes?: number | string;
  position?: number;
  duration?: number;
  percentage?: number;
  isCompleted?: boolean;
  isCaughtUp?: boolean;
}): string {
  const epNum = typeof params.episodeNumber === 'number' && Number.isFinite(params.episodeNumber)
    ? params.episodeNumber
    : undefined;
  const totalStr =
    params.totalEpisodes !== undefined && params.totalEpisodes !== null && String(params.totalEpisodes).trim() !== ''
      ? `/${String(params.totalEpisodes).trim()}`
      : '';
  const epLabel = epNum !== undefined ? `EP. ${epNum}${totalStr}` : 'EPISODIO';

  if (params.isCaughtUp) {
    return `${epLabel} • IN PARI`;
  }
  if (params.isCompleted) {
    return `${epLabel} • COMPLETATO`;
  }
  const pos = typeof params.position === 'number' && Number.isFinite(params.position) ? params.position : 0;
  const dur = typeof params.duration === 'number' && Number.isFinite(params.duration) ? params.duration : 0;
  const pct = typeof params.percentage === 'number' && Number.isFinite(params.percentage)
    ? Math.max(0, Math.min(100, Math.round(params.percentage)))
    : dur > 0
      ? Math.max(0, Math.min(100, Math.round((pos / dur) * 100)))
      : 0;

  if (dur > 0) {
    return `${epLabel} • ${formatDurationClock(pos)} / ${formatDurationClock(dur)} (${pct}%)`;
  }
  if (pos > 0) {
    return `${epLabel} • ${formatDurationClock(pos)}`;
  }
  if (pct > 0) {
    return `${epLabel} • ${pct}%`;
  }
  return epLabel;
}

function resolveAnimeMeta(
  animeId: string,
  titleMap: Record<string, string>,
  thumbnailMap: Record<string, string>
): { title: string; thumbnail?: string } {
  const normId = (animeId || '').trim().toLowerCase();
  const title = (normId && titleMap[normId]) || humanizeAnimeSlug(animeId);
  const thumbnail = (normId && thumbnailMap[normId]) || undefined;
  return { title, thumbnail };
}

export function buildPendingSyncEntries(snapshot: PendingSyncSnapshot): BuildPendingSyncResult {
  const entries: PendingSyncEntry[] = [];
  const mutations = snapshot?.mutations || {};
  const deletions = Array.isArray(snapshot?.deletions) ? snapshot.deletions : [];
  const titleMap = snapshot?.titleMap || {};
  const thumbnailMap = snapshot?.thumbnailMap || {};

  let mutationCount = 0;

  for (const [key, val] of Object.entries(mutations)) {
    if (key === 'favorites' && Array.isArray(val)) {
      val.forEach((item, index) => {
        mutationCount += 1;
        const animeId = String(item?.id ?? '');
        const title = String(item?.title || '').trim() || humanizeAnimeSlug(animeId);
        entries.push({
          id: `mut:favorites:${animeId || index}:${index}`,
          category: 'favorites',
          action: 'upsert',
          title,
          subtitle: 'PREFERITO AGGIUNTO / AGGIORNATO',
          badgeLabel: 'PREFERITO',
          thumbnail: typeof item?.thumbnail === 'string' && item.thumbnail.trim() ? item.thumbnail.trim() : undefined,
          timestamp: normalizeTimestampMs(item?.updatedAt),
          rawKey: animeId || undefined,
        });
      });
    } else if (key === 'continueWatching' && Array.isArray(val)) {
      val.forEach((item, index) => {
        mutationCount += 1;
        const animeId = String(item?.animeId ?? '');
        const title = String(item?.title || '').trim() || humanizeAnimeSlug(animeId);
        entries.push({
          id: `mut:continueWatching:${animeId || index}:${index}`,
          category: 'continueWatching',
          action: 'upsert',
          title,
          subtitle: formatEpisodeProgressSubtitle({
            episodeNumber: item?.episodeNumber,
            totalEpisodes: item?.totalEpisodes,
            position: item?.position,
            duration: item?.duration,
            percentage: item?.percentage,
            isCaughtUp: Boolean(item?.isCaughtUp),
          }),
          badgeLabel: 'RIPRENDI',
          thumbnail: typeof item?.thumbnail === 'string' && item.thumbnail.trim() ? item.thumbnail.trim() : undefined,
          timestamp: normalizeTimestampMs(item?.updatedAt),
          rawKey: animeId || undefined,
        });
      });
    } else if (key === 'watchHistory' && Array.isArray(val)) {
      val.forEach((item, index) => {
        mutationCount += 1;
        const animeId = String(item?.animeId ?? '');
        const epNum = item?.episodeNumber;
        const title = String(item?.title || '').trim() || humanizeAnimeSlug(animeId);
        entries.push({
          id: `mut:watchHistory:${animeId}:${epNum ?? index}:${index}`,
          category: 'watchHistory',
          action: 'upsert',
          title,
          subtitle: formatEpisodeProgressSubtitle({
            episodeNumber: epNum,
            position: item?.position,
            duration: item?.duration,
            percentage: item?.progressPercent,
            isCompleted: Boolean(item?.isCompleted),
          }),
          badgeLabel: 'CRONOLOGIA',
          thumbnail: typeof item?.thumbnail === 'string' && item.thumbnail.trim() ? item.thumbnail.trim() : undefined,
          timestamp: normalizeTimestampMs(item?.updatedAt),
          rawKey: animeId ? `${animeId}:${epNum ?? ''}` : undefined,
        });
      });
    } else if (key === 'watchProgress' && Array.isArray(val)) {
      val.forEach((item, index) => {
        mutationCount += 1;
        const animeId = String(item?.animeId ?? '');
        const epNum = item?.episodeNumber;
        const title = String(item?.animeTitle || '').trim() || humanizeAnimeSlug(animeId);
        entries.push({
          id: `mut:watchProgress:${animeId}:${epNum ?? index}:${index}`,
          category: 'watchProgress',
          action: 'upsert',
          title,
          subtitle: formatEpisodeProgressSubtitle({
            episodeNumber: epNum,
            totalEpisodes: item?.totalEpisodes,
            position: item?.currentTime,
            duration: item?.duration,
            percentage: item?.percentage,
            isCompleted: Boolean(item?.isCompleted),
          }),
          badgeLabel: 'PROGRESSO',
          thumbnail: typeof item?.thumbnail === 'string' && item.thumbnail.trim() ? item.thumbnail.trim() : undefined,
          timestamp: normalizeTimestampMs(item?.updatedAt),
          rawKey: animeId ? `${animeId}:${epNum ?? ''}` : undefined,
        });
      });
    } else if (key === 'searchHistory' && Array.isArray(val)) {
      val.forEach((item, index) => {
        mutationCount += 1;
        const query = String(item?.query || '').trim();
        entries.push({
          id: `mut:searchHistory:${query.toLowerCase() || index}:${index}`,
          category: 'searchHistory',
          action: 'upsert',
          title: query ? `"${query}"` : 'RICERCA',
          subtitle: 'NUOVA RICERCA IN CRONOLOGIA',
          badgeLabel: 'RICERCA',
          timestamp: normalizeTimestampMs(item?.timestamp),
          rawKey: query || undefined,
        });
      });
    } else if (key === 'sharedSettings' && isPlainObject(val) && Object.keys(val).length > 0) {
      mutationCount += 1;
      const details = formatSharedSettingDetails(val);
      const fallbackDetails =
        details.length > 0 ? details : Object.keys(val).map(formatSharedSettingKey);
      entries.push({
        id: 'mut:sharedSettings',
        category: 'sharedSettings',
        action: 'upsert',
        title: 'IMPOSTAZIONI CONDIVISE',
        subtitle: `${fallbackDetails.length} ${
          fallbackDetails.length === 1 ? 'VOCE MODIFICATA' : 'VOCI MODIFICATE'
        }`,
        badgeLabel: 'IMPOSTAZIONI',
        timestamp: 0,
        details: fallbackDetails,
      });
    } else if (key === 'malAuth' && isPlainObject(val) && Object.keys(val).length > 0) {
      mutationCount += 1;
      const username = typeof val.username === 'string' ? val.username.trim() : '';
      entries.push({
        id: 'mut:malAuth',
        category: 'malAuth',
        action: 'upsert',
        title: 'MYANIMELIST',
        subtitle: username
          ? `@${username.toUpperCase()} • ACCOUNT AGGIORNATO`
          : 'COLLEGAMENTO ACCOUNT AGGIORNATO',
        badgeLabel: 'ACCOUNT MAL',
        timestamp: normalizeTimestampMs(val.updatedAt),
      });
    } else if (Array.isArray(val)) {
      val.forEach((item, index) => {
        mutationCount += 1;
        entries.push({
          id: `mut:${key}:${index}`,
          category: 'other',
          action: 'upsert',
          title: formatGenericSettingKey(key),
          subtitle:
            isPlainObject(item) && typeof item.title === 'string' && item.title.trim()
              ? item.title.trim()
              : 'AGGIORNAMENTO IN CODA',
          badgeLabel: 'MODIFICA',
          timestamp: normalizeTimestampMs(isPlainObject(item) ? item.updatedAt : 0),
        });
      });
    } else if (isPlainObject(val) && Object.keys(val).length > 0) {
      mutationCount += 1;
      entries.push({
        id: `mut:${key}`,
        category: 'other',
        action: 'upsert',
        title: formatGenericSettingKey(key),
        subtitle: 'AGGIORNAMENTO IN CODA',
        badgeLabel: 'MODIFICA',
        timestamp: normalizeTimestampMs(val.updatedAt),
      });
    }
  }

  let deletionCount = 0;

  deletions.forEach((del, index) => {
    if (!del || typeof del.type !== 'string') return;
    deletionCount += 1;
    const rawKey = typeof del.key === 'string' ? del.key : '';
    const timestamp = normalizeTimestampMs(del.deletedAt);

    switch (del.type) {
      case 'favorite': {
        const meta = resolveAnimeMeta(rawKey, titleMap, thumbnailMap);
        entries.push({
          id: `del:favorite:${rawKey}:${index}`,
          category: 'favorites',
          action: 'delete',
          title: meta.title,
          subtitle: 'RIMOZIONE DAI PREFERITI',
          badgeLabel: 'RIMOZIONE',
          thumbnail: meta.thumbnail,
          timestamp,
          rawKey,
        });
        break;
      }
      case 'continue_watching': {
        const meta = resolveAnimeMeta(rawKey, titleMap, thumbnailMap);
        entries.push({
          id: `del:continue_watching:${rawKey}:${index}`,
          category: 'continueWatching',
          action: 'delete',
          title: meta.title,
          subtitle: 'RIMOZIONE DA RIPRENDI A GUARDARE',
          badgeLabel: 'RIMOZIONE',
          thumbnail: meta.thumbnail,
          timestamp,
          rawKey,
        });
        break;
      }
      case 'watch_history': {
        const { animeId, episodeNumber } = parseWatchItemCompoundKey(rawKey);
        const meta = resolveAnimeMeta(animeId, titleMap, thumbnailMap);
        entries.push({
          id: `del:watch_history:${rawKey}:${index}`,
          category: 'watchHistory',
          action: 'delete',
          title: meta.title,
          subtitle:
            episodeNumber !== undefined
              ? `EP. ${episodeNumber} • RIMOZIONE DA CRONOLOGIA`
              : 'RIMOZIONE DA CRONOLOGIA',
          badgeLabel: 'RIMOZIONE',
          thumbnail: meta.thumbnail,
          timestamp,
          rawKey,
        });
        break;
      }
      case 'watch_progress': {
        const { animeId, episodeNumber } = parseWatchItemCompoundKey(rawKey);
        const meta = resolveAnimeMeta(animeId, titleMap, thumbnailMap);
        entries.push({
          id: `del:watch_progress:${rawKey}:${index}`,
          category: 'watchProgress',
          action: 'delete',
          title: meta.title,
          subtitle:
            episodeNumber !== undefined
              ? `EP. ${episodeNumber} • RIMOZIONE PROGRESSO`
              : 'RIMOZIONE PROGRESSO',
          badgeLabel: 'RIMOZIONE',
          thumbnail: meta.thumbnail,
          timestamp,
          rawKey,
        });
        break;
      }
      case 'search_history': {
        const cleanQuery = rawKey.trim();
        entries.push({
          id: `del:search_history:${cleanQuery.toLowerCase()}:${index}`,
          category: 'searchHistory',
          action: 'delete',
          title: cleanQuery ? `"${cleanQuery}"` : 'RICERCA',
          subtitle: 'RIMOZIONE DA CRONOLOGIA RICERCHE',
          badgeLabel: 'RIMOZIONE',
          timestamp,
          rawKey: cleanQuery,
        });
        break;
      }
      case 'mal_auth': {
        entries.push({
          id: `del:mal_auth:${rawKey}:${index}`,
          category: 'malAuth',
          action: 'delete',
          title: 'MYANIMELIST',
          subtitle: 'DISCONNESSIONE ACCOUNT SINCRONIZZATA',
          badgeLabel: 'DISCONNESSIONE',
          timestamp,
          rawKey,
        });
        break;
      }
      case 'shared_settings': {
        entries.push({
          id: `del:shared_settings:${rawKey}:${index}`,
          category: 'sharedSettings',
          action: 'delete',
          title: formatSharedSettingKey(rawKey),
          subtitle: 'RESET IMPOSTAZIONE CONDIVISA',
          badgeLabel: 'RIMOZIONE',
          timestamp,
          rawKey,
        });
        break;
      }
      default: {
        entries.push({
          id: `del:${del.type}:${rawKey}:${index}`,
          category: 'other',
          action: 'delete',
          title: rawKey ? rawKey.toUpperCase() : formatGenericSettingKey(del.type),
          subtitle: `RIMOZIONE • ${formatGenericSettingKey(del.type)}`,
          badgeLabel: 'RIMOZIONE',
          timestamp,
          rawKey,
        });
        break;
      }
    }
  });

  // Sort newest first; items without timestamp (e.g. sharedSettings) stay cleanly at the end
  entries.sort((a, b) => {
    if (a.timestamp !== b.timestamp) {
      return b.timestamp - a.timestamp;
    }
    return a.title.localeCompare(b.title, 'it', { sensitivity: 'base' });
  });

  return {
    entries,
    mutationCount,
    deletionCount,
    totalCount: entries.length,
  };
}

export function filterPendingSyncEntries(
  entries: PendingSyncEntry[],
  filter: PendingSyncFilter
): PendingSyncEntry[] {
  if (filter === 'all') return entries;
  return entries.filter((entry) => entry.action === filter);
}
