// e2e/helpers.js
// Shared fixtures and flow helpers for the Playwright suite.
import { test as base, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import Papa from 'papaparse';
import initSqlJs from 'sql.js';

/** Phone viewport used by the field-condition specs. */
export const PHONE_VIEWPORT = { width: 390, height: 844 };

/** Longest wait (ms) for a download to start after its trigger; a third of the test timeout. */
const DOWNLOAD_WAIT_MS = 10000;

/** Name of the app's IndexedDB database (must match DB_NAME in js/db.js). */
export const DB_NAME = 'edna-logger';

/**
 * Values that satisfy every required and QA/QC field of each preset, keyed by
 * field key. Checkbox fields take a boolean.
 *
 * @type {Readonly<Record<'aquatic'|'organismal', Record<string, string|boolean>>>}
 */
export const PRESET_REQUIRED = Object.freeze({
  aquatic: {
    samplers: 'LS, AT',
    site_name: 'Canada: Ontario, Lake Opinicon',
    sample_type: 'Field Sample',
    env_broad_scale: 'freshwater lake biome [ENVO:01000252]',
    env_local_scale: 'lake [ENVO:00000020]',
    env_medium: 'Freshwater',
    collection_method: 'Peristaltic pump',
    volume_filtered_ml: '1000',
    filter: '0.22 µm Sterivex (PES)',
    samp_store_sol: 'None',
    samp_store_temp: '-20 °C (freezer)',
    qaqc_gloves_used: true,
    qaqc_gear_decon: true,
    qaqc_sample_sealed: true,
  },
  organismal: {
    collectors: 'LS',
    site_name: 'Canada: Ontario, Bog trail',
    organism_group: 'Plantae (Vascular)',
    taxon_id: 'Picea mariana',
    env_broad_scale: 'temperate coniferous forest biome [ENVO:01000211]',
    env_local_scale: 'peatland [ENVO:00000044]',
    tissue: 'Leaf/Needle punch',
    samp_store_sol: 'Silica desiccant (dry)',
    samp_store_temp: 'Room temp (no cooling)',
    qaqc_gloves_used: true,
    qaqc_tools_sterilized: true,
  },
});

/**
 * Every request the Changelog makes to the GitHub API. Tests answer it with
 * CHANGELOG_COMMITS so they never depend on the network or GitHub's rate limit.
 */
export const GITHUB_API = 'https://api.github.com/**';

/** A two-commit GitHub API response in the shape the Changelog reads. */
const CHANGELOG_COMMITS = [
  { sha: 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678', commit: { message: 'feat: second commit\n\nBody', author: { date: '2026-11-02T12:00:00Z' } } },
  { sha: '0f1e2d3c4b5a69788796a5b4c3d2e1f012345678', commit: { message: 'fix: first commit', author: { date: '2026-11-01T12:00:00Z' } } },
];

/**
 * Playwright `test` with a guard that fails any test in which a page logs a
 * console error or throws an uncaught error. The GitHub API is always answered
 * from a fixed response (see GITHUB_API).
 *
 * Option `allowedConsoleErrors` (one RegExp, or null) matches errors a test expects, for
 * example the error the app logs when it reports a failed export.
 *
 * Option `camera` ('none' by default) makes every page act as a device without a
 * camera, so the scanner shows its fallback message on every machine. 'device' keeps
 * the browser's own camera (camera.spec.js uses Chromium's fake capture device).
 */
export const test = base.extend({
  allowedConsoleErrors: [null, { option: true }],
  camera: ['none', { option: true }],
  cameraStub: [
    async ({ context, camera }, use) => {
      if (camera === 'none') await context.addInitScript(removeCamera);
      await use(undefined);
    },
    { auto: true },
  ],
  githubStub: [
    async ({ context }, use) => {
      await context.route(GITHUB_API, (route) => route.fulfill({ json: CHANGELOG_COMMITS }));
      await use(undefined);
    },
    { auto: true },
  ],
  consoleGuard: [
    async ({ context, allowedConsoleErrors }, use) => {
      /** @type {string[]} */
      const problems = [];
      context.on('console', (msg) => {
        if (msg.type() === 'error') problems.push(`console.error: ${msg.text()} [${msg.location().url}]`);
      });
      context.on('weberror', (webError) => {
        problems.push(`uncaught: ${webError.error().message}`);
      });
      await use(problems);
      const unexpected = problems.filter((p) => !allowedConsoleErrors?.test(p));
      expect(unexpected, 'console errors and uncaught page errors').toEqual([]);
    },
    { auto: true },
  ],
});

/**
 * Makes the page act as a device without a camera: getUserMedia rejects with
 * NotFoundError and no video input is listed. Runs in the page, before app code.
 *
 * @returns {void}
 * @remarks Browsers differ by host: WebKit on Windows and the headless Chromium
 * shell have no camera, while WebKit on a Mac uses the Mac's built-in camera and
 * waits on a permission prompt that never resolves in a test. The stub gives every
 * host the same no-camera device. It replaces the methods on MediaDevices.prototype:
 * in Mac WebKit an own property set on the navigator.mediaDevices instance does not
 * reliably survive to the app's call.
 */
function removeCamera() {
  if (typeof MediaDevices === 'undefined') return;
  Object.defineProperty(MediaDevices.prototype, 'getUserMedia', {
    configurable: true,
    writable: true,
    value: () => Promise.reject(new DOMException('Requested device not found', 'NotFoundError')),
  });
  Object.defineProperty(MediaDevices.prototype, 'enumerateDevices', {
    configurable: true,
    writable: true,
    value: () => Promise.resolve([]),
  });
}

export { expect };
export { startAppServer } from './app-server.js';

/**
 * Opens the app and waits for the home screen.
 *
 * @param {import('@playwright/test').Page} page - Playwright page.
 * @returns {Promise<void>} Resolves when the New Project button is visible.
 * @example
 * await openApp(page);
 */
export async function openApp(page) {
  await page.goto('/');
  await expect(page.locator('#new-project-btn')).toBeVisible();
}

/**
 * Reads the project id from the current dashboard URL.
 *
 * @param {import('@playwright/test').Page} page - Page showing a route under #/project/<id>.
 * @returns {string} The project UUID.
 * @throws {Error} If the URL is not a project route.
 * @example
 * const id = projectIdFromUrl(page);
 */
export function projectIdFromUrl(page) {
  const match = page.url().match(/#\/project\/([^/]+)/);
  if (!match) throw new Error(`Not on a project route: ${page.url()}`);
  return match[1];
}

/**
 * Creates a project from the home screen and waits for its dashboard.
 *
 * @param {import('@playwright/test').Page} page - Page showing the home screen.
 * @param {{ title: string, preset?: 'aquatic'|'organismal'|'custom', customFields?: Array<{ name: string, type?: 'text'|'checkbox' }> }} options -
 *   Project title, preset to start from (default 'custom'), and custom fields to add in order.
 * @returns {Promise<string>} The new project's UUID.
 * @example
 * const id = await createProject(page, { title: 'Creek', customFields: [{ name: 'Depth' }] });
 */
export async function createProject(page, { title, preset = 'custom', customFields = [] }) {
  await page.click('#new-project-btn');
  await page.fill('#project-title-input', title);
  await page.click(`#preset-picker [data-preset="${preset}"]`);
  for (const [index, field] of customFields.entries()) {
    await page.click('#add-field-btn');
    const row = page.locator('#field-list .field-row').nth(index);
    await row.locator('input').fill(field.name);
    if (field.type === 'checkbox') await row.locator('.btn-field-type').click();
  }
  await page.click('#save-project-btn');
  await expect(page.locator('#dashboard-title')).toHaveText(title);
  return projectIdFromUrl(page);
}

/**
 * From a project dashboard, opens the scanner, enters a sample ID by hand,
 * and waits for the photo prompt.
 *
 * @param {import('@playwright/test').Page} page - Page showing a project dashboard.
 * @param {string} sampleId - Sample ID to type.
 * @returns {Promise<void>} Resolves when the photo prompt is visible.
 * @example
 * await beginSample(page, 'S-001');
 */
export async function beginSample(page, sampleId) {
  await page.click('#scan-btn');
  await page.click('#manual-entry-btn');
  await page.fill('#manual-sample-id', sampleId);
  await page.click('#scanner-container .btn-primary');
  await expect(page.locator('#take-photo-btn')).toBeVisible();
}

/**
 * From a project dashboard, enters a sample ID by hand, skips the photo, and
 * waits for the sample form.
 *
 * @param {import('@playwright/test').Page} page - Page showing a project dashboard.
 * @param {string} sampleId - Sample ID to type.
 * @returns {Promise<void>} Resolves when the form shows the sample ID.
 * @example
 * await openEntryForm(page, 'S-001');
 */
export async function openEntryForm(page, sampleId) {
  await beginSample(page, sampleId);
  await page.click('#skip-photo-btn');
  await expect(page.locator('#sample-form')).toBeVisible();
  await expect(page.locator('#display-sample-id')).toHaveText(sampleId);
}

/**
 * Fills metadata controls by field key. Handles text, pick-list, and checkbox controls.
 *
 * @param {import('@playwright/test').Page} page - Page showing a sample form.
 * @param {Record<string, string|boolean>} values - Values keyed by field key (data-field).
 * @param {string} [container='#metadata-fields'] - Selector of the element that holds the controls.
 * @returns {Promise<void>}
 * @example
 * await fillFields(page, { samplers: 'LS', qaqc_gloves_used: true });
 */
export async function fillFields(page, values, container = '#metadata-fields') {
  for (const [key, value] of Object.entries(values)) {
    const control = page.locator(`${container} [data-field="${key}"]`);
    if (typeof value === 'boolean') await control.setChecked(value);
    else if (await control.evaluate((el) => el.tagName === 'SELECT')) await control.selectOption(value);
    else await control.fill(value);
  }
}

/**
 * Submits the sample form and waits for the sample to appear on the dashboard.
 *
 * @param {import('@playwright/test').Page} page - Page showing a filled sample form.
 * @param {string} sampleId - Sample ID expected on the dashboard.
 * @returns {Promise<void>}
 * @example
 * await saveSample(page, 'S-001');
 */
export async function saveSample(page, sampleId) {
  await page.click('#sample-form button[type="submit"]');
  await expect(page.locator('.sample-card', { hasText: sampleId })).toBeVisible();
}

/**
 * Logs one sample through manual entry without a photo, ending on the dashboard.
 *
 * @param {import('@playwright/test').Page} page - Page showing a project dashboard.
 * @param {string} sampleId - Sample ID to type.
 * @param {Record<string, string|boolean>} [values={}] - Metadata values keyed by field key.
 * @returns {Promise<void>}
 * @example
 * await addSample(page, 'S-001', PRESET_REQUIRED.aquatic);
 */
export async function addSample(page, sampleId, values = {}) {
  await openEntryForm(page, sampleId);
  await fillFields(page, values);
  await saveSample(page, sampleId);
}

/**
 * Opens a sample's detail screen from the project dashboard.
 *
 * @param {import('@playwright/test').Page} page - Page showing a project dashboard.
 * @param {string} sampleId - Sample ID shown on the card.
 * @returns {Promise<void>} Resolves when the detail rows are visible.
 * @example
 * await openSampleDetail(page, 'S-001');
 */
export async function openSampleDetail(page, sampleId) {
  await page.locator('.sample-card', { hasText: sampleId }).click();
  await expect(page.locator('#sample-detail-content .detail-value').first()).toHaveText(sampleId);
}

/**
 * Returns the value shown next to a label on the sample detail screen.
 *
 * @param {import('@playwright/test').Page} page - Page showing a sample detail screen.
 * @param {string} label - Exact label text.
 * @returns {import('@playwright/test').Locator} Locator of the value element.
 * @example
 * await expect(detailValue(page, 'pH')).toHaveText('7.4');
 */
export function detailValue(page, label) {
  return page
    .locator('#sample-detail-content .detail-row')
    .filter({ has: page.getByText(label, { exact: true }) })
    .locator('.detail-value');
}

/**
 * Replaces the Web Share API before the app loads, so a test controls where
 * exported files go.
 *
 * @param {import('@playwright/test').Page} page - Page that has not loaded the app yet.
 * @param {'download'|'share'|'abort'|'denied'|'chrome-android'|'error'} mode -
 *   'download' removes file sharing (the app downloads); 'share' records shared
 *   files in window.__shared; 'abort' acts as a dismissed share sheet; 'denied'
 *   rejects every file with NotAllowedError (iOS share without a tap);
 *   'chrome-android' acts like Chrome on Android: canShare says yes to every
 *   file, share() records text/csv and image/* files and rejects every other
 *   type with NotAllowedError; 'error' rejects with DataError (share target failed).
 * @returns {Promise<void>}
 * @remarks share() reads the mode from window.__shareMode at call time, so
 * setShareMode can change it later (except to or from 'download').
 * @example
 * await stubShare(page, 'download');
 */
export async function stubShare(page, mode) {
  await page.addInitScript((shareMode) => {
    window.__shared = [];
    window.__shareMode = shareMode;
    if (shareMode === 'download') {
      Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true });
      return;
    }
    /**
     * Tells whether Chrome Android puts a file type on its share allowlist.
     *
     * @param {File} file - File passed to share().
     * @returns {boolean} True for CSV and image files.
     */
    const chromeShares = (file) => file.type === 'text/csv' || file.type.startsWith('image/');
    Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async (data) => {
        const current = window.__shareMode;
        if (current === 'abort') throw new DOMException('Share canceled', 'AbortError');
        if (current === 'denied') throw new DOMException('Permission denied', 'NotAllowedError');
        if (current === 'error') throw new DOMException('Share target failed', 'DataError');
        if (current === 'chrome-android' && !data.files.every(chromeShares)) {
          throw new DOMException('Permission denied', 'NotAllowedError');
        }
        for (const file of data.files) {
          window.__shared.push({
            name: file.name,
            type: file.type,
            bytes: Array.from(new Uint8Array(await file.arrayBuffer())),
          });
        }
      },
    });
  }, mode);
}

