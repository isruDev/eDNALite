// e2e/export.spec.js
// Exports (CSV, SQLite), the share sheet, and template files, checked by file content.
import { PRESETS } from '../js/templates.js';
import {
  test, expect, PHONE_VIEWPORT, PRESET_REQUIRED,
  openApp, createProject, openEntryForm, fillFields, saveSample, openSampleDetail,
  stubShare, setShareMode, sharedFiles, captureDownload, exportAs, parseCsv, readSqliteTable,
  readStore, toast, openFromMore, recordClipboard, copiedText,
} from './helpers.js';

const FIX = { latitude: 44.5667, longitude: -76.3167, accuracy: 8 };

test.use({
  viewport: PHONE_VIEWPORT,
  timezoneId: 'America/Toronto',
  locale: 'en-US',
  permissions: ['geolocation'],
  geolocation: FIX,
});

/** Fixed "now": 10:30 local, 14:30 UTC, so filenames and edit-log stamps are known. */
const NOW = new Date('2026-06-15T10:30:00-04:00');

/**
 * Pads a date part to two digits.
 *
 * @param {number} n - Month, day, hour, minute, or second.
 * @returns {string} Two-digit text.
 */
const pad2 = (n) => String(n).padStart(2, '0');

/** Export file name without extension: project title, then NOW as local "YYYY-MM-DD_HHMMSS". */
const EXPORT_NAME = `Export_Lake_${NOW.getFullYear()}-${pad2(NOW.getMonth() + 1)}-${pad2(NOW.getDate())}`
  + `_${pad2(NOW.getHours())}${pad2(NOW.getMinutes())}${pad2(NOW.getSeconds())}`;

/** Columns of every export (docs/data-dictionary.md). */
const ALWAYS_COLUMNS = ['samp_name', 'project_name', 'collection_date', 'lat_lon', 'geodeticDatum',
  'preparations', 'dynamicProperties', 'misc_param', 'edit_log'];
/** Columns of an Aquatic eDNA export, in order (custom fields go to misc_param). */
const AQUATIC_COLUMNS = ['samp_name', 'project_name', 'collection_date', 'lat_lon', 'geodeticDatum',
  'recordedBy', 'geo_loc_name', 'env_broad_scale', 'env_local_scale', 'env_medium', 'preparations',
  'dynamicProperties', 'samp_collect_device', 'samp_vol_we_dna_ext', 'size_frac', 'samp_store_sol',
  'samp_store_temp', 'samp_stor_device', 'temp', 'ph', 'conduc', 'turbidity', 'depth', 'misc_param', 'edit_log'];
const WEATHER = 'Overcast, "light" rain';

/**
 * Builds the project every export test reads: an Aquatic project with one
 * custom field and two samples with a GPS fix; EX-001 has one edit (pH).
 * Ends on the project dashboard.
 *
 * @param {import('@playwright/test').Page} page - Fresh page.
 * @returns {Promise<void>}
 */
async function buildExportProject(page) {
  await page.clock.setFixedTime(NOW);
  await openApp(page);
  await createProject(page, { title: 'Export Lake', preset: 'aquatic', customFields: [{ name: 'Weather' }] });

  const samples = [
    { id: 'EX-001', at: '2026-06-14T09:00', values: { ...PRESET_REQUIRED.aquatic, ph: '7.1' } },
    { id: 'EX-002', at: '2026-06-15T08:15', values: { ...PRESET_REQUIRED.aquatic, sample_type: 'Field Negative Control (Blank)' } },
  ];
  for (const sample of samples) {
    await openEntryForm(page, sample.id);
    await expect(page.locator('#gps-value')).toHaveText('Lat: 44.566700, Lon: -76.316700 (±8m)');
    await fillFields(page, sample.values);
    await page.locator('#metadata-fields').getByLabel('Weather').fill(WEATHER);
    await page.fill('#sample-datetime', sample.at);
    await saveSample(page, sample.id);
  }

  await openSampleDetail(page, 'EX-001');
  await page.click('#edit-sample-btn');
  await fillFields(page, { ph: '7.4' }, '#edit-metadata-fields');
  await page.click('#edit-sample-form button[type="submit"]');
  await expect(page.locator('#edit-history li')).toHaveCount(1);
  await page.locator('[data-view="sample-detail"] .btn-back').click();
  await expect(page.locator('#sample-count')).toHaveText('2 samples');
}

