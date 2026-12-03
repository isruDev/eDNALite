// Hotfix release gate for eDNALite v1 (release/v1, served at isru.dev/ednalite/v1/).
//
// The service worker (sw.js) caches every asset by a versioned CACHE_NAME.
// Because the fetch handler is cache-first, a changed file is NEVER re-served
// to an installed client unless CACHE_NAME changes. So the two mandatory steps
// before every release are: (1) tests are green, (2) CACHE_NAME is bumped.
//
// This script enforces both in one command:
//   npm run hotfix
// It runs the full test suite; only if it passes does it bump the cache
// version in sw.js (ednalite-m1-N), then prints the commit and tag steps.

import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { bumpCacheName } from './cache-name.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SW_PATH = join(ROOT, 'sw.js');

/**
 * Runs the full vitest suite, inheriting stdio so results stream to the console.
 *
 * @returns {void}
 * @throws {Error} If the test process exits non-zero (execSync throws).
 * @remarks Uses `npm test` (vitest run) so this stays in sync with the canonical
 * test command; the thrown error is caught by the caller to abort the release.
 */
function runTests() {
  execSync('npm test', { cwd: ROOT, stdio: 'inherit' });
}

/**
 * Bumps CACHE_NAME in sw.js on disk.
 *
 * @returns {{ from: string, to: string }} The previous and new cache names.
 * @throws {Error} If sw.js has no `ednalite-m1-N` CACHE_NAME (see cache-name.mjs).
 */
function bumpSwFile() {
  const { source, from, to } = bumpCacheName(readFileSync(SW_PATH, 'utf8'));
  writeFileSync(SW_PATH, source);
  return { from, to };
}

/**
 * Orchestrates the hotfix gate: tests first, then cache bump, then next steps.
 *
 * @returns {void}
 */
function main() {
  console.log('\n[hotfix] Running test suite before release...\n');
  try {
    runTests();
  } catch {
    console.error('\n[hotfix] ABORTED: tests failed. Cache version NOT bumped. Fix tests, then re-run.\n');
    process.exit(1);
  }

  const { from, to } = bumpSwFile();
  console.log(`\n[hotfix] Tests green. Cache bumped ${from} -> ${to}.`);
  console.log('[hotfix] Next: commit the fix + sw.js together on release/v1, then tag and push:');
  console.log('           git add -A');
  console.log(`           git commit -m "fix: <what you fixed> (${to})"`);
  console.log('           git push origin release/v1');
  console.log('           git tag v1.X.Y        (next patch number)');
  console.log('           git push origin v1.X.Y');
  console.log('[hotfix] Then publish a GitHub release for the tag (docs/deploy.md); that deploys isru.dev.\n');
}

main();
