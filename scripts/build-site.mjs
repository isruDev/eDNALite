// npm run build:site -> dist/ for the isru.dev/ednalite Worker. See docs/deploy.md.
// Builds every major from its vN-prod branch, else its newest release tag;
// the working tree is not used.

import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { buildSite } from './site/build.mjs';
import { describeSkipped, describeSource } from './site/sources.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Builds dist/ and prints the source (branch or tag) of each major and every skipped major.
 *
 * @returns {void}
 * @remarks Exits with code 1 and an actionable message on any build error.
 * A skipped major is a warning here; the guard (npm run guard:site) stops the
 * deploy if that major is live.
 */
function main() {
  try {
    const { majors, skipped, fileCount } = buildSite({ repoDir: ROOT, outDir: join(ROOT, 'dist') });
    for (const source of majors) console.log(`[build:site] ${describeSource(source)}`);
    for (const major of skipped) console.warn(`[build:site] WARNING: ${describeSkipped(major)}`);
    console.log(`[build:site] ${fileCount} app files + index.html, versions.json, _headers in dist/`);
  } catch (error) {
    console.error(`[build:site] FAILED: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}

main();