/**
 * Returns the files the app passed to the stubbed share sheet.
 *
 * @param {import('@playwright/test').Page} page - Page prepared with stubShare(page, 'share').
 * @returns {Promise<Array<{ name: string, type: string, buffer: Buffer }>>} Shared files, oldest first.
 * @example
 * const [file] = await sharedFiles(page);
 */
export async function sharedFiles(page) {
  const files = await page.evaluate(() => window.__shared);
  return files.map((f) => ({ name: f.name, type: f.type, buffer: Buffer.from(f.bytes) }));
}

/**
 * Records every text the app copies to the clipboard, before the app loads.
 * The real clipboard write still runs, so a write the browser refuses still
 * fails in the app.
 *
 * @param {import('@playwright/test').Page} page - Page that has not loaded the app yet.
 * @returns {Promise<void>} The page gets window.__copied, oldest text first.
 * @remarks Reading the clipboard back (navigator.clipboard.readText) needs a
 * permission only Chromium can grant, so tests read window.__copied through
 * copiedText() instead. Chromium also gets the clipboard-write permission,
 * which headless Chromium does not give by default.
 * @example
 * await recordClipboard(page);
 */
export async function recordClipboard(page) {
  const context = page.context();
  if (context.browser()?.browserType().name() === 'chromium') {
    await context.grantPermissions(['clipboard-write']);
  }
  await page.addInitScript(() => {
    window.__copied = [];
    const writeText = Clipboard.prototype.writeText;
    Clipboard.prototype.writeText = async function recordingWriteText(text) {
      await writeText.call(this, text);
      window.__copied.push(text);
    };
  });
}

