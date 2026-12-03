// e2e/precache-retry.spec.js
// Offline install on a bad network: a file that fails to download is tried
// again, a first install still gives offline mode, and an update that cannot
// get every file leaves the installed version in charge.
import { readFileSync } from 'node:fs';
import {
  test as base, expect, PHONE_VIEWPORT, openApp, waitForServiceWorker, startAppServer,
} from './helpers.js';

const SW_SOURCE = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');

/** Cache name of the version on disk. */
const CACHE = SW_SOURCE.match(/const CACHE_NAME = '([^']+)'/)[1];

/** Cache name of the test-only new version. */
const NEW_CACHE = 'ednalite-v999999';

/** Every precached file as a URL path ('./js/app.js' becomes '/js/app.js'). */
const PRECACHE_PATHS = [...SW_SOURCE.match(/const PRECACHE_ASSETS = \[([\s\S]*?)\];/)[1].matchAll(/'\.\/([^']*)'/g)]
  .map((m) => `/${m[1]}`);

/** A precached file the app does not load at startup, so failing it breaks only the install. */
const FLAKY = 'js/views/about.js';

/**
 * Picks an error status for a request, to imitate a bad network.
 *
 * @callback Failure
 * @param {string} file - Requested file relative to the repo root.
 * @param {number} hit - How often this file was requested so far, counting this request.
 * @returns {number|undefined} Error status to send, or undefined to serve the file.
 */

const test = base.extend({
  /**
   * A web server for this test alone that can fail chosen files and publish a new version.
   *
   * @param {object} _fixtures - Unused.
   * @param {(site: { origin: string, fail: (failure: Failure) => void, publish: () => void,
   *   hits: (file: string) => number }) => Promise<void>} use - Runs the test.
   * @returns {Promise<void>} Resolves after the test, with the server stopped.
   */
  site: async ({}, use) => {
    /** @type {Map<string, number>} */
    const hits = new Map();
    /** @type {Failure} */
    let failure = () => undefined;
    let published = false;
    const server = await startAppServer(0, {
      rewrite: (file, body) => (published && file === 'sw.js'
        ? body.toString().replace(/'ednalite-v\d+'/, `'${NEW_CACHE}'`)
        : body),
      failWith: (file) => {
        const hit = (hits.get(file) ?? 0) + 1;
        hits.set(file, hit);
        return failure(file, hit);
      },
    });
    await use({
      origin: server.origin,
      fail: (next) => { failure = next; },
      publish: () => { published = true; },
      hits: (file) => hits.get(file) ?? 0,
    });
    await server.stop();
  },
  /**
   * Points page.goto('/') at the test's own server.
   *
   * @param {{ site: { origin: string } }} fixtures - The test's server.
   * @param {(baseURL: string) => Promise<void>} use - Runs the test.
   * @returns {Promise<void>}
   */
  baseURL: async ({ site }, use) => {
    await use(site.origin);
  },
});

test.use({ viewport: PHONE_VIEWPORT });

/**
 * Lists this origin's caches and the URL paths each one holds.
 *
 * @param {import('@playwright/test').Page} page - Page on the app.
 * @returns {Promise<Record<string, string[]>|null>} Cache name to paths, or null
 *   when the page was reloading and could not answer.
 */
async function cachedPaths(page) {
  try {
    return await page.evaluate(async () => {
      /** @type {Record<string, string[]>} */
      const result = {};
      for (const name of await caches.keys()) {
        result[name] = (await (await caches.open(name)).keys()).map((r) => new URL(r.url).pathname);
      }
      return result;
    });
  } catch {
    return null;
  }
}

test('a file that answers 429 once is fetched again and the install completes', async ({ page, site }) => {
  site.fail((file, hit) => (file === FLAKY && hit === 1 ? 429 : undefined));

  await openApp(page);
  await waitForServiceWorker(page);

  const cached = await cachedPaths(page);
  expect(Object.keys(cached)).toEqual([CACHE]);
  expect(cached[CACHE]).toEqual(expect.arrayContaining(PRECACHE_PATHS));
  expect(site.hits(FLAKY)).toBe(2);
});

test('first install: a file that keeps failing does not block offline mode; back online, it is fetched', async ({ page, site }) => {
  test.setTimeout(90000);
  let down = true;
  site.fail((file) => (file === FLAKY && down ? 429 : undefined));

  await openApp(page);
  await waitForServiceWorker(page);

  const cached = await cachedPaths(page);
  expect(cached[CACHE]).not.toContain(`/${FLAKY}`);
  expect(cached[CACHE]).toEqual(expect.arrayContaining(PRECACHE_PATHS.filter((p) => p !== `/${FLAKY}`)));
  expect(site.hits(FLAKY)).toBeGreaterThanOrEqual(4);

  down = false;
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect.poll(async () => (await cachedPaths(page))?.[CACHE], { timeout: 30000 })
    .toEqual(expect.arrayContaining(PRECACHE_PATHS));
});

test('update: a file that keeps failing leaves the installed version in charge; back online, the update installs', async ({ page, site }) => {
  test.setTimeout(90000);
  await openApp(page);
  await waitForServiceWorker(page);
  let down = true;
  site.fail((file) => (file === FLAKY && down ? 429 : undefined));
  site.publish();

  // Return to the screen (an update check) and follow the new worker to its end.
  const state = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    const settled = new Promise((resolve) => {
      registration.addEventListener('updatefound', () => {
        const worker = registration.installing;
        worker.addEventListener('statechange', () => {
          if (worker.state === 'redundant' || worker.state === 'activated') resolve(worker.state);
        });
      });
    });
    document.dispatchEvent(new Event('visibilitychange'));
    return settled;
  });

  expect(state).toBe('redundant');
  const cached = await cachedPaths(page);
  expect(Object.keys(cached)).toEqual([CACHE]);
  expect(cached[CACHE]).toEqual(expect.arrayContaining(PRECACHE_PATHS));

  down = false;
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect.poll(async () => Object.keys((await cachedPaths(page)) ?? {}), { timeout: 30000 })
    .toEqual([NEW_CACHE]);
  await expect(page.locator('#new-project-btn')).toBeVisible();
});
