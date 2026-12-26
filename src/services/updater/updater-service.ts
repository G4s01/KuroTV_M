import axios from 'axios';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as FileSystem from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';

import KuroDeviceControls from '../../../modules/kuro-device-controls';
import type {
  UpdateManifest,
  DownloadProgress,
  DownloadProgressCallback,
  UpdateCheckResult,
  SelectedApk,
  ManifestApkEntry,
} from './types';

const SHA256_HEX_REGEX = /^[0-9a-f]{64}$/;
const STRICT_POSITIVE_INT_REGEX = /^\d+$/;
const FORBIDDEN_MAP_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function parseValidVersionCode(raw: unknown): number | null {
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) {
      return null;
    }
    const floored = Math.floor(raw);
    return floored >= 1 ? floored : null;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!STRICT_POSITIVE_INT_REGEX.test(trimmed)) {
      return null;
    }
    const parsed = Number(trimmed);
    if (!Number.isSafeInteger(parsed) || parsed < 1) {
      return null;
    }
    return parsed;
  }
  return null;
}

function stripTokenQueryParams(parsed: URL): void {
  const keysToDelete: string[] = [];
  parsed.searchParams.forEach((_val, key) => {
    if (key.toLowerCase() === 'token') {
      keysToDelete.push(key);
    }
  });
  for (const key of keysToDelete) {
    parsed.searchParams.delete(key);
  }
}

async function deleteFileQuietly(uri: string, context: string): Promise<void> {
  try {
    await FileSystem.deleteAsync(uri, { idempotent: true });
  } catch (cleanupErr) {
    console.warn(`[UpdaterService] Warning deleting file (${context}):`, cleanupErr);
  }
}

function isDevRuntime(): boolean {
  return typeof __DEV__ !== 'undefined' && Boolean(__DEV__);
}

/**
 * Validate update URLs (manifest or APK downloads):
 * - Always forbid file://, javascript:, data:, and malformed/control-char URLs.
 * - Allow only https:// in production.
 * - Allow http:// exclusively when __DEV__ is true.
 */
export function isAllowedUpdateUrl(rawUrl: string): boolean {
  if (typeof rawUrl !== 'string') {
    return false;
  }
  const trimmed = rawUrl.trim();
  if (!trimmed || /[\u0000-\u001f\u007f]/.test(trimmed)) {
    return false;
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }
  if (!parsed.hostname) {
    return false;
  }
  if (parsed.protocol === 'https:') {
    return true;
  }
  if (parsed.protocol === 'http:') {
    return isDevRuntime();
  }
  return false;
}

function sanitizeFilenameSegment(raw: string, fieldName: string): string {
  if (typeof raw !== 'string') {
    throw new Error(`Campo ${fieldName} non valido per il nome file APK`);
  }
  const trimmed = raw.trim();
  if (
    !trimmed ||
    trimmed === '.' ||
    trimmed === '..' ||
    trimmed.includes('..') ||
    trimmed.includes('/') ||
    trimmed.includes('\\') ||
    trimmed.includes('\u0000')
  ) {
    throw new Error(`Campo ${fieldName} contiene caratteri di percorso non consentiti`);
  }
  const sanitized = trimmed.replace(/[^a-zA-Z0-9._-]/g, '_');
  if (!sanitized || sanitized === '.' || sanitized === '..' || sanitized.includes('..')) {
    throw new Error(`Campo ${fieldName} non valido dopo sanitizzazione`);
  }
  return sanitized;
}

export const DEFAULT_OTA_WORKER_URL =
  process.env.OTA_WORKER_URL ||
  process.env.EXPO_PUBLIC_OTA_WORKER_URL ||
  'https://kuro-tv.g4s01.workers.dev';
export const DEFAULT_MANIFEST_URL = `${DEFAULT_OTA_WORKER_URL.replace(/\/+$/, '')}/mobile/manifest.json`;
export const DEFAULT_OTA_TOKEN = '';

/**
 * Compare two pre-release segments according to SemVer 2.0.0 specification:
 * - Dot-separated identifiers
 * - Identifiers consisting only of digits are compared numerically
 * - Identifiers with letters are compared lexically
 * - Numeric identifiers have lower precedence than non-numeric
 */
