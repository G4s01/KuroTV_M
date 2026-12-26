import { runPlatformAndUiTests } from './core/01-platform-and-ui.test';
import { runHomeExploreDownloadsTests } from './core/02-home-explore-downloads.test';
import { runKuroSyncCoreTests } from './core/03-kurosync-core.test';
import { runPlayerUxAndScrubbingTests } from './core/04-player-ux-and-scrubbing.test';
import { runProfilesDeeplinksResilienceTests } from './core/05-profiles-deeplinks-resilience.test';

console.log('=== Inizio Test di Verifica KuroTV Mobile ===\n');

await runPlatformAndUiTests();
await runHomeExploreDownloadsTests();
await runKuroSyncCoreTests();
await runPlayerUxAndScrubbingTests();
await runProfilesDeeplinksResilienceTests();

console.log('\n==============================================');
console.log('🎉 TUTTI I TEST SONO PASSATI CON SUCCESSO! 🎉');
console.log('==============================================');
