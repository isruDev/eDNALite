// e2e/themes.spec.js
// Every key screen renders in light and dark, from the system setting and from the app setting.
import {
  test, expect, PHONE_VIEWPORT, PRESET_REQUIRED,
  openApp, beginSample, fillFields, saveSample, openSampleDetail, openFromMore, settleStyles, stubShare,
  createProject, openEntryForm,
} from './helpers.js';

// WebKit can send a page's requests through the service worker's network path,
// where context.route cannot answer them, so the Changelog would reach the real
// GitHub API. Theme checks do not need offline support.
test.use({ viewport: PHONE_VIEWPORT, serviceWorkers: 'block' });

/** Lowest contrast ratio accepted between text and its background (WCAG AA for normal text). */
const MIN_CONTRAST = 4.5;

/**
 * Measures the page background and lists visible text with too little contrast.
 *
 * @param {import('@playwright/test').Page} page - Page on the screen to check.
 * @returns {Promise<{ pageLuminance: number, lowContrast: string[] }>} Luminance of the
 *   page background (0 black to 1 white) and one line per text below MIN_CONTRAST.
 * @remarks Backgrounds are resolved by blending each translucent layer over the
 * layers behind it. Text over a background image or gradient is skipped, as is
 * text in disabled controls.
 */
function inspectTheme(page) {
  return page.evaluate((minContrast) => {
    /**
     * Parses a computed "rgb()" or "rgba()" color.
     *
     * @param {string} css - Computed color string.
     * @returns {{ r: number, g: number, b: number, a: number }|null} Channels, or null for other color formats.
     */
    const parse = (css) => {
      if (!css.startsWith('rgb')) return null;
      const [r, g, b, a = 1] = css.match(/[\d.]+/g).map(Number);
      return { r, g, b, a };
    };

    /**
     * Draws one color over another.
     *
     * @param {{ r: number, g: number, b: number, a: number }} top - Color on top.
     * @param {{ r: number, g: number, b: number }} under - Opaque color underneath.
     * @returns {{ r: number, g: number, b: number, a: number }} The opaque result.
     */
    const blend = (top, under) => ({
      r: top.r * top.a + under.r * (1 - top.a),
      g: top.g * top.a + under.g * (1 - top.a),
      b: top.b * top.a + under.b * (1 - top.a),
      a: 1,
    });

    /**
     * Relative luminance of a color (WCAG formula).
     *
     * @param {{ r: number, g: number, b: number }} color - Opaque color.
     * @returns {number} Luminance from 0 to 1.
     */
    const luminance = (color) => {
      const [r, g, b] = [color.r, color.g, color.b].map((v) => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };

    /**
     * Resolves the opaque background behind an element.
     *
     * @param {Element} el - Element whose backdrop is wanted.
     * @returns {{ r: number, g: number, b: number, a: number }|null} Background color, or
     *   null when an image or gradient is involved.
     */
    const backgroundOf = (el) => {
      const layers = [];
      for (let cur = el; cur; cur = cur.parentElement) {
        const style = getComputedStyle(cur);
        if (style.backgroundImage !== 'none') return null;
        const color = parse(style.backgroundColor);
        if (!color) return null;
        if (color.a > 0) layers.push(color);
        if (color.a === 1) break;
      }
      return layers.reverse().reduce((under, top) => blend(top, under), { r: 255, g: 255, b: 255, a: 1 });
    };

    const lowContrast = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const el = node.parentElement;
      if (!node.textContent.trim() || !el || el.closest(':disabled, script, style')) continue;
      if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
      const style = getComputedStyle(el);
      if (parseFloat(style.fontSize) === 0) continue;
      const background = backgroundOf(el);
      const color = parse(style.color);
      if (!background || !color) continue;
      const fg = luminance(blend(color, background));
      const bg = luminance(background);
      const ratio = (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
      if (ratio < minContrast) {
        const name = el.tagName.toLowerCase() + (el.id ? `#${el.id}` : '') + [...el.classList].map((c) => `.${c}`).join('');
        lowContrast.push(`${name} "${node.textContent.trim().slice(0, 30)}" ${ratio.toFixed(2)}:1`);
      }
    }
    return { pageLuminance: luminance(backgroundOf(document.body) ?? { r: 255, g: 255, b: 255 }), lowContrast: [...new Set(lowContrast)] };
  }, MIN_CONTRAST);
}

/**
 * Walks the key screens of the app and inspects the theme on each one.
 *
 * @param {import('@playwright/test').Page} page - Fresh page with the theme already chosen.
 * @returns {Promise<Array<{ screen: string, pageLuminance: number, lowContrast: string[] }>>} One result per screen.
 */
async function inspectKeyScreens(page) {
  const results = [];
  /**
   * Inspects the screen that is showing now.
   *
   * @param {string} screen - Name used in the failure message.
   * @returns {Promise<void>}
   */
  const inspect = async (screen) => {
    await settleStyles(page);
    results.push({ screen, ...(await inspectTheme(page)) });
  };

  await stubShare(page, 'chrome-android');
  await openApp(page);
  await inspect('home, no projects');

  await page.click('#new-project-btn');
  await page.fill('#project-title-input', 'Theme Lake');
  await page.click('#preset-picker [data-preset="aquatic"]');
  await page.click('#preset-fields [data-key="turbidity_ntu"]');
  await page.click('#add-field-btn');
  await page.locator('#field-list .field-row input').first().fill('Weather');
  await page.click('#save-project-btn'); // blank title is tested elsewhere; this shows the filled form
  await expect(page.locator('#dashboard-title')).toHaveText('Theme Lake');
  await inspect('dashboard, no samples');

  await page.click('#edit-project-btn');
  await expect(page.locator('#field-list .field-row').first()).toHaveAttribute('data-key', /^custom_/);
  await inspect('project form');
  await page.click('#form-back-btn');

  await page.click('#more-btn');
  await expect(page.locator('.more-modal')).toBeVisible();
  await inspect('More menu');
  await page.click('.more-modal-close');

  await page.click('#scan-btn');
  await expect(page.locator('#qr-reader')).toContainText('Camera unavailable');
  await inspect('scanner, camera unavailable');
  await page.locator('[data-view="sample-entry"] .btn-back').click();

  await beginSample(page, 'TH-001');
  await inspect('photo prompt');
  await page.click('#skip-photo-btn');
  await page.click('#sample-form button[type="submit"]');
  await expect(page.locator('#metadata-fields .field-missing').first()).toBeVisible();
  await inspect('sample form, required fields flagged');
  await fillFields(page, PRESET_REQUIRED.aquatic);
  await saveSample(page, 'TH-001');
  await inspect('dashboard, one sample');

  await page.click('#delete-project-btn');
  await expect(page.locator('.confirm-dialog')).toBeVisible();
  await inspect('delete project dialog');
  await page.keyboard.press('Escape');
  await expect(page.locator('.confirm-dialog')).toHaveCount(0);

  await page.click('#export-btn');
  await expect(page.locator('.modal-dialog')).toBeVisible();
  await inspect('export dialog');
  await page.locator('.modal-dialog button', { hasText: 'Cancel' }).click();

  // 'chrome-android' refuses the .db share, so the export downloads and asks if the file saved.
  await page.click('#export-btn');
  await page.locator('.modal-dialog button', { hasText: 'Export SQLite' }).click();
  const question = page.getByRole('dialog', { name: 'Did the SQLite file save?' });
  await expect(question).toBeVisible();
  await inspect('did the export save dialog');
  await question.getByRole('button', { name: 'Not now' }).click();

  await openSampleDetail(page, 'TH-001');
  await page.click('#edit-sample-btn');
  await fillFields(page, { ph: '7.4' }, '#edit-metadata-fields');
  await inspect('sample edit form');
  await page.click('#edit-sample-form button[type="submit"]');
  await expect(page.locator('#edit-history li')).toHaveCount(1);
  await inspect('sample detail with edit history');
  await page.click('#delete-sample-btn');
  await expect(page.locator('#delete-sample-btn')).toHaveText('Tap again to confirm');
  await inspect('sample detail, delete armed');

  await page.locator('#app-header h1').click();
  await expect(page.locator('.project-card')).toBeVisible();
  await inspect('home, one project');

  await openFromMore(page, 'Settings');
  await expect(page.locator('#settings-content .settings-title')).toBeVisible();
  await inspect('settings');
  await page.locator('#settings-content button', { hasText: 'View Changelog' }).click();
  await expect(page.locator('#changelog-content')).not.toBeEmpty();
  await inspect('changelog');
  for (const [label, content] of [
    ['Offline Access (iOS)', '#offline-ios-content'],
    ['Offline Access (Android)', '#offline-android-content'],
    ['About eDNALite', '#about-content'],
  ]) {
    await openFromMore(page, label);
    await expect(page.locator(content)).not.toBeEmpty();
    await expect(page.locator(content)).toBeVisible();
    await inspect(label);
  }
  return results;
}

/**
 * How each theme case is set up: the phone's color scheme and the in-app
 * theme setting ('auto' follows the phone).
 */
const THEME_CASES = [
  { name: 'light: phone light, app setting Auto', system: 'light', setting: 'auto', dark: false },
  { name: 'dark: phone dark, app setting Auto', system: 'dark', setting: 'auto', dark: true },
  { name: 'dark: phone light, app setting Dark', system: 'light', setting: 'dark', dark: true },
  { name: 'light: phone dark, app setting Light', system: 'dark', setting: 'light', dark: false },
];

for (const { name, system, setting, dark } of THEME_CASES) {
  test.describe(name, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: system });
      await page.addInitScript((value) => localStorage.setItem('edna-theme', value), setting);
    });

    test('every key screen renders in the right theme with no errors', async ({ page }) => {
      const results = await inspectKeyScreens(page);
      expect(results).toHaveLength(20);
      const wrongTheme = results.filter((r) => (dark ? r.pageLuminance > 0.1 : r.pageLuminance < 0.7));
      expect(wrongTheme.map((r) => `${r.screen}: page background luminance ${r.pageLuminance.toFixed(2)}`)).toEqual([]);
    });

    test('text on every key screen has at least 4.5:1 contrast', async ({ page }) => {
      const results = await inspectKeyScreens(page);
      /** @type {Map<string, string>} Finding -> first screen it was seen on. */
      const unreadable = new Map();
      for (const { screen, lowContrast } of results) {
        for (const line of lowContrast) if (!unreadable.has(line)) unreadable.set(line, screen);
      }
      expect([...unreadable].map(([line, screen]) => `${line} (first seen: ${screen})`)).toEqual([]);
    });

    test('the More button keeps 4.5:1 contrast while hovered', async ({ page }) => {
      await openApp(page);
      await page.hover('#more-btn');
      await page.evaluate(() => Promise.all(document.getAnimations().map((animation) => animation.finished)));
      expect((await inspectTheme(page)).lowContrast).toEqual([]);
    });

    test.describe('with a 40 m GPS fix', () => {
      test.use({ permissions: ['geolocation'], geolocation: { latitude: 44.5667, longitude: -76.3167, accuracy: 40 } });

      test('the low-accuracy line is a tinted warning box with 4.5:1 contrast', async ({ page }) => {
        await openApp(page);
        await createProject(page, { title: 'Coarse Theme Lake' });
        await openEntryForm(page, 'TH-GPS');
        const gpsValue = page.locator('#gps-value');
        await expect(gpsValue).toContainText('low accuracy, wait or retake');
        await settleStyles(page);
        const look = await gpsValue.evaluate(
          /**
           * Reads the GPS line's colors and resolves the warning tokens of the active theme.
           *
           * @param {HTMLElement} el - The #gps-value element.
           * @returns {{ background: string, borderColor: string, borderWidth: number, color: string,
           *   expected: { background: string, border: string } }} Computed colors plus the expected token values.
           */
          (el) => {
          const style = getComputedStyle(el);
          const probe = document.createElement('div');
          probe.style.backgroundColor = 'var(--color-warning-bg)';
          probe.style.color = 'var(--color-warning)';
          document.body.append(probe);
          const tokens = getComputedStyle(probe);
          const expected = { background: tokens.backgroundColor, border: tokens.color };
          probe.remove();
          return {
            background: style.backgroundColor,
            borderColor: style.borderTopColor,
            borderWidth: parseFloat(style.borderTopWidth),
            color: style.color,
            expected,
          };
        },
        );
        expect(look.background, 'warning background').toBe(look.expected.background);
        expect(look.borderColor, 'warning border').toBe(look.expected.border);
        expect(look.borderWidth, 'border is drawn').toBeGreaterThan(0);
        expect(look.color, 'warning text color').toBe(look.expected.border);
        const unreadable = (await inspectTheme(page)).lowContrast.filter((line) => line.includes('#gps-value'));
        expect(unreadable).toEqual([]);
      });
    });
  });
}
