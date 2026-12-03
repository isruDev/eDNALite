// e2e/backup-warning.spec.js
// The backup banner (#41): Chrome may delete IndexedDB data at low disk when
// persistent storage is refused. The app then says so in one line with one
// big "Back up now" button, reminds after many samples or days, and warns
// at low free space. The browser's answers are stubbed: a headless browser
// cannot be made to refuse persistence or run out of disk.
import {
  test, expect, PHONE_VIEWPORT, PRESET_REQUIRED,
  openApp, createProject, addSample, stubShare, captureDownload, toast,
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

  test('Back up now saves the backup file and the warning goes away', async ({ page }) => {
    await stubShare(page, 'download');
    await stubStorage(page, { persist: false, free: 900 * MB });
    await openApp(page);
    await oneSample(page);

    await banner(page).locator('.btn-primary').click();
    const dialog = page.locator('.modal-overlay .modal-dialog');
    await expect(dialog.locator('h2')).toHaveText('Back up all data');
    const file = await captureDownload(page, () => dialog.locator('button', { hasText: 'Save backup file' }).click());
    expect(file.filename).toMatch(/^eDNALite-backup-/);
    await expect(toast(page, 'Saved to Downloads')).toBeVisible();
    await expect(banner(page)).toHaveCount(0);
    const status = await page.evaluate(() => JSON.parse(localStorage.getItem('edna-backup-status')));
    expect(status.samplesNotBackedUp).toBe(0);
    expect(Date.parse(status.lastBackupAt)).toBeGreaterThan(Date.now() - 60000);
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