/**
 * Returns the text the app copied last.
 *
 * @param {import('@playwright/test').Page} page - Page prepared with recordClipboard(page).
 * @returns {Promise<string|undefined>} The last copied text, or undefined when nothing was copied.
 * @example
 * expect(await copiedText(page)).toContain('eDNALite');
 */
export async function copiedText(page) {
  return page.evaluate(() => window.__copied.at(-1));
}

/**
 * Parks the pointer where it hovers nothing and waits for running CSS
 * transitions to finish, so computed styles are the resting styles.
 *
 * @param {import('@playwright/test').Page} page - Playwright page.
 * @returns {Promise<void>}
 * @remarks WebKit keeps :hover on the last clicked element until the pointer
 * moves, and a style read during a transition returns an in-between value.
 * @example
 * await settleStyles(page);
 */
export async function settleStyles(page) {
  const viewport = page.viewportSize();
  if (viewport) await page.mouse.move(viewport.width - 1, viewport.height - 1);
  await page.evaluate(() => Promise.all(
    document.getAnimations()
      .filter((animation) => animation instanceof CSSTransition)
      .map((animation) => animation.finished.catch(() => undefined)),
  ));
}

/**
 * Changes what the stubbed share sheet does from now on.
 *
 * @param {import('@playwright/test').Page} page - Page prepared with stubShare (not 'download').
 * @param {'share'|'abort'|'denied'|'chrome-android'|'error'} mode - New mode, as in stubShare.
 * @returns {Promise<void>}
 * @example
 * await setShareMode(page, 'share');
 */
