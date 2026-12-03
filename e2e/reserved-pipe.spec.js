// e2e/reserved-pipe.spec.js
// The reserved pipe rule in the real UI: "|" typed, pasted, dropped, or
// inserted into any field becomes "/", a message says so, and the downloaded
// CSV and SQLite files hold no "|" except the misc_param separators.
import {
  test, expect, PHONE_VIEWPORT,
  openApp, stubShare, exportAs, parseCsv, readSqliteTable, seedDatabase,
  createProject, openEntryForm, fakeKeyboardViewport,
} from './helpers.js';

test.use({ viewport: PHONE_VIEWPORT, permissions: ['geolocation'], geolocation: { latitude: 44.5, longitude: -76.3, accuracy: 5 } });

/** Exact message under a field after a replacement. */
const NOTICE = '| is reserved by the app. Used / instead.';

/** Separator between misc_param entries: the only "|" an export may hold. */
const SEPARATOR = ' | ';

/** Matches either reserved pipe. */
const ANY_PIPE = /[|｜]/;

/**
 * Returns the notice locator that belongs to a field: the first .pipe-notice
 * that follows the field (or its row) in document order.
 *
 * @param {import('@playwright/test').Page} page - Playwright page.
 * @returns {import('@playwright/test').Locator} Locator of the visible notices.
 */
function notice(page) {
  return page.locator('.pipe-notice');
}

/** Shortest time (ms) the message stays (js/pipe-guard.js PIPE_NOTICE_MIN_MS). */
const NOTICE_MIN_MS = 4000;

/**
 * Types text that ends in "|" into a focused field, checks the "/" and the
 * message, then types one more character after the message's minimum time
 * and checks the message went away.
 *
 * @param {import('@playwright/test').Page} page - Playwright page with page.clock installed.
 * @param {import('@playwright/test').Locator} field - Field to type into.
 * @param {string} before - Text typed before the pipe.
 * @returns {Promise<void>}
 */
async function typePipe(page, field, before) {
  await field.click();
  await page.keyboard.type(`${before}|`);
  await expect(field).toHaveValue(`${before}/`);
  await expect(notice(page)).toHaveText(NOTICE);
  await expect(notice(page)).toBeVisible();
  await page.clock.fastForward(NOTICE_MIN_MS);
  await page.keyboard.type('x');
  await expect(field).toHaveValue(`${before}/x`);
  await expect(notice(page)).toHaveCount(0);
}

/**
 * Measures the WCAG 2 contrast ratio of an element's text on the first
 * ancestor background that is not transparent.
 *
 * @param {import('@playwright/test').Locator} locator - Element with text.
 * @returns {Promise<number>} Contrast ratio, 1 to 21.
 */
async function contrastRatio(locator) {
  return locator.evaluate((el) => {
    /**
     * Parses an rgb()/rgba() colour.
     *
     * @param {string} css - Computed colour.
     * @returns {number[]} [r, g, b, a].
     */
    const parse = (css) => {
      const [r, g, b, a = 1] = css.match(/[\d.]+/g).map(Number);
      return [r, g, b, a];
    };
    /**
     * Relative luminance of an sRGB colour (WCAG 2).
     *
     * @param {number[]} rgb - [r, g, b] in 0-255.
     * @returns {number} Luminance 0-1.
     */
    const luminance = (rgb) => {
      const [r, g, b] = rgb.slice(0, 3).map((c) => {
        const s = c / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    let node = el;
    let bg = [255, 255, 255, 0];
    while (node && bg[3] === 0) {
      bg = parse(getComputedStyle(node).backgroundColor);
      node = node.parentElement;
    }
    const fg = luminance(parse(getComputedStyle(el).color));
    const back = luminance(bg);
    return (Math.max(fg, back) + 0.05) / (Math.min(fg, back) + 0.05);
  });
}

/**
 * Pastes text into a field the way a browser does: a paste event carrying a
 * DataTransfer, then (when the page does not cancel it) the text inserted at
 * the caret and an input event of type insertFromPaste.
 *
 * @param {import('@playwright/test').Locator} field - Field to paste into.
 * @param {string} text - Pasted text.
 * @param {'paste'|'drop'} [route='paste'] - Paste from the clipboard or a drag-and-drop.
 * @returns {Promise<void>}
 * @remarks A script-made paste or drop event has no default action in any
 * browser, so the insertion step is done here exactly as the browser does it.
 */
async function transferText(field, text, route = 'paste') {
  await field.evaluate((el, { value, kind }) => {
    const input = /** @type {HTMLInputElement} */ (el);
    input.focus();
    const data = new DataTransfer();
    data.setData('text/plain', value);
    const event = kind === 'paste'
      ? new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })
      : new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true });
    if (!input.dispatchEvent(event)) return;
    const end = input.value.length;
    input.setRangeText(value, input.selectionStart ?? end, input.selectionEnd ?? end, 'end');
    input.dispatchEvent(new InputEvent('input', {
      bubbles: true, inputType: kind === 'paste' ? 'insertFromPaste' : 'insertFromDrop', dataTransfer: data,
    }));
  }, { value: text, kind: route });
}

