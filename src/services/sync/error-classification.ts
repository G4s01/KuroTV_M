import { KuroSyncHttpError } from './client';

export type SyncErrorKind = 'auth' | 'proxy_blocked' | 'network' | null;

export function extractSyncErrorDetails(
  err?: unknown,
  status?: number,
  meta?: { isProxyBlock?: boolean; isHtmlResponse?: boolean }
): {
  message: string;
  status?: number;
  isProxyBlock: boolean;
  isHtmlResponse: boolean;
} {
  const message =
    typeof err === 'string'
      ? err
      : err && typeof err === 'object' && 'message' in err
        ? String((err as any).message || '')
        : '';
  const effectiveStatus =
    typeof status === 'number'
      ? status
      : err && typeof err === 'object' && typeof (err as any).status === 'number'
        ? (err as any).status
        : undefined;
  const isProxyBlock = Boolean(
    meta?.isProxyBlock ||
      (err &&
        typeof err === 'object' &&
        ((err as any).isProxyBlock || (err instanceof KuroSyncHttpError && err.isProxyBlock)))
  );
  const isHtmlResponse = Boolean(
    meta?.isHtmlResponse ||
      (err &&
        typeof err === 'object' &&
        ((err as any).isHtmlResponse || (err instanceof KuroSyncHttpError && err.isHtmlResponse)))
  );
  return {
    message,
    status: effectiveStatus,
    isProxyBlock,
    isHtmlResponse,
  };
}

export function isSyncProxyBlockError(
  err?: unknown,
  status?: number,
  meta?: { isProxyBlock?: boolean; isHtmlResponse?: boolean }
): boolean {
  const info = extractSyncErrorDetails(err, status, meta);
  if (info.isProxyBlock || info.isHtmlResponse) return true;
  if (info.status === 403) return true;
  if (!info.message) return false;
  return /cloudflare|error code:\s*1020|attention required|you have been blocked|accesso bloccato|connessione al server rifiutata|\b403\b|\bforbidden\b/i.test(
    info.message
  );
}

export function isSyncAuthError(
  err?: unknown,
  status?: number,
  meta?: { isProxyBlock?: boolean; isHtmlResponse?: boolean }
): boolean {
  const info = extractSyncErrorDetails(err, status, meta);
  // Cloudflare, reverse proxy, HTML blocks, and HTTP 403 must never trigger destructive token logout
  if (info.isProxyBlock || info.isHtmlResponse) return false;
  if (info.status === 403) return false;
  if (isSyncProxyBlockError(err, info.status, meta)) return false;
  if (info.status === 401) return true;
  if (!info.message) return false;
  const lower = info.message.toLowerCase();
  return (
    /\b401\b/.test(lower) ||
    lower.includes('unauthorized') ||
    lower.includes('token non valido') ||
    lower.includes('token non autorizzato') ||
    lower.includes('invalid or revoked token') ||
    lower.includes('sessione scaduta')
  );
}

export function classifySyncError(
  err?: unknown,
  status?: number,
  meta?: { isProxyBlock?: boolean; isHtmlResponse?: boolean }
): SyncErrorKind {
  if (isSyncProxyBlockError(err, status, meta)) return 'proxy_blocked';
  if (isSyncAuthError(err, status, meta)) return 'auth';
  return 'network';
}
