// Builds the isru.dev asset tree (dist/) from release tags. See docs/deploy.md.

import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, isAbsolute } from 'node:path';
import { listTags, readBlob } from './git-blobs.mjs';
import { pickMajorTags } from './release-tags.mjs';
import { precachePaths } from './precache.mjs';
import { renderHeaders, renderIndexHtml, renderVersionsJson } from './render.mjs';

/**
 * @typedef {Object} BuildResult
 * @property {import('./release-tags.mjs').ReleaseTag[]} majors - The tag each major was built from.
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
 * Copies one major's sw.js and every precached file from its tag into outDir/ednalite/vN/.
 *
 * @param {string} repoDir - Repository folder.
 * @param {import('./release-tags.mjs').ReleaseTag} release - The major's tag.
 * @param {string} outDir - Output folder.
 * @returns {number} Number of files written.
 * @throws {Error} If the tag lacks sw.js or any precached file.
 */
function buildMajor(repoDir, release, outDir) {
  const majorDir = join(outDir, 'ednalite', `v${release.major}`);
  const sw = readBlob(repoDir, release.tag, 'sw.js');
  const paths = [...new Set(['sw.js', ...precachePaths(sw.toString('utf8'))])];
  for (const path of paths) {
    writeFileDeep(join(majorDir, path), path === 'sw.js' ? sw : readBlob(repoDir, release.tag, path));
  }
  return paths.length;
}

/**
 * Builds the complete isru.dev/ednalite asset tree from the repository's release tags.
 *
 * @param {{ repoDir: string, outDir: string }} options - repoDir: the git repository
 *   (tags must be fetched); outDir: output folder, deleted and recreated.
 * @returns {BuildResult} The tags used and the number of app files written.
 * @throws {Error} If there are no release tags, a tag lacks a precached file,
 *   or outDir contains the repository.
 * @remarks Output: outDir/_headers, outDir/ednalite/{index.html,versions.json},
 * outDir/ednalite/vN/... for each major. Files come from git objects, so
 * uncommitted changes and the current branch never affect the build.
 * @example
 * buildSite({ repoDir: '.', outDir: 'dist' }).majors.map((m) => m.tag); // ['v1.1.0', 'v2.0.0']
 */
export function buildSite({ repoDir, outDir }) {
  const majors = pickMajorTags(listTags(repoDir));
  if (majors.length === 0) {
    throw new Error('No release tags (vMAJOR.MINOR.PATCH) found. Run "git fetch --tags", or create one: git tag v1.1.0');
  }
  clearOutDir(outDir, repoDir);
  let fileCount = 0;
  for (const release of majors) fileCount += buildMajor(repoDir, release, outDir);
  writeFileDeep(join(outDir, 'ednalite', 'index.html'), renderIndexHtml(majors));
  writeFileDeep(join(outDir, 'ednalite', 'versions.json'), renderVersionsJson(majors));
  writeFileDeep(join(outDir, '_headers'), renderHeaders(majors));
  return { majors, fileCount };
}