export async function setShareMode(page, mode) {
  await page.evaluate((next) => { window.__shareMode = next; }, mode);
}

/**
 * Tells whether the app treats this page as an iPhone or iPad.
 *
 * @param {import('@playwright/test').Page} page - Page with the app loaded.
 * @returns {Promise<boolean>} What the app's own isIOSDevice() says.
 * @example
 * if (await isIOSPage(page)) test.skip();
 */
export function isIOSPage(page) {
  return page.evaluate(async () => (await import('./js/platform.js')).isIOSDevice());
}

/**
 * Taps "Save to phone" in the photo dialog and returns the saved photo. On
 * iOS with file sharing the photo goes to the share sheet (Save Image);
 * elsewhere it is downloaded, and the helper answers "Yes, it saved" to the
 * "Did the photo save?" question that follows (#44).
 *
 * @param {import('@playwright/test').Page} page - Page prepared with stubShare.
 * @param {import('@playwright/test').Locator} button - The "Save to phone" button.
 * @returns {Promise<{ filename: string, buffer: Buffer }>} Name and contents of the saved photo.
 * @throws {Error} When no download starts, the question does not show, or
 *   nothing reaches the share sheet.
 * @example
 * const saved = await saveToPhone(page, dialog.getByRole('button', { name: 'Save to phone' }));
 */
