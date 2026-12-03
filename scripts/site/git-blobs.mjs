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
 * @typedef {Object} BranchRef
 * @property {string} refname - Full ref name, for example 'refs/remotes/origin/v2-prod' or 'refs/heads/v2-prod'.
 * @property {string} commit - Full SHA of the commit the ref points at.
 * @property {string} shortCommit - Abbreviated SHA, for example 'a1b2c3d'.
 * @property {string} date - Committer date of that commit, YYYY-MM-DD.
 */

/**
 * Lists local branches and origin's remote-tracking branches with their tip commits.
 *
 * @param {string} repoDir - Path to the git repository.
 * @returns {BranchRef[]} One row per ref under refs/heads/ and refs/remotes/origin/.
 * @throws {Error} If git fails (not a repository, git missing).
 * @remarks Symbolic refs such as refs/remotes/origin/HEAD are included; callers
 * filter by name. Only fetched refs are visible: in CI, fetch the vN-prod
 * branches into refs/remotes/origin/ first (docs/deploy.md).
 * @example
 * listBranchRefs('.').filter((r) => r.refname.endsWith('/v2-prod'));
 */
export function listBranchRefs(repoDir) {
  const format = '%(refname)%09%(objectname)%09%(objectname:short=7)%09%(committerdate:short)';
  const out = execFileSync('git', ['for-each-ref', `--format=${format}`, 'refs/heads/', 'refs/remotes/origin/'], {
    cwd: repoDir, encoding: 'utf8',
  });
  return out.split('\n').filter(Boolean).map((line) => {
    const [refname, commit, shortCommit, date] = line.split('\t');
    return { refname, commit, shortCommit, date };
  });
}

/**
 * Returns the exact committed bytes of a file at a revision.
 *
 * @param {string} repoDir - Path to the git repository.
 * @param {string} tag - Tag, commit SHA or any revision to read from.
 * @param {string} path - Repo-relative path with forward slashes.
 * @param {string} [label] - Name of the source for error messages, for example
 *   'tag v1.1.0' or 'branch origin/v2-prod'; defaults to the revision.
 * @returns {Buffer} The file's bytes as stored in git.
 * @throws {Error} If the revision has no such file.
 * @remarks Uses `git cat-file blob`, not `git archive` or a checkout: archive
 * and checkout apply line-ending conversion (core.autocrlf, .gitattributes),
 * so a build on Windows would differ from a build on the CI runner and from
 * what GitHub Pages serves. Blobs are byte-identical everywhere.
 */
export function readBlob(repoDir, tag, path, label = tag) {
  try {
    return execFileSync('git', ['cat-file', 'blob', `${tag}:${path}`], {
      cwd: repoDir, maxBuffer: MAX_BLOB_BYTES, stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch {
    throw new Error(`${label} has no file ${path} (it is listed in that source's sw.js PRECACHE_ASSETS, or is sw.js itself). Fix the list on that branch, then push a new tag or branch commit.`);
  }
}
