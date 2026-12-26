#!/usr/bin/env node
/**
 * KuroTV Mobile - Cloudflare R2 Storage Cleanup Tool
 *
 * Scans the shared Cloudflare R2 bucket (default: 'kuro-tv') and purges ONLY
 * stale mobile APKs under the isolated `mobile/` prefix.
 *
 * Strictly protects:
 * - tv/* (all Android TV releases, manifests, and backups)
 * - desktop/* (all Desktop releases, manifests, signatures, and backups)
 * - manifest.json, latest.apk (root legacy aliases)
 * - mobile/manifest.json, mobile/latest.apk (canonical mobile release)
 * - secure-backups/, tv/secure-backups/, mobile/secure-backups/, desktop/secure-backups/
 *
 * Usage:
 *   node scripts/clean-r2-old-versions.mjs [--dry-run] [--yes] [bucket-name]
 */

import fs from 'fs';
import path from 'path';
import https from 'https';
import { URL, pathToFileURL } from 'url';
import readline from 'readline';

function loadEnvFile(envPath) {
  if (!fs.existsSync(envPath)) return;
  try {
    const content = fs.readFileSync(envPath, 'utf8');
    for (const rawLine of content.split('\n')) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eqIdx = line.indexOf('=');
      if (eqIdx === -1) continue;
      const key = line.slice(0, eqIdx).trim();
      let val = line.slice(eqIdx + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (!process.env[key]) {
        process.env[key] = val;
      }
    }
  } catch {
    // Ignore read errors
  }
}

const rootDir = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
loadEnvFile(path.join(rootDir, '.env.local'));
loadEnvFile(path.join(rootDir, '.env'));

const args = process.argv.slice(2);
const isDryRun = args.includes('--dry-run');
const autoConfirm = args.includes('--yes') || args.includes('-y');
const targetBucketsFromArgs = args.filter(a => !a.startsWith('-'));

const privateBucket = process.env.R2_PRIVATE_BUCKET_NAME || 'kuro-tv';

const bucketsToClean = targetBucketsFromArgs.length > 0
  ? targetBucketsFromArgs
  : [privateBucket].filter(Boolean);

export const PROTECTED_KEYS = new Set([
  'manifest.json',
  'latest.apk',
  'tv/manifest.json',
  'tv/latest-arm64-v8a.apk',
  'tv/latest-armeabi-v7a.apk',
  'tv/latest-x86_64.apk',
  'mobile/manifest.json',
  'mobile/latest.apk',
  'desktop/latest.json',
  'desktop/manifest.json',
]);