/**
 * Checks the reserved pipe rule on one export table and returns its separators.
 *
 * @param {string[]} columns - Column names.
 * @param {Array<Record<string, unknown>>} rows - Rows keyed by column.
 * @returns {number} How many misc_param separators the table holds.
 */
function checkCells(columns, rows) {
  let separators = 0;
  for (const name of columns) expect(name).not.toMatch(ANY_PIPE);
  for (const row of rows) {
    for (const name of columns) {
      const text = row[name] == null ? '' : String(row[name]);
      if (name !== 'misc_param') {
        expect(text, `${name}`).not.toMatch(ANY_PIPE);
        continue;
      }
      if (text === '') continue;
      const entries = text.split(SEPARATOR);
      separators += entries.length - 1;
      for (const entry of entries) expect(entry, 'misc_param entry').not.toMatch(ANY_PIPE);
    }
  }
  return separators;
}

/**
 * Counts one character in a text.
 *
 * @param {string} text - Text to search.
 * @param {string} char - The character.
 * @returns {number} Occurrences.
 */
function count(text, char) {
  return text.split(char).length - 1;
}

/**
 * Exports CSV and SQLite and checks every cell and every byte of both files.
 *
 * @param {import('@playwright/test').Page} page - Page showing the project dashboard.
 * @returns {Promise<{ csv: ReturnType<typeof parseCsv>, sqlite: Awaited<ReturnType<typeof readSqliteTable>> }>}
 *   Both parsed tables, for more checks.
 */
async function exportAndCheck(page) {
  const csvFile = await exportAs(page, 'CSV');
  expect(csvFile.filename).not.toMatch(ANY_PIPE);
  const csvText = csvFile.buffer.toString('utf8');
  const csv = parseCsv(csvFile.buffer);
  expect(count(csvText, '|')).toBe(checkCells(csv.headers, csv.rows));
  expect(count(csvText, '｜')).toBe(0);

  const dbFile = await exportAs(page, 'SQLite');
  expect(dbFile.filename).not.toMatch(ANY_PIPE);
  const sqlite = await readSqliteTable(dbFile.buffer);
  const separators = checkCells(sqlite.columns, sqlite.rows);
  const cellText = sqlite.rows.flatMap((r) => Object.values(r)).map((v) => (v == null ? '' : String(v))).join('\n');
  expect(count(cellText, '|')).toBe(separators);
  expect(count(cellText, '｜')).toBe(0);
  return { csv, sqlite };
}

