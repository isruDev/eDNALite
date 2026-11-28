// e2e/helpers.js
// Shared steps for the end-to-end specs. Each Playwright test gets a fresh
// browser context, so every test starts with an empty IndexedDB.
import { expect } from '@playwright/test';

/**
 * Makes file exports use the download fallback, so a test can capture the file.
 *
 * @param {import('@playwright/test').Page} page - Page to prepare. Call before the first goto.
 * @returns {Promise<void>}
 * @example
 * await forceDownloads(page);
 */
export async function forceDownloads(page) {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true });
  });
}

/**
 * Opens the app and waits for the home screen.
 *
 * @param {import('@playwright/test').Page} page - Playwright page.
 * @returns {Promise<void>}
 * @example
 * await openApp(page);
 */
export async function openApp(page) {
  await page.goto('/');
  await expect(page.locator('#new-project-btn')).toBeVisible();
}

/**
 * Creates a project through the form and waits for its dashboard.
 *
 * @param {import('@playwright/test').Page} page - Page showing the home screen.
 * @param {string} title - Project title.
 * @param {{ preset?: 'aquatic'|'organismal'|'custom', customFields?: string[] }} [options] - Template
 *   to pick (default 'custom') and labels of custom text fields to add.
 * @returns {Promise<void>}
 * @example
 * await createProject(page, 'Lake', { preset: 'aquatic', customFields: ['Weather'] });
 */
export async function createProject(page, title, { preset = 'custom', customFields = [] } = {}) {
  await page.click('#new-project-btn');
  await page.fill('#project-title-input', title);
  await page.click(`#preset-picker [data-preset="${preset}"]`);
  for (const label of customFields) {
    await page.click('#add-field-btn');
    await page.locator('#field-list .field-row input').last().fill(label);
  }
  await page.click('#save-project-btn');
  await expect(page.locator('#dashboard-title')).toHaveText(title);
}

/**
 * From a project dashboard, opens sample entry and submits a typed sample ID,
 * ending on the photo prompt.
 *
 * @param {import('@playwright/test').Page} page - Page showing a project dashboard.
 * @param {string} sampleId - Sample ID to type.
 * @returns {Promise<void>}
 * @example
 * await enterSampleId(page, 'LO-001');
 */
export async function enterSampleId(page, sampleId) {
  await page.click('#scan-btn');
  await page.click('#manual-entry-btn');
  await page.fill('#manual-sample-id', sampleId);
  await page.click('#scanner-container .btn-primary');
  await expect(page.locator('#photo-prompt')).toBeVisible();
}

/**
 * Fills every required field and checks every QA/QC box in a metadata form.
 *
 * @param {import('@playwright/test').Page} page - Page showing a sample form.
 * @param {string} [container='#metadata-fields'] - Selector of the metadata container.
 * @returns {Promise<number>} How many controls were filled.
 * @example
 * await fillRequiredFields(page);
 */
export async function fillRequiredFields(page, container = '#metadata-fields') {
  const controls = await page.locator(`${container} .form-field:has(.required-mark) [data-field]`).all();
  for (const control of controls) {
    const kind = await control.evaluate((el) => (el.tagName === 'SELECT' ? 'select' : el.type));
    if (kind === 'select') await control.selectOption({ index: 1 });
    else if (kind === 'checkbox') await control.check();
    else await control.fill((await control.getAttribute('inputmode')) === 'decimal' ? '250' : 'Test value');
  }
  return controls.length;
}

/**
 * Logs one sample without a photo and waits for it on the dashboard.
 *
 * @param {import('@playwright/test').Page} page - Page showing a project dashboard.
 * @param {string} sampleId - Sample ID to type.
 * @param {Record<string, string>} [values={}] - Text values to type, keyed by field label.
 * @returns {Promise<void>}
 * @example
 * await logSample(page, 'LO-001', { Weather: 'Sunny' });
 */