test.describe('Export files', () => {
  test('CSV download has MIxS / Darwin Core columns and every saved value', async ({ page }) => {
    await stubShare(page, 'download');
    await buildExportProject(page);

    await page.click('#export-btn');
    await expect(page.locator('.modal-dialog .export-count')).toHaveText('2 samples in this project');
    await page.locator('.modal-dialog button', { hasText: 'Cancel' }).click();
    await expect(page.locator('.modal-overlay')).toHaveCount(0);

    const file = await exportAs(page, 'CSV');
    expect(file.filename).toBe(`${EXPORT_NAME}.csv`);
    const { headers, rows } = parseCsv(file.buffer);
    expect(headers).toEqual(AQUATIC_COLUMNS);
    expect(rows.map((r) => r.samp_name)).toEqual(['EX-002', 'EX-001']);

    const first = rows[1];
    expect(first).toMatchObject({
      samp_name: 'EX-001',
      project_name: 'Export Lake',
      collection_date: '2026-06-14T09:00:00-04:00',
      lat_lon: '44.5667 -76.3167',
      geodeticDatum: 'WGS84',
      recordedBy: 'LS, AT',
      geo_loc_name: 'Canada: Ontario, Lake Opinicon',
      env_broad_scale: 'freshwater lake biome [ENVO:01000252]',
      env_local_scale: 'lake [ENVO:00000020]',
      env_medium: 'fresh water [ENVO:00002011]',
      preparations: 'aquatic_eDNA',
      dynamicProperties: '{"sample_type": "sample"}',
      samp_collect_device: 'Peristaltic pump',
      samp_vol_we_dna_ext: '1000 milliliter',
      size_frac: '0.22 micrometer',
      samp_store_sol: 'none',
      samp_store_temp: '-20 degree Celsius',
      samp_stor_device: '',
      ph: '7.4',
      turbidity: '',
      misc_param: [
        'GPS accuracy;8 m', 'Filter material;Sterivex (PES)', 'QA/QC: Sterile Gloves Worn?;true',
        'QA/QC: Gear Decontaminated?;true', 'QA/QC: Sample Sealed & Shaded?;true', `Weather;${WEATHER}`,
      ].join(' | '),
      edit_log: '2026-06-15T14:30:00.000Z pH: 7.1 -> 7.4',
    });
    expect(rows[0]).toMatchObject({
      dynamicProperties: '{"sample_type": "field negative control"}', ph: '', edit_log: '',
    });
  });

  test('SQLite download opens, has the CSV columns as text, and matches the CSV', async ({ page }) => {
    await stubShare(page, 'download');
    await buildExportProject(page);

    const sqlite = await exportAs(page, 'SQLite');
    expect(sqlite.filename).toBe(`${EXPORT_NAME}.db`);
    expect(sqlite.buffer.subarray(0, 15).toString('latin1')).toBe('SQLite format 3');
    const { columns, rows } = await readSqliteTable(sqlite.buffer);
    expect(columns).toEqual(AQUATIC_COLUMNS);

    expect(rows.map((r) => r.samp_name)).toEqual(['EX-002', 'EX-001']);
    expect(rows[1]).toMatchObject({
      project_name: 'Export Lake',
      collection_date: '2026-06-14T09:00:00-04:00',
      lat_lon: '44.5667 -76.3167',
      recordedBy: 'LS, AT',
      ph: '7.4',
      edit_log: '2026-06-15T14:30:00.000Z pH: 7.1 -> 7.4',
    });
    expect(rows[1].misc_param).toContain(`Weather;${WEATHER}`);

    const csv = parseCsv((await exportAs(page, 'CSV')).buffer);
    const sqliteAsText = rows.map((row) => columns.map((c) => (row[c] == null ? '' : String(row[c]))));
    const csvAsText = csv.rows.map((row) => csv.headers.map((h) => row[h]));
    expect(sqliteAsText).toEqual(csvAsText);
  });

  test('values under a field that was removed from the project are still exported', async ({ page }) => {
    await stubShare(page, 'download');
    await openApp(page);
    await createProject(page, { title: 'Removed Field', customFields: [{ name: 'Weather' }, { name: 'Notes' }] });
    await openEntryForm(page, 'RM-001');
    await page.locator('#metadata-fields').getByLabel('Weather').fill('Sunny');
    await saveSample(page, 'RM-001');

    await page.click('#edit-project-btn');
    const rows = page.locator('#field-list .field-row');
    await expect(rows.first()).toHaveAttribute('data-key', /^custom_/);
    await rows.nth(0).locator('.btn-remove-field').click();
    await expect(rows).toHaveCount(1);
    await page.click('#save-project-btn');
    await expect(page.locator('#dashboard-fields .field-tag')).toHaveText(['Notes']);

    const csv = parseCsv((await exportAs(page, 'CSV')).buffer);
    expect(csv.headers).toEqual(ALWAYS_COLUMNS);
    expect(csv.rows[0].misc_param).toMatch(/(^| \| )custom_[^;|]+;Sunny$/);
    const sqlite = await readSqliteTable((await exportAs(page, 'SQLite')).buffer);
    expect(sqlite.rows[0].misc_param).toBe(csv.rows[0].misc_param);
  });
});

