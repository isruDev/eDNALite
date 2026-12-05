// e2e/update.spec.js
// A new app version reaches a page that is already open: automatic reload
// when nothing is unsaved, the "Update ready" banner when a form holds input.
import {
  test as base, expect, PHONE_VIEWPORT, openApp, waitForServiceWorker, startAppServer, createProject, openEntryForm,
} from './helpers.js';

/** Title the test-only new version shows in the header. */
const NEW_TITLE = 'eDNALite UPD';

/**
 * Turns a served file into the test-only new version: a new cache name in
 * sw.js (a hotfix bump) and a new header title in index.html.
 *
 * @param {string} file - Served file, relative to the repo root.
 * @param {Buffer} body - File contents on disk.
 * @returns {Buffer|string} The new version of the file, or the file unchanged.
 */
function newVersion(file, body) {
  if (file === 'sw.js') return body.toString().replace(/'ednalite-v\d+'/, "'ednalite-v999999'");
  if (file === 'index.html') return body.toString().replace('<h1 id="app-title">eDNALite</h1>', `<h1 id="app-title">${NEW_TITLE}</h1>`);
  return body;
}

const test = base.extend({
  /**
   * A web server for this test alone that can switch to a new app version.
   *
   * @param {object} _fixtures - Unused.
   * @param {(release: { origin: string, publish: () => void }) => Promise<void>} use - Runs the test.
   * @returns {Promise<void>} Resolves after the test, with the server stopped.
   */
  release: async ({}, use) => {
    let published = false;
    const server = await startAppServer(0, {
      rewrite: (file, body) => (published ? newVersion(file, body) : body),
    });
    await use({ origin: server.origin, publish: () => { published = true; } });
    await server.stop();
  },
  /**
   * Points page.goto('/') at the test's own server.
   *
   * @param {{ release: { origin: string } }} fixtures - The test's server.
   * @param {(baseURL: string) => Promise<void>} use - Runs the test.
   * @returns {Promise<void>}
   */
  baseURL: async ({ release }, use) => {
    await use(release.origin);
  },
});

test.use({ viewport: PHONE_VIEWPORT });

/**
 * Publishes the new version and does what the app does when it comes back on
 * screen (an installed iPhone app is resumed, not reloaded).
 *
 * @param {import('@playwright/test').Page} page - Page running the old version.
 * @param {{ publish: () => void }} release - The test's server.
 * @returns {Promise<void>}
 */
async function publishAndResume(page, release) {
  release.publish();
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
}

test.beforeEach(async ({ page }) => {
  await openApp(page);
  await waitForServiceWorker(page);
  await expect(page.locator('#app-title')).toHaveText('eDNALite');
});

test('an open app reloads into the new version by itself when nothing is unsaved', async ({ page, release }) => {
  await publishAndResume(page, release);

  await expect(page.locator('#app-title')).toHaveText(NEW_TITLE, { timeout: 15000 });
  await expect(page.locator('#update-banner')).toHaveCount(0);
  const cacheNames = await page.evaluate(() => caches.keys());
  expect(cacheNames).toEqual(['ednalite-v999999']);
});

test('typed input is kept: "Update ready" banner, then "Reload now" loads the new version', async ({ page, release }) => {
  await page.click('#new-project-btn');
  await page.fill('#project-title-input', 'Half-typed survey');

  await publishAndResume(page, release);

  const banner = page.locator('#update-banner');
  await expect(banner).toBeVisible({ timeout: 15000 });
  await expect(banner).toContainText('Update ready');
  await expect(page.locator('#app-title')).toHaveText('eDNALite');
  await expect(page.locator('#project-title-input')).toHaveValue('Half-typed survey');
  const button = banner.getByRole('button', { name: 'Reload now' });
  const box = await button.boundingBox();
  expect(box.height).toBeGreaterThanOrEqual(52);

  // "Reload now" asks the form's own Back/Cancel question first.
  await button.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.locator('h2')).toHaveText('Discard this project?');
  await expect(dialog.locator('.btn-primary')).toHaveText('Keep editing');
  await expect(banner).toBeHidden();

  // Keep editing: nothing reloads, the entries and the banner stay.
  await dialog.getByRole('button', { name: 'Keep editing' }).click();
  await expect(banner).toBeVisible();
  await expect(page.locator('#app-title')).toHaveText('eDNALite');
  await expect(page.locator('#project-title-input')).toHaveValue('Half-typed survey');

  // Discard: the new version loads.
  await button.click();
  await page.getByRole('dialog').getByRole('button', { name: 'Discard' }).click();
  await expect(page.locator('#app-title')).toHaveText(NEW_TITLE, { timeout: 15000 });
});

test('"Reload now" on a sample form asks "Discard this sample?"; Discard drops the entries', async ({ page, release }) => {
  await createProject(page, { title: 'Update survey', preset: 'aquatic' });
  await openEntryForm(page, 'UPD-001');
  const notes = page.locator('#metadata-fields [data-field="field_notes"]');
  await notes.fill('Turbid water');

  await publishAndResume(page, release);
  const banner = page.locator('#update-banner');
  await expect(banner).toBeVisible({ timeout: 15000 });

  await banner.getByRole('button', { name: 'Reload now' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.locator('h2')).toHaveText('Discard this sample?');
  await expect(dialog).toContainText('Your entries will be lost.');
  await expect(page.locator('#app-title')).toHaveText('eDNALite');

  await dialog.getByRole('button', { name: 'Discard' }).click();
  await expect(page.locator('#app-title')).toHaveText(NEW_TITLE, { timeout: 15000 });
  await expect.poll(() => page.evaluate(() => localStorage.getItem('edna-form-drafts') ?? '')).not.toContain('Turbid water');
  await expect.poll(() => page.evaluate(
    () => /** @type {HTMLInputElement|null} */ (document.querySelector('#metadata-fields [data-field="field_notes"]'))?.value ?? null,
  )).not.toBe('Turbid water');
});

test('leaving a form with typed input lets the waiting update reload by itself', async ({ page, release }) => {
  await page.click('#new-project-btn');
  await page.fill('#project-title-input', 'Abandoned');
  await publishAndResume(page, release);
  await expect(page.locator('#update-banner')).toBeVisible({ timeout: 15000 });

  await page.click('#form-back-btn');
  await page.getByRole('dialog').getByRole('button', { name: 'Discard' }).click();

  await expect(page.locator('#app-title')).toHaveText(NEW_TITLE, { timeout: 15000 });
  await expect(page.locator('#new-project-btn')).toBeVisible();
});
