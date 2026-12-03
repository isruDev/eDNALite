// Builds the isru.dev asset tree (dist/) from vN-prod branches and release
// tags. See docs/deploy.md.

import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, isAbsolute } from 'node:path';
import { listBranchRefs, listTags, readBlob } from './git-blobs.mjs';
import { pickSources } from './sources.mjs';
import { precachePaths } from './precache.mjs';
import { renderHeaders, renderIndexHtml, renderVersionsJson } from './render.mjs';

/**
 * @typedef {Object} BuildResult
 * @property {import('./sources.mjs').SiteSource[]} majors - The source each major was built from.
 * @property {number[]} skipped - Majors below the highest one that had no source and were not built.
 * @property {number} fileCount - Files written under ednalite/vN/ for all majors.
 */

/**
 * Writes a file, creating its parent folders.
 *
 * @param {string} path - Absolute file path.
 * @param {string|Buffer} content - File content.
 * @returns {void}
 */
function writeFileDeep(path, content) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

/**
 * Deletes the output folder, refusing any folder that contains the repository.
 *
 * @param {string} outDir - Output folder.
 * @param {string} repoDir - Repository folder.
 * @returns {void}
 * @throws {Error} If outDir is the repository or one of its parents.
 */
function clearOutDir(outDir, repoDir) {
  const fromOut = relative(resolve(outDir), resolve(repoDir));
  if (fromOut === '' || (!fromOut.startsWith('..') && !isAbsolute(fromOut))) {
    throw new Error(`Refusing to clear ${outDir}: it contains the repository. Use a separate output folder such as dist/.`);
  }
  rmSync(outDir, { recursive: true, force: true });
}

/**
 * Copies one major's sw.js and every precached file from its source into outDir/ednalite/vN/.
 *
 * @param {string} repoDir - Repository folder.
 * @param {import('./sources.mjs').SiteSource} source - The major's tag or branch.
 * @param {string} outDir - Output folder.
 * @returns {number} Number of files written.
 * @throws {Error} If the source lacks sw.js or any precached file.
 */
function buildMajor(repoDir, source, outDir) {
  const majorDir = join(outDir, 'ednalite', `v${source.major}`);
  const label = source.kind === 'tag' ? `Tag ${source.label}` : `Branch ${source.label} (${source.commit})`;
  const sw = readBlob(repoDir, source.ref, 'sw.js', label);
  const paths = [...new Set(['sw.js', ...precachePaths(sw.toString('utf8'))])];
  for (const path of paths) {
    writeFileDeep(join(majorDir, path), path === 'sw.js' ? sw : readBlob(repoDir, source.ref, path, label));
  }
  return paths.length;
}

/**
 * Builds the complete isru.dev/ednalite asset tree from vN-prod branches and release tags.
 *
 * @param {{ repoDir: string, outDir: string }} options - repoDir: the git repository
 *   (tags and vN-prod branches must be fetched); outDir: output folder, deleted and recreated.
 * @returns {BuildResult} The source of each major, the skipped majors and the number of app files written.
 * @throws {Error} If there is no release tag and no vN-prod branch, a source
 *   lacks a precached file, or outDir contains the repository.
 * @remarks Per major: origin/vN-prod, else local vN-prod, else the newest
 * vN.*.* tag (sources.mjs). Output: outDir/_headers,
 * outDir/ednalite/{index.html,versions.json}, outDir/ednalite/vN/... for each
 * major. Files come from git objects, so uncommitted changes and the checked-out
 * branch never affect the build.
 * @example
 * buildSite({ repoDir: '.', outDir: 'dist' }).majors.map((m) => m.label); // ['v1.1.0', 'v2-prod']
 */
export function buildSite({ repoDir, outDir }) {
  const { sources: majors, skipped } = pickSources({ tags: listTags(repoDir), branches: listBranchRefs(repoDir) });
  if (majors.length === 0) {
    throw new Error('No release tags (vMAJOR.MINOR.PATCH) or vN-prod branches found. '
      + 'Run "git fetch --tags origin" and fetch the vN-prod branches, or create one: git tag v1.1.0');
  }
  clearOutDir(outDir, repoDir);
  let fileCount = 0;
  for (const source of majors) fileCount += buildMajor(repoDir, source, outDir);
  writeFileDeep(join(outDir, 'ednalite', 'index.html'), renderIndexHtml(majors));
  writeFileDeep(join(outDir, 'ednalite', 'versions.json'), renderVersionsJson(majors));
  writeFileDeep(join(outDir, '_headers'), renderHeaders(majors));
  return { majors, skipped, fileCount };
}
