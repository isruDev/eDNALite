// e2e/field-workflow.spec.js
// The full collector workflow on a phone: projects, fields, samples, edits, deletes.
import {
  test, expect, PHONE_VIEWPORT, PRESET_REQUIRED,
  openApp, createProject, beginSample, openEntryForm, fillFields, saveSample, addSample,
  openSampleDetail, detailValue, stubShare, sharedFiles, captureDownload, takePhoto, toast, readStore,
  saveToPhone, setShareMode, isIOSPage,
} from './helpers.js';

test.use({ viewport: PHONE_VIEWPORT, timezoneId: 'America/Toronto', locale: 'en-US' });

/** Fixed "now" for tests that assert timestamps: 10:30 local, 14:30 UTC. */
const NOW = new Date('2026-06-15T10:30:00-04:00');

/** What each preset must produce. `blocking` counts required plus QA/QC fields. */
const PRESET_CASES = [
  { preset: 'aquatic', fieldCount: 23, blocking: 14, firstField: 'Sampler(s)', shown: ['Sampler(s)', 'LS, AT'] },
  { preset: 'organismal', fieldCount: 21, blocking: 11, firstField: 'Collector(s)', shown: ['Taxon / Provisional ID', 'Picea mariana'] },
];

test.describe('Projects from each preset', () => {
  for (const { preset, fieldCount, blocking, firstField, shown } of PRESET_CASES) {
    test(`${preset}: template fields, required fields block save, sample saves`, async ({ page }) => {
      await openApp(page);
      await page.click('#new-project-btn');
      await page.fill('#project-title-input', `Preset ${preset}`);
      await page.click(`#preset-picker [data-preset="${preset}"]`);
      await expect(page.locator(`#preset-picker [data-preset="${preset}"]`)).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('#builtin-fields button:disabled')).toHaveCount(7);
      await expect(page.locator('#preset-fields [aria-pressed="true"]')).toHaveCount(fieldCount);
      await page.click('#save-project-btn');

      await expect(page.locator('#dashboard-title')).toHaveText(`Preset ${preset}`);
      await expect(page.locator('#dashboard-fields .field-tag')).toHaveCount(fieldCount);
      await expect(page.locator('#dashboard-fields .field-tag').first()).toHaveText(firstField);
      await expect(page.locator('#export-btn')).toBeDisabled();

      await openEntryForm(page, 'PRE-001');
      await page.click('#sample-form button[type="submit"]');
      await expect(toast(page, `Fill in ${blocking} required fields (marked in red)`)).toBeVisible();
      await expect(page.locator('#metadata-fields .field-missing')).toHaveCount(blocking);

      await fillFields(page, PRESET_REQUIRED[preset]);
      await saveSample(page, 'PRE-001');
      await expect(page.locator('#sample-count')).toHaveText('1 sample');
      await expect(page.locator('#export-btn')).toBeEnabled();

      await openSampleDetail(page, 'PRE-001');
      await expect(detailValue(page, shown[0])).toHaveText(shown[1]);
    });
  }

  test('a location not written as "Country: Region" shows a message and blocks save until fixed', async ({ page }) => {
    await openApp(page);
    await createProject(page, { title: 'Format Lake', preset: 'aquatic' });
    await openEntryForm(page, 'FMT-001');
    await fillFields(page, { ...PRESET_REQUIRED.aquatic, site_name: 'Lake Opinicon' });

    const site = page.locator('[data-field="site_name"]');
    const message = page.locator('#metadata-fields .field-error[role="alert"]');
    await expect(message).toHaveText(/Write it as "Country: Region"/);
    await expect(site).toHaveAttribute('aria-invalid', 'true');
    await page.click('#sample-form button[type="submit"]');
    await expect(toast(page, 'Fix before saving: Location (Country: Region, Site)')).toBeVisible();
    await expect(page.locator('#sample-form')).toBeVisible();

    await site.fill('Canada: Ontario, Lake Opinicon');
    await site.blur();
    await expect(message).toHaveCount(0);
    await saveSample(page, 'FMT-001');
    await expect(page.locator('#sample-count')).toHaveText('1 sample');
  });

  test('a custom field name with ";" or "|" shows a message and blocks Save Project', async ({ page }) => {
    await openApp(page);
    await page.click('#new-project-btn');
    await page.fill('#project-title-input', 'Bad Name Lake');
    await page.click('#add-field-btn');
    const name = page.locator('#field-list .field-row input').first();
    await name.fill('Ice; depth');
    await expect(page.locator('#field-list .field-error[role="alert"]')).toHaveText(/cannot contain ";" or "\|"/);
    await expect(name).toHaveAttribute('aria-invalid', 'true');
    await page.click('#save-project-btn');
    await expect(toast(page, 'Fix the field names marked in red, then tap Save Project again.')).toBeVisible();
    await expect(page.locator('#dashboard-title')).toBeHidden();

    await page.locator('#field-list .field-row input').first().fill('Ice depth');
    await expect(page.locator('#field-list .field-error')).toHaveCount(0);
    await page.click('#save-project-btn');
    await expect(page.locator('#dashboard-title')).toHaveText('Bad Name Lake');
  });

  test('custom: no template fields, a sample saves with only the built-in fields', async ({ page }) => {
    await openApp(page);
    await page.click('#new-project-btn');
    await page.fill('#project-title-input', 'Preset custom');
    await page.click('#preset-picker [data-preset="aquatic"]');
    await page.click('#preset-picker [data-preset="custom"]');
    await expect(page.locator('#preset-section')).toBeHidden();
    await page.click('#save-project-btn');
    await expect(page.locator('#dashboard-title')).toHaveText('Preset custom');
    await expect(page.locator('#dashboard-fields .field-tag')).toHaveCount(0);

    await addSample(page, 'CUS-001');
    await openSampleDetail(page, 'CUS-001');
    await expect(page.locator('#sample-detail-content .detail-label'))
      .toHaveText(['Sample ID', 'Date / Time', 'GPS Location']);
  });

  test('aquatic: editing a sample cannot clear a required field', async ({ page }) => {
    await openApp(page);
    await createProject(page, { title: 'Required Lake', preset: 'aquatic' });
    await addSample(page, 'REQ-001', PRESET_REQUIRED.aquatic);
    await openSampleDetail(page, 'REQ-001');
    await page.click('#edit-sample-btn');
    await fillFields(page, { samplers: '' }, '#edit-metadata-fields');
    await page.click('#edit-sample-form button[type="submit"]');
    await expect(toast(page, 'Fill in before saving: Sampler(s)')).toBeVisible();
    await expect(page.locator('#edit-metadata-fields .field-missing')).toHaveCount(1);
    await expect(page.locator('#edit-sample-form')).toBeVisible();
  });

  test('a project needs a title, and the title must be unique', async ({ page }) => {
    await openApp(page);
    await page.click('#new-project-btn');
    await page.click('#save-project-btn');
    await expect(page.locator('#title-error')).toHaveText('Project title is required.');
    await page.fill('#project-title-input', 'Unique Creek');
    await page.click('#save-project-btn');
    await expect(page.locator('#dashboard-title')).toHaveText('Unique Creek');

    await page.locator('[data-view="project-dashboard"] .btn-back').click();
    await page.click('#new-project-btn');
    await page.fill('#project-title-input', 'unique creek');
    await page.click('#save-project-btn');
    await expect(page.locator('#title-error')).toHaveText('A project with this name already exists.');
    await expect(page.locator('#project-form')).toBeVisible();
  });
});

