import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { runMalOauthAndClientTests } from './mal/01-oauth-and-client.test';
import { runMalMapperDiffAndAutosyncTests } from './mal/02-mapper-diff-and-autosync.test';
import { runMalStaticAndModesTests } from './mal/03-static-and-modes.test';
import { runMalSyncManagerParityTests } from './mal/04-syncmanager-parity.test';

export async function runMalVerificationTests(): Promise<void> {
  console.log('\n[38/38] Verifica Integrazione MyAnimeList (OAuth PKCE, Client, Mapper, Sync Diff, Auto-Sync Offline, Isolamento KuroSync & UI)...');

  await runMalOauthAndClientTests();
  await runMalMapperDiffAndAutosyncTests();
  await runMalStaticAndModesTests();
  await runMalSyncManagerParityTests();

  console.log('✓ Integrazione MyAnimeList (OAuth PKCE, Client, Mapper, Sync Diff, Auto-Sync Mode/Threshold, Profili KuroSync, Parità _kurosync_ref & UI) verificata con successo.');
}

const isEntryScript =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isEntryScript) {
  runMalVerificationTests()
    .then(() => {
      console.log('\n🎉 TUTTI I TEST MAL SONO PASSATI CON SUCCESSO! 🎉');
    })
    .catch((err) => {
      console.error('❌ Test MAL fallito:', err);
      process.exit(1);
    });
}