export async function logSample(page, sampleId, values = {}) {
  await enterSampleId(page, sampleId);
  await page.click('#skip-photo-btn');
  await expect(page.locator('#sample-form')).toBeVisible();
  await fillRequiredFields(page);
  for (const [label, value] of Object.entries(values)) {
    await page.getByLabel(label, { exact: true }).fill(value);
  }
  await page.click('#sample-form button[type="submit"]');
  await expect(page.locator('.sample-card', { hasText: sampleId })).toBeVisible();
}

/**
 * Lists text on the current screen whose color contrast is below WCAG AA
 * (4.5:1, or 3:1 for large text).
 *
 * @param {import('@playwright/test').Page} page - Page on the screen to check.
 * @returns {Promise<string[]>} One line per failing element: name, text, ratio.
 * @remarks Backgrounds are composited through transparent ancestors down to
 * the page background. Disabled controls are skipped (WCAG exempts them).
 * @example
 * expect(await lowContrastText(page)).toEqual([]);
 */
export function lowContrastText(page) {
  return page.evaluate(() => {
    /**
     * Parses a computed color into channels.
     *
     * @param {string} css - "rgb(r, g, b)" or "rgba(r, g, b, a)".
     * @returns {[number, number, number, number]} Red, green, blue (0-255) and alpha (0-1).
     */
    const parse = (css) => {
      const n = css.match(/[\d.]+/g).map(Number);
      return [n[0], n[1], n[2], n.length > 3 ? n[3] : 1];
    };

    /**
     * Draws one color over another.
     *
     * @param {[number, number, number, number]} top - Color on top.
     * @param {[number, number, number, number]} under - Opaque color underneath.
     * @returns {[number, number, number, number]} The resulting opaque color.
     */
    const over = (top, under) => [
      top[0] * top[3] + under[0] * (1 - top[3]),
      top[1] * top[3] + under[1] * (1 - top[3]),
      top[2] * top[3] + under[2] * (1 - top[3]),
      1,
    ];

    /**
     * Computes WCAG relative luminance.
     *
     * @param {[number, number, number, number]} color - Opaque color.
     * @returns {number} Luminance from 0 (black) to 1 (white).
     */
    const luminance = (color) => {
      const [r, g, b] = color.slice(0, 3).map((v) => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };

    /**
     * Finds the color visible behind an element's text.
     *
     * @param {Element} el - Element that holds the text.
     * @returns {[number, number, number, number]} Opaque background color.
     */
    const backgroundOf = (el) => {
      const layers = [];
      for (let cur = el; cur; cur = cur.parentElement) {
        const bg = parse(getComputedStyle(cur).backgroundColor);
        if (bg[3] > 0) layers.push(bg);
        if (bg[3] === 1) break;
      }
      const canvas = getComputedStyle(document.documentElement).colorScheme.includes('dark') ? [0, 0, 0, 1] : [255, 255, 255, 1];
      return layers.reverse().reduce((under, top) => over(top, under), canvas);
    };

    const out = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const el = node.parentElement;
      if (!node.textContent.trim() || !el || el.closest(':disabled, script, style')) continue;
      const style = getComputedStyle(el);
      const box = el.getBoundingClientRect();
      if (box.width === 0 || box.height === 0 || style.visibility === 'hidden' || parseFloat(style.fontSize) === 0) continue;
      if ([...document.querySelectorAll('*')].some((a) => a.contains(el) && getComputedStyle(a).opacity === '0')) continue;
      const bg = backgroundOf(el);
      const fg = over(parse(style.color), bg);
      const [hi, lo] = [luminance(fg), luminance(bg)].sort((a, b) => b - a);
      const ratio = (hi + 0.05) / (lo + 0.05);
      const size = parseFloat(style.fontSize);
      const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
      if (ratio < (large ? 3 : 4.5)) {
        const name = el.tagName.toLowerCase() + (el.id ? `#${el.id}` : '') + [...el.classList].map((c) => `.${c}`).join('');
        out.push(`${name} "${node.textContent.trim().slice(0, 30)}" ${ratio.toFixed(2)}:1`);
      }
    }
    return [...new Set(out)];
  });
}
