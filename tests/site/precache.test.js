// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { precachePaths } from '../../scripts/site/precache.mjs';

/**
 * Builds a minimal sw.js source with the given PRECACHE_ASSETS entries.
 *
 * @param {string[]} entries - Quoted entries to place in the array.
 * @returns {string} sw.js source text.
 */
function swWith(entries) {
  return `const CACHE_NAME = 'x-1';\nconst PRECACHE_ASSETS = [\n${entries.map((e) => `  ${e},`).join('\n')}\n];\nself.x = 1;\n`;
}

describe('precachePaths', () => {
  it('lists repo-relative paths, mapping ./ to index.html once', () => {
    const source = swWith(["'./'", "'./index.html'", "'./css/style.css'", '"./lib/sql-wasm.wasm"']);
    expect(precachePaths(source)).toEqual(['index.html', 'css/style.css', 'lib/sql-wasm.wasm']);
  });

  it('fails when sw.js has no PRECACHE_ASSETS array', () => {
    expect(() => precachePaths('const CACHE_NAME = 1;')).toThrow(/PRECACHE_ASSETS/);
  });

  it('fails on a path that leaves the app folder or names another site', () => {
    expect(() => precachePaths(swWith(["'../secret.txt'"]))).toThrow(/\.\.\/secret\.txt/);
    expect(() => precachePaths(swWith(["'/abs.js'"]))).toThrow(/abs\.js/);
    expect(() => precachePaths(swWith(["'https://cdn.example/x.js'"]))).toThrow(/cdn\.example/);
  });
});
