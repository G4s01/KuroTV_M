import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeletableOldVersion, PROTECTED_KEYS } from '../scripts/clean-r2-old-versions.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

let passed = 0;

function test(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`  PASS ${name}`);
}

console.log('\n=== R2 Cleanup, Release Pipeline & Worker Verification ===\n');

test('PROTECTED_KEYS explicitly contains root, TV, mobile, and desktop canonical files', () => {
  for (const key of [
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
  ]) {
    assert.equal(PROTECTED_KEYS.has(key), true, `Expected ${key} in PROTECTED_KEYS`);
    assert.equal(isDeletableOldVersion(key), false, `Protected key must never be deletable: ${key}`);
  }
});

test('never marks TV or Desktop assets for deletion', () => {
  const nonDeletable = [
    'tv/manifest.json',
    'tv/latest.apk',
    'tv/latest-arm64-v8a.apk',
    'tv/latest-armeabi-v7a.apk',
    'tv/latest-x86_64.apk',
    'tv/kurotv-v1.0.0.apk',
    'tv/app-release.apk',
    'tv/app-arm64-v8a-release.apk',
    'desktop/latest.json',
    'desktop/manifest.json',
    'desktop/latest-linux-x86_64.AppImage',
    'desktop/latest-windows-x64.exe',
    'desktop/KuroTV_1.0.0_amd64.deb',
    'desktop/KuroTV_1.0.0_x64-setup.exe.sig',
    'desktop/app-setup.msi',
    'desktop/latest-arm64-v8a.apk',
  ];

  for (const key of nonDeletable) {
    assert.equal(isDeletableOldVersion(key), false, `Cross-platform key must not be deletable: ${key}`);
  }
});

test('never marks root keys or secure-backups/ under any prefix for deletion', () => {
  const nonDeletable = [
    'manifest.json',
    'latest.apk',
    'latest-arm64-v8a.apk',
    'latest-armeabi-v7a.apk',
    'latest-x86_64.apk',
    'kurotv-v1.0.0.apk',
    'kurotv-mobile-v1.0.0.apk',
    'app-release.apk',
    'secure-backups/kurotv-release.keystore.enc',
    'secure-backups/latest-old.apk',
    'tv/secure-backups/kurotv-release.keystore.enc',
    'tv/secure-backups/app-backup.apk',
    'mobile/secure-backups/kurotv-release.keystore.enc',
    'mobile/secure-backups/signing-credentials.txt.enc',
    'mobile/secure-backups/.env.enc',
    'mobile/secure-backups/app-backup.apk',
    'mobile/secure-backups/latest-old.apk',
    'desktop/secure-backups/updater.key.enc',
    'mobile/nested/secure-backups/latest-old.apk',
    'mobile/SECURE-BACKUPS/app-old.apk',
  ];

  for (const key of nonDeletable) {
    assert.equal(isDeletableOldVersion(key), false, `Root or backup key must not be deletable: ${key}`);
  }
});

test('rejects malformed, nested, traversal, and non-string keys', () => {
  const invalidKeys: unknown[] = [
    '',
    null,
    undefined,
    'mobile/../tv/latest-arm64-v8a.apk',
    'mobile/app-foo/../tv/latest-arm64-v8a.apk',
    'mobile\\latest-old.apk',
    'mobile/latest-old.apk\0.txt',
    'mobile/subdir/latest-arm64-v8a.apk',
    'mobile/subdir/app-release.apk',
    'mobile/subdir/kurotv-mobile-v1.0.0.apk',
    'TV/latest-arm64-v8a.apk',
    'Mobile/latest-old.apk',
    'mobile/latest-arm64-v8a.apk.sig',
    'mobile/notes.txt',
    'mobile/manifest.json',
    'mobile/latest.apk',
  ];

  for (const key of invalidKeys) {
    assert.equal(isDeletableOldVersion(key), false, `Invalid/nested key must not be deletable: ${String(key)}`);
  }
});

test('marks only stale mobile APK artifacts directly under mobile/ for deletion', () => {
  const deletable = [
    'mobile/kurotv-mobile-v1.0.0.apk',
    'mobile/kurotv-mobile-v1.2.3-build-45.apk',
    'mobile/app-release.apk',
    'mobile/app-arm64-v8a-release.apk',
    'mobile/latest-arm64-v8a.apk',
    'mobile/latest-old.apk',
  ];

  for (const key of deletable) {
    assert.equal(isDeletableOldVersion(key), true, `Expected stale mobile APK to be deletable: ${key}`);
  }
});

test('build-release.sh targets only mobile/ on R2 and never deploys Worker', () => {
  const script = fs.readFileSync(path.join(rootDir, 'scripts/build-release.sh'), 'utf8');
  assert.equal(/wrangler\s+deploy/.test(script), false, 'build-release.sh must not run wrangler deploy');
  assert.equal(/upload-r2\.mjs"\s+"\$\{R2_PRIVATE_BUCKET_NAME\}"\s+"mobile\/latest\.apk"/.test(script), true);
  assert.equal(/upload-r2\.mjs"\s+"\$\{R2_PRIVATE_BUCKET_NAME\}"\s+"mobile\/manifest\.json"/.test(script), true);
  assert.equal(/upload-r2\.mjs"\s+"\$\{R2_PRIVATE_BUCKET_NAME\}"\s+"(tv\/|desktop\/|latest\.apk|manifest\.json)/.test(script), false);
  assert.equal(/r2 object put "\$\{R2_PRIVATE_BUCKET_NAME\}\/(tv\/|desktop\/|latest\.apk|manifest\.json)/.test(script), false);
  assert.equal(/clean-r2-old-versions\.mjs"\s+--yes\s+"\$\{R2_PRIVATE_BUCKET_NAME\}"/.test(script), true);
});

test('upload-r2.mjs validates keys against traversal and non-mobile writes to shared bucket', () => {
  const script = fs.readFileSync(path.join(rootDir, 'scripts/upload-r2.mjs'), 'utf8');
  assert.equal(script.includes("key.includes('..')"), true);
  assert.equal(script.includes("!key.startsWith('mobile/')"), true);
  assert.equal(/wrangler\s+deploy/.test(script), false);
});

console.log(`\nALL ${passed} R2 CLEANUP & RELEASE PIPELINE TESTS PASSED.`);
