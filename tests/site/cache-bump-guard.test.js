// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { checkCacheBump, liveUrlFor } from '../../scripts/site/cache-bump-guard.mjs';

const BASE = 'https://isru.dev';

/**
 * Writes one built major into a dist folder.
 *
 * @param {string} dist - dist folder.
 * @param {number} major - Major number.
 * @param {Record<string, string>} files - Path inside vN/ to content.
 * @returns {void}
 */
function writeMajor(dist, major, files) {
  for (const [path, content] of Object.entries(files)) {
    const full = join(dist, 'ednalite', `v${major}`, path);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, content);
  }
}

/**
 * Returns a fetch stand-in that serves a fixed map of URL to response.
 *
 * @param {Record<string, { status: number, body?: string }>} routes - URL to status and body.
 * @returns {(url: string) => Promise<{ status: number, arrayBuffer: () => Promise<ArrayBuffer> }>}
 *   A fetch-like function; unknown URLs answer 404.
 */
function fakeFetch(routes) {
  return async (url) => {
    const route = routes[url] ?? { status: 404, body: '' };
    const bytes = new TextEncoder().encode(route.body ?? '');
    return { status: route.status, arrayBuffer: async () => bytes.buffer };
  };
}

describe('liveUrlFor', () => {
  it('maps index.html to its folder URL and other files to their path', () => {
    expect(liveUrlFor(BASE, 2, 'index.html')).toBe('https://isru.dev/ednalite/v2/');
    expect(liveUrlFor(BASE, 2, 'js/app.js')).toBe('https://isru.dev/ednalite/v2/js/app.js');
  });
});

describe('checkCacheBump', () => {
  /** @type {string} */
  let dist;

  beforeEach(() => {
    dist = mkdtempSync(join(tmpdir(), 'guard-test-'));
    writeMajor(dist, 1, { 'sw.js': "const CACHE_NAME = 'ednalite-m1-1';", 'index.html': 'one', 'js/a.js': 'a' });
  });

  afterEach(() => {
    rmSync(dist, { recursive: true, force: true });
  });

  it('passes a major that is not live yet (first deploy)', async () => {
    const result = await checkCacheBump({ distDir: dist, baseUrl: BASE, fetchImpl: fakeFetch({}) });
    expect(result.ok).toBe(true);
    expect(result.notes.join(' ')).toMatch(/v1.*not live/);
  });

  it('passes when every file matches the live site', async () => {
    const fetchImpl = fakeFetch({
      [`${BASE}/ednalite/v1/sw.js`]: { status: 200, body: "const CACHE_NAME = 'ednalite-m1-1';" },
      [`${BASE}/ednalite/v1/`]: { status: 200, body: 'one' },
      [`${BASE}/ednalite/v1/js/a.js`]: { status: 200, body: 'a' },
    });
    expect((await checkCacheBump({ distDir: dist, baseUrl: BASE, fetchImpl })).ok).toBe(true);
  });

  it('fails when a file changed but CACHE_NAME did not, naming the file', async () => {
    const fetchImpl = fakeFetch({
      [`${BASE}/ednalite/v1/sw.js`]: { status: 200, body: "const CACHE_NAME = 'ednalite-m1-1';" },
      [`${BASE}/ednalite/v1/`]: { status: 200, body: 'one' },
      [`${BASE}/ednalite/v1/js/a.js`]: { status: 200, body: 'OLD' },
    });
    const result = await checkCacheBump({ distDir: dist, baseUrl: BASE, fetchImpl });
    expect(result.ok).toBe(false);
    expect(result.problems.join(' ')).toMatch(/v1.*js\/a\.js.*ednalite-m1-1.*npm run hotfix/s);
  });

  it('counts a file missing from the live site as a change', async () => {
    const fetchImpl = fakeFetch({
      [`${BASE}/ednalite/v1/sw.js`]: { status: 200, body: "const CACHE_NAME = 'ednalite-m1-1';" },
      [`${BASE}/ednalite/v1/`]: { status: 200, body: 'one' },
    });
    expect((await checkCacheBump({ distDir: dist, baseUrl: BASE, fetchImpl })).ok).toBe(false);
  });

  it('passes changed files when CACHE_NAME was bumped', async () => {
    const fetchImpl = fakeFetch({
      [`${BASE}/ednalite/v1/sw.js`]: { status: 200, body: "const CACHE_NAME = 'ednalite-m1-0';" },
      [`${BASE}/ednalite/v1/js/a.js`]: { status: 200, body: 'OLD' },
    });
    expect((await checkCacheBump({ distDir: dist, baseUrl: BASE, fetchImpl })).ok).toBe(true);
  });

  it('tells a branch-built major to run npm run hotfix and push its vN-prod branch', async () => {
    writeMajor(dist, 2, { 'sw.js': "const CACHE_NAME = 'ednalite-v36';", 'js/app.js': 'new' });
    writeFileSync(join(dist, 'ednalite', 'versions.json'), JSON.stringify({
      versions: [1, 2], branches: { 2: { branch: 'v2-prod', commit: 'abc1234', date: '2026-12-03' } },
    }));
    const fetchImpl = fakeFetch({
      [`${BASE}/ednalite/v2/sw.js`]: { status: 200, body: "const CACHE_NAME = 'ednalite-v36';" },
      [`${BASE}/ednalite/v2/js/app.js`]: { status: 200, body: 'old' },
    });
    const result = await checkCacheBump({ distDir: dist, baseUrl: BASE, fetchImpl });
    expect(result.ok).toBe(false);
    expect(result.problems.join(' ')).toMatch(/v2: js\/app\.js.*ednalite-v36.*npm run hotfix.*push v2-prod/s);
    expect(result.problems.join(' ')).not.toMatch(/tag a new patch/);
  });

  it('fails when a major that is live is missing from the build', async () => {
    const fetchImpl = fakeFetch({
      [`${BASE}/ednalite/versions.json`]: { status: 200, body: JSON.stringify({ versions: [1, 2] }) },
    });
    const result = await checkCacheBump({ distDir: dist, baseUrl: BASE, fetchImpl });
    expect(result.ok).toBe(false);
    expect(result.problems.join(' ')).toMatch(/v2 is live.*not in this build.*v2-prod.*v2\.\*\.\*/s);
  });

  it('passes when the live versions.json lists only majors the build has', async () => {
    const fetchImpl = fakeFetch({
      [`${BASE}/ednalite/versions.json`]: { status: 200, body: JSON.stringify({ versions: [1] }) },
    });
    expect((await checkCacheBump({ distDir: dist, baseUrl: BASE, fetchImpl })).ok).toBe(true);
  });

  it('fails with a clear reason when the live site answers with a redirect (Access login)', async () => {
    const fetchImpl = fakeFetch({ [`${BASE}/ednalite/v1/sw.js`]: { status: 302 } });
    const result = await checkCacheBump({ distDir: dist, baseUrl: BASE, fetchImpl });
    expect(result.ok).toBe(false);
    expect(result.problems.join(' ')).toMatch(/302.*Access/);
  });
});