export function isDeletableOldVersion(key) {
  if (typeof key !== 'string' || key.length === 0) return false;
  if (PROTECTED_KEYS.has(key)) return false;
  if (
    key.includes('..') ||
    key.includes('\\') ||
    key.includes('\0') ||
    /(^|\/)secure-backups(\/|$)/i.test(key) ||
    key.startsWith('secure-backups/') ||
    key.startsWith('tv/secure-backups/') ||
    key.startsWith('mobile/secure-backups/') ||
    key.startsWith('desktop/secure-backups/') ||
    key.startsWith('tv/') ||
    key.startsWith('desktop/')
  ) {
    return false;
  }

  // Only inspect stale mobile artifacts directly under mobile/ (never delete TV or Desktop releases)
  if (!key.startsWith('mobile/')) return false;

  if (/^mobile\/kurotv-mobile-v[^/]*\.apk$/i.test(key)) return true;
  if (/^mobile\/app-[^/]*\.apk$/i.test(key)) return true;
  if (/^mobile\/latest-[^/]*\.apk$/i.test(key)) return true;

  return false;
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function listBucketObjects(bucket) {
  const accountId = process.env.R2_ACCOUNT_ID || process.env.CLOUDFLARE_ACCOUNT_ID;
  const apiToken = process.env.CLOUDFLARE_API_TOKEN || process.env.CF_API_TOKEN;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  const endpoint = process.env.R2_ENDPOINT_URL || (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : '');

  // Strategy 1: Cloudflare REST API v4 (preferred when CLOUDFLARE_API_TOKEN is available, zero external dependencies)
  if (accountId && apiToken) {
    try {
      const items = [];
      let cursor = undefined;
      const seenCursors = new Set();

      do {
        const targetUrl = new URL(`https://api.cloudflare.com/client/v4/accounts/${accountId}/r2/buckets/${encodeURIComponent(bucket)}/objects`);
        if (cursor) {
          targetUrl.searchParams.set('cursor', cursor);
        }

        const res = await new Promise((resolve, reject) => {
          https.get(targetUrl, {
            headers: {
              Authorization: `Bearer ${apiToken}`,
              'User-Agent': 'KuroTV-R2-Cleaner',
            },
          }, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
              if (res.statusCode >= 200 && res.statusCode < 300) {
                try { resolve(JSON.parse(data)); } catch (e) { reject(e); }
              } else {
                reject(new Error(`HTTP ${res.statusCode}: ${data}`));
              }
            });
          }).on('error', reject);
        });

        const rawItems = res.result || [];
        for (const obj of rawItems) {
          if (obj && typeof obj.key === 'string') {
            items.push({ key: obj.key, size: obj.size || 0 });
          }
        }

        const resultInfo = res.result_info || {};
        const isTruncated = Boolean(resultInfo.is_truncated || resultInfo.truncated);
        const nextCursor = typeof resultInfo.cursor === 'string' && resultInfo.cursor.length > 0
          ? resultInfo.cursor
          : undefined;

        if (isTruncated && nextCursor && !seenCursors.has(nextCursor)) {
          seenCursors.add(nextCursor);
          cursor = nextCursor;
        } else {
          cursor = undefined;
        }
      } while (cursor);

      return { source: 'cf-api', items, accountId, apiToken };
    } catch (err) {
      console.warn(`[Cleanup] Cloudflare API list failed for '${bucket}': ${err.message}. Trying S3 fallback...`);
    }
  }

  // Strategy 2: S3 SDK fallback
  if (accessKeyId && secretAccessKey && endpoint) {
    try {
      const { S3Client, ListObjectsV2Command } = await import('@aws-sdk/client-s3');
      const s3 = new S3Client({
        region: 'auto',
        endpoint,
        forcePathStyle: true,
        credentials: { accessKeyId, secretAccessKey },
      });

      const items = [];
      let continuationToken = undefined;
      do {
        const cmd = new ListObjectsV2Command({
          Bucket: bucket,
          ContinuationToken: continuationToken,
        });
        const res = await s3.send(cmd);
        if (res.Contents) {
          for (const item of res.Contents) {
            if (item.Key) {
              items.push({ key: item.Key, size: item.Size || 0 });
            }
          }
        }
        continuationToken = res.NextContinuationToken;
      } while (continuationToken);

      return { source: 's3', items, s3 };
    } catch (err) {
      console.warn(`[Cleanup] S3 list failed for '${bucket}': ${err.message}`);
    }
  }

  return { source: 'none', items: [] };
}

