// e2e/status-bar.spec.js
// Status bar area of the installed app: the same green as the header, with light text.
import { test, expect, PHONE_VIEWPORT, openApp } from './helpers.js';

test.use({ viewport: PHONE_VIEWPORT });

/**
 * Reads the colors that decide how the status bar looks.
 *
 * @param {import('@playwright/test').Page} page - Page showing the app.
 * @returns {Promise<{ header: string, html: string, body: string, pageBg: string, themeColor: string, barStyle: string|null }>}
 *   Computed rgb() colors of the header, <html> and <body>, the --color-background
 *   token, the theme-color tag that applies now, and the iOS status bar style.
 */
function statusBarColors(page) {
  return page.evaluate(() => {
    /**
     * Turns any CSS color into the computed rgb() form.
     *
     * @param {string} color - CSS color.
     * @returns {string} The computed color.
     */
    const rgb = (color) => {
      const probe = document.createElement('span');
      probe.style.color = color;
      document.body.appendChild(probe);
      const value = getComputedStyle(probe).color;
      probe.remove();
      return value;
    };
    const tag = [...document.querySelectorAll('meta[name="theme-color"]')]
      .find((m) => !m.media || matchMedia(m.media).matches);
    const root = getComputedStyle(document.documentElement);
    return {
      header: getComputedStyle(document.getElementById('app-header')).backgroundColor,
      html: root.backgroundColor,
      body: getComputedStyle(document.body).backgroundColor,
      pageBg: rgb(root.getPropertyValue('--color-background').trim()),
      themeColor: rgb(tag.content),
      barStyle: document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')?.content ?? null,
    };
  });
}

for (const scheme of ['light', 'dark']) {
  for (const theme of ['auto', 'light', 'dark']) {
    test(`system ${scheme}, theme ${theme}: status bar area is the header green`, async ({ page, context }) => {
      await context.addInitScript((value) => {
        if (location.protocol.startsWith('http')) localStorage.setItem('edna-theme', value);
      }, theme);
      await page.emulateMedia({ colorScheme: scheme });
      await openApp(page);

      const colors = await statusBarColors(page);
      // iOS 26 Home Screen apps color the status bar from the <html> background.
      expect(colors.html).toBe(colors.header);
      // Android and Safari use theme-color.
      expect(colors.themeColor).toBe(colors.header);
      // The page itself keeps its own background.
      expect(colors.body).toBe(colors.pageBg);
      expect(colors.body).not.toBe(colors.header);
      // Light status bar text, page drawn under the bar.
      expect(colors.barStyle).toBe('black-translucent');
    });
  }
}

test('the page background covers the screen, so the green shows only above the header', async ({ page }) => {
  await openApp(page);
  const cover = await page.evaluate(() => ({
    body: document.body.getBoundingClientRect().height,
    viewport: window.innerHeight,
  }));
  expect(cover.body).toBeGreaterThanOrEqual(cover.viewport - 0.5);
});
