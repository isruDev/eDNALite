// e2e/offline.spec.js
// The installed app with no network: every file comes from the service worker cache.
import { readdirSync } from 'node:fs';
import {
  test as base, expect, PHONE_VIEWPORT, PRESET_REQUIRED,
  openApp, createProject, addSample, openSampleDetail, detailValue, fillFields,
  stubShare, exportAs, parseCsv, readSqliteTable, openFromMore, waitForServiceWorker, GITHUB_API,
  startAppServer,
} from './helpers.js';

// "Offline" here is a web server that has stopped, as when a phone leaves
// coverage. Playwright's own offline switch (context.setOffline) cannot be
// used: in WebKit it also blocks the responses the service worker would give
// from its cache, which a real offline phone does not do.
const test = base.extend({
  /**
   * A web server for this test alone, so the test can stop it.
   *
   * @param {object} _fixtures - Unused.
   * @param {(server: { origin: string, stop: () => Promise<void> }) => Promise<void>} use - Runs the test.
   * @returns {Promise<void>} Resolves after the test, with the server stopped.
   */
  appServer: async ({}, use) => {
    const server = await startAppServer();
    await use(server);
    await server.stop();
  },
  /**
   * Points page.goto('/') and new pages at the test's own server.
   *
   * @param {{ appServer: { origin: string } }} fixtures - The test's server.
   * @param {(baseURL: string) => Promise<void>} use - Runs the test.
   * @returns {Promise<void>}
   */
  baseURL: async ({ appServer }, use) => {
    await use(appServer.origin);
  },
});

// Two requests fail offline by design. The Changelog asks GitHub for commits
// and falls back to its saved copy. The app asks for a new sw.js at start and
// on return to the screen (js/sw-update.js); offline that check fails and the
// cached version keeps running. WebKit reports the failed sw.js request.
const UPDATE_CHECK = /\/sw\.js\b/;
test.use({ viewport: PHONE_VIEWPORT, allowedConsoleErrors: /api\.github\.com|\/sw\.js\b/ });

/**
 * Lists the files in one app folder as URL paths.
 *
 * @param {string} folder - Folder relative to the repo root, for example 'js/views'.
 * @param {string} extension - File extension to keep, with the dot.
 * @returns {string[]} URL paths such as '/js/views/home.js'.
 */
function filesIn(folder, extension) {
  return readdirSync(new URL(`../${folder}/`, import.meta.url))
    .filter((name) => name.endsWith(extension))
    .map((name) => `/${folder}/${name}`);
}

/** Every script the app can load: modules, view modules, and vendored libraries. */
const SCRIPTS = [...filesIn('js', '.js'), ...filesIn('js/views', '.js'), ...filesIn('lib', '.js')];

/** Everything the app needs offline. */
const APP_FILES = ['/', '/index.html', '/css/style.css', '/manifest.json', '/lib/sql-wasm.wasm', ...SCRIPTS];

test('offline: reload, create a project, save and edit a sample, export, open every screen', async ({ page, context, baseURL, appServer }) => {
  await stubShare(page, 'download');
  await openApp(page);
  await waitForServiceWorker(page);

  const cached = await page.evaluate(async () => {
    const [name] = await caches.keys();
    const requests = await (await caches.open(name)).keys();
    return requests.map((r) => new URL(r.url).pathname);
  });
  expect(cached).toEqual(expect.arrayContaining(APP_FILES));

  // Offline, the GitHub request must really fail so the Changelog's saved-copy fallback runs.
  await context.unroute(GITHUB_API);
  await context.route(GITHUB_API, (route) => route.abort('internetdisconnected'));
  await appServer.stop();
  await expect(fetch(baseURL), 'the stopped server refuses connections').rejects.toThrow();
  /** @type {Map<string, { fromServiceWorker: boolean, status: number }>} */
  const served = new Map();
  /** @type {string[]} */
  const failed = [];
  context.on('response', (response) => {
    if (!response.url().startsWith(baseURL)) return;
    served.set(new URL(response.url()).pathname, {
      fromServiceWorker: response.fromServiceWorker(),
      status: response.status(),
    });
  });
  context.on('requestfailed', (request) => failed.push(`${request.url()} ${request.failure()?.errorText}`));

  await page.reload();
  await expect(page.locator('#new-project-btn')).toBeVisible();

  await createProject(page, { title: 'Offline Lake', preset: 'aquatic', customFields: [{ name: 'Weather' }] });
  await addSample(page, 'OFF-001', { ...PRESET_REQUIRED.aquatic, ph: '7.1' });
  await openSampleDetail(page, 'OFF-001');
  await page.click('#edit-sample-btn');
  await fillFields(page, { ph: '7.4' }, '#edit-metadata-fields');
  await page.click('#edit-sample-form button[type="submit"]');
  await expect(detailValue(page, 'pH')).toHaveText('7.4');
  await expect(page.locator('#edit-history li')).toHaveCount(1);
  await page.locator('[data-view="sample-detail"] .btn-back').click();

  const csv = parseCsv((await exportAs(page, 'CSV')).buffer);
  expect(csv.rows).toHaveLength(1);
  expect(csv.rows[0]).toMatchObject({ samp_name: 'OFF-001', ph: '7.4' });
  const sqlite = await readSqliteTable((await exportAs(page, 'SQLite')).buffer);
  expect(sqlite.rows[0]).toMatchObject({ samp_name: 'OFF-001', ph: '7.4' });

  await openFromMore(page, 'Settings');
  await expect(page.locator('#settings-content .settings-title')).toBeVisible();
  await page.locator('#settings-content button', { hasText: 'View Changelog' }).click();
  await expect(page.locator('#changelog-content')).not.toBeEmpty();
  await openFromMore(page, 'Offline Access (iOS)');
  await expect(page.locator('#offline-ios-content')).not.toBeEmpty();
  await openFromMore(page, 'Offline Access (Android)');
  await expect(page.locator('#offline-android-content')).not.toBeEmpty();
  await openFromMore(page, 'About eDNALite');
  await expect(page.locator('#about-content')).not.toBeEmpty();

  // Starting the app again while still offline shows the saved data.
  const relaunched = await context.newPage();
  await relaunched.goto('/');
  await expect(relaunched.locator('.project-card')).toContainText('Offline Lake');
  await expect(relaunched.locator('.project-card .card-meta')).toHaveText('24 fields | 1 sample');

  expect(failed.filter((line) => line.startsWith(baseURL) && !UPDATE_CHECK.test(line))).toEqual([]);
  const notFromCache = [...served].filter(([, r]) => !r.fromServiceWorker || r.status !== 200);
  expect(notFromCache).toEqual([]);
  expect([...served.keys()]).toEqual(expect.arrayContaining(['/', '/css/style.css', '/lib/sql-wasm.wasm', ...SCRIPTS]));
});