test.describe('Reserved "|" character', () => {
  test('every input route writes "/" with a message, and exports hold no stray "|"', async ({ page, browserName }) => {
    test.setTimeout(60000);
    await page.clock.install();
    await stubShare(page, 'download');
    await openApp(page);

    // Project title: typed with the keyboard.
    await page.click('#new-project-btn');
    const title = page.locator('#project-title-input');
    await typePipe(page, title, 'Lake');
    await page.keyboard.insertText(' N｜');
    await expect(title).toHaveValue('Lake/x N/');
    await expect(notice(page)).toBeVisible();

    // Custom field name: typed, then insertText (IME commit / dictation path).
    await page.click('#preset-picker [data-preset="custom"]');
    await page.click('#add-field-btn');
    const fieldName = page.locator('#field-list .field-row input').first();
    await typePipe(page, fieldName, 'Wind');
    await page.keyboard.insertText(' a|b');
    await expect(fieldName).toHaveValue('Wind/x a/b');
    await expect(notice(page)).toHaveText(NOTICE);
    await page.click('#save-project-btn');
    await expect(page.locator('#dashboard-title')).toHaveText('Lake/x N/');

    // Manual sample ID.
    await page.click('#scan-btn');
    await page.click('#manual-entry-btn');
    const manualId = page.locator('#manual-sample-id');
    await typePipe(page, manualId, 'S-1');
    await page.click('#scanner-container .btn-primary');
    await page.click('#skip-photo-btn');
    await expect(page.locator('#display-sample-id')).toHaveText('S-1/x');

    // Sample field: typed, pasted (DataTransfer), dropped, and a real clipboard paste on Chromium.
    const value = page.locator('#metadata-fields input[type="text"]').first();
    await typePipe(page, value, 'calm');
    await transferText(value, ' a | b');
    await expect(value).toHaveValue('calm/x a / b');
    await expect(notice(page)).toHaveText(NOTICE);
    await transferText(value, ' c｜d', 'drop');
    await expect(value).toHaveValue('calm/x a / b c/d');
    if (browserName === 'chromium') {
      await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
      await page.evaluate(() => navigator.clipboard.writeText(' e|f'));
      await value.focus();
      await page.keyboard.press('End');
      await page.keyboard.press('ControlOrMeta+V');
      await expect(value).toHaveValue('calm/x a / b c/d e/f');
    }
    await expect(notice(page)).toBeVisible();
    await value.blur();
    await expect(notice(page)).toHaveCount(0);

    await page.click('#sample-form button[type="submit"]');
    await expect(page.locator('.sample-card', { hasText: 'S-1/x' })).toBeVisible();

    const { csv, sqlite } = await exportAndCheck(page);
    expect(csv.rows[0]).toMatchObject({ samp_name: 'S-1/x', project_name: 'Lake/x N/' });
    expect(csv.rows[0].misc_param).toContain('Wind/x a/b;calm/x a / b c/d');
    expect(sqlite.rows[0].samp_name).toBe('S-1/x');
  });

  test('old data saved with "|" exports without a stray "|"', async ({ page }) => {
    await stubShare(page, 'download');
    const now = '2026-06-12T13:00:00.000Z';
    await seedDatabase(page, {
      projects: [{
        id: 'old-p', title: 'Old|Lake', templateId: 'custom', createdAt: now, updatedAt: now,
        fields: [{ key: 'k|1', label: 'Notes|A', type: 'text', status: 'optional' }],
      }],
      samples: [{
        id: 'old-s', projectId: 'old-p', sampleId: 'O|1', scannedAt: '2026-06-12T09:00', latitude: null,
        longitude: null, gpsAccuracy: null, metadata: { 'k|1': 'x | y', 'gone|key': 'z｜w' },
        photoFilename: 'O|1.jpg', editLog: [{ at: now, field: 'k|1', from: 'a|b', to: 'x | y' }],
        createdAt: now, updatedAt: now,
      }],
    });
    await openApp(page);
    await page.locator('.project-card', { hasText: 'Old|Lake' }).click();
    await expect(page.locator('#dashboard-title')).toHaveText('Old|Lake');
    const { csv } = await exportAndCheck(page);
    expect(csv.rows[0].samp_name).toBe('O/1');
    expect(csv.rows[0].edit_log).toContain('a/b -> x / y');
  });

  test('message colour is readable in the light and dark themes (4.5:1)', async ({ page }) => {
    await openApp(page);
    await page.click('#new-project-btn');
    await page.locator('#project-title-input').click();
    await page.keyboard.type('a|');
    for (const scheme of /** @type {const} */ (['light', 'dark'])) {
      await page.emulateMedia({ colorScheme: scheme });
      expect(await contrastRatio(notice(page)), scheme).toBeGreaterThanOrEqual(4.5);
    }
  });

  test('message is readable on the dark scanner panel in the light and dark themes (4.5:1)', async ({ page }) => {
    await openApp(page);
    await createProject(page, { title: 'Panel' });
    await page.click('#scan-btn');
    await page.click('#manual-entry-btn');
    await page.locator('#manual-sample-id').click();
    await page.keyboard.type('s|');
    await expect(page.locator('#scanner-container .pipe-notice')).toHaveText(NOTICE);
    await expectClear(page.locator('#scanner-container .pipe-notice'), [
      page.locator('#manual-sample-id'), page.locator('#scanner-container .btn-primary'),
    ]);
    for (const scheme of /** @type {const} */ (['light', 'dark'])) {
      await page.emulateMedia({ colorScheme: scheme });
      expect(await contrastRatio(page.locator('#scanner-container .pipe-notice')), scheme).toBeGreaterThanOrEqual(4.5);
    }
  });

  test('a low field and its message are scrolled above the keyboard (Android 2.10)', async ({ page }) => {
    await page.addInitScript(fakeKeyboardViewport);
    await openApp(page);
    await createProject(page, { title: 'Low', preset: 'aquatic' });
    await openEntryForm(page, 'LOW-1');
    const field = page.locator('#metadata-fields input[type="text"]').first();
    // Put the field low on the page, then open a 330 px keyboard: the field
    // is inside the page but below the visible area, as on the Pixel.
    await field.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top - 560));
    await page.evaluate(() => window.__openKeyboard(330, 0));
    await field.focus();
    await page.keyboard.type('calm|');
    await expect(notice(page)).toHaveText(NOTICE);

    const box = await page.evaluate(() => {
      const vv = window.visualViewport;
      const header = document.getElementById('app-header').getBoundingClientRect();
      const input = document.activeElement.getBoundingClientRect();
      const message = document.querySelector('.pipe-notice').getBoundingClientRect();
      return { top: Math.max(vv.offsetTop, header.bottom), bottom: vv.offsetTop + vv.height, input, message };
    });
    expect(box.input.top).toBeGreaterThanOrEqual(box.top - 1);
    // Chrome's autofill bar (48 px) covers the bottom of the visible area.
    expect(box.message.bottom).toBeLessThanOrEqual(box.bottom - 48);
  });

  test('showing and hiding the message never moves Save or any other element (iOS SE finding)', async ({ page }) => {
    await page.clock.install();
    await page.addInitScript(fakeKeyboardViewport);
    await stubShare(page, 'download');
    await openApp(page);
    await createProject(page, { title: 'Still', customFields: [{ name: 'Notes' }, { name: 'Last' }] });
    await openEntryForm(page, 'STILL-1');
    const field = page.locator('#metadata-fields input[type="text"]').last();
    const save = page.locator('#sample-form button[type="submit"]');

    // A 330 px keyboard opens and the visible area pans so the field sits just
    // above it, as iOS does at the bottom of a page that cannot scroll further.
    await field.focus();
    await field.evaluate(/**
     * Opens the fake keyboard, panned so the field bottom is 60 px above it.
     *
     * @param {Element} el - The field.
     * @returns {void}
     */ (el) => {
      const keyboard = 330;
      const pan = Math.max(0, el.getBoundingClientRect().bottom - (window.innerHeight - keyboard - 60));
      window.__openKeyboard(keyboard, pan);
    });
    const before = await formLayout(page);

    // Showing: the message is readable and nothing else moved in the page.
    await page.keyboard.type('a|');
    await expect(notice(page)).toHaveText(NOTICE);
    await expect(notice(page)).toBeVisible();
    expect(await formLayout(page)).toEqual(before);
    await expectReadable(page, field, save);

    // Hiding on leaving the field: Save stays where the finger is.
    const shown = await save.boundingBox();
    await field.blur();
    await expect(notice(page)).toHaveCount(0);
    expect(await save.boundingBox()).toEqual(shown);
    expect(await formLayout(page)).toEqual(before);

    // Hiding on the next keystroke after the minimum time: Save stays too.
    await field.focus();
    await page.keyboard.type('|');
    await expect(notice(page)).toBeVisible();
    const shownAgain = await save.boundingBox();
    await page.clock.fastForward(NOTICE_MIN_MS);
    await page.keyboard.type('x');
    await expect(notice(page)).toHaveCount(0);
    expect(await save.boundingBox()).toEqual(shownAgain);

    // A tap on Save while the message shows saves the sample at the first tap.
    await page.keyboard.type('|');
    await expect(notice(page)).toBeVisible();
    await save.click();
    await expect(page.locator('.sample-card', { hasText: 'STILL-1' })).toBeVisible();
  });
});

