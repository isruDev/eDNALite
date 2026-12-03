import { test, expect, openApp, createProject, openEntryForm, fillFields, PRESET_REQUIRED } from './helpers.js';

/** Largest sample form scale the Settings page allows (SCALE_MAX in js/views/settings.js). */
const MAX_SCALE = '1.6';

/** Phone widths checked: the common small iPhone, and the narrowest phone still in use. */
const WIDTHS = [375, 320];

/**
 * Collects layout problems in the active view: an element that reaches past
 * the left or right edge of the viewport, or two side-by-side items of one
 * row (label and button, input and button) that cover each other.
 *
 * @param {import('@playwright/test').Page} page - Playwright page.
 * @returns {Promise<string[]>} One message per problem; empty when the layout fits.
 */
async function layoutProblems(page) {
  return page.evaluate(() => {
    const problems = [];
    const width = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth > width) {
      problems.push(`page scrolls sideways: ${document.documentElement.scrollWidth} > ${width}`);
    }
    /**
     * Tells whether an element takes up space on screen.
     *
     * @param {Element} el - Element to test.
     * @returns {boolean} True when it has a size and is not hidden.
     */
    const shown = (el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
    };
    /**
     * Names an element for a problem message.
     *
     * @param {Element} el - Element to name.
     * @returns {string} Tag, id and a short text.
     */
    const name = (el) => `${el.tagName.toLowerCase()}#${el.id} "${(el.textContent || el.value || '').trim().slice(0, 24)}"`;
    const view = document.querySelector('.view.active');
    for (const el of view.querySelectorAll('.form-field *')) {
      if (!shown(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.left < -0.5 || r.right > width + 0.5) problems.push(`${name(el)} spans ${Math.round(r.left)}..${Math.round(r.right)}`);
    }
    // A one-line control cannot wrap: a value too long for it ends in "...",
    // and a pick list stops growing at 1.25rem so more of its value shows.
    for (const control of view.querySelectorAll('.form-field input[type="text"], .form-field select')) {
      if (!shown(control)) continue;
      const style = getComputedStyle(control);
      if (style.textOverflow !== 'ellipsis') problems.push(`${name(control)} cuts long text without "..."`);
      const rootSize = parseFloat(getComputedStyle(document.documentElement).fontSize);
      if (control.tagName === 'SELECT' && parseFloat(style.fontSize) > 1.25 * rootSize + 0.5) {
        problems.push(`${name(control)} text is ${style.fontSize}`);
      }
    }
    // A label word too wide for its line is split with a hyphen, not cut mid-word.
    for (const label of view.querySelectorAll('.form-field label, .form-field .field-label')) {
      if (shown(label) && getComputedStyle(label).hyphens !== 'auto') problems.push(`${name(label)} splits words without a hyphen`);
    }
    for (const row of view.querySelectorAll('.field-label-row, .signed-number')) {
      const items = [...row.children].filter(shown);
      for (let i = 1; i < items.length; i += 1) {
        const a = items[i - 1].getBoundingClientRect();
        const b = items[i].getBoundingClientRect();
        const overlap = a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
        if (overlap) problems.push(`${name(items[i - 1])} covers ${name(items[i])}`);
      }
    }
    return problems;
  });
}

test.describe('Sample form at the largest text scale (F18)', () => {
  test.beforeEach(async ({ context }) => {
    await context.addInitScript((scale) => {
      if (location.protocol.startsWith('http')) localStorage.setItem('edna-scale', scale);
    }, MAX_SCALE);
  });

  for (const width of WIDTHS) {
    test(`${width}px wide: nothing overflows or overlaps`, async ({ page }) => {
      await page.setViewportSize({ width, height: 700 });
      await openApp(page);
      await createProject(page, {
        title: `Scale ${width}`,
        preset: 'aquatic',
        customFields: [{ name: 'Air Temperature Celsius Reading' }],
      });
      await openEntryForm(page, `SCALE-${width}`);

      expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--ui-scale').trim()))
        .toBe(MAX_SCALE);
      expect(await layoutProblems(page)).toEqual([]);

      await fillFields(page, PRESET_REQUIRED.aquatic);
      await page.click('#sample-form button[type="submit"]');
      await page.locator('.sample-card').first().click();
      await page.click('#edit-sample-btn');
      await expect(page.locator('#edit-sample-form')).toBeVisible();
      expect(await layoutProblems(page)).toEqual([]);
    });
  }
});