function comparePreRelease(pre1: string, pre2: string): number {
  const parts1 = pre1.split('.');
  const parts2 = pre2.split('.');
  const len = Math.max(parts1.length, parts2.length);

  for (let i = 0; i < len; i++) {
    const p1 = parts1[i];
    const p2 = parts2[i];
    if (p1 === undefined) return -1; // shorter pre-release is lower precedence
    if (p2 === undefined) return 1;

    const num1 = parseInt(p1, 10);
    const num2 = parseInt(p2, 10);
    const isNum1 = !isNaN(num1) && String(num1) === p1;
    const isNum2 = !isNaN(num2) && String(num2) === p2;

    if (isNum1 && isNum2) {
      if (num1 > num2) return 1;
      if (num1 < num2) return -1;
    } else if (isNum1 && !isNum2) {
      return -1; // numeric has lower precedence than non-numeric
    } else if (!isNum1 && isNum2) {
      return 1;
    } else {
      if (p1 > p2) return 1;
      if (p1 < p2) return -1;
    }
  }

  return 0;
}

/**
 * Compare two semantic version strings (e.g. "1.0.0" and "1.1.0").
 * Strips build metadata (+...) and complies with SemVer 2.0.0.
 * Returns:
 *  1 if v1 > v2
 *  0 if v1 === v2
 * -1 if v1 < v2
 */
export function compareSemver(v1: string, v2: string): number {
  const cleanV1 = v1.trim().replace(/^[vV]/, '');
  const cleanV2 = v2.trim().replace(/^[vV]/, '');

  // Strip build metadata (+...) before comparing precedence
  const withoutMeta1 = cleanV1.split('+')[0] ?? '';
  const withoutMeta2 = cleanV2.split('+')[0] ?? '';

  const [main1, pre1] = withoutMeta1.split('-');
  const [main2, pre2] = withoutMeta2.split('-');

  const parts1 = (main1 || '').split('.').map((p) => parseInt(p, 10) || 0);
  const parts2 = (main2 || '').split('.').map((p) => parseInt(p, 10) || 0);

  const maxLength = Math.max(parts1.length, parts2.length, 3);
  for (let i = 0; i < maxLength; i++) {
    const p1 = parts1[i] ?? 0;
    const p2 = parts2[i] ?? 0;
    if (p1 > p2) return 1;
    if (p1 < p2) return -1;
  }

  // Pre-release versions have lower precedence than normal releases (Semver 2.0.0)
  if (!pre1 && pre2) return 1; // v1 has no pre-release (higher)
  if (pre1 && !pre2) return -1; // v1 has pre-release (lower)
  if (pre1 && pre2) {
    return comparePreRelease(pre1, pre2);
  }

  return 0;
}

/**
 * Determine if an update is available based on versionCode and semver.
 */
export function isUpdateAvailable(
  currentVersion: string,
  currentVersionCode: number,
  manifest: UpdateManifest
): boolean {
  if (manifest.versionCode > 0 && currentVersionCode > 0) {
    if (manifest.versionCode > currentVersionCode) return true;
    if (manifest.versionCode < currentVersionCode) return false;
    // Equal versionCode, fallback to semver check
    return compareSemver(manifest.version, currentVersion) > 0;
  }
  return compareSemver(manifest.version, currentVersion) > 0;
}

/**
 * Validate and sanitize update manifest payload.
 */
