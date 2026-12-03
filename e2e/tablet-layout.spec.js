// e2e/tablet-layout.spec.js
// The app is not locked to portrait, so tablets must lay out in both orientations:
// no sideways scrolling, and the header and main buttons stay on screen.
import {
  test, expect, openApp, createProject, openEntryForm, saveSample, openSampleDetail,
} from './helpers.js';

/** Tablet projects from playwright.config.js that run these checks. */
const TABLET_PROJECTS = ['chromium-android-tablet', 'webkit-ipad'];

/** Both orientations of a 1280x800 tablet screen. */
const ORIENTATIONS = [
  { name: 'landscape', viewport: { width: 1280, height: 800 } },
  { name: 'portrait', viewport: { width: 800, height: 1280 } },
];

/**
 * Checks the screen that is showing: no horizontal overflow, the header is
 * fully inside the viewport width, and each main action is visible and inside it.
 *
 * @param {import('@playwright/test').Page} page - Page showing the screen to check.
 * @param {string} screen - Screen name used in failure messages.
 * @param {string[]} actions - Selectors of the main buttons on this screen.
 * @returns {Promise<void>}
 */
async function expectFitsWidth(page, screen, actions) {
  const width = page.viewportSize().width;
  const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(scrollWidth, `${screen}: page is no wider than the ${width} px screen`).toBeLessThanOrEqual(width);

  const header = page.locator('#app-header');
  await expect(header, `${screen}: header visible`).toBeVisible();
  const headerBox = await header.boundingBox();
  expect(headerBox.y, `${screen}: header starts on screen`).toBeGreaterThanOrEqual(0);
  expect(headerBox.x + headerBox.width, `${screen}: header fits the width`).toBeLessThanOrEqual(width + 0.5);

  for (const selector of actions) {
    const button = page.locator(selector).first();
    await expect(button, `${screen}: ${selector} visible`).toBeVisible();
    const box = await button.boundingBox();
    expect(box.x, `${screen}: ${selector} starts on screen`).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, `${screen}: ${selector} ends on screen`).toBeLessThanOrEqual(width + 0.5);
  }
}

for (const { name, viewport } of ORIENTATIONS) {
  test.describe(`tablet, ${name} ${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport });

    test('home, dashboard, sample form and sample detail fit the screen', async ({ page }, testInfo) => {
      test.skip(!TABLET_PROJECTS.includes(testInfo.project.name), 'tablet-only layout check');

      await openApp(page);
      await expectFitsWidth(page, 'home', ['#new-project-btn', '#more-btn']);

      await createProject(page, { title: 'Tablet Lake' });
      await expectFitsWidth(page, 'dashboard', ['#scan-btn', '#export-btn', '#edit-project-btn']);

      await openEntryForm(page, 'TAB-001');
      await expectFitsWidth(page, 'sample form', ['#retake-gps-btn', '#sample-form button[type="submit"]']);
      await saveSample(page, 'TAB-001');

      await openSampleDetail(page, 'TAB-001');
      await expectFitsWidth(page, 'sample detail', ['#edit-sample-btn', '#delete-sample-btn']);
    });
  });
}