test.describe('Custom fields', () => {
  test('add, change type, reorder, and remove fields', async ({ page }) => {
    await openApp(page);
    await page.click('#new-project-btn');
    await page.fill('#project-title-input', 'Custom Creek');
    const rows = page.locator('#field-list .field-row');
    /**
     * Reads the field names in the order the form shows them.
     *
     * @returns {Promise<string[]>} Current input values, top to bottom.
     */
    const names = () => rows.locator('input').evaluateAll((inputs) => inputs.map((i) => i.value));

    for (const [index, name] of ['Water Depth', 'Turbidity', 'Blank Used'].entries()) {
      await page.click('#add-field-btn');
      await rows.nth(index).locator('input').fill(name);
    }
    await rows.nth(2).locator('.btn-field-type').click();
    await expect(rows.nth(2).locator('.btn-field-type')).toHaveAttribute('data-field-type', 'checkbox');
    await expect(rows.nth(0).locator('.btn-move-up')).toBeDisabled();
    await expect(rows.nth(2).locator('.btn-move-down')).toBeDisabled();

    await rows.nth(2).locator('.btn-move-up').click();
    await rows.nth(1).locator('.btn-move-up').click();
    await expect.poll(names).toEqual(['Blank Used', 'Water Depth', 'Turbidity']);
    await rows.nth(1).locator('.btn-move-down').click();
    await expect.poll(names).toEqual(['Blank Used', 'Turbidity', 'Water Depth']);
    await rows.nth(1).locator('.btn-remove-field').click();
    await expect.poll(names).toEqual(['Blank Used', 'Water Depth']);
    await expect(rows.nth(0).locator('.btn-field-type')).toHaveAttribute('data-field-type', 'checkbox');

    await page.click('#add-field-btn'); // a row left blank is not saved
    await page.click('#save-project-btn');
    await expect(page.locator('#dashboard-fields .field-tag')).toHaveText(['Blank Used', 'Water Depth']);

    await openEntryForm(page, 'CF-001');
    await expect(page.locator('#metadata-fields label')).toHaveText(['Blank Used', 'Water Depth']);
    const fields = page.locator('#metadata-fields');
    await expect(fields.getByLabel('Blank Used')).toHaveAttribute('type', 'checkbox');
    await fields.getByLabel('Blank Used').check();
    await fields.getByLabel('Water Depth').fill('1.5');
    await saveSample(page, 'CF-001');
    await openSampleDetail(page, 'CF-001');
    await expect(detailValue(page, 'Blank Used')).toHaveText('Yes');
    await expect(detailValue(page, 'Water Depth')).toHaveText('1.5');
  });

  test('renaming a field and adding one keeps the values already saved', async ({ page }) => {
    await openApp(page);
    await createProject(page, { title: 'Rename Creek', customFields: [{ name: 'Water Depth' }] });
    await openEntryForm(page, 'RN-001');
    await page.locator('#metadata-fields').getByLabel('Water Depth').fill('1.5');
    await saveSample(page, 'RN-001');

    await page.click('#edit-project-btn');
    // The saved fields have loaded once the row carries its storage key.
    const rows = page.locator('#field-list .field-row');
    await expect(rows.first()).toHaveAttribute('data-key', /^custom_/);
    await expect(page.locator('#project-title-input')).toHaveValue('Rename Creek');
    await rows.nth(0).locator('input').fill('Depth (m)');
    await page.click('#add-field-btn');
    await rows.nth(1).locator('input').fill('Notes');
    await page.click('#save-project-btn');
    await expect(page.locator('#dashboard-fields .field-tag')).toHaveText(['Depth (m)', 'Notes']);

    await openSampleDetail(page, 'RN-001');
    await expect(detailValue(page, 'Depth (m)')).toHaveText('1.5');
    await expect(detailValue(page, 'Notes')).toHaveText('');
  });

  test('sample card preview shows the field label', async ({ page }) => {
    await openApp(page);
    await createProject(page, { title: 'Preview Creek', customFields: [{ name: 'Site Name' }] });
    await openEntryForm(page, 'PV-001');
    await page.locator('#metadata-fields').getByLabel('Site Name').fill('North Bank');
    await saveSample(page, 'PV-001');
    await expect(page.locator('.sample-card .sample-preview')).toHaveText('Site Name: North Bank');
  });
});

