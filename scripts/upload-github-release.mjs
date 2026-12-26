#!/usr/bin/env node
import https from 'https';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { Transform } from 'stream';
import { execFileSync } from 'child_process';
import { URL, pathToFileURL } from 'url';

const MAX_UPLOAD_REDIRECTS = 5;

export function extractApkAbi(name) {
  if (typeof name !== 'string') return null;
  const match = name.match(/(?:^|[-_])(arm64-v8a|armeabi-v7a|x86_64|x86|universal)(?=[-_.]|\.apk$)/i);
  return match ? match[1].toLowerCase() : null;
}

export function isOlderBuildOfSameApkPattern(candidateName, targetAssetName) {
  if (typeof candidateName !== 'string' || typeof targetAssetName !== 'string') return false;
  if (!/^kurotv-v.*\.apk$/i.test(targetAssetName)) return false;
  if (!/^kurotv-v.*\.apk$/i.test(candidateName)) return false;
  const targetAbi = extractApkAbi(targetAssetName);
  const candidateAbi = extractApkAbi(candidateName);
  return candidateAbi === targetAbi;
}

export function resolveUploadRedirect(currentUrl, locationHeader, includeAuth) {
  const current = new URL(currentUrl);
  const next = new URL(locationHeader, currentUrl);
  if (next.protocol !== 'https:' && next.protocol !== 'http:') {
    throw new Error(`Protocollo redirect non consentito: ${next.protocol}`);
  }
  if (current.protocol === 'https:' && next.protocol === 'http:') {
    throw new Error(`Downgrade redirect da HTTPS a HTTP non consentito: ${next.href}`);
  }
  const sameOrigin = next.origin === current.origin;
  return {
    nextUrl: next.href,
    includeAuth: Boolean(includeAuth && sameOrigin),
  };
}

function getGitHubToken() {
  if (process.env.GH_TOKEN && process.env.GH_TOKEN.trim()) {
    return process.env.GH_TOKEN.trim();
  }
  if (process.env.GITHUB_TOKEN && process.env.GITHUB_TOKEN.trim()) {
    return process.env.GITHUB_TOKEN.trim();
  }
  try {
    const token = execFileSync('gh', ['auth', 'token'], {
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'ignore'],
    }).trim();
    if (token) return token;
  } catch {
    // fallback
  }
  return null;
}

function getRepoSlug() {
  if (process.env.GH_REPO && process.env.GH_REPO.trim()) {
    return process.env.GH_REPO.trim();
  }
  try {
    const slug = execFileSync('gh', ['repo', 'view', '--json', 'nameWithOwner', '-q', '.nameWithOwner'], {
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'ignore'],
    }).trim();
    if (slug) return slug;
  } catch {
    // fallback
  }
  try {
    const remote = execFileSync('git', ['config', '--get', 'remote.origin.url'], {
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'ignore'],
    }).trim();
    const match = remote.match(/[:/]([^/]+)\/([^/]+?)(?:\.git)?$/);
    if (match) return `${match[1]}/${match[2]}`;
  } catch {
    // fallback
  }
  return null;
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function renderProgressBar(uploaded, total, startTime) {
  const percentage = total > 0 ? Math.min(100, Math.floor((uploaded / total) * 100)) : 100;
  const barLength = 26;
  const filledLength = Math.round((barLength * percentage) / 100);
  const emptyLength = Math.max(0, barLength - filledLength);
  const bar = '█'.repeat(filledLength) + '░'.repeat(emptyLength);

  const elapsedSec = (Date.now() - startTime) / 1000;
  const speed = elapsedSec > 0 ? uploaded / elapsedSec : 0;
  const speedStr = `${formatBytes(speed)}/s`;
  const remainingSec = speed > 0 && uploaded < total ? Math.ceil((total - uploaded) / speed) : 0;
  const etaStr = remainingSec > 0 ? `ETA: ${remainingSec}s` : 'Completato';

  const output = `\r  [${bar}] ${percentage.toString().padStart(3)}% | ${formatBytes(uploaded)} / ${formatBytes(total)} | ${speedStr} | ${etaStr}`;
  process.stdout.write(output);
}