/**
 * Reads the page position (scroll included) and size of every element of the
 * sample form except the message, so any reflow shows up as a difference.
 *
 * @param {import('@playwright/test').Page} page - Page showing the sample form.
 * @returns {Promise<string[]>} One "index TAG x,y,w,h" line per element.
 */
async function formLayout(page) {
  return page.evaluate(/**
   * Lists the form elements' page boxes, in document order.
   *
   * @returns {string[]} One line per element.
   */ () => [...document.querySelectorAll('#sample-form *')]
    .filter(/**
     * Skips the message and its content.
     *
     * @param {Element} el - A form element.
     * @returns {boolean} True when the element is not part of the message.
     */ (el) => !el.closest('.pipe-notice'))
    .map(/**
     * Formats one element's page box.
     *
     * @param {Element} el - A form element.
     * @param {number} i - Its index in document order.
     * @returns {string} "index TAG x,y,w,h" in page coordinates.
     */ (el, i) => {
      const r = el.getBoundingClientRect();
      return `${i} ${el.tagName} ${r.left + scrollX},${r.top + scrollY},${r.width},${r.height}`;
    }));
}

/**
 * Checks the message box does not cover any of the given elements.
 *
 * @param {import('@playwright/test').Locator} message - The shown message.
 * @param {import('@playwright/test').Locator[]} others - Elements that must stay uncovered.
 * @returns {Promise<void>}
 */
