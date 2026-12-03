// The device Back button (Android Back, iOS back swipe) closes only the top
// layer: an open menu or dialog closes and the page behind it stays.
import {
  test, expect, openApp, createProject, addSample, openFromMore, waitForModalEntryGone,
} from './helpers.js';

/**
 * Creates a project with one sample and returns its dashboard URL.
 *
 * @param {import('@playwright/test').Page} page - Playwright page.
 * @param {string} title - Project title.
 * @returns {Promise<string>} The dashboard URL.
 */
async function dashboardWithSample(page, title) {
  await openApp(page);
  await createProject(page, { title, customFields: [{ name: 'Site' }] });
  await addSample(page, 'BACK-001');
  return page.url();
}

test.describe('device Back button', () => {
  test('with the More menu open, Back closes only the menu', async ({ page }) => {
    const dashboard = await dashboardWithSample(page, 'Back Menu Creek');

    await page.click('#more-btn');
    await expect(page.locator('.more-modal')).toBeVisible();
    await page.goBack();

    await expect(page.locator('.more-modal')).toHaveCount(0);
    expect(page.url()).toBe(dashboard);
    await expect(page.locator('#dashboard-title')).toHaveText('Back Menu Creek');

    // The menu left no extra entry: one more Back leaves the dashboard.
    await page.goBack();
    await expect.poll(() => page.url()).not.toBe(dashboard);
  });

  test('with a dialog open, Back closes only the dialog', async ({ page }) => {
    const dashboard = await dashboardWithSample(page, 'Back Dialog Creek');

    await page.click('#export-btn');
    await expect(page.locator('.modal-dialog')).toBeVisible();
    await page.goBack();

    await expect(page.locator('.modal-dialog')).toHaveCount(0);
    expect(page.url()).toBe(dashboard);
    await expect(page.locator('#dashboard-title')).toHaveText('Back Dialog Creek');
  });

  test('a dialog closed by its button leaves no extra Back step', async ({ page }) => {
    const dashboard = await dashboardWithSample(page, 'Back Cancel Creek');

    await page.click('#export-btn');
    await page.locator('.modal-dialog button', { hasText: 'Cancel' }).click();
    await expect(page.locator('.modal-dialog')).toHaveCount(0);
    expect(page.url()).toBe(dashboard);

    await waitForModalEntryGone(page);
    await page.goBack();
    await expect.poll(() => page.url()).not.toBe(dashboard);
  });

  test('Back from a screen opened in the menu returns to the page in one step', async ({ page }) => {
    const dashboard = await dashboardWithSample(page, 'Back Route Creek');

    await openFromMore(page, 'Settings');
    await expect(page).toHaveURL(/#\/settings$/);
    await page.goBack();

    await expect.poll(() => page.url()).toBe(dashboard);
    await expect(page.locator('#dashboard-title')).toHaveText('Back Route Creek');
    await expect(page.locator('.more-modal')).toHaveCount(0);
  });
});
