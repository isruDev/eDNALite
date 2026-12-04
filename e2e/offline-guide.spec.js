// e2e/offline-guide.spec.js
// Offline Access guide: the browser the page runs in comes first and open;
// every other browser follows, collapsed, with big tap targets.
import { test, expect, openApp, openFromMore } from './helpers.js';

/** User-agent strings of browsers no Playwright project runs. */
const UA = {
  iosChrome: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/138.0.7204.156 Mobile/15E148 Safari/604.1',
  iosFirefox: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/141.0 Mobile/15E148 Safari/605.1.15',
  iosEdge: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 EdgiOS/138.3351.83 Mobile/15E148 Safari/605.1.15',
  androidChrome: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Mobile Safari/537.36',
  androidFirefox: 'Mozilla/5.0 (Android 16; Mobile; rv:161.0) Gecko/161.0 Firefox/161.0',
  androidEdge: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Mobile Safari/537.36 EdgA/138.0.0.0',
  androidSamsung: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36',
};

/**
 * What each Playwright project's own user agent should open first.
 * `yours` is false where the device is a computer, so no browser is tagged.
 *
 * @type {Record<string, { platform: 'ios'|'android', browser: string, yours: boolean }>}
 */
const PROJECT_EXPECTED = {
  chromium: { platform: 'android', browser: 'chrome', yours: false },
  'chromium-pixel': { platform: 'android', browser: 'chrome', yours: true },
  'chromium-android-tablet': { platform: 'android', browser: 'chrome', yours: true },
  'webkit-iphone': { platform: 'ios', browser: 'safari', yours: true },
  'webkit-ipad': { platform: 'ios', browser: 'safari', yours: true },
};

/**
 * Opens one platform's Offline Access guide from the More menu.
 *
 * @param {import('@playwright/test').Page} page - Playwright page.
 * @param {'ios'|'android'} platform - Which guide to open.
 * @returns {Promise<import('@playwright/test').Locator>} The guide's browser sections.
 */
async function openGuide(page, platform) {
  await openApp(page);
  await openFromMore(page, platform === 'ios' ? 'Offline Access (iOS)' : 'Offline Access (Android)');
  const sections = page.locator(`#offline-${platform}-content details.browser-guide`);
  await expect(sections).toHaveCount(5);
  return sections;
}

/**
 * Checks that the first section is the given browser, open, and the rest closed.
 *
 * @param {import('@playwright/test').Locator} sections - The guide's browser sections.
 * @param {string} browser - Expected data-browser of the first section.
 * @param {boolean} yours - Whether the first section carries the "Your browser" tag.
 * @returns {Promise<void>}
 */
async function expectFirstOpen(sections, browser, yours) {
  const first = sections.first();
  await expect(first).toHaveAttribute('data-browser', browser);
  await expect(first).toHaveAttribute('open', '');
  await expect(first.locator('.install-steps').first()).toBeVisible();
  await expect(first.locator('.browser-tag-yours')).toHaveCount(yours ? 1 : 0);
  for (let i = 1; i < 5; i += 1) await expect(sections.nth(i)).not.toHaveAttribute('open', '');
}

test('the device\'s own browser opens first in its platform\'s guide', async ({ page }, testInfo) => {
  const expected = PROJECT_EXPECTED[testInfo.project.name];
  test.skip(!expected, `no expectation for project ${testInfo.project.name}`);
  const sections = await openGuide(page, expected.platform);
  await expectFirstOpen(sections, expected.browser, expected.yours);
});

for (const [name, userAgent, platform, browser] of [
  ['Chrome on iPhone', UA.iosChrome, 'ios', 'chrome'],
  ['Firefox on iPhone', UA.iosFirefox, 'ios', 'firefox'],
  ['Edge on iPhone', UA.iosEdge, 'ios', 'edge'],
  ['Firefox on Android', UA.androidFirefox, 'android', 'firefox'],
  ['Edge on Android', UA.androidEdge, 'android', 'edge'],
  ['Samsung Internet', UA.androidSamsung, 'android', 'samsung'],
]) {
  test.describe(name, () => {
    test.use({ userAgent });

    test(`opens the ${browser} steps first`, async ({ page }) => {
      const sections = await openGuide(page, platform);
      await expectFirstOpen(sections, browser, true);
    });
  });
}

test.describe('Brave on Android', () => {
  test.use({ userAgent: UA.androidChrome });

  test('is found by navigator.brave and opens first', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, 'brave', { configurable: true, get: () => ({ isBrave: () => Promise.resolve(true) }) });
    });
    const sections = await openGuide(page, 'android');
    await expectFirstOpen(sections, 'brave', true);
  });
});

test('a collapsed browser opens with one tap on a row at least 44px tall', async ({ page }) => {
  const sections = await openGuide(page, 'android');
  await expect(page.locator('#offline-android-content .other-browsers-heading')).toHaveText('Other browsers');
  const samsung = page.locator('#offline-android-content details[data-browser="samsung"]');
  const summary = samsung.locator('summary');
  const box = await summary.boundingBox();
  expect(box.height).toBeGreaterThanOrEqual(44);
  await summary.click();
  await expect(samsung).toHaveAttribute('open', '');
  await expect(samsung.locator('.troubleshoot-warning')).toBeVisible();
  await expect(samsung.locator('.clear-steps')).toContainText('"Delete data"');
  await expect(sections).toHaveCount(5);
});