export function validateManifest(data: unknown): UpdateManifest | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return null;
  }

  const raw = data as Record<string, unknown>;

  if (typeof raw.version !== 'string' || !raw.version.trim()) {
    return null;
  }

  const versionCode = parseValidVersionCode(raw.versionCode);
  if (versionCode === null) {
    return null;
  }

  const apkUrl = typeof raw.apkUrl === 'string' ? raw.apkUrl.trim() : '';
  if (!isAllowedUpdateUrl(apkUrl)) {
    return null;
  }

  let apks: Record<string, ManifestApkEntry | string> | undefined = undefined;
  if (raw.apks && typeof raw.apks === 'object' && !Array.isArray(raw.apks)) {
    const sanitizedApks: Record<string, ManifestApkEntry | string> = {};
    for (const [key, val] of Object.entries(raw.apks as Record<string, unknown>)) {
      if (!val) continue;
      const normalizedKey = key.trim().toLowerCase();
      if (!normalizedKey || FORBIDDEN_MAP_KEYS.has(normalizedKey)) {
        return null;
      }
      if (typeof val === 'string') {
        const trimmed = val.trim();
        if (!isAllowedUpdateUrl(trimmed)) {
          return null;
        }
        sanitizedApks[normalizedKey] = trimmed;
      } else if (typeof val === 'object' && val !== null) {
        const entryObj = val as Record<string, unknown>;
        if (typeof entryObj.url !== 'string') {
          return null;
        }
        const trimmedUrl = entryObj.url.trim();
        if (!isAllowedUpdateUrl(trimmedUrl)) {
          return null;
        }
        sanitizedApks[normalizedKey] = {
          url: trimmedUrl,
          sha256: typeof entryObj.sha256 === 'string' ? entryObj.sha256.trim() : undefined,
          size:
            typeof entryObj.size === 'number' && Number.isFinite(entryObj.size) && entryObj.size > 0
              ? entryObj.size
              : undefined,
        };
      } else {
        return null;
      }
    }
    if (Object.keys(sanitizedApks).length > 0) {
      apks = sanitizedApks;
    }
  }

  return {
    version: raw.version.trim(),
    versionCode,
    apkUrl,
    apks,
    releaseNotes: typeof raw.releaseNotes === 'string' ? raw.releaseNotes.trim() : '',
    sha256: typeof raw.sha256 === 'string' ? raw.sha256.trim() : '',
    mandatory: Boolean(raw.mandatory),
    publishedAt:
      typeof raw.publishedAt === 'string' && raw.publishedAt.trim()
        ? raw.publishedAt.trim()
        : new Date().toISOString(),
  };
}

/**
 * Detect CPU architectures supported by the current device in preference order.
 * - Primary: Native KuroDeviceControls module exposing Build.SUPPORTED_ABIS
 * - Secondary: Platform.constants (supportedAbis, SUPPORTED_ABIS, or architecture heuristics)
 * - Fallback: process.env.TEST_DEVICE_ABI for testing or empty list (falls back to universal)
 */
export function getDeviceSupportedAbis(): string[] {
  // 1. KuroDeviceControls native module
  try {
    const nativeAbis = KuroDeviceControls?.getSupportedAbis?.();
    if (Array.isArray(nativeAbis) && nativeAbis.length > 0) {
      const normalized = nativeAbis
        .map((a) => String(a ?? '').trim().toLowerCase())
        .filter(Boolean);
      if (normalized.length > 0) {
        return normalized;
      }
    }
  } catch (err) {
    console.warn('[UpdaterService] KuroDeviceControls.getSupportedAbis error:', err);
  }

  // 2. Platform.constants (Android engine / properties)
  try {
    const pc = (Platform.constants || {}) as Record<string, any>;
    if (Array.isArray(pc.supportedAbis) && pc.supportedAbis.length > 0) {
      return pc.supportedAbis.map((a: string) => String(a).trim().toLowerCase());
    }
    if (Array.isArray(pc.SUPPORTED_ABIS) && pc.SUPPORTED_ABIS.length > 0) {
      return pc.SUPPORTED_ABIS.map((a: string) => String(a).trim().toLowerCase());
    }
    const arch = String(pc.cpuArchitecture || pc.arch || '').trim().toLowerCase();
    if (arch === 'arm64' || arch === 'aarch64') {
      return ['arm64-v8a', 'armeabi-v7a'];
    }
    if (arch === 'arm' || arch === 'armeabi' || arch === 'armv7' || arch === 'armv7l') {
      return ['armeabi-v7a'];
    }
    if (arch === 'x86_64' || arch === 'x64' || arch === 'amd64') {
      return ['x86_64'];
    }
    const fp = String(pc.Fingerprint || pc.Model || '').toLowerCase();
    if (fp && typeof fp === 'string') {
      if (fp.includes('x86_64')) {
        return ['x86_64', 'arm64-v8a', 'armeabi-v7a'];
      }
      if (fp.includes('x86')) {
        return ['x86', 'armeabi-v7a'];
      }
    }
  } catch {
    // Ignore error
  }

  // 3. Testing environment overrides
  if (typeof process !== 'undefined' && process.env?.TEST_DEVICE_ABI) {
    return process.env.TEST_DEVICE_ABI.split(',')
      .map((a: string) => a.trim().toLowerCase())
      .filter(Boolean);
  }

  return [];
}

