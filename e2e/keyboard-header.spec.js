// e2e/keyboard-header.spec.js
// Header and Back stay on screen while the iOS keyboard is open (T14-1), and
// nothing sits under the status bar or Dynamic Island.
// Playwright cannot open the real iOS keyboard. iOS pans the visible area down
// inside the page (visualViewport.offsetTop) instead of shrinking the page; a
// fake visualViewport does the same here. A real-keyboard check stays on the
// iOS Simulator test plan.
import {
  test, expect, PHONE_VIEWPORT, openApp, createProject, openEntryForm, fakeKeyboardViewport,
} from './helpers.js';

test.use({ viewport: PHONE_VIEWPORT });

/**
 * Shows the "Update ready" banner on the open page.
 *
 * @param {import('@playwright/test').Page} page - Page with the app loaded.
 * @returns {Promise<void>} Resolves when the banner is in the page.
 */
async function showBanner(page) {
  await page.evaluate(async () => {
    const { showUpdateBanner } = await import('./js/update-banner.js');
    showUpdateBanner(() => {});
  });
}

/**
 * Returns the top edge of an element relative to the layout viewport.
 *
 * @param {import('@playwright/test').Locator} locator - The element.
 * @returns {Promise<number>} getBoundingClientRect().top in CSS px.
 */
function topOf(locator) {
  return locator.evaluate((el) => el.getBoundingClientRect().top);
}

/**
 * Lists the CSS declarations of a selector, across all style sheets.
 *
 * @param {import('@playwright/test').Page} page - Page with the app style sheet.
 * @param {string} selector - Exact selector text of the rule.
 * @returns {Promise<string>} The rules' cssText, joined.
 */
function ruleText(page, selector) {
  return page.evaluate((sel) => [...document.styleSheets]
    .flatMap((sheet) => [...sheet.cssRules])
    .filter((rule) => rule.selectorText === sel)
    .map((rule) => rule.cssText)
    .join('\n'), selector);
}

test.describe('header while typing in a lower field', () => {
  test.beforeEach(async ({ context }) => {
    await context.addInitScript(fakeKeyboardViewport);
  });

  test('header and Back stay at the top of the visible area', async ({ page }) => {
    await openApp(page);
    await createProject(page, { title: 'Keyboard', preset: 'aquatic' });
    await openEntryForm(page, 'KEY-001');

    const header = page.locator('#app-header');
    const back = page.locator('[data-view="sample-entry"] .btn-back');
    const lower = page.locator('#metadata-fields [data-field="field_notes"]');

    // Focus a lower field and scroll the page to it: the sticky header stays at the top.
    await lower.focus();
    await lower.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    expect(await topOf(header)).toBeCloseTo(0, 0);

    // The keyboard opens: iOS pans the visible area 300px down inside the page.
    await page.evaluate(() => window.__panTo(300));
    await expect.poll(() => topOf(header)).toBeCloseTo(300, 0);
    expect(await topOf(back)).toBeCloseTo(300, 0);
    const headerBox = await header.boundingBox();
    const backBox = await back.boundingBox();
    expect(backBox.y + backBox.height).toBeLessThanOrEqual(headerBox.y + headerBox.height + 0.5);

    // The keyboard closes.
    await page.evaluate(() => window.__panTo(0));
    await expect.poll(() => topOf(header)).toBeCloseTo(0, 0);
  });

  test('home screen New button moves with the header too', async ({ page }) => {
    await openApp(page);
    await page.evaluate(() => window.__panTo(120));
    const header = page.locator('#app-header');
    await expect.poll(() => topOf(header)).toBeCloseTo(120, 0);
    expect(await topOf(page.locator('#home-actions'))).toBeCloseTo(120, 0);
  });
});

