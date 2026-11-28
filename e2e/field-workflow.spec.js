// e2e/field-workflow.spec.js
// The full field workflow at phone size: set up a project, log samples,
// correct them, export, and clean up.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { forceDownloads, openApp, createProject, enterSampleId, fillRequiredFields, logSample } from './helpers.js';

const require = createRequire(import.meta.url);

/** A 1x1 PNG, used as the picture the camera returns. */
const PHOTO = {
  name: 'camera.png',
  mimeType: 'image/png',
  buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'),
};

/** Template fields and save-blocking fields (required + QA/QC) per template. */
const PRESET_CASES = [
  { preset: 'aquatic', fields: 17, blocking: 11 },
  { preset: 'organismal', fields: 16, blocking: 8 },
  { preset: 'custom', fields: 0, blocking: 0 },
];

test.describe('project setup', () => {
  for (const { preset, fields, blocking } of PRESET_CASES) {
    test(`${preset} template: create a project and log a sample`, async ({ page }) => {
      await openApp(page);
      await createProject(page, `Preset ${preset}`, { preset, customFields: ['Weather'] });
      await expect(page.locator('#dashboard-fields .field-tag')).toHaveCount(fields + 1);

      await enterSampleId(page, 'P-001');
      await page.click('#skip-photo-btn');
      await expect(page.locator('#sample-form')).toBeVisible();
      await expect(page.locator('#metadata-fields [data-field]')).toHaveCount(fields + 1);

      if (blocking > 0) {
        await page.click('#sample-form button[type="submit"]');
        await expect(page.locator('#metadata-fields .field-missing')).toHaveCount(blocking);
        await expect(page.locator('#toast-container')).toContainText(`Fill in ${blocking} required fields`);
      }
      expect(await fillRequiredFields(page)).toBe(blocking);
      await page.getByLabel('Weather', { exact: true }).fill('Sunny');
      await page.click('#sample-form button[type="submit"]');

      await expect(page.locator('#sample-count')).toHaveText('1 sample');
      await page.click('.sample-card');
      await expect(page.locator('#sample-detail-content .detail-row', { hasText: 'Weather' })).toContainText('Sunny');
    });
  }

  test('custom fields: add, change type, reorder, remove', async ({ page }) => {
    await openApp(page);
    await page.click('#new-project-btn');
    await page.fill('#project-title-input', 'Custom Order');
    for (const label of ['Alpha', 'Bravo', 'Charlie']) {
      await page.click('#add-field-btn');
      await page.locator('#field-list .field-row input').last().fill(label);
    }
    const rows = page.locator('#field-list .field-row');
    await expect(rows.first().locator('.btn-move-up')).toBeDisabled();
    await expect(rows.last().locator('.btn-move-down')).toBeDisabled();

    /**
     * Reads the custom field names in list order.
     *
     * @returns {Promise<string[]>} Current input values.
     */
    const names = () => rows.locator('input').evaluateAll((els) => els.map((el) => el.value));

    await rows.nth(1).locator('.btn-field-type').click();
    await rows.nth(2).locator('.btn-move-up').click();
    expect(await names()).toEqual(['Alpha', 'Charlie', 'Bravo']);
    await rows.nth(0).locator('.btn-move-down').click();
    expect(await names()).toEqual(['Charlie', 'Alpha', 'Bravo']);
    await rows.nth(1).locator('.btn-remove-field').click();
    expect(await names()).toEqual(['Charlie', 'Bravo']);

    await page.click('#save-project-btn');
    await expect(page.locator('#dashboard-title')).toHaveText('Custom Order');
    await expect(page.locator('#dashboard-fields .field-tag')).toHaveText(['Charlie', 'Bravo']);

    await enterSampleId(page, 'C-001');
    await page.click('#skip-photo-btn');
    await expect(page.getByLabel('Bravo', { exact: true })).toHaveAttribute('type', 'checkbox');
    await expect(page.getByLabel('Charlie', { exact: true })).toHaveAttribute('type', 'text');
  });

  test('a project needs a title, and the title must be unused', async ({ page }) => {
    await openApp(page);
    await page.click('#new-project-btn');
    await page.click('#save-project-btn');
    await expect(page.locator('#title-error')).toHaveText('Project title is required.');

    await page.fill('#project-title-input', 'Twin Lake');
    await page.click('#save-project-btn');
    await expect(page.locator('#dashboard-title')).toHaveText('Twin Lake');

    await page.click('[data-view="project-dashboard"] .btn-back');
    await page.click('#new-project-btn');
    await page.fill('#project-title-input', 'twin lake');
    await page.click('#save-project-btn');
    await expect(page.locator('#title-error')).toHaveText('A project with this name already exists.');
  });
});