/** Buttons of the photo dialog, top to bottom. */
const PHOTO_BUTTONS = ['Save to phone', 'Send / share', 'Not now'];

/**
 * Returns the photo dialog with a given title.
 *
 * @param {import('@playwright/test').Page} page - Playwright page.
 * @param {string} title - 'Save the photo' or 'Photo not saved yet'.
 * @returns {import('@playwright/test').Locator} The dialog.
 */
function photoDialog(page, title) {
  return page.getByRole('dialog', { name: title });
}

test.describe('Scan, photo, and save', () => {
  test('scanner without a camera falls back to manual entry', async ({ page }) => {
    await openApp(page);
    await createProject(page, { title: 'Scan Creek' });
    await page.click('#scan-btn');
    await expect(page.locator('#qr-reader')).toHaveText('Camera unavailable. Use manual entry instead.');
    await page.click('#manual-entry-btn');

    await page.fill('#manual-sample-id', '   ');
    await page.click('#scanner-container .btn-primary');
    await expect(page.locator('#manual-sample-id')).toBeVisible();
    await expect(page.locator('#photo-prompt')).toHaveCount(0);

    await page.fill('#manual-sample-id', '  SC-001  ');
    await page.click('#scanner-container .btn-primary');
    await expect(page.locator('#photo-prompt')).toContainText('Take a site photo?');
    await expect(page.locator('#scanner-container')).toBeHidden();
    await page.click('#skip-photo-btn');
    await expect(page.locator('#photo-prompt')).toHaveCount(0);
    await expect(page.locator('#display-sample-id')).toHaveText('SC-001');

    await page.click('#cancel-sample-btn');
    await expect(page.locator('#sample-count')).toHaveText('0 samples');
  });

  test('photo prompt: take, remove, add again, then Save to phone after the sample is stored', async ({ page }) => {
    await stubShare(page, 'share');
    await openApp(page);
    await createProject(page, { title: 'Photo Lake' });
    await beginSample(page, 'PH-001');
    const photo = await takePhoto(page, () => page.click('#take-photo-btn'));
    await expect(page.locator('#photo-section .readonly-value')).toHaveText('Photo_Lake_PH-001.jpg');

    await page.locator('#photo-section button', { hasText: 'Remove' }).click();
    await expect(page.locator('#photo-section .readonly-value')).toHaveCount(0);
    await takePhoto(page, () => page.click('#add-photo-btn'));
    await takePhoto(page, () => page.click('#retake-photo-btn'));
    await expect(page.locator('#photo-section .readonly-value')).toHaveText('Photo_Lake_PH-001.jpg');

    await page.click('#sample-form button[type="submit"]');
    const dialog = photoDialog(page, 'Save the photo');
    await expect(dialog.locator('.choice-dialog-name')).toHaveText('Photo_Lake_PH-001.jpg');
    await expect(dialog.getByRole('button')).toHaveText(PHOTO_BUTTONS);
    for (const height of await dialog.getByRole('button').evaluateAll((buttons) => buttons.map((b) => b.getBoundingClientRect().height))) {
      expect(height).toBeGreaterThanOrEqual(48);
    }
    expect(await readStore(page, 'samples')).toHaveLength(1);

    const saved = await saveToPhone(page, dialog.getByRole('button', { name: 'Save to phone' }));
    expect(saved.filename).toBe('Photo_Lake_PH-001.jpg');
    expect(saved.buffer.equals(photo)).toBe(true);
    await expect(toast(page, 'Sample and photo saved')).toBeVisible();
    // iOS: the share sheet (Save Image); elsewhere a download and no share.
    expect((await sharedFiles(page)).length).toBe((await isIOSPage(page)) ? 1 : 0);
    expect((await readStore(page, 'samples'))[0].photoFilename).toBe('Photo_Lake_PH-001.jpg');
  });

  test('a photo download counts only after "Yes, it saved"; Try again downloads again; Not now drops it (#44)', async ({ page }) => {
    await stubShare(page, 'share');
    await openApp(page);
    test.skip(await isIOSPage(page), 'Save to phone opens the share sheet on iPhone and iPad, which reports a cancel');
    await createProject(page, { title: 'Cancel Photo' });
    await beginSample(page, 'CP-001');
    await takePhoto(page, () => page.click('#take-photo-btn'));
    await page.click('#sample-form button[type="submit"]');

    // The page cannot tell a saved download from Chrome's "Download file again?" Cancel.
    await captureDownload(page, () => photoDialog(page, 'Save the photo').getByRole('button', { name: 'Save to phone' }).click());
    const question = photoDialog(page, 'Did the photo save?');
    await expect(question.getByRole('button')).toHaveText(['Try again', 'Yes, it saved', 'Not now']);
    await expect(question.locator('.btn-primary')).toHaveText('Try again');
    for (const label of ['Try again', 'Yes, it saved']) {
      expect((await question.getByRole('button', { name: label }).boundingBox()).height).toBeGreaterThanOrEqual(52);
    }
    await expect(question.locator('.choice-dialog-name')).toHaveCount(0);
    await expect(question).not.toContainText('Cancel_Photo_CP-001.jpg');
    await expect(question).toContainText('Its name starts with Cancel_Photo_CP-001.');
    await expect(toast(page, 'Sample and photo saved')).toHaveCount(0);

    const again = await captureDownload(page, () => question.getByRole('button', { name: 'Try again' }).click());
    expect(again.filename).toBe('Cancel_Photo_CP-001.jpg');
    await question.getByRole('button', { name: 'Not now' }).click();

    await expect(toast(page, 'The photo was not saved to this phone')).toBeVisible();
    await expect(toast(page, 'Sample and photo saved')).toHaveCount(0);
    expect((await readStore(page, 'samples'))[0].photoFilename).toBeNull();
  });

  test('Send / share hands the photo to the share sheet', async ({ page }) => {
    await stubShare(page, 'share');
    await openApp(page);
    await createProject(page, { title: 'Share Lake' });
    await beginSample(page, 'SH-001');
    await takePhoto(page, () => page.click('#take-photo-btn'));
    await page.click('#sample-form button[type="submit"]');
    await photoDialog(page, 'Save the photo').getByRole('button', { name: 'Send / share' }).click();

    await expect(toast(page, 'Sample and photo saved')).toBeVisible();
    expect((await sharedFiles(page)).map((f) => f.name)).toEqual(['Share_Lake_SH-001.jpg']);
  });

  test('a sample saved with a photo can have the photo retaken later', async ({ page }) => {
    await stubShare(page, 'download');
    await openApp(page);
    await createProject(page, { title: 'Photo Lake' });
    await beginSample(page, 'PH-001');
    await takePhoto(page, () => page.click('#take-photo-btn'));
    await page.click('#sample-form button[type="submit"]');
    await saveToPhone(page, photoDialog(page, 'Save the photo').getByRole('button', { name: 'Save to phone' }));
    await expect(page.locator('.sample-card', { hasText: 'PH-001' })).toBeVisible();

    await openSampleDetail(page, 'PH-001');
    await expect(detailValue(page, 'Photo')).toHaveText('Photo_Lake_PH-001.jpg');
    await takePhoto(page, () => page.click('#retake-photo-detail-btn'));
    const retaken = await saveToPhone(page, photoDialog(page, 'Save the photo').getByRole('button', { name: 'Save to phone' }));
    expect(retaken.filename).toBe('Photo_Lake_PH-001.jpg');
    await expect(toast(page, 'Photo retaken')).toBeVisible();
    expect((await readStore(page, 'samples'))[0].photoFilename).toBe('Photo_Lake_PH-001.jpg');
  });

  test('a sample saved without a photo can get one later, and the edit is logged', async ({ page }) => {
    await stubShare(page, 'download');
    await page.clock.setFixedTime(NOW);
    await openApp(page);
    await createProject(page, { title: 'Late Photo' });
    await addSample(page, 'LP-001');
    expect((await readStore(page, 'samples'))[0].photoFilename).toBeNull();

    await openSampleDetail(page, 'LP-001');
    await takePhoto(page, () => page.click('#add-photo-detail-btn'));
    const added = await saveToPhone(page, photoDialog(page, 'Save the photo').getByRole('button', { name: 'Save to phone' }));
    expect(added.filename).toBe('Late_Photo_LP-001.jpg');
    await expect(toast(page, 'Photo added')).toBeVisible();
    await expect(detailValue(page, 'Photo')).toHaveText('Late_Photo_LP-001.jpg');
    await expect(page.locator('#edit-history li'))
      .toHaveText(['2026-06-15T14:30:00.000Z Photo: (empty) -> Late_Photo_LP-001.jpg']);
  });

  test.describe('the share sheet is closed without sending the photo', () => {
    test('the sample is stored; the choice stays until Not now, then the warning shows', async ({ page }) => {
      await stubShare(page, 'abort');
      await openApp(page);
      await createProject(page, { title: 'Closed Sheet' });
      await beginSample(page, 'CS-001');
      await takePhoto(page, () => page.click('#take-photo-btn'));
      await page.click('#sample-form button[type="submit"]');
      await photoDialog(page, 'Save the photo').getByRole('button', { name: 'Send / share' }).click();

      const again = photoDialog(page, 'Photo not saved yet');
      await expect(again.locator('.choice-dialog-name')).toHaveText('Closed_Sheet_CS-001.jpg');
      await expect(again.getByRole('button')).toHaveText(PHOTO_BUTTONS);
      expect(await readStore(page, 'samples')).toHaveLength(1);
      await again.getByRole('button', { name: 'Not now' }).click();

      await expect(toast(page, 'Sample saved. The photo was not saved to this phone: open the sample and take it again.'))
        .toBeVisible();
      await expect(page.locator('#toast-container .toast', { hasText: /^Sample saved$/ })).toHaveCount(0);
      await expect(page.locator('.sample-card', { hasText: 'CS-001' })).toBeVisible();
      const [stored] = await readStore(page, 'samples');
      expect(stored.photoFilename).toBeNull();
    });

    test('Save to phone after a closed sheet saves the photo, no warning', async ({ page }) => {
      await stubShare(page, 'abort');
      await openApp(page);
      await createProject(page, { title: 'Tap Photo' });
      await beginSample(page, 'TP-001');
      await takePhoto(page, () => page.click('#take-photo-btn'));
      await page.click('#sample-form button[type="submit"]');
      await photoDialog(page, 'Save the photo').getByRole('button', { name: 'Send / share' }).click();

      await setShareMode(page, 'share');
      const file = await saveToPhone(page, photoDialog(page, 'Photo not saved yet').getByRole('button', { name: 'Save to phone' }));
      expect(file.filename).toBe('Tap_Photo_TP-001.jpg');
      await expect(toast(page, 'Sample and photo saved')).toBeVisible();
      await expect(page.locator('#toast-container .toast.warning')).toHaveCount(0);
      expect((await readStore(page, 'samples'))[0].photoFilename).toBe('Tap_Photo_TP-001.jpg');
    });

    test('iOS: Save to phone opens the share sheet; closing it is not a save, the retry is', async ({ page }) => {
      await stubShare(page, 'abort');
      await openApp(page);
      test.skip(!(await isIOSPage(page)), 'iPhone and iPad only: elsewhere Save to phone downloads');
      await createProject(page, { title: 'iOS Photo' });
      await beginSample(page, 'IP-001');
      await takePhoto(page, () => page.click('#take-photo-btn'));
      await page.click('#sample-form button[type="submit"]');
      const first = photoDialog(page, 'Save the photo');
      await expect(first).toContainText('Tap Save to phone, then Save Image.');

      let downloads = 0;
      page.on('download', () => { downloads += 1; });
      await first.getByRole('button', { name: 'Save to phone' }).click();
      const again = photoDialog(page, 'Photo not saved yet');
      await expect(again).toContainText('Tap Save to phone, then Save Image.');
      await expect(again.locator('.btn-primary')).toHaveText('Save to phone');
      expect(downloads).toBe(0);

      await setShareMode(page, 'share');
      const file = await saveToPhone(page, again.getByRole('button', { name: 'Save to phone' }));
      expect(file.filename).toBe('iOS_Photo_IP-001.jpg');
      await expect(toast(page, 'Sample and photo saved')).toBeVisible();
      expect(downloads).toBe(0);
      expect((await readStore(page, 'samples'))[0].photoFilename).toBe('iOS_Photo_IP-001.jpg');
    });

    test('Retake Photo: a closed sheet records nothing; Save to phone records the file name', async ({ page }) => {
      await stubShare(page, 'abort');
      await openApp(page);
      await createProject(page, { title: 'Retake Closed' });
      await openEntryForm(page, 'RC-001');
      await saveSample(page, 'RC-001');
      await openSampleDetail(page, 'RC-001');

      await takePhoto(page, () => page.click('#add-photo-detail-btn'));
      await photoDialog(page, 'Save the photo').getByRole('button', { name: 'Send / share' }).click();
      const again = photoDialog(page, 'Photo not saved yet');
      await expect(again).toBeVisible();
      expect((await readStore(page, 'samples'))[0].photoFilename).toBeNull();
      await setShareMode(page, 'share');
      const file = await saveToPhone(page, again.getByRole('button', { name: 'Save to phone' }));
      expect(file.filename).toBe('Retake_Closed_RC-001.jpg');
      await expect(toast(page, 'Photo added')).toBeVisible();
      await expect(detailValue(page, 'Photo')).toHaveText('Retake_Closed_RC-001.jpg');
    });
  });

  test('photo prompt is gone after Back and a new scan', async ({ page }) => {
    await openApp(page);
    await createProject(page, { title: 'Stale Prompt' });
    await beginSample(page, 'SP-001');
    await page.locator('[data-view="sample-entry"] .btn-back').click();
    await expect(page.locator('#scan-btn')).toBeVisible();
    await page.click('#scan-btn');
    await expect(page.locator('#manual-entry-btn')).toBeVisible();
    await expect(page.locator('.photo-prompt')).toHaveCount(0);
  });

  test('date and time: defaults to now, can be typed, Retake Time resets to now', async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    await openApp(page);
    await createProject(page, { title: 'Clock Creek' });
    await openEntryForm(page, 'DT-001');
    const datetime = page.locator('#sample-datetime');
    await expect(datetime).toHaveValue('2026-06-15T10:30');

    await datetime.fill('2026-05-01T14:02');
    await page.clock.setFixedTime(new Date('2026-06-15T11:45:00-04:00'));
    await page.click('#retake-time-btn');
    await expect(datetime).toHaveValue('2026-06-15T11:45');

    await datetime.fill('2026-05-01T14:02');
    await saveSample(page, 'DT-001');
    await expect(page.locator('.sample-card .sample-date')).toHaveText('May 1, 2026, 2:02 PM');
    expect((await readStore(page, 'samples'))[0].scannedAt).toBe('2026-05-01T14:02');
    await openSampleDetail(page, 'DT-001');
    await expect(detailValue(page, 'Date / Time')).toHaveText('May 1, 2026, 2:02 PM');
  });

  test('entering an ID that exists asks first: decline keeps it, accept updates it', async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    await openApp(page);
    await createProject(page, { title: 'Duplicate Creek', customFields: [{ name: 'Site Name' }] });
    await openEntryForm(page, 'DUP-001');
    await page.locator('#metadata-fields').getByLabel('Site Name').fill('North Bank');
    await saveSample(page, 'DUP-001');

    await beginSample(page, 'DUP-001');
    page.once('dialog', async (dialog) => {
      expect(dialog.message()).toBe('Sample "DUP-001" already exists in this project. Update the existing record?');
      await dialog.dismiss();
    });
    await page.click('#skip-photo-btn');
    await expect(page.locator('#scan-btn')).toBeVisible();
    await expect(page.locator('.sample-card')).toHaveCount(1);

    await beginSample(page, 'DUP-001');
    page.once('dialog', (dialog) => dialog.accept());
    await page.click('#skip-photo-btn');
    await expect(page.locator('#sample-form')).toBeVisible();
    await page.locator('#metadata-fields').getByLabel('Site Name').fill('South Bank');
    await saveSample(page, 'DUP-001');
    await expect(page.locator('.sample-card')).toHaveCount(1);

    await openSampleDetail(page, 'DUP-001');
    await expect(detailValue(page, 'Site Name')).toHaveText('South Bank');
    await expect(page.locator('#edit-history li'))
      .toHaveText(['2026-06-15T14:30:00.000Z Site Name: North Bank -> South Bank']);
  });

  test('an accepted update keeps every stored value the user does not change', async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    await openApp(page);
    await createProject(page, {
      title: 'Keep Creek',
      customFields: [{ name: 'Site Name' }, { name: 'Notes' }, { name: 'Blank Used', type: 'checkbox' }],
    });
    await openEntryForm(page, 'KEEP-001');
    const fields = page.locator('#metadata-fields');
    await fields.getByLabel('Site Name').fill('North Bank');
    await fields.getByLabel('Notes').fill('Low water');
    await fields.getByLabel('Blank Used').check();
    await saveSample(page, 'KEEP-001');

    await beginSample(page, 'KEEP-001');
    page.once('dialog', (dialog) => dialog.accept());
    await page.click('#skip-photo-btn');
    await expect(page.locator('#sample-form')).toBeVisible();
    await expect(fields.getByLabel('Site Name')).toHaveValue('North Bank');
    await expect(fields.getByLabel('Blank Used')).toBeChecked();
    await fields.getByLabel('Notes').fill('');
    await saveSample(page, 'KEEP-001');

    const [stored] = await readStore(page, 'samples');
    expect(Object.values(stored.metadata).sort()).toEqual(['', 'North Bank', 'true']);
    await openSampleDetail(page, 'KEEP-001');
    await expect(detailValue(page, 'Site Name')).toHaveText('North Bank');
    await expect(detailValue(page, 'Blank Used')).toHaveText('Yes');
    await expect(page.locator('#edit-history li'))
      .toHaveText(['2026-06-15T14:30:00.000Z Notes: Low water -> (empty)']);
  });
});