export async function saveToPhone(page, button) {
  const viaShareSheet = await isIOSPage(page) && await page.evaluate(() => typeof navigator.canShare === 'function');
  if (!viaShareSheet) {
    const file = await captureDownload(page, () => button.click());
    await page.getByRole('dialog', { name: 'Did the photo save?' }).getByRole('button', { name: 'Yes, it saved' }).click();
    return file;
  }
  const before = (await sharedFiles(page)).length;
  await button.click();
  await expect.poll(async () => (await sharedFiles(page)).length).toBeGreaterThan(before);
  const file = (await sharedFiles(page)).at(-1);
  return { filename: file.name, buffer: file.buffer };
}

/**
 * Runs an action that starts a download and returns the downloaded file.
 *
 * @param {import('@playwright/test').Page} page - Playwright page.
 * @param {() => Promise<unknown>} trigger - Action that starts the download.
 * @returns {Promise<{ filename: string, buffer: Buffer }>} Suggested filename and file contents.
 * @throws {Error} If no download starts within DOWNLOAD_WAIT_MS. The limit is below the
 *   test timeout so a missing download is an ordinary failure, which test.fail() can expect.
 * @example
 * const { filename, buffer } = await captureDownload(page, () => page.click('#share-template-btn'));
 */
export async function captureDownload(page, trigger) {
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: DOWNLOAD_WAIT_MS }), trigger()]);
  return { filename: download.suggestedFilename(), buffer: await readFile(await download.path()) };
}

/**
 * Opens the export dialog and exports in one format through the download
 * fallback, then answers "Yes, it saved" to the app's question.
 *
 * @param {import('@playwright/test').Page} page - Page showing a dashboard, prepared with stubShare(page, 'download').
 * @param {'CSV'|'SQLite'} format - Format button to press.
 * @returns {Promise<{ filename: string, buffer: Buffer }>} The exported file.
 * @example
 * const csv = await exportAs(page, 'CSV');
 */