const ABI_ALIASES: Record<string, string> = {
  aarch64: 'arm64-v8a',
  arm64: 'arm64-v8a',
  armv7: 'armeabi-v7a',
  armv7l: 'armeabi-v7a',
  arm: 'armeabi-v7a',
  armeabi: 'armeabi-v7a',
  x64: 'x86_64',
  amd64: 'x86_64',
};

/**
 * Select the optimal APK release asset for the current device:
 * 1. Iterates device supported ABIs in preference order (e.g. arm64-v8a, armeabi-v7a, x86_64)
 * 2. Matches against manifest.apks (with ABI aliases)
 * 3. Falls back to 'universal' in manifest.apks
 * 4. Falls back to manifest.apkUrl (fat universal APK for backward compatibility)
 */
export function selectApkForDevice(
  manifest: UpdateManifest,
  supportedAbis: string[] = getDeviceSupportedAbis()
): SelectedApk {
  const apks = manifest?.apks;

  const fallbackUniversal: SelectedApk = {
    url: manifest?.apkUrl || '',
    sha256: manifest?.sha256 || '',
    abi: 'universal',
  };

  if (!apks || typeof apks !== 'object' || Object.keys(apks).length === 0) {
    return fallbackUniversal;
  }

  const normalizeEntry = (entry: any, fallbackAbi: string): SelectedApk | null => {
    if (!entry) return null;
    if (typeof entry === 'string') {
      const url = entry.trim();
      return url
        ? {
            url,
            abi: fallbackAbi,
            sha256: fallbackAbi === 'universal' ? manifest?.sha256 : undefined,
          }
        : null;
    }
    if (typeof entry === 'object' && typeof entry.url === 'string') {
      const url = entry.url.trim();
      if (!url) return null;
      return {
        url,
        sha256:
          typeof entry.sha256 === 'string'
            ? entry.sha256.trim()
            : fallbackAbi === 'universal'
            ? manifest?.sha256
            : undefined,
        size: typeof entry.size === 'number' && entry.size > 0 ? entry.size : undefined,
        abi: fallbackAbi,
      };
    }
    return null;
  };

  // Match in order of device preference (including standard ABI aliases)
  const safeAbis = Array.isArray(supportedAbis) ? supportedAbis : [];
  for (const rawAbi of safeAbis) {
    if (!rawAbi || typeof rawAbi !== 'string') continue;
    const abi = rawAbi.trim().toLowerCase();
    const candidateKeys = [abi, ABI_ALIASES[abi]].filter(Boolean) as string[];
    for (const key of candidateKeys) {
      if (Object.prototype.hasOwnProperty.call(apks, key) && apks[key]) {
        const selected = normalizeEntry(apks[key], key);
        if (selected && selected.url) {
          return selected;
        }
      }
    }
  }

  // Fallback to 'universal' in apks map
  if (Object.prototype.hasOwnProperty.call(apks, 'universal') && apks['universal']) {
    const selected = normalizeEntry(apks['universal'], 'universal');
    if (selected && selected.url) {
      return selected;
    }
  }

  // Final fallback to manifest.apkUrl
  return fallbackUniversal;
}

/**
 * Calculate download progress percentage clamped between 0 and 100.
 */
export function calculateDownloadProgress(
  totalBytesWritten: number,
  totalBytesExpectedToWrite: number
): DownloadProgress {
  const written = Math.max(0, isFinite(totalBytesWritten) ? totalBytesWritten : 0);
  const expected = Math.max(0, isFinite(totalBytesExpectedToWrite) ? totalBytesExpectedToWrite : 0);

  let percentage = 0;
  if (expected > 0) {
    percentage = Math.min(100, Math.max(0, Math.round((written / expected) * 100)));
  }

  return {
    totalBytesWritten: written,
    totalBytesExpectedToWrite: expected,
    percentage,
  };
}

/**
 * Format bytes into human-readable string (KB, MB, GB).
 */
export function formatBytes(bytes: number, decimals = 1): string {
  if (!bytes || !isFinite(bytes) || bytes <= 0) return '0 B';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  const idx = Math.min(i, sizes.length - 1);
  return `${parseFloat((bytes / Math.pow(k, idx)).toFixed(dm))} ${sizes[idx]}`;
}

