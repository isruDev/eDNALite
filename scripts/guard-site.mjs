// npm run guard:site -> compares dist/ with the live site before a deploy.
// Fails when a major's files changed but its CACHE_NAME did not. See docs/deploy.md.

import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { checkCacheBump } from './site/cache-bump-guard.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const BASE_URL = (process.env.ISRU_BASE_URL ?? 'https://isru.dev').replace(/\/+$/, '');

/**
 * Runs the cache-bump guard on dist/ and exits non-zero when the deploy must stop.
 *
 * @returns {Promise<void>}
 * @remarks ISRU_BASE_URL overrides the live origin (default https://isru.dev).
 */
async function main() {
  try {
    const result = await checkCacheBump({ distDir: join(ROOT, 'dist'), baseUrl: BASE_URL });
    for (const note of result.notes) console.log(`[guard:site] ${note}`);
    for (const problem of result.problems) console.error(`[guard:site] STOP: ${problem}`);
    if (!result.ok) process.exit(1);
    console.log('[guard:site] OK to deploy.');
  } catch (error) {
    console.error(`[guard:site] FAILED: ${error instanceof Error ? error.message : String(error)}. Run npm run build:site first.`);
    process.exit(1);
  }
}

main();