test.describe('Share sheet', () => {
  test('CSV, SQLite, and template files go to the share sheet when it accepts files', async ({ page }) => {
    await stubShare(page, 'share');
    await buildExportProject(page);
    let downloads = 0;
    page.on('download', () => { downloads += 1; });

    await page.click('#export-btn');
    await page.locator('.modal-dialog button', { hasText: 'Export CSV' }).click();
    await expect(page.locator('.modal-overlay')).toHaveCount(0);
    await page.click('#export-btn');
    await page.locator('.modal-dialog button', { hasText: 'Export SQLite' }).click();
    await expect(page.locator('.modal-overlay')).toHaveCount(0);
    await page.click('#share-template-btn');
    await expect.poll(async () => (await sharedFiles(page)).length).toBe(3);

    const [csv, sqlite, template] = await sharedFiles(page);
    expect([csv.name, csv.type]).toEqual([`${EXPORT_NAME}.csv`, 'text/csv']);
    expect(parseCsv(csv.buffer).rows).toHaveLength(2);
    expect([sqlite.name, sqlite.type]).toEqual([`${EXPORT_NAME}.db`, 'application/x-sqlite3']);
    expect((await readSqliteTable(sqlite.buffer)).rows).toHaveLength(2);
    expect([template.name, template.type]).toEqual(['Export_Lake_template.json', 'application/json']);
    expect(JSON.parse(template.buffer.toString('utf8')).format).toBe('ednalite-template');
    expect(downloads).toBe(0);
    await expect(page.locator('#toast-container .toast.error')).toHaveCount(0);
  });

  test('closing the share sheet says the file is not saved yet; Try again shares it', async ({ page }) => {
    await stubShare(page, 'abort');
    await buildExportProject(page);
    await page.click('#export-btn');
    await page.locator('.modal-dialog button', { hasText: 'Export CSV' }).click();

    const dialog = page.getByRole('dialog', { name: 'CSV file not saved yet' });
    await expect(dialog).toContainText('The share screen closed before the file was sent. Tap Try again.');
    await expect(dialog.getByRole('button')).toHaveText(['Try again', 'Not now']);
    await expect(dialog.locator('.btn-primary')).toHaveText('Try again');
    for (const label of ['Try again', 'Not now']) {
      expect((await dialog.getByRole('button', { name: label }).boundingBox()).height).toBeGreaterThanOrEqual(48);
    }
    await expect(page.locator('#toast-container .toast')).toHaveCount(0);

    await setShareMode(page, 'share');
    await dialog.getByRole('button', { name: 'Try again' }).click();
    await expect(page.locator('.modal-overlay')).toHaveCount(0);
    await expect.poll(async () => (await sharedFiles(page)).map((f) => f.name)).toEqual([`${EXPORT_NAME}.csv`]);
    await expect(page.locator('#toast-container .toast.error')).toHaveCount(0);
    await expect(page.locator('.sample-card')).toHaveCount(2);
  });

  test('Not now after a closed share sheet closes without saying it saved', async ({ page }) => {
    await stubShare(page, 'abort');
    await buildExportProject(page);
    await page.click('#export-btn');
    await page.locator('.modal-dialog button', { hasText: 'Export SQLite' }).click();

    const dialog = page.getByRole('dialog', { name: 'SQLite file not saved yet' });
    await dialog.getByRole('button', { name: 'Not now' }).click();
    await expect(page.locator('.modal-overlay')).toHaveCount(0);
    await expect(page.locator('#toast-container .toast')).toHaveCount(0);
  });

  test.describe('share sheet failure', () => {
    test.use({ allowedConsoleErrors: /CSV export error|SQLite export error/ });

    test('a share sheet error shows a message and keeps the samples', async ({ page }) => {
      await stubShare(page, 'error');
      await buildExportProject(page);
      await page.click('#export-btn');
      await page.locator('.modal-dialog button', { hasText: 'Export CSV' }).click();
      await expect(toast(page, 'CSV export failed')).toBeVisible();
      await page.click('#export-btn');
      await page.locator('.modal-dialog button', { hasText: 'Export SQLite' }).click();
      await expect(toast(page, 'SQLite export failed')).toBeVisible();
      await expect(page.locator('.modal-overlay')).toHaveCount(0);
      await expect(page.locator('.sample-card')).toHaveCount(2);
    });
  });

  test.describe('the phone refuses to share the file (Chrome Android)', () => {
    test('SQLite downloads instead, asks if it saved, and offers to share the CSV', async ({ page }) => {
      await stubShare(page, 'chrome-android');
      await buildExportProject(page);
      await page.click('#export-btn');

      const db = await captureDownload(page, () =>
        page.locator('.modal-dialog button', { hasText: 'Export SQLite' }).click());
      expect(db.filename).toBe(`${EXPORT_NAME}.db`);
      expect((await readSqliteTable(db.buffer)).rows).toHaveLength(2);

      const dialog = page.getByRole('dialog', { name: 'Did the SQLite file save?' });
      await expect(dialog).toBeVisible();
      await expect(dialog.locator('.choice-dialog-name')).toHaveCount(0);
      await expect(dialog).toContainText(`Its name starts with ${EXPORT_NAME}.`);
      await expect(dialog).toContainText("This phone can't share .db files. The CSV has the same data and can be shared.");
      await expect(dialog.getByRole('button')).toHaveText(['Try again', 'Yes, it saved', 'Share as CSV instead', 'Not now']);
      await expect(dialog.locator('.btn-primary')).toHaveText('Try again');
      for (const button of await dialog.getByRole('button').all()) {
        expect((await button.boundingBox()).height).toBeGreaterThanOrEqual(48);
      }
      await expect(page.locator('#toast-container .toast')).toHaveCount(0);
      const csvButton = dialog.getByRole('button', { name: 'Share as CSV instead' });

      await csvButton.click();
      await expect(page.locator('.modal-overlay')).toHaveCount(0);
      await expect.poll(async () => (await sharedFiles(page)).length).toBe(1);
      const [csv] = await sharedFiles(page);
      expect([csv.name, csv.type]).toEqual([`${EXPORT_NAME}.csv`, 'text/csv']);
      expect(parseCsv(csv.buffer).rows).toHaveLength(2);
      await expect(page.locator('#toast-container .toast.error')).toHaveCount(0);
    });

    test('Not now closes the SQLite question without sharing or saying it saved', async ({ page }) => {
      await stubShare(page, 'chrome-android');
      await buildExportProject(page);
      await page.click('#export-btn');
      await captureDownload(page, () => page.locator('.modal-dialog button', { hasText: 'Export SQLite' }).click());

      await page.getByRole('dialog', { name: 'Did the SQLite file save?' }).getByRole('button', { name: 'Not now' }).click();

      await expect(page.locator('.modal-overlay')).toHaveCount(0);
      expect(await sharedFiles(page)).toEqual([]);
      await expect(page.locator('#toast-container .toast')).toHaveCount(0);
      await expect(page.locator('.sample-card')).toHaveCount(2);
    });

    test('Share Template downloads instead and asks if the file saved (#49)', async ({ page }) => {
      await stubShare(page, 'chrome-android');
      await openApp(page);
      await createProject(page, { title: 'Refused Lake' });

      const file = await captureDownload(page, () => page.click('#share-template-btn'));
      expect(file.filename).toBe('Refused_Lake_template.json');
      expect(JSON.parse(file.buffer.toString('utf8')).format).toBe('ednalite-template');

      const dialog = page.getByRole('dialog', { name: 'Did the template file save?' });
      await expect(dialog.locator('.choice-dialog-name')).toHaveCount(0);
      await expect(dialog).toContainText('Its name starts with Refused_Lake_template.');
      await expect(dialog.getByRole('button')).toHaveText(['Try again', 'Yes, it saved', 'Not now']);
      await expect(dialog.locator('.btn-primary')).toHaveText('Try again');
      for (const button of await dialog.getByRole('button').all()) {
        expect((await button.boundingBox()).height).toBeGreaterThanOrEqual(48);
      }
      await expect(page.locator('#toast-container .toast')).toHaveCount(0);

      const again = await captureDownload(page, () => dialog.getByRole('button', { name: 'Try again' }).click());
      expect(again.filename).toMatch(/^Refused_Lake_template.*\.json$/);
      await dialog.getByRole('button', { name: 'Not now' }).click();
      await expect(page.locator('.modal-overlay')).toHaveCount(0);
      await expect(page.locator('#toast-container .toast')).toHaveCount(0);
    });

    test('CSV export still opens the share sheet', async ({ page }) => {
      await stubShare(page, 'chrome-android');
      await buildExportProject(page);
      await page.click('#export-btn');
      await page.locator('.modal-dialog button', { hasText: 'Export CSV' }).click();
      await expect(page.locator('.modal-overlay')).toHaveCount(0);
      expect((await sharedFiles(page)).map((f) => f.name)).toEqual([`${EXPORT_NAME}.csv`]);
    });
  });

  test('a plain download asks if the file saved; only Yes says it saved (#49)', async ({ page }) => {
    await stubShare(page, 'download');
    await buildExportProject(page);
    await page.click('#export-btn');
    await captureDownload(page, () => page.locator('.modal-dialog button', { hasText: 'Export CSV' }).click());

    // Firefox and Brave give the page no sign when the user cancels their download prompt.
    const dialog = page.getByRole('dialog', { name: 'Did the CSV file save?' });
    await expect(dialog).toContainText('If you tapped Cancel, it did not save. Tap Try again.');
    await expect(dialog.getByRole('button')).toHaveText(['Try again', 'Yes, it saved', 'Not now']);
    await expect(dialog.locator('.btn-primary')).toHaveText('Try again');
    await expect(dialog).not.toContainText(`${EXPORT_NAME}.csv`);
    await expect(page.locator('#toast-container .toast')).toHaveCount(0);

    const again = await captureDownload(page, () => dialog.getByRole('button', { name: 'Try again' }).click());
    expect(again.filename).toMatch(/^Export_Lake_\d{4}-\d{2}-\d{2}_\d{6}\.csv$/);
    expect(parseCsv(again.buffer).rows).toHaveLength(2);
    await dialog.getByRole('button', { name: 'Yes, it saved' }).click();
    await expect(page.locator('.modal-overlay')).toHaveCount(0);
    await expect(toast(page, 'CSV file saved.')).toBeVisible();
    await expect(toast(page, 'Saved to Downloads')).toHaveCount(0);
  });
});