/**
 * Get the current app semver string.
 */
export function getCurrentAppVersion(): string {
  return (
    Constants.expoConfig?.version ||
    Constants.nativeAppVersion ||
    '1.0.0'
  );
}

/**
 * Get the current app versionCode integer.
 */
export function getCurrentAppVersionCode(): number {
  return (
    Constants.expoConfig?.android?.versionCode ||
    (Constants.nativeBuildVersion ? parseInt(Constants.nativeBuildVersion, 10) : 1) ||
    1
  );
}

/**
 * Resolve the active mobile update manifest URL.
 * Manifest URL is fixed from environment and always targets /mobile/manifest.json.
 * It cannot be modified in-app to prevent security misconfigurations.
 */
export function getManifestUrl(): string {
  const envUrl = process.env.EXPO_PUBLIC_UPDATE_MANIFEST_URL?.trim();
  if (envUrl && isAllowedUpdateUrl(envUrl)) {
    // Ensure the manifest URL strictly targets the mobile manifest
    if (envUrl.endsWith('/manifest.json') && !envUrl.endsWith('/mobile/manifest.json')) {
      return envUrl.replace(/\/manifest\.json$/, '/mobile/manifest.json');
    }
    return envUrl;
  }

  return DEFAULT_MANIFEST_URL;
}

/**
 * Resolve active OTA secret token if configured.
 */
export function getOtaToken(): string {
  const envToken = (
    process.env.EXPO_PUBLIC_OTA_TOKEN ||
    process.env['EXPO_PUBLIC_KURO-TV_SECRET_TOKEN'] ||
    process.env.EXPO_PUBLIC_KURO_TV_SECRET_TOKEN
  )?.trim();
  if (envToken) {
    return envToken;
  }
  return '';
}

class UpdaterServiceImpl {
  private activeDownloadResumable: FileSystem.DownloadResumable | null = null;
  private isDownloading = false;
  private isCancelRequested = false;

  getCurrentVersion(): string {
    return getCurrentAppVersion();
  }

  getCurrentVersionCode(): number {
    return getCurrentAppVersionCode();
  }

  /**
   * Check if a newer version is available.
   */
  async checkForUpdates(manifestUrlOverride?: string): Promise<UpdateCheckResult> {
    const currentVersion = getCurrentAppVersion();
    const currentVersionCode = getCurrentAppVersionCode();
    let url = manifestUrlOverride || getManifestUrl();
    if (!url || typeof url !== 'string') {
      url = DEFAULT_MANIFEST_URL;
    }

    if (!isAllowedUpdateUrl(url)) {
      return {
        isUpdateAvailable: false,
        currentVersion,
        currentVersionCode,
        error: 'URL manifest non valido o schema non consentito',
      };
    }

    const token = getOtaToken();

    const headers: Record<string, string> = {
      Accept: 'application/json',
      'Cache-Control': 'no-cache',
    };

    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
      headers['X-OTA-Token'] = token;
    }

    // Strip any ?token= query param when sending header auth and insert cache buster before any #fragment
    const parsedManifestUrl = new URL(url.trim());
    if (token) {
      stripTokenQueryParams(parsedManifestUrl);
    }
    parsedManifestUrl.searchParams.set('_t', String(Date.now()));
    url = parsedManifestUrl.toString();

