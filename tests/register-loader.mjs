import { registerHooks } from 'node:module';
import { resolveSync, loadSync } from './test-loader.mjs';

registerHooks({
  resolve: resolveSync,
  load: loadSync,
});