test.describe('Edit and delete', () => {
  test('editing a sample updates it and logs every change with old and new values', async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    await openApp(page);
    await createProject(page, {
      title: 'Edit Creek',
      customFields: [{ name: 'Site Name' }, { name: 'Blank Used', type: 'checkbox' }],
    });
    await openEntryForm(page, 'ED-001');
    await page.locator('#metadata-fields').getByLabel('Site Name').fill('North Bank');
    await saveSample(page, 'ED-001');
    await openSampleDetail(page, 'ED-001');
    await expect(page.locator('#edit-history')).toHaveCount(0);

    // Saving with nothing changed adds no history.
    await page.click('#edit-sample-btn');
    await expect(page.locator('#edit-display-sample-id')).toHaveText('ED-001');
    await expect(page.locator('#edit-sample-datetime')).toHaveValue('2026-06-15T10:30');
    await page.click('#edit-sample-form button[type="submit"]');
    await expect(toast(page, 'Sample updated')).toBeVisible();
    await expect(detailValue(page, 'Site Name')).toHaveText('North Bank');
    await expect(page.locator('#edit-history')).toHaveCount(0);

    // Back asks first; Discard leaves the edit form without saving.
    await page.click('#edit-sample-btn');
    const editFields = page.locator('#edit-metadata-fields');
    await editFields.getByLabel('Site Name').fill('Discarded');
    await page.locator('[data-view="sample-edit"] .btn-back').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Discard' }).click();
    await expect(detailValue(page, 'Site Name')).toHaveText('North Bank');

    await page.click('#edit-sample-btn');
    await expect(editFields.getByLabel('Site Name')).toHaveValue('North Bank');
    await page.fill('#edit-sample-datetime', '2026-05-01T14:02');
    await editFields.getByLabel('Site Name').fill('South Bank');
    await editFields.getByLabel('Blank Used').check();
    await page.click('#edit-sample-form button[type="submit"]');

    await expect(detailValue(page, 'Site Name')).toHaveText('South Bank');
    await expect(detailValue(page, 'Blank Used')).toHaveText('Yes');
    await expect(detailValue(page, 'Date / Time')).toHaveText('May 1, 2026, 2:02 PM');
    await expect(page.locator('#edit-history li')).toHaveText([
      '2026-06-15T14:30:00.000Z Date/Time: 2026-06-15T10:30 -> 2026-05-01T14:02',
      '2026-06-15T14:30:00.000Z Site Name: North Bank -> South Bank',
      '2026-06-15T14:30:00.000Z Blank Used: false -> true',
    ]);
    expect((await readStore(page, 'samples'))[0].editLog).toHaveLength(3);
  });

  test('delete needs a second tap, for a sample and for a project', async ({ page }) => {
    await page.clock.install();
    await openApp(page);
    await createProject(page, { title: 'Delete Creek' });
    await addSample(page, 'DEL-001');
    await addSample(page, 'DEL-002');
    await expect(page.locator('#sample-count')).toHaveText('2 samples');

    await openSampleDetail(page, 'DEL-001');
    const deleteSample = page.locator('#delete-sample-btn');
    await deleteSample.click();
    await expect(deleteSample).toHaveText('Tap again to confirm');
    await page.clock.fastForward(5000);
    await expect(deleteSample).toHaveText('Delete Sample');

    // A double tap (gloves, wet screen) only arms the button.
    await deleteSample.dblclick();
    await expect(deleteSample).toHaveText('Tap again to confirm');
    await page.clock.fastForward(1000);
    await deleteSample.click();
    await expect(toast(page, 'Sample deleted')).toBeVisible();
    await expect(page.locator('.sample-card')).toHaveText([/DEL-002/]);
    await expect(page.locator('#sample-count')).toHaveText('1 sample');

    // Delete Project asks in a dialog; a double tap does not get past it.
    const dialog = page.locator('.confirm-dialog');
    await page.locator('#delete-project-btn').dblclick();
    await expect(dialog).toContainText('Delete Delete Creek and its 1 sample? This cannot be undone.');
    await expect(dialog).toHaveCount(1);
    await page.clock.fastForward(1000);
    await dialog.locator('button', { hasText: 'Cancel' }).click();
    await expect(dialog).toHaveCount(0);
    expect(await readStore(page, 'projects')).toHaveLength(1);

    await page.locator('#delete-project-btn').click();
    await page.clock.fastForward(1000);
    await dialog.locator('button', { hasText: 'Delete' }).click();
    await expect(toast(page, 'Project deleted')).toBeVisible();
    await expect(page.locator('.project-card')).toHaveCount(0);
    await expect(page.locator('.empty-state')).toBeVisible();
    expect(await readStore(page, 'projects')).toEqual([]);
    expect(await readStore(page, 'samples')).toEqual([]);
  });
});