function apiRequest(targetUrl, method = 'GET', headers = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(targetUrl);
    const client = u.protocol === 'http:' ? http : https;
    const req = client.request({
      hostname: u.hostname,
      port: u.port,
      path: u.pathname + u.search,
      method: method,
      headers: {
        'User-Agent': 'KuroTV-Release-Script',
        ...headers,
      },
    }, (res) => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        resolve({
          statusCode: res.statusCode,
          headers: res.headers,
          body: body,
        });
      });
    });
    req.on('error', reject);
    req.end();
  });
}

async function getRelease(repo, releaseTag, token) {
  try {
    const args = ['release', 'view', ...(repo ? ['-R', repo] : []), releaseTag, '--json', 'id,uploadUrl,assets'];
    const output = execFileSync('gh', args, {
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'ignore'],
    }).trim();
    if (output) {
      return JSON.parse(output);
    }
  } catch {
    // fallback to REST API
  }

  const url = `https://api.github.com/repos/${repo}/releases/tags/${encodeURIComponent(releaseTag)}`;
  const res = await apiRequest(url, 'GET', {
    'Authorization': `Bearer ${token}`,
    'Accept': 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  });
  if (res.statusCode === 404) {
    throw new Error(`Release con tag '${releaseTag}' non trovata nel repository ${repo}.`);
  }
  if (res.statusCode < 200 || res.statusCode >= 300) {
    throw new Error(`Errore API GitHub (${res.statusCode}): ${res.body}`);
  }
  return JSON.parse(res.body);
}

async function deleteAsset(repo, releaseTag, targetAssetName, assetId, token) {
  try {
    const args = ['release', 'delete-asset', ...(repo ? ['-R', repo] : []), releaseTag, targetAssetName, '--yes'];
    execFileSync('gh', args, {
      stdio: ['pipe', 'pipe', 'ignore'],
    });
    return;
  } catch {
    // fallback to REST API
  }

  const url = `https://api.github.com/repos/${repo}/releases/assets/${assetId}`;
  const res = await apiRequest(url, 'DELETE', {
    'Authorization': `Bearer ${token}`,
    'Accept': 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  });
  if (res.statusCode !== 204 && res.statusCode !== 200) {
    console.warn(`\n[GitHub] Avviso: impossibile rimuovere asset esistente (status ${res.statusCode})`);
  }
}

export function uploadStream(
  targetUrl,
  targetFilePath,
  totalBytes,
  token,
  uploadContentType,
  redirectsRemaining = MAX_UPLOAD_REDIRECTS,
  includeAuth = true
) {
  return new Promise((resolve, reject) => {
    let u;
    try {
      u = new URL(targetUrl);
    } catch (err) {
      reject(err);
      return;
    }
    const client = u.protocol === 'http:' ? http : https;
    const startTime = Date.now();
    let uploadedBytes = 0;

    renderProgressBar(0, totalBytes, startTime);

    const fileStream = fs.createReadStream(targetFilePath);
    const progressStream = new Transform({
      transform(chunk, encoding, callback) {
        uploadedBytes += chunk.length;
        renderProgressBar(uploadedBytes, totalBytes, startTime);
        callback(null, chunk);
      },
    });

    const headers = {
      'User-Agent': 'KuroTV-Release-Script',
      'Accept': 'application/vnd.github+json',
      'Content-Type': uploadContentType,
      'Content-Length': totalBytes,
      'X-GitHub-Api-Version': '2022-11-28',
    };
    if (includeAuth && token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const req = client.request({
      hostname: u.hostname,
      port: u.port,
      path: u.pathname + u.search,
      method: 'POST',
      headers: headers,
    }, (res) => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        // Release the current file descriptor/request immediately once the server sends a final response
        if (!fileStream.destroyed) {
          fileStream.destroy();
        }
        if (!req.destroyed) {
          req.destroy();
        }

        // Handle potential 307, 308, or 302 redirect with hop limit and cross-origin Authorization stripping
        if ((res.statusCode === 307 || res.statusCode === 308 || res.statusCode === 302) && res.headers.location) {
          if (redirectsRemaining <= 0) {
            reject(new Error(`Troppi redirect durante il caricamento (limite: ${MAX_UPLOAD_REDIRECTS}).`));
            return;
          }
          let redirectTarget;
          try {
            redirectTarget = resolveUploadRedirect(targetUrl, res.headers.location, includeAuth);
          } catch (err) {
            reject(err);
            return;
          }
          uploadStream(
            redirectTarget.nextUrl,
            targetFilePath,
            totalBytes,
            token,
            uploadContentType,
            redirectsRemaining - 1,
            redirectTarget.includeAuth
          )
            .then(resolve)
            .catch(reject);
          return;
        }

        if (res.statusCode >= 200 && res.statusCode < 300) {
          renderProgressBar(totalBytes, totalBytes, startTime);
          try {
            resolve(body ? JSON.parse(body) : {});
          } catch (err) {
            reject(new Error(`Risposta JSON non valida dal server di upload (HTTP ${res.statusCode}): ${err.message}`));
          }
        } else {
          reject(new Error(`Caricamento fallito (HTTP ${res.statusCode}): ${body}`));
        }
      });
    });

    fileStream.on('error', (err) => {
      if (!req.destroyed) {
        req.destroy(err);
      }
      reject(err);
    });
    req.on('error', (err) => {
      if (!fileStream.destroyed) {
        fileStream.destroy();
      }
      reject(err);
    });
    fileStream.pipe(progressStream).pipe(req);
  });
}

