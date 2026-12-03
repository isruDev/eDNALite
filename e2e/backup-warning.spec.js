// e2e/backup-warning.spec.js
// The backup banner (#41): Chrome may delete IndexedDB data at low disk when
// persistent storage is refused. The app then says so in one line with one
// big "Back up now" button, reminds after many samples or days, and warns
// at low free space. The browser's answers are stubbed: a headless browser
// cannot be made to refuse persistence or run out of disk.
import {
  test, expect, PHONE_VIEWPORT, PRESET_REQUIRED,
  openApp, createProject, addSample, stubShare, setShareMode, captureDownload, toast,
} from './helpers.js';

test.use({ viewport: PHONE_VIEWPORT, permissions: ['geolocation'], geolocation: { latitude: 44.5, longitude: -76.3, accuracy: 5 } });

const MB = 1024 * 1024;

/**
 * Replaces the browser's Storage API answers before app code runs.
 *
 * @param {import('@playwright/test').Page} page - Playwright page.
 * @param {{ persist: boolean, free: number }} answers - What persist() and
 *   persisted() return, and the free bytes estimate() reports.
 * @returns {Promise<void>}
 * @remarks window.__persistCalls counts persist() calls. Playwright's WebKit
 * has no navigator.storage; there the stub provides one.
 */
async function stubStorage(page, answers) {
  await page.addInitScript(({ persist, free }) => {
    window.__persistCalls = 0;
    if (!navigator.storage) Object.defineProperty(navigator, 'storage', { configurable: true, value: {} });
    const storage = navigator.storage;
    storage.persist = async () => { window.__persistCalls += 1; return persist; };
    storage.persisted = async () => persist;
    storage.estimate = async () => ({ quota: free + 5 * 1024 * 1024, usage: 5 * 1024 * 1024 });
  }, answers);
}

/**
 * Returns the backup banner.
 *
 * @param {import('@playwright/test').Page} page - Playwright page.
 * @returns {import('@playwright/test').Locator} The banner.
 */
function banner(page) {
  return page.locator('#backup-banner');
}

/**
 * Reads the stored backup status (js/backup-status.js).
 *
 * @param {import('@playwright/test').Page} page - Page with the app loaded.
 * @returns {Promise<{ lastBackupAt: string|null, samplesNotBackedUp: number }>} The stored status.
 */
function backupStatus(page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem('edna-backup-status')));
}

/**
 * Makes a project and saves one sample in it, ending on its dashboard.
 *
 * @param {import('@playwright/test').Page} page - Page on the home screen.
 * @returns {Promise<void>}
 */
async function oneSample(page) {
  await createProject(page, { title: 'Risky Lake', preset: 'aquatic' });
  await expect(banner(page)).toHaveCount(0);
  await addSample(page, 'RISK-001', PRESET_REQUIRED.aquatic);
}

