import { resolveSystemDeepLinkPath } from '@/services/sync/deep-link';

/**
 * Intercepts incoming Android/OS deep links before Expo Router attempts to match routes.
 * Ensures KuroSync action links (`kurosync://connect`, `kurosync://pair`, `kurotv://sync`, etc.)
 * do not trigger `Unmatched Route`, translates AnimeWorld web URLs (`https://www.animeworld.<tld>/play/...`)
 * into domain-agnostic in-app routes, and preserves standard deep links such as `kurotv://anime/<id>`.
 */
export function redirectSystemPath({
  path,
  initial,
}: {
  path: string;
  initial: boolean;
}): string | null {
  return resolveSystemDeepLinkPath({ path, initial });
}