test.describe('Template files and summary', () => {
  test('share a template, import it as a new project with the same field keys, copy the summary', async ({ page }) => {
    await stubShare(page, 'download');
    await recordClipboard(page);
    await openApp(page);
    await createProject(page, {
      title: 'Bog Tissue',
      preset: 'organismal',
      customFields: [{ name: 'Weather' }, { name: 'Voucher Photographed', type: 'checkbox' }],
    });

    const file = await captureDownload(page, () => page.click('#share-template-btn'));
    expect(file.filename).toBe('Bog_Tissue_template.json');
    await page.getByRole('dialog', { name: 'Did the template file save?' })
      .getByRole('button', { name: 'Yes, it saved' }).click();
    await expect(toast(page, 'Template file saved.')).toBeVisible();
    const template = JSON.parse(file.buffer.toString('utf8'));
    expect(template).toMatchObject({ format: 'ednalite-template', version: 1, title: 'Bog Tissue', templateId: 'organismal' });
    expect(template.fields.map((f) => f.label))
      .toEqual([...PRESETS.organismal.fields.map((f) => f.label), 'Weather', 'Voucher Photographed']);

    await page.click('#copy-summary-btn');
    await expect(toast(page, 'Summary copied')).toBeVisible();
    const summary = await copiedText(page);
    expect(summary).toContain('Sample metadata were recorded in the field with eDNALite.');
    expect(summary).toContain('Sample ID (DwC materialSampleID; MIxS samp_name)');
    expect(summary).toContain('Weather, Voucher Photographed.');
    expect(summary).toContain('Required before a sample could be saved: Collector(s), ');
    expect(summary).toContain('QA/QC checks confirmed for every sample: QA/QC: Fresh Gloves Worn?, QA/QC: Tools Sterilized?.');

    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), openFromMore(page, 'Import Template')]);
    await chooser.setFiles({ name: file.filename, mimeType: 'application/json', buffer: file.buffer });
    await expect(page.locator('#dashboard-title')).toHaveText('Bog Tissue 2');
    await expect(toast(page, 'Template imported')).toBeVisible();
    await expect(page.locator('#dashboard-fields .field-tag')).toHaveCount(23);

    const projects = await readStore(page, 'projects');
    const [original, imported] = ['Bog Tissue', 'Bog Tissue 2'].map((title) => projects.find((p) => p.title === title));
    expect(imported.fields.map((f) => f.key)).toEqual(original.fields.map((f) => f.key));
    expect(imported.templateId).toBe('organismal');

    // The imported project is usable: its required fields are enforced and a sample saves.
    await openEntryForm(page, 'IMP-001');
    await fillFields(page, PRESET_REQUIRED.organismal);
    await page.locator('#metadata-fields').getByLabel('Voucher Photographed').check();
    await saveSample(page, 'IMP-001');
  });

  test('a template file from a newer app version is refused with instructions', async ({ page }) => {
    await openApp(page);
    const newer = JSON.stringify({ format: 'ednalite-template', version: 2, title: 'Future', templateId: 'custom', fields: [] });
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), openFromMore(page, 'Import Template')]);
    await chooser.setFiles({ name: 'future_template.json', mimeType: 'application/json', buffer: Buffer.from(newer) });
    await expect(toast(page, 'newer version of eDNALite')).toBeVisible();
    await expect(page.locator('.project-card')).toHaveCount(0);
  });
});