test.describe('Backup warning (#41)', () => {
  test('persistence refused: one line and Back up now after the first sample; Not now lasts across a reload', async ({ page }) => {
    await stubStorage(page, { persist: false, free: 900 * MB });
    await openApp(page);
    await expect(banner(page)).toHaveCount(0);
    await oneSample(page);

    await expect(banner(page)).toBeVisible();
    await expect(banner(page).locator('.backup-banner-text'))
      .toHaveText('This browser may delete your samples when the phone is low on space.');
    const main = banner(page).locator('.btn-primary');
    await expect(main).toHaveText('Back up now');
    expect((await main.boundingBox()).height).toBeGreaterThanOrEqual(52);
    // Asked at start, and again after the first saved sample.
    expect(await page.evaluate(() => window.__persistCalls)).toBe(2);

    await banner(page).locator('.backup-banner-dismiss').click();
    await expect(banner(page)).toHaveCount(0);
    await page.reload();
    await expect(page.locator('#dashboard-title')).toHaveText('Risky Lake');
    await expect(banner(page)).toHaveCount(0);
  });

  test('a download counts only after "Yes, it saved"; Not now keeps the warning (#42)', async ({ page }) => {
    // Chrome Android: canShare says yes, share() refuses .json, the app downloads.
    // The page cannot tell a saved download from Chrome's "Download file again?"
    // Cancel, so both runs below look the same to the app until the user answers.
    await stubShare(page, 'chrome-android');
    await stubStorage(page, { persist: false, free: 900 * MB });
    await openApp(page);
    await oneSample(page);
    const dialog = page.locator('.modal-overlay .modal-dialog');

    // Cancelled download: the user says it did not save (Not now).
    await banner(page).locator('.btn-primary').click();
    await expect(dialog.locator('h2')).toHaveText('Back up all data');
    await captureDownload(page, () => dialog.locator('button', { hasText: 'Save backup file' }).click());
    await expect(dialog.locator('h2')).toHaveText('Did the backup file save?');
    await expect(dialog.locator('.btn-primary')).toHaveText('Try again');
    // A cancelled or renamed download has no name the app can know.
    await expect(dialog.locator('.choice-dialog-name')).toHaveCount(0);
    await expect(dialog).not.toContainText(/eDNALite-backup-\d/);
    for (const label of ['Try again', 'Yes, it saved']) {
      expect((await dialog.getByRole('button', { name: label }).boundingBox()).height).toBeGreaterThanOrEqual(52);
    }
    await expect(toast(page, 'Saved to Downloads')).toHaveCount(0);
    await dialog.getByRole('button', { name: 'Not now' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(banner(page)).toBeVisible();
    expect(await backupStatus(page)).toMatchObject({ lastBackupAt: null, samplesNotBackedUp: 1 });

    // Try again downloads once more; "Yes, it saved" records the backup.
    await banner(page).locator('.btn-primary').click();
    const first = await captureDownload(page, () => dialog.locator('button', { hasText: 'Save backup file' }).click());
    const again = await captureDownload(page, () => dialog.getByRole('button', { name: 'Try again' }).click());
    // A new name each save, so Chrome never asks "Download file again?".
    expect(again.filename).toMatch(/^eDNALite-backup-\d{4}-\d{2}-\d{2}-\d{6}\.json$/);
    expect(again.filename).not.toBe(first.filename);
    await expect(dialog.locator('h2')).toHaveText('Did the backup file save?');
    expect((await backupStatus(page)).samplesNotBackedUp).toBe(1);
    await dialog.getByRole('button', { name: 'Yes, it saved' }).click();
    await expect(toast(page, 'Backup saved')).toBeVisible();
    await expect(banner(page)).toHaveCount(0);
    const status = await backupStatus(page);
    expect(status.samplesNotBackedUp).toBe(0);
    expect(Date.parse(status.lastBackupAt)).toBeGreaterThan(Date.now() - 60000);
  });

  test('a closed share sheet is not a backup; a finished share is (#42)', async ({ page }) => {
    await stubShare(page, 'abort');
    await stubStorage(page, { persist: false, free: 900 * MB });
    await openApp(page);
    await oneSample(page);
    const dialog = page.locator('.modal-overlay .modal-dialog');

    await banner(page).locator('.btn-primary').click();
    await dialog.locator('button', { hasText: 'Save backup file' }).click();
    await expect(dialog.locator('h2')).toHaveText('Backup not saved yet');
    expect(await backupStatus(page)).toMatchObject({ lastBackupAt: null, samplesNotBackedUp: 1 });

    await setShareMode(page, 'share');
    await dialog.locator('button', { hasText: 'Save backup file' }).click();
    await expect(toast(page, 'Backup sent')).toBeVisible();
    await expect(banner(page)).toHaveCount(0);
    expect((await backupStatus(page)).samplesNotBackedUp).toBe(0);
  });

  test('low free space is said plainly before more samples are saved', async ({ page }) => {
    await stubStorage(page, { persist: true, free: 30 * MB });
    await openApp(page);
    await oneSample(page);
    await expect(banner(page).locator('.backup-banner-text'))
      .toHaveText('This phone is almost out of space. The browser may delete your samples.');
  });

  test('reminds after 10 samples without a backup, even when the browser keeps the data', async ({ page }) => {
    await stubStorage(page, { persist: true, free: 900 * MB });
    await page.addInitScript(() => {
      if (localStorage.getItem('edna-backup-status')) return;
      localStorage.setItem('edna-backup-status', JSON.stringify({
        lastBackupAt: null, samplesNotBackedUp: 10, oldestNotBackedUpAt: new Date().toISOString(), dismissed: {},
      }));
    });
    await openApp(page);
    await expect(banner(page).locator('.backup-banner-text')).toHaveText('No backup yet. 10 samples are only on this phone.');
  });

  test('asks again to keep the data when the app is installed', async ({ page }) => {
    await stubStorage(page, { persist: false, free: 900 * MB });
    await openApp(page);
    await expect.poll(() => page.evaluate(() => window.__persistCalls)).toBe(1);
    await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
    await expect.poll(() => page.evaluate(() => window.__persistCalls)).toBe(2);
  });
});
