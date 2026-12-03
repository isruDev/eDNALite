// Reads tags and file contents straight from git objects.

import { execFileSync } from 'node:child_process';

const MAX_BLOB_BYTES = 64 * 1024 * 1024;

/**
 * Lists every tag name in a repository.
 *
 * @param {string} repoDir - Path to the git repository.
 * @returns {string[]} Tag names; empty if the repository has none.
 * @throws {Error} If git fails (not a repository, git missing).
 */
export function listTags(repoDir) {
  const out = execFileSync('git', ['tag', '--list'], { cwd: repoDir, encoding: 'utf8' });
  return out.split('\n').map((line) => line.trim()).filter(Boolean);
}

/**
 * Returns the exact committed bytes of a file at a tag.
 *
 * @param {string} repoDir - Path to the git repository.
 * @param {string} tag - Tag (or any revision) to read from.
 * @param {string} path - Repo-relative path with forward slashes.
 * @returns {Buffer} The file's bytes as stored in git.
 * @throws {Error} If the tag has no such file.
 * @remarks Uses `git cat-file blob`, not `git archive` or a checkout: archive
 * and checkout apply line-ending conversion (core.autocrlf, .gitattributes),
 * so a build on Windows would differ from a build on the CI runner and from
 * what GitHub Pages serves. Blobs are byte-identical everywhere.
 */
export function readBlob(repoDir, tag, path) {
  try {
    return execFileSync('git', ['cat-file', 'blob', `${tag}:${path}`], {
      cwd: repoDir, maxBuffer: MAX_BLOB_BYTES, stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch {
    throw new Error(`Tag ${tag} has no file ${path} (it is listed in that tag's sw.js PRECACHE_ASSETS, or is sw.js itself). Fix the list or the tag.`);
  }
}
