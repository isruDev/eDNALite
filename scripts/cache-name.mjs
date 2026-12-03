// CACHE_NAME parsing for sw.js. Kept apart from hotfix.mjs so tests can import
// it without starting a release.

/** Matches the v1 (isru.dev) cache name line in sw.js: ednalite-m1-N. */
export const CACHE_NAME_RE = /const CACHE_NAME = '(ednalite-m1-)(\d+)';/;

/**
 * Returns sw.js source with the CACHE_NAME number raised by one.
 *
 * @param {string} source - Full text of sw.js.
 * @returns {{ source: string, from: string, to: string }} The new sw.js text and
 *   the previous and new cache names.
 * @throws {Error} If source has no CACHE_NAME of the form `ednalite-m1-N`
 *   (guards against a silent no-op after a format change).
 * @remarks Only the number changes; every other byte of sw.js stays the same.
 * @example
 * bumpCacheName("const CACHE_NAME = 'ednalite-m1-1';").to; // 'ednalite-m1-2'
 */
export function bumpCacheName(source) {
  const match = source.match(CACHE_NAME_RE);
  if (!match) {
    throw new Error(
      'Could not find CACHE_NAME (expected "ednalite-m1-N") in sw.js. ' +
      'Update scripts/cache-name.mjs if the sw.js format changed.'
    );
  }
  const [, prefix, versionStr] = match;
  const from = `${prefix}${versionStr}`;
  const to = `${prefix}${Number(versionStr) + 1}`;
  return { source: source.replace(CACHE_NAME_RE, `const CACHE_NAME = '${to}';`), from, to };
}