test.describe('sample life cycle', () => {
  test('camera fallback, photo, save, edit history, field rename, duplicate ID, delete', async ({ page }) => {
    await forceDownloads(page);
    await openApp(page);
    await createProject(page, 'Life Cycle', { customFields: ['Weather'] });

    // No camera in the test browser: the scanner shows a message and manual entry works.
    await page.click('#scan-btn');
    await expect(page.locator('#qr-reader')).toHaveText('Camera unavailable. Use manual entry instead.');
    await page.click('#manual-entry-btn');
    await page.fill('#manual-sample-id', 'LC-001');
    await page.click('#scanner-container .btn-primary');

    await expect(page.locator('#photo-prompt')).toContainText('Take a site photo?');
    const chooserPromise = page.waitForEvent('filechooser');
    await page.click('#take-photo-btn');
    await (await chooserPromise).setFiles(PHOTO);
    await expect(page.locator('#photo-section .readonly-value')).toHaveText('Life_Cycle_LC-001.jpg');

    await page.getByLabel('Weather', { exact: true }).fill('Sunny');
    const photoDownload = page.waitForEvent('download');
    await page.click('#sample-form button[type="submit"]');
    expect((await photoDownload).suggestedFilename()).toBe('Life_Cycle_LC-001.jpg');
    await expect(page.locator('.sample-card')).toHaveCount(1);

    // Edit: the change is written to the edit history, with old and new value.
    await page.click('.sample-card');
    await expect(page.locator('#sample-detail-content .detail-row', { hasText: 'Photo' })).toContainText('Life_Cycle_LC-001.jpg');
    await expect(page.locator('#edit-history')).toHaveCount(0);
    await page.click('#edit-sample-btn');
    await page.locator('#edit-metadata-fields').getByLabel('Weather', { exact: true }).fill('Overcast');
    await page.click('#edit-sample-form button[type="submit"]');
    await expect(page.locator('#edit-history li')).toHaveCount(1);
    await expect(page.locator('#edit-history li')).toContainText('Weather: Sunny -> Overcast');

    // Rename the field: the stored value stays attached.
    await page.click('[data-view="sample-detail"] .btn-back');
    await page.click('#edit-project-btn');
    await page.locator('#field-list .field-row input').fill('Sky');
    await page.click('#save-project-btn');
    await expect(page.locator('#dashboard-fields .field-tag')).toHaveText(['Sky']);
    await page.click('.sample-card');
    await expect(page.locator('#sample-detail-content .detail-row', { hasText: 'Sky' })).toContainText('Overcast');
    await expect(page.locator('#edit-history li')).toContainText('Sky: Sunny -> Overcast');

    // The same sample ID again: the app asks, then updates the existing record.
    await page.click('[data-view="sample-detail"] .btn-back');
    await enterSampleId(page, 'LC-001');
    page.once('dialog', (dialog) => dialog.accept());
    await page.click('#skip-photo-btn');
    await expect(page.locator('#sample-form')).toBeVisible();
    await page.getByLabel('Sky', { exact: true }).fill('Rain');
    await page.click('#sample-form button[type="submit"]');
    await expect(page.locator('#sample-count')).toHaveText('1 sample');
    await page.click('.sample-card');
    await expect(page.locator('#edit-history li').last()).toContainText('Sky: Overcast -> Rain');
    await expect(page.locator('#sample-detail-content .detail-row', { hasText: 'Photo' })).toContainText('Life_Cycle_LC-001.jpg');

    // Delete needs two taps.
    await page.click('#delete-sample-btn');
    await expect(page.locator('#delete-sample-btn')).toHaveText('Tap again to confirm');
    await page.click('#delete-sample-btn');
    await expect(page.locator('#sample-count')).toHaveText('0 samples');
    await expect(page.locator('#export-btn')).toBeDisabled();

    await page.click('#delete-project-btn');
    await expect(page.locator('#delete-project-btn')).toHaveText('Tap again to confirm');
    await page.click('#delete-project-btn');
    await expect(page.locator('.empty-state')).toBeVisible();
    await expect(page.locator('.project-card')).toHaveCount(0);
  });

  test('declining the duplicate-ID prompt leaves the sample unchanged', async ({ page }) => {
    await openApp(page);
    await createProject(page, 'Duplicate', { customFields: ['Weather'] });
    await logSample(page, 'D-001', { Weather: 'Sunny' });

    await enterSampleId(page, 'D-001');
    page.once('dialog', (dialog) => dialog.dismiss());
    await page.click('#skip-photo-btn');
    await expect(page.locator('#dashboard-title')).toBeVisible();
    await expect(page.locator('#sample-count')).toHaveText('1 sample');
    await page.click('.sample-card');
    await expect(page.locator('#edit-history')).toHaveCount(0);
  });

  test('Retake Time sets the time back to now', async ({ page }) => {
    await openApp(page);
    await createProject(page, 'Clock');
    await enterSampleId(page, 'T-001');
    await page.click('#skip-photo-btn');
    const input = page.locator('#sample-datetime');
    await expect(input).toHaveValue(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
    await input.fill('2020-01-01T00:00');
    await page.click('#retake-time-btn');
    await expect(input).not.toHaveValue('2020-01-01T00:00');
    await expect(input).toHaveValue(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
  });
});

test.describe('export', () => {
  test.use({ permissions: ['geolocation'], geolocation: { latitude: 44.5653, longitude: -76.3247, accuracy: 6 } });

  test('CSV and SQLite files hold the sample, its coordinates, and the edit log', async ({ page }) => {
    await forceDownloads(page);
    await openApp(page);
    await createProject(page, 'Export Lake #1', { customFields: ['Weather'] });

    await enterSampleId(page, 'EX-001');
    await page.click('#skip-photo-btn');
    await expect(page.locator('#gps-value')).toContainText('Lat: 44.565300, Lon: -76.324700');
    await page.getByLabel('Weather', { exact: true }).fill('Sunny');
    await page.click('#sample-form button[type="submit"]');
    await page.click('.sample-card');
    await page.click('#edit-sample-btn');
    await page.locator('#edit-metadata-fields').getByLabel('Weather', { exact: true }).fill('Fog, then "clear"');
    await page.click('#edit-sample-form button[type="submit"]');
    await expect(page.locator('#edit-history li')).toHaveCount(1);
    await page.click('[data-view="sample-detail"] .btn-back');

    const today = await page.evaluate(() => new Date().toISOString().slice(0, 10));

    await page.click('#export-btn');
    await expect(page.locator('.modal-dialog')).toContainText('1 sample in this project');
    const csvDownload = page.waitForEvent('download');
    await page.click('.modal-dialog button:has-text("Export CSV")');
    const csvFile = await csvDownload;
    expect(csvFile.suggestedFilename()).toBe(`Export_Lake_1_${today}.csv`);
    await expect(page.locator('.modal-overlay')).toHaveCount(0);

    const Papa = require('papaparse');
    const { data } = Papa.parse(readFileSync(await csvFile.path(), 'utf8'));
    const [header, row] = data;
    expect(data).toHaveLength(2);
    const cell = (name) => row[header.indexOf(name)];
    expect(header).toContain('Weather');
    expect(header.at(-1)).toBe('edit_log');
    expect(row).toContain('Export Lake #1');
    expect(row).toContain('EX-001');
    expect(row).toContain('44.5653');
    expect(row).toContain('-76.3247');
    expect(cell('Weather')).toBe('Fog, then "clear"');
    expect(cell('edit_log')).toMatch(/Weather: Sunny -> Fog, then "clear"$/);

    await page.click('#export-btn');
    const dbDownload = page.waitForEvent('download');
    await page.click('.modal-dialog button:has-text("Export SQLite")');
    const dbFile = await dbDownload;
    expect(dbFile.suggestedFilename()).toBe(`Export_Lake_1_${today}.db`);

    const SQL = await require('sql.js')();
    const db = new SQL.Database(readFileSync(await dbFile.path()));
    const [result] = db.exec('SELECT * FROM samples');
    db.close();
    expect(result.values).toHaveLength(1);
    const dbCell = (name) => result.values[0][result.columns.indexOf(name)];
    expect(result.columns).toContain('weather');
    expect(dbCell('weather')).toBe('Fog, then "clear"');
    expect(dbCell('edit_log')).toMatch(/Weather: Sunny -> Fog, then "clear"$/);
    expect(result.values[0]).toContain('EX-001');
    expect(result.values[0]).toContain(44.5653);
  });

  test('Cancel closes the export dialog without a file', async ({ page }) => {
    await openApp(page);
    await createProject(page, 'Export Cancel');
    await logSample(page, 'EC-001');
    await page.click('#export-btn');
    await page.click('.modal-dialog button:has-text("Cancel")');
    await expect(page.locator('.modal-overlay')).toHaveCount(0);
  });
});