export async function exportAs(page, format) {
  await page.click('#export-btn');
  const file = await captureDownload(page, () =>
    page.locator('.modal-dialog button', { hasText: `Export ${format}` }).click());
  const question = page.getByRole('dialog', { name: `Did the ${format} file save?` });
  await question.getByRole('button', { name: 'Yes, it saved' }).click();
  await expect(page.locator('.modal-overlay')).toHaveCount(0);
  return file;
}

/**
 * Parses CSV text with a header row.
 *
 * @param {string|Buffer} csv - CSV file contents.
 * @returns {{ headers: string[], rows: Array<Record<string, string>> }} Header names and one object per row.
 * @throws {Error} If the CSV is malformed.
 * @example
 * const { headers, rows } = parseCsv(buffer);
 */
export function parseCsv(csv) {
  const result = Papa.parse(csv.toString('utf8'), { header: true, skipEmptyLines: true });
  if (result.errors.length > 0) throw new Error(`CSV parse errors: ${JSON.stringify(result.errors)}`);
  return { headers: result.meta.fields ?? [], rows: result.data };
}

/**
 * Opens a SQLite file with sql.js and reads one table.
 *
 * @param {Buffer} buffer - SQLite file contents.
 * @param {string} [table='samples'] - Table to read.
 * @returns {Promise<{ columns: string[], rows: Array<Record<string, string|number|null>> }>} Column names and rows.
 * @throws {Error} If the file is not a SQLite database or the table is missing.
 * @example
 * const { columns, rows } = await readSqliteTable(buffer);
 */
export async function readSqliteTable(buffer, table = 'samples') {
  const SQL = await initSqlJs();
  const db = new SQL.Database(new Uint8Array(buffer));
  try {
    const stmt = db.prepare(`SELECT * FROM "${table}"`);
    const columns = stmt.getColumnNames();
    const rows = [];
    while (stmt.step()) rows.push(stmt.getAsObject());
    stmt.free();
    return { columns, rows };
  } finally {
    db.close();
  }
}

/**
 * Reads every record of one IndexedDB object store of the app database.
 *
 * @param {import('@playwright/test').Page} page - Page on the app origin.
 * @param {'projects'|'samples'} store - Object store name.
 * @returns {Promise<Array<Record<string, unknown>>>} All records in the store.
 * @example
 * const samples = await readStore(page, 'samples');
 */
export async function readStore(page, store) {
  return page.evaluate(({ dbName, storeName }) => new Promise((resolve, reject) => {
    const open = indexedDB.open(dbName);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const request = db.transaction(storeName).objectStore(storeName).getAll();
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        db.close();
        resolve(request.result);
      };
    };
  }), { dbName: DB_NAME, storeName: store });
}

/**
 * Writes records straight into the app database before the app has run, with
 * the same stores and index that js/db.js creates.
 *
 * @param {import('@playwright/test').Page} page - Fresh page; it is left on a static file of the app origin.
 * @param {{ projects: Array<Record<string, unknown>>, samples: Array<Record<string, unknown>> }} data - Records to store as-is.
 * @returns {Promise<void>}
 * @example
 * await seedDatabase(page, { projects: [{ id: 'p1', content: 'Creek\npH', createdAt, updatedAt }], samples: [] });
 */
export async function seedDatabase(page, data) {
  await page.goto('/manifest.json');
  await page.evaluate(({ dbName, projects, samples }) => new Promise((resolve, reject) => {
    const open = indexedDB.open(dbName, 1);
    open.onupgradeneeded = () => {
      const db = open.result;
      db.createObjectStore('projects', { keyPath: 'id' });
      db.createObjectStore('samples', { keyPath: 'id' }).createIndex('projectId', 'projectId', { unique: false });
    };
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction(['projects', 'samples'], 'readwrite');
      projects.forEach((p) => tx.objectStore('projects').put(p));
      samples.forEach((s) => tx.objectStore('samples').put(s));
      tx.onerror = () => reject(tx.error);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
    };
  }), { dbName: DB_NAME, ...data });
}

/**
 * Runs an action that opens the camera or file picker and answers it with a
 * small JPEG, as if the user took a photo.
 *
 * @param {import('@playwright/test').Page} page - Playwright page.
 * @param {() => Promise<unknown>} trigger - Action that opens the picker.
 * @returns {Promise<Buffer>} The bytes of the photo that was supplied.
 * @example
 * await takePhoto(page, () => page.click('#take-photo-btn'));
 */