async function expectClear(message, others) {
  const msg = await message.boundingBox();
  for (const other of others) {
    const box = await other.boundingBox();
    const overlaps = msg.x < box.x + box.width && box.x < msg.x + msg.width
      && msg.y < box.y + box.height && box.y < msg.y + msg.height;
    expect(overlaps, `message covers ${other}`).toBe(false);
  }
}

/**
 * Checks the shown message is readable: inside the visible area above the
 * keyboard, on an opaque background, and covering neither the field nor Save.
 *
 * @param {import('@playwright/test').Page} page - Page showing the message.
 * @param {import('@playwright/test').Locator} field - The field typed into.
 * @param {import('@playwright/test').Locator} save - The Save button.
 * @returns {Promise<void>}
 */
async function expectReadable(page, field, save) {
  const area = await page.evaluate(/**
   * Reads the visible area: below the header, above the keyboard and Chrome's 48 px autofill bar.
   *
   * @returns {{ top: number, bottom: number }} Area in layout viewport coordinates.
   */ () => {
    const vv = window.visualViewport;
    const header = document.getElementById('app-header').getBoundingClientRect();
    return { top: Math.max(vv.offsetTop, header.bottom), bottom: vv.offsetTop + vv.height - 48 };
  });
  const msg = await notice(page).boundingBox();
  expect(msg.y).toBeGreaterThanOrEqual(area.top - 1);
  expect(msg.y + msg.height).toBeLessThanOrEqual(area.bottom + 1);
  await expectClear(notice(page), [field, save]);
  const alpha = await notice(page).evaluate(/**
   * Reads the alpha of the message background.
   *
   * @param {Element} el - The message.
   * @returns {number} Alpha 0-1 (1 for an rgb() colour).
   */ (el) => {
    const parts = getComputedStyle(el).backgroundColor.match(/[\d.]+/g).map(Number);
    return parts.length > 3 ? parts[3] : 1;
  });
  expect(alpha).toBe(1);
}
