// Reads the list of files a version's service worker precaches. That list is
// exactly what the version needs to run, so it is also what gets deployed.

const PRECACHE_RE = /const PRECACHE_ASSETS\s*=\s*\[([\s\S]*?)\]/;
const STRING_RE = /'([^']*)'|"([^"]*)"/g;

/**
 * Converts one PRECACHE_ASSETS entry to a repo-relative file path.
 *
 * @param {string} entry - Entry as written in sw.js, for example './js/app.js' or './'.
 * @returns {string} Repo-relative path; './' becomes 'index.html'.
 * @throws {Error} If the entry is absolute, a URL, or leaves the app folder.
 */
function toRepoPath(entry) {
  const unsafe = entry.startsWith('/') || /^[a-z][a-z0-9+.-]*:/i.test(entry) || entry.split('/').includes('..');
  if (unsafe) {
    throw new Error(`PRECACHE_ASSETS entry "${entry}" is not a path inside the app folder. Use "./path".`);
  }
  const path = entry.replace(/^\.\//, '');
  return path === '' || path.endsWith('/') ? `${path}index.html` : path;
}

/**
 * Lists the files in a sw.js PRECACHE_ASSETS array as repo-relative paths.
 *
 * @param {string} swSource - Full text of sw.js.
 * @returns {string[]} Unique paths in list order, for example ['index.html', 'css/style.css'].
 * @throws {Error} If sw.js has no PRECACHE_ASSETS array, or an entry is unsafe (see toRepoPath).
 * @example
 * precachePaths("const PRECACHE_ASSETS = ['./', './a.js'];"); // ['index.html', 'a.js']
 */
export function precachePaths(swSource) {
  const block = PRECACHE_RE.exec(swSource);
  if (!block) {
    throw new Error('sw.js has no "const PRECACHE_ASSETS = [...]" array; the build cannot tell which files to ship.');
  }
  const paths = [...block[1].matchAll(STRING_RE)].map((m) => toRepoPath(m[1] ?? m[2]));
  return [...new Set(paths)];
}