export async function takePhoto(page, trigger) {
  const buffer = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0xff, 0xd9]);
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), trigger()]);
  await chooser.setFiles({ name: 'IMG_0042.jpg', mimeType: 'image/jpeg', buffer });
  return buffer;
}

/**
 * Returns the locator of toasts that contain a text.
 *
 * @param {import('@playwright/test').Page} page - Playwright page.
 * @param {string} text - Text the toast must contain.
 * @returns {import('@playwright/test').Locator} Matching toast elements.
 * @example
 * await expect(toast(page, 'Sample saved')).toBeVisible();
 */
export function toast(page, text) {
  return page.locator('#toast-container .toast', { hasText: text });
}

/**
 * Opens the More menu and taps one of its items.
 *
 * @param {import('@playwright/test').Page} page - Playwright page showing the app header.
 * @param {string} label - Exact menu item text, for example 'Settings'.
 * @returns {Promise<void>} Resolves after the tap; the menu closes by itself.
 * @example
 * await openFromMore(page, 'About eDNALite');
 */
export async function openFromMore(page, label) {
  await page.click('#more-btn');
  await page.locator('.more-modal-item', { hasText: label }).click();
}

/**
 * Waits until the app has removed the history entry of a modal that closed
 * by its own button, so the current entry is a page entry again.
 *
 * @param {import('@playwright/test').Page} page - Page whose modal just closed.
 * @returns {Promise<void>} Resolves once history.state has no modal depth.
 * @remarks The app steps back with history.go(-1) (js/modal-history.js). On
 * WebKit a browser Back sent before that step lands targets the same page
 * entry again, so the Back does nothing. Wait for this before page.goBack().
 * @example
 * await cancelButton.click();
 * await waitForModalEntryGone(page);
 * await page.goBack();
 */
export async function waitForModalEntryGone(page) {
  await page.waitForFunction(() => {
    const state = window.history.state;
    return !(state && typeof state === 'object' && state.ednaliteModalDepth > 0);
  });
}

/**
 * Waits until the service worker is active and controls the page.
 *
 * @param {import('@playwright/test').Page} page - Page that has loaded the app.
 * @returns {Promise<void>}
 * @example
 * await waitForServiceWorker(page);
 */
export async function waitForServiceWorker(page) {
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
}

/**
 * Replaces window.visualViewport with one a test can shrink and pan, before
 * app code runs. Pass it to page.addInitScript or context.addInitScript.
 * window.__panTo(px) moves the visible area down (the scroll event iOS
 * fires); window.__openKeyboard(keyboard, px) makes it shorter by a keyboard
 * height and pans it (the resize event a phone fires).
 *
 * @returns {void}
 * @remarks Playwright cannot open a real phone keyboard: iOS pans the
 * visible area inside the page, Android Chrome shrinks it. A real-keyboard
 * check stays on the device test plans.
 * @example
 * await page.addInitScript(fakeKeyboardViewport);
 */
export function fakeKeyboardViewport() {
  const vv = new EventTarget();
  let keyboardHeight = 0;
  Object.assign(vv, { offsetTop: 0, offsetLeft: 0, pageTop: 0, pageLeft: 0, scale: 1 });
  Object.defineProperty(vv, 'width', { get: () => window.innerWidth });
  Object.defineProperty(vv, 'height', { get: () => window.innerHeight - keyboardHeight });
  Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => vv });
  /**
   * Pans the fake visible area to a distance below the layout viewport top.
   *
   * @param {number} px - offsetTop in CSS px.
   * @returns {void}
   */
  window.__panTo = (px) => {
    vv.offsetTop = px;
    vv.dispatchEvent(new Event('scroll'));
  };
  /**
   * Opens a fake keyboard: the visible area gets shorter by its height and
   * is panned down, then the resize event is sent.
   *
   * @param {number} keyboard - Keyboard height in CSS px; 0 closes it.
   * @param {number} px - offsetTop in CSS px.
   * @returns {void}
   */
  window.__openKeyboard = (keyboard, px) => {
    keyboardHeight = keyboard;
    vv.offsetTop = px;
    vv.dispatchEvent(new Event('resize'));
  };
}
