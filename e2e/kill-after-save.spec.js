// e2e/kill-after-save.spec.js
// Android kills the browser 2-3 s after Save Sample (audit BR-2-FAIL, CH-x).
// Chromium writes localStorage to disk some seconds after a change, IndexedDB
// at once, so the sample survives but the localStorage writes made at save
// time (backup count, draft removal) are lost. A headless browser cannot be
// killed inside that delay; the test puts localStorage back to its state
// before the tap on Save, then reloads, which is what the phone sees.
import {
  test, expect, PHONE_VIEWPORT,
  openApp, createProject, openEntryForm, toast, readStore,
} from './helpers.js';

test.use({ viewport: PHONE_VIEWPORT });

/** localStorage key of the form drafts (js/form-draft.js). */
const DRAFTS_KEY = 'edna-form-drafts';

/** localStorage key of the backup status (js/backup-status.js). */
const STATUS_KEY = 'edna-backup-status';

/**
 * Reads every localStorage entry of the page.
 *
 * @param {import('@playwright/test').Page} page - Page with the app loaded.
 * @returns {Promise<Record<string, string>>} Entries by key.
 */
function readLocalStorage(page) {
  return page.evaluate(() => Object.fromEntries(Object.entries(localStorage)));
}

/**
 * Replaces every localStorage entry of the page.
 *
 * @param {import('@playwright/test').Page} page - Page with the app loaded.
 * @param {Record<string, string>} entries - Entries by key.
 * @returns {Promise<void>}
 */
function writeLocalStorage(page, entries) {
  return page.evaluate((all) => {
    localStorage.clear();
    for (const [key, value] of Object.entries(all)) localStorage.setItem(key, value);
  }, entries);
}

test('a kill right after Save keeps the backup count and never blocks the next scan', async ({ page }) => {
  /** @type {string[]} */
  const dialogs = [];
  page.on('dialog', (dialog) => {
    dialogs.push(dialog.message());
    dialog.dismiss();
  });
  await openApp(page);
  await createProject(page, { title: 'Kill Creek', customFields: [{ name: 'Notes' }] });
  await openEntryForm(page, 'K-1');
  await page.locator('#metadata-fields').getByLabel('Notes').fill('calm');
  await expect.poll(async () => (await readLocalStorage(page))[DRAFTS_KEY] ?? '').toContain('calm');
  const beforeSave = await readLocalStorage(page);
  expect(JSON.parse(beforeSave[STATUS_KEY]).samplesNotBackedUp).toBe(0);

  await page.click('#sample-form button[type="submit"]');
  await expect(toast(page, 'Sample saved')).toBeVisible();
  await expect(page.locator('.sample-card', { hasText: 'K-1' })).toBeVisible();

  // The kill: localStorage loses every write made since the tap on Save.
  await writeLocalStorage(page, beforeSave);
  await page.reload();
  await expect(page.locator('#dashboard-title')).toHaveText('Kill Creek');

  expect((await readStore(page, 'samples')).map((s) => s.sampleId)).toEqual(['K-1']);
  await expect.poll(async () => JSON.parse((await readLocalStorage(page))[STATUS_KEY]).samplesNotBackedUp).toBe(1);

  await page.click('#scan-btn');
  await expect(page.locator('#manual-entry-btn')).toBeVisible();
  await expect(page.locator('#sample-form')).toBeHidden();
  expect(dialogs).toEqual([]);
  expect((await readLocalStorage(page))[DRAFTS_KEY]).toBeUndefined();

  // The next sample saves as usual.
  await page.click('#manual-entry-btn');
  await page.fill('#manual-sample-id', 'K-2');
  await page.click('#scanner-container .btn-primary');
  await page.click('#skip-photo-btn');
  await expect(page.locator('#display-sample-id')).toHaveText('K-2');
  await page.click('#sample-form button[type="submit"]');
  await expect(page.locator('.sample-card')).toHaveCount(2);
  expect(dialogs).toEqual([]);
});