async function deleteBucketObject(bucket, key, listContext) {
  if (listContext.source === 's3' && listContext.s3) {
    const { DeleteObjectCommand } = await import('@aws-sdk/client-s3');
    await listContext.s3.send(new DeleteObjectCommand({
      Bucket: bucket,
      Key: key,
    }));
    return;
  }

  if (listContext.source === 'cf-api') {
    const { accountId, apiToken } = listContext;
    const encodedKey = key.split('/').map(encodeURIComponent).join('/');
    const targetUrl = new URL(`https://api.cloudflare.com/client/v4/accounts/${accountId}/r2/buckets/${encodeURIComponent(bucket)}/objects/${encodedKey}`);

    await new Promise((resolve, reject) => {
      const req = https.request(targetUrl, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${apiToken}`,
          'User-Agent': 'KuroTV-R2-Cleaner',
        },
      }, (res) => {
        let data = '';
        res.on('data', chunk => data += chunk);
        res.on('end', () => {
          if (res.statusCode >= 200 && res.statusCode < 300) resolve();
          else reject(new Error(`HTTP ${res.statusCode}: ${data}`));
        });
      });
      req.on('error', reject);
      req.end();
    });
    return;
  }

  throw new Error(`Nessun client configurato per eliminare '${key}' da '${bucket}'`);
}

async function confirmPrompt(message) {
  if (autoConfirm) return true;
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  return new Promise((resolve) => {
    rl.question(`${message} [y/N]: `, (answer) => {
      rl.close();
      resolve(answer.trim().toLowerCase() === 'y' || answer.trim().toLowerCase() === 'yes');
    });
  });
}

async function main() {
  console.log('╔═══════════════════════════════════════════════════════════════════╗');
  console.log('║           KuroTV Cloudflare R2 Storage Cleanup Tool               ║');
  console.log('║       Rimozione Versioni Vecchie per Risparmiare Spazio           ║');
  console.log('╚═══════════════════════════════════════════════════════════════════╝\n');

  if (isDryRun) {
    console.log('🔍 MODALITÀ DRY-RUN ATTIVA: Nessun file verrà effettivamente eliminato.\n');
  }

  let totalDeletedCount = 0;
  let totalFreedBytes = 0;

  for (const bucket of bucketsToClean) {
    console.log(`📦 Scansione bucket '${bucket}'...`);
    const listResult = await listBucketObjects(bucket);

    if (listResult.source === 'none') {
      console.log(`⚠️  Impossibile elencare gli oggetti del bucket '${bucket}'. Verifica credenziali in .env.local o .env.\n`);
      continue;
    }

    const allObjects = listResult.items;
    const deletableObjects = allObjects.filter(item => isDeletableOldVersion(item.key));

    console.log(`  Totale oggetti nel bucket: ${allObjects.length}`);
    console.log(`  Versioni vecchie da eliminare: ${deletableObjects.length}`);

    if (deletableObjects.length === 0) {
      console.log(`  ✅ Il bucket '${bucket}' contiene già solo i file latest e il manifest. Nessun file da pulire.\n`);
      continue;
    }

    let bucketFreedBytes = 0;
    console.log('\n  File identificati per la rimozione:');
    for (const obj of deletableObjects) {
      bucketFreedBytes += obj.size;
      console.log(`   - 🗑️  ${obj.key.padEnd(45)} (${formatBytes(obj.size)})`);
    }
    console.log(`  Spazio totale recuperabile in '${bucket}': ${formatBytes(bucketFreedBytes)}\n`);

    if (isDryRun) {
      console.log(`  [DRY-RUN] Pulizia di '${bucket}' saltata.\n`);
      continue;
    }

    const confirmed = await confirmPrompt(`  Confermi l'eliminazione definitiva di questi ${deletableObjects.length} file da '${bucket}'?`);
    if (!confirmed) {
      console.log(`  Operazione annullata per '${bucket}'.\n`);
      continue;
    }

    console.log(`  Eliminazione in corso da '${bucket}'...`);
    for (const obj of deletableObjects) {
      if (!obj.key.startsWith('mobile/') || !isDeletableOldVersion(obj.key)) {
        console.error(`   ❌ Blocco sicurezza: chiave rifiutata '${obj.key}'`);
        continue;
      }
      try {
        await deleteBucketObject(bucket, obj.key, listResult);
        console.log(`   ✔ Eliminato: ${obj.key}`);
        totalDeletedCount++;
        totalFreedBytes += obj.size;
      } catch (err) {
        console.error(`   ❌ Errore durante l'eliminazione di ${obj.key}:`, err.message);
      }
    }
    console.log(`  ✅ Pulizia bucket '${bucket}' completata!\n`);
  }

  console.log('═══════════════════════════════════════════════════════════════════');
  if (isDryRun) {
    console.log('Simulazione completata.');
  } else {
    console.log(`Pulizia completata con successo!`);
    console.log(` - File eliminati: ${totalDeletedCount}`);
    console.log(` - Spazio totale liberato su Cloudflare R2: ${formatBytes(totalFreedBytes)}`);
  }
  console.log('═══════════════════════════════════════════════════════════════════');
}

const isDirectExecution = Boolean(
  process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url
);

if (isDirectExecution) {
  main().catch((err) => {
    console.error('\n❌ Errore irreversibile:', err.message || err);
    process.exit(1);
  });
}

