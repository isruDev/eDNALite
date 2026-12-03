// npm run build:site -> dist/ for the isru.dev/ednalite Worker. See docs/deploy.md.
// Builds every major from its newest release tag; the working tree is not used.

import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { buildSite } from './site/build.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Builds dist/ and prints which tag each major came from.
 *
 * @returns {void}
 * @remarks Exits with code 1 and an actionable message on any build error.
 */
function main() {
  try {
    const { majors, fileCount } = buildSite({ repoDir: ROOT, outDir: join(ROOT, 'dist') });
    for (const m of majors) console.log(`[build:site] /ednalite/v${m.major}/ <- ${m.tag}`);
    console.log(`[build:site] ${fileCount} app files + index.html, versions.json, _headers in dist/`);
  } catch (error) {
    console.error(`[build:site] FAILED: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}

main();