async function main() {
  const [,, tag, filePath, customAssetName, contentTypeArg] = process.argv;

  if (!tag || !filePath) {
    console.error('Uso: node upload-github-release.mjs <tag> <filePath> [assetName] [contentType]');
    process.exit(1);
  }

  if (!fs.existsSync(filePath)) {
    console.error(`Errore: File non trovato ${filePath}`);
    process.exit(1);
  }

  const assetName = customAssetName || path.basename(filePath);
  const contentType = contentTypeArg || (assetName.endsWith('.apk') ? 'application/vnd.android.package-archive' : 'application/octet-stream');

  const token = getGitHubToken();
  if (!token) {
    throw new Error('Nessun token GitHub rilevato. Assicurati che "gh auth login" sia configurato o imposta GH_TOKEN.');
  }

  const repo = getRepoSlug();
  if (!repo) {
    throw new Error('Impossibile determinare il repository GitHub (owner/repo).');
  }

  const fileStat = fs.statSync(filePath);
  const totalBytes = fileStat.size;

  console.log(`[GitHub] Recupero dettagli release '${tag}' per ${repo}...`);
  const release = await getRelease(repo, tag, token);

  // Check if an asset with the same name already exists and remove it (clobber).
  // Also remove any older build code APKs for the same ABI (e.g. kurotv-v1.0.0-*-arm64-v8a.apk)
  // while preserving sibling ABI APKs if multi-ABI releases are ever uploaded.
  if (Array.isArray(release.assets)) {
    for (const existingAsset of release.assets) {
      const isExactMatch = existingAsset.name === assetName;
      const isOlderBuildOfSamePattern = isOlderBuildOfSameApkPattern(existingAsset.name, assetName);

      if (isExactMatch || isOlderBuildOfSamePattern) {
        console.log(`[GitHub] Rilevato asset da sovrascrivere/rimuovere: '${existingAsset.name}'. Rimozione in corso...`);
        let assetId = existingAsset.id;
        if (existingAsset.apiUrl) {
          const m = existingAsset.apiUrl.match(/\/assets\/(\d+)/);
          if (m && m[1]) {
            assetId = m[1];
          }
        }
        await deleteAsset(repo, tag, existingAsset.name, assetId, token);
        console.log(`[GitHub] Asset '${existingAsset.name}' rimosso con successo.`);
      }
    }
  }

  const rawUploadUrl = release.upload_url || release.uploadUrl;
  if (!rawUploadUrl) {
    throw new Error('La release non include un upload_url valido.');
  }

  const baseUploadUrl = rawUploadUrl.split('{')[0];
  const targetUploadUrl = `${baseUploadUrl}?name=${encodeURIComponent(assetName)}`;

  console.log(`[GitHub] Caricamento di '${assetName}' (${formatBytes(totalBytes)}) su release '${tag}'...`);
  await uploadStream(targetUploadUrl, filePath, totalBytes, token, contentType);
  console.log(`\n[GitHub] Caricamento completato con successo: ${assetName}`);
}

const isEntryScript =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isEntryScript) {
  main().catch((err) => {
    console.error('\n[GitHub] Errore durante il caricamento:', err.message || err);
    process.exit(1);
  });
}