    try {
      const response = await axios.get(url, {
        timeout: 8000,
        headers,
      });

      const manifest = validateManifest(response.data);
      if (!manifest) {
        return {
          isUpdateAvailable: false,
          currentVersion,
          currentVersionCode,
          error: 'Manifest non valido o corrotto',
        };
      }

      const available = isUpdateAvailable(currentVersion, currentVersionCode, manifest);
      const selectedApk = selectApkForDevice(manifest);

      return {
        isUpdateAvailable: available,
        currentVersion,
        currentVersionCode,
        manifest,
        selectedApk,
      };
    } catch (error: any) {
      console.warn('[UpdaterService] Failed to check for updates:', error?.message || error);
      return {
        isUpdateAvailable: false,
        currentVersion,
        currentVersionCode,
        error: error?.message || 'Impossibile verificare gli aggiornamenti',
      };
    }
  }

  /**
   * Download the APK to local app cache and track progress.
   */
  async downloadApk(
    manifest: UpdateManifest,
    onProgress?: DownloadProgressCallback
  ): Promise<string> {
    if (this.isDownloading || this.activeDownloadResumable) {
      throw new Error('Un download di aggiornamento è già in corso');
    }

    this.isDownloading = true;
    this.isCancelRequested = false;
    try {
      if (!manifest || typeof manifest !== 'object' || !manifest.version) {
        throw new Error('Manifest di aggiornamento non valido o mancante');
      }

      const cacheDir = FileSystem.cacheDirectory || FileSystem.documentDirectory;
      if (!cacheDir) {
        throw new Error('Directory cache non disponibile per il download');
      }

      const selectedApk = selectApkForDevice(manifest);
      let finalApkUrl = (selectedApk?.url || manifest?.apkUrl || '').trim();
      if (!finalApkUrl || !isAllowedUpdateUrl(finalApkUrl)) {
        throw new Error('URL del pacchetto APK non disponibile o schema non consentito');
      }

      const safeVersion = sanitizeFilenameSegment(manifest.version, 'version');
      const numericCode = parseValidVersionCode(manifest.versionCode);
      if (numericCode === null) {
        throw new Error('versionCode di aggiornamento non valido');
      }
      const safeVersionCode = sanitizeFilenameSegment(String(numericCode), 'versionCode');
      const targetAbiSuffix =
        selectedApk.abi && selectedApk.abi !== 'universal'
          ? `-${sanitizeFilenameSegment(selectedApk.abi, 'abi')}`
          : '';

      const cleanCacheDir = cacheDir.endsWith('/') ? cacheDir : `${cacheDir}/`;
      const filename = `kurotv-v${safeVersion}-${safeVersionCode}${targetAbiSuffix}.apk`;
      if (
        !/^[a-zA-Z0-9._-]+$/.test(filename) ||
        filename.includes('..') ||
        filename.includes('/') ||
        filename.includes('\\')
      ) {
        throw new Error('Nome file APK risultante non valido');
      }
      const targetUri = `${cleanCacheDir}${filename}`;
      if (
        !targetUri.startsWith(cleanCacheDir) ||
        targetUri.slice(cleanCacheDir.length).includes('/')
      ) {
        throw new Error('Percorso file APK fuori dalla directory cache consentita');
      }

      try {
        // If a previous file exists, remove it first
        const fileInfo = await FileSystem.getInfoAsync(targetUri);
        if (fileInfo.exists) {
          await FileSystem.deleteAsync(targetUri, { idempotent: true });
        }
      } catch (err) {
        console.warn('[UpdaterService] Warning cleaning existing file:', err);
      }

      if (this.isCancelRequested) {
        throw new Error('Download aggiornamento annullato');
      }

      const token = getOtaToken();
      const downloadHeaders: Record<string, string> = {};
      if (token) {
        downloadHeaders['Authorization'] = `Bearer ${token}`;
        downloadHeaders['X-OTA-Token'] = token;
        // Strip ?token= rewritten by worker manifest responses so token travels in headers only
        const parsedApkUrl = new URL(finalApkUrl);
        stripTokenQueryParams(parsedApkUrl);
        finalApkUrl = parsedApkUrl.toString();
      }

      const downloadResumable = FileSystem.createDownloadResumable(
        finalApkUrl,
        targetUri,
        { headers: downloadHeaders },
        (downloadProgress) => {
          if (onProgress) {
            const progress = calculateDownloadProgress(
              downloadProgress.totalBytesWritten,
              downloadProgress.totalBytesExpectedToWrite
            );
            onProgress(progress);
          }
        }
      );

      this.activeDownloadResumable = downloadResumable;

      let result: FileSystem.FileSystemDownloadResult | undefined;
      try {
        result = await downloadResumable.downloadAsync();
      } catch (downloadErr) {
        await deleteFileQuietly(targetUri, 'download error');
        throw downloadErr;
      } finally {
        this.activeDownloadResumable = null;
      }

      if (this.isCancelRequested) {
        if (result?.uri && result.uri !== targetUri) {
          await deleteFileQuietly(result.uri, 'cancelled download');
        }
        await deleteFileQuietly(targetUri, 'cancelled download');
        throw new Error('Download aggiornamento annullato');
      }

      if (!result || !result.uri) {
        await deleteFileQuietly(targetUri, 'empty download result');
        throw new Error('Download APK fallito');
      }

      if (
        typeof result.status === 'number' &&
        (!Number.isFinite(result.status) || result.status < 200 || result.status >= 300)
      ) {
        await deleteFileQuietly(result.uri, 'invalid HTTP response');
        throw new Error(`Download APK fallito: risposta HTTP ${result.status}`);
      }

      const expectedSha256 = selectedApk?.sha256?.trim() || manifest?.sha256?.trim() || '';
      if (expectedSha256) {
        const isChecksumValid = await this.verifyApkChecksum(result.uri, expectedSha256);
        if (!isChecksumValid) {
          await deleteFileQuietly(result.uri, 'checksum failure');
          throw new Error(
            'Validazione checksum SHA-256 fallita: il file scaricato è corrotto o incompleto'
          );
        }
      }

      return result.uri;
    } finally {
      this.activeDownloadResumable = null;
      this.isDownloading = false;
      this.isCancelRequested = false;
    }
  }

  /**
   * Verify SHA-256 checksum of a downloaded APK file using native streaming hashing.
   * Fail-closed whenever expectedSha256 is provided and verification cannot be completed.
   */
  async verifyApkChecksum(fileUri: string, expectedSha256?: string): Promise<boolean> {
    if (!expectedSha256 || !expectedSha256.trim()) {
      return true;
    }

    const cleanExpected = expectedSha256.trim().toLowerCase();
    if (!SHA256_HEX_REGEX.test(cleanExpected)) {
      console.warn('[UpdaterService] Invalid expected SHA-256 format');
      return false;
    }

    if (!fileUri || typeof fileUri !== 'string' || !fileUri.trim()) {
      console.warn('[UpdaterService] Missing file URI for SHA-256 verification');
      return false;
    }

    const computeSha256 = KuroDeviceControls?.computeFileSha256;
    if (typeof computeSha256 !== 'function') {
      console.warn(
        '[UpdaterService] Native streaming SHA-256 verifier unavailable; rejecting APK (fail-closed)'
      );
      return false;
    }

    try {
      const computed = await computeSha256.call(KuroDeviceControls, fileUri);
      if (typeof computed !== 'string') {
        console.warn('[UpdaterService] Native SHA-256 verifier returned non-string result');
        return false;
      }
      const cleanComputed = computed.trim().toLowerCase();
      if (!SHA256_HEX_REGEX.test(cleanComputed)) {
        console.warn('[UpdaterService] Native SHA-256 verifier returned invalid digest format');
        return false;
      }
      return cleanComputed === cleanExpected;
    } catch (err) {
      console.warn('[UpdaterService] Failed to compute or verify SHA-256 checksum (fail-closed):', err);
      return false;
    }
  }

  /**
   * Cancel active download if running.
   */
  async cancelDownload(): Promise<void> {
    if (this.isDownloading) {
      this.isCancelRequested = true;
    }
    const resumable = this.activeDownloadResumable;
    this.activeDownloadResumable = null;
    if (resumable) {
      try {
        await resumable.pauseAsync();
      } catch (err) {
        console.warn('[UpdaterService] Error pausing download:', err);
      }
    }
  }

  /**
   * Launch native Android Package Installer for Leanback TV via ACTION_VIEW Intent.
   */
  async installApk(fileUri: string): Promise<boolean> {
    if (!fileUri) {
      return false;
    }

    if (Platform.OS !== 'android') {
      console.warn('[UpdaterService] Installazione APK supportata solo su piattaforma Android');
      return false;
    }

    try {
      let contentUri = fileUri;
      if (fileUri.startsWith('file://')) {
        contentUri = await FileSystem.getContentUriAsync(fileUri);
      }

      // Flags:
      // FLAG_GRANT_READ_URI_PERMISSION = 0x00000001 (1)
      // FLAG_ACTIVITY_NEW_TASK = 0x10000000 (268435456)
      const flags = 268435456 | 1;

      await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
        data: contentUri,
        type: 'application/vnd.android.package-archive',
        flags,
      });

      return true;
    } catch (error) {
      console.error('[UpdaterService] Errore avvio installazione nativa:', error);
      return false;
    }
  }
}

export const UpdaterService = new UpdaterServiceImpl();
