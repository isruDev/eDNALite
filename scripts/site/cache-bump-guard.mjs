// Cache-bump guard: stops a deploy that changes a version's files without a
// new CACHE_NAME. Installed apps serve files cache-first, so such a deploy
// would never reach them (the hotfix rule in CLAUDE.md, automated).

import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

/**
 * @typedef {Object} GuardResult
 * @property {boolean} ok - True when the deploy may go ahead.
 * @property {string[]} problems - Reasons to stop, one per major; empty when ok.
 * @property {string[]} notes - Information lines (new majors, bumped caches).
 */

/**
 * @typedef {(url: string, init?: { redirect?: string, cache?: string }) =>
 *   Promise<{ status: number, arrayBuffer: () => Promise<ArrayBuffer> }>} FetchLike
 */

const CACHE_NAME_RE = /const CACHE_NAME\s*=\s*['"]([^'"]+)['"]/;

/**
 * Returns the public URL a built file is served at.
 *
 * @param {string} baseUrl - Site origin without a trailing slash, for example 'https://isru.dev'.
 * @param {number} major - Major version.
 * @param {string} path - Path inside vN/ with forward slashes.
 * @returns {string} The URL; index.html maps to its folder URL because the
 *   Worker answers /index.html with a 307 (html_handling auto-trailing-slash).
 * @example
 * liveUrlFor('https://isru.dev', 2, 'index.html'); // 'https://isru.dev/ednalite/v2/'
 */
export function liveUrlFor(baseUrl, major, path) {
  const folder = `${baseUrl}/ednalite/v${major}/`;
  return path === 'index.html' || path.endsWith('/index.html')
    ? folder + path.slice(0, -'index.html'.length)
    : folder + path;
}

/**
 * Lists files below a folder as forward-slash relative paths.
 *
 * @param {string} dir - Folder to walk.
 * @returns {string[]} Relative file paths.
 */
function listFiles(dir) {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(dir, join(entry.parentPath ?? entry.path, entry.name)).split(sep).join('/'));
}

/**
 * Fetches a live file without following redirects.
 *
 * @param {FetchLike} fetchImpl - fetch or a stand-in.
 * @param {string} url - URL to fetch.
 * @returns {Promise<{ status: number, bytes: Buffer|null }>} Status, and the body when the status is 200.
 */
async function fetchLive(fetchImpl, url) {
  const response = await fetchImpl(url, { redirect: 'manual', cache: 'no-store' });
  if (response.status !== 200) return { status: response.status, bytes: null };
  return { status: 200, bytes: Buffer.from(await response.arrayBuffer()) };
}

/**
 * Explains a live response that is neither 200 nor 404.
 *
 * @param {string} url - The URL fetched.
 * @param {number} status - Its HTTP status.
 * @returns {string} An actionable problem line.
 */
function unreachable(url, status) {
  return `${url} answered ${status}, so the guard cannot compare files. A 302/303 usually means `
    + 'Cloudflare Access is blocking /ednalite (add the Bypass app, docs/deploy.md). Fix it, then re-run.';
}

/**
 * Checks one built major against the live site.
 *
 * @param {string} majorDir - dist/ednalite/vN folder.
 * @param {number} major - Major version.
 * @param {string} baseUrl - Site origin.
 * @param {FetchLike} fetchImpl - fetch or a stand-in.
 * @returns {Promise<{ problem?: string, note?: string }>} At most one problem or note.
 */
async function checkMajor(majorDir, major, baseUrl, fetchImpl) {
  const builtCache = CACHE_NAME_RE.exec(readFileSync(join(majorDir, 'sw.js'), 'utf8'))?.[1];
  if (!builtCache) return { problem: `v${major}: built sw.js has no CACHE_NAME; cannot check the cache bump.` };

  const swUrl = liveUrlFor(baseUrl, major, 'sw.js');
  const liveSw = await fetchLive(fetchImpl, swUrl);
  if (liveSw.status === 404) return { note: `v${major}: not live yet (first deploy of this major).` };
  if (liveSw.status !== 200) return { problem: `v${major}: ${unreachable(swUrl, liveSw.status)}` };

  const liveCache = CACHE_NAME_RE.exec(liveSw.bytes.toString('utf8'))?.[1];
  if (liveCache !== builtCache) {
    return { note: `v${major}: CACHE_NAME ${liveCache ?? '(none)'} -> ${builtCache}; changed files will reach installed apps.` };
  }

  const files = listFiles(majorDir);
  const live = await Promise.all(files.map((path) => fetchLive(fetchImpl, liveUrlFor(baseUrl, major, path))));
  const blocked = live.findIndex((r) => r.status !== 200 && r.status !== 404);
  if (blocked !== -1) {
    return { problem: `v${major}: ${unreachable(liveUrlFor(baseUrl, major, files[blocked]), live[blocked].status)}` };
  }
  const changed = files.filter((path, i) => !live[i].bytes || !live[i].bytes.equals(readFileSync(join(majorDir, path))));
  if (changed.length === 0) return { note: `v${major}: unchanged.` };
  return {
    problem: `v${major}: ${changed.join(', ')} differ from the live site but CACHE_NAME is still ${builtCache}. `
      + `Installed apps would keep the old files. On the v${major} branch run "npm run hotfix", commit, `
      + 'tag a new patch version and push the tag.',
  };
}

/**
 * Compares every built major in dist/ with the live site.
 *
 * @param {{ distDir: string, baseUrl: string, fetchImpl?: FetchLike }} options -
 *   distDir: build output (contains ednalite/vN/); baseUrl: live origin, for
 *   example 'https://isru.dev'; fetchImpl: defaults to global fetch.
 * @returns {Promise<GuardResult>} ok is false when any major changed files without a new CACHE_NAME
 *   or the live site could not be read.
 * @remarks A major whose live sw.js is 404 is new and always passes, so the
 * first deploy works. Redirects are not followed: a redirect means something
 * (usually Access) is in front of the files.
 * @example
 * const result = await checkCacheBump({ distDir: 'dist', baseUrl: 'https://isru.dev' });
 * if (!result.ok) process.exit(1);
 */
export async function checkCacheBump({ distDir, baseUrl, fetchImpl = fetch }) {
  const root = join(distDir, 'ednalite');
  const majors = readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && /^v\d+$/.test(entry.name))
    .map((entry) => Number(entry.name.slice(1)))
    .sort((a, b) => a - b);
  const results = await Promise.all(majors.map((m) => checkMajor(join(root, `v${m}`), m, baseUrl, fetchImpl)));
  const problems = results.flatMap((r) => (r.problem ? [r.problem] : []));
  const notes = results.flatMap((r) => (r.note ? [r.note] : []));
  return { ok: problems.length === 0, problems, notes };
}