test.describe('"Update ready" banner while the keyboard is open', () => {
  test.beforeEach(async ({ context }) => {
    await context.addInitScript(fakeKeyboardViewport);
  });

  test('sits on the bottom of the visible area, not under the keyboard', async ({ page }) => {
    await openApp(page);
    await showBanner(page);
    const banner = page.locator('#update-banner');
    const height = await page.evaluate(() => document.documentElement.clientHeight);
    await expect.poll(() => banner.evaluate((el) => el.getBoundingClientRect().bottom)).toBeCloseTo(height, 0);

    // A 336px keyboard opens with the visible area panned 100px: it ends at 608px.
    await page.evaluate(() => window.__openKeyboard(336, 100));
    await expect.poll(() => banner.evaluate((el) => el.getBoundingClientRect().bottom)).toBeCloseTo(100 + height - 336, 0);
    await expect(banner.getByRole('button', { name: 'Reload now' })).toBeInViewport();

    // The keyboard closes: back on the page bottom.
    await page.evaluate(() => window.__openKeyboard(0, 0));
    await expect.poll(() => banner.evaluate((el) => el.getBoundingClientRect().bottom)).toBeCloseTo(height, 0);
  });

  test('sits on the keyboard toolbar when iOS reports a clientHeight 62px short (iPhone 17)', async ({ page }) => {
    await openApp(page);
    const height = await page.evaluate(() => window.innerHeight);
    // iOS 26: clientHeight is 812 while bottom-fixed elements sit on 874.
    await page.evaluate((h) => {
      Object.defineProperty(document.documentElement, 'clientHeight', { configurable: true, get: () => h - 62 });
    }, height);
    await showBanner(page);
    const banner = page.locator('#update-banner');
    // The keyboard and its toolbar take 376px; nothing is panned.
    await page.evaluate(() => window.__openKeyboard(376, 0));
    await expect.poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue('--vv-bottom'))).toBe('376px');
    await expect.poll(() => banner.evaluate((el) => el.getBoundingClientRect().bottom)).toBeCloseTo(height - 376, 0);
    const button = await banner.getByRole('button', { name: 'Reload now' }).boundingBox();
    expect(button.y + button.height).toBeLessThanOrEqual(height - 376 + 0.5);

    // The keyboard closes: back on the page bottom.
    await page.evaluate(() => window.__openKeyboard(0, 0));
    await expect.poll(() => banner.evaluate((el) => el.getBoundingClientRect().bottom)).toBeCloseTo(height, 0);
  });

  test('drops the home-indicator padding while the keyboard covers it', async ({ page }) => {
    await openApp(page);
    expect(await ruleText(page, '.update-banner')).toMatch(/env\(safe-area-inset-bottom, 0px\) - var\(--vv-bottom/);
  });

  test('never grows above the visible area; the content scrolls inside it', async ({ page }) => {
    await openApp(page);
    await showBanner(page);
    const banner = page.locator('#update-banner');
    // A tiny visible area (landscape, large text): 120px tall, panned 600px down.
    await page.evaluate(() => window.__openKeyboard(document.documentElement.clientHeight - 120, 600));
    await expect.poll(() => banner.evaluate((el) => el.getBoundingClientRect().bottom)).toBeCloseTo(720, 0);
    expect(await banner.evaluate((el) => el.getBoundingClientRect().top)).toBeGreaterThanOrEqual(600 - 0.5);
    expect(await banner.evaluate((el) => getComputedStyle(el).overflowY)).toBe('auto');
  });

  test('pads by the safe area on the top and the bottom', async ({ page }) => {
    await openApp(page);
    const rule = await ruleText(page, '.update-banner');
    expect(rule).toContain('safe-area-inset-bottom');
    expect(rule).toContain('safe-area-inset-top');
  });
});

test.describe('status bar and Dynamic Island', () => {
  test('the page may draw under the status bar (viewport-fit=cover)', async ({ page }) => {
    await openApp(page);
    expect(await page.locator('meta[name="viewport"]').getAttribute('content')).toContain('viewport-fit=cover');
  });

  test('header pads its top by the safe area and is sticky; Back and New sit below that padding', async ({ page }) => {
    await openApp(page);
    expect(await page.locator('#app-header').evaluate((el) => getComputedStyle(el).position)).toBe('sticky');
    expect(await ruleText(page, '.app-header')).toContain('env(safe-area-inset-top');
    expect(await ruleText(page, '.view .btn-back')).toMatch(/top: env\(safe-area-inset-top/);
    expect(await ruleText(page, '#home-actions')).toMatch(/top: env\(safe-area-inset-top/);
  });

  test('a scrolled-to field stops below the header and the status bar', async ({ page }) => {
    await openApp(page);
    const padding = await page.evaluate(() => getComputedStyle(document.documentElement).scrollPaddingTop);
    expect(parseFloat(padding)).toBeGreaterThanOrEqual(56);
    expect(await ruleText(page, 'html')).toContain('safe-area-inset-top');
  });
});
