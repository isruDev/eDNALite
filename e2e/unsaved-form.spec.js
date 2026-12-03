// e2e/unsaved-form.spec.js
// A half-filled form is never lost silently: Back, Cancel, the system Back,
// and a page reload (Chrome reloads the installed app on a dark/light switch).
import {
  test, expect, PHONE_VIEWPORT,
  openApp, createProject, openEntryForm, addSample, openSampleDetail, detailValue, readStore,
} from './helpers.js';

test.use({ viewport: PHONE_VIEWPORT });

/** Projects that stand for the phones the app must work on. */
const PHONE_PROJECTS = ['chromium-pixel', 'webkit-iphone'];

test.beforeEach(({}, testInfo) => {
  test.skip(!PHONE_PROJECTS.includes(testInfo.project.name), 'Phone projects only');
});

/**
 * Returns the discard question dialog.
 *
 * @param {import('@playwright/test').Page} page - Playwright page.
 * @returns {import('@playwright/test').Locator} The dialog.
 */
function discardDialog(page) {
  return page.getByRole('dialog');
}

/**
 * Waits for the discard question and checks that Keep editing is the primary button.
 *
 * @param {import('@playwright/test').Page} page - Playwright page.
 * @param {string} title - Expected question.
 * @returns {Promise<void>}
 */
async function expectDiscardQuestion(page, title) {
  const dialog = discardDialog(page);
  await expect(dialog.locator('#choice-dialog-title')).toHaveText(title);
  await expect(dialog.getByRole('button', { name: 'Keep editing' })).toHaveClass('btn-primary');
  await expect(dialog.getByRole('button', { name: 'Discard' })).toHaveClass('btn-secondary');
}

/**
 * Creates a project with one custom text field and opens its sample form.
 *
 * @param {import('@playwright/test').Page} page - Page showing the home screen.
 * @param {string} sampleId - Sample ID to type.
 * @returns {Promise<import('@playwright/test').Locator>} The field's input.
 */
async function openFormWithSiteField(page, sampleId) {
  await createProject(page, { title: 'Creek', customFields: [{ name: 'Site' }] });
  await openEntryForm(page, sampleId);
  return page.locator('#metadata-fields input[type="text"]').first();
}

test.describe('Sample form', () => {
  test('Cancel asks first; Keep editing keeps the entry; Discard saves nothing', async ({ page }) => {
    await openApp(page);
    const site = await openFormWithSiteField(page, 'S-001');
    await site.fill('Upper riffle');

    await page.click('#cancel-sample-btn');
    await expectDiscardQuestion(page, 'Discard this sample?');
    await page.getByRole('button', { name: 'Keep editing' }).click();
    await expect(discardDialog(page)).toHaveCount(0);
    await expect(site).toHaveValue('Upper riffle');

    await page.click('#cancel-sample-btn');
    await page.getByRole('button', { name: 'Discard' }).click();
    await expect(page.locator('#dashboard-title')).toHaveText('Creek');
    expect(await readStore(page, 'samples')).toEqual([]);
  });

  test('the system Back asks first; Keep editing reopens the form with the entry', async ({ page }) => {
    await openApp(page);
    const site = await openFormWithSiteField(page, 'S-002');
    await site.fill('Pool');

    await page.goBack();
    await expectDiscardQuestion(page, 'Discard this sample?');
    await page.getByRole('button', { name: 'Keep editing' }).click();
    await expect(page.locator('#display-sample-id')).toHaveText('S-002');
    await expect(site).toHaveValue('Pool');

    await page.click('[data-view="sample-entry"] .btn-back');
    await expectDiscardQuestion(page, 'Discard this sample?');
    await page.getByRole('button', { name: 'Discard' }).click();
    await expect(page.locator('#dashboard-title')).toHaveText('Creek');
  });

  test('a reload brings the form back with the entry; the sample then saves once', async ({ page }) => {
    await openApp(page);
    const site = await openFormWithSiteField(page, 'S-003');
    await site.fill('Culvert');

    await page.reload();
    await expect(page.locator('#display-sample-id')).toHaveText('S-003');
    await expect(site).toHaveValue('Culvert');

    await page.click('#sample-form button[type="submit"]');
    await expect(page.locator('.sample-card', { hasText: 'S-003' })).toBeVisible();
    const samples = await readStore(page, 'samples');
    expect(samples).toHaveLength(1);
    expect(Object.values(samples[0].metadata)).toContain('Culvert');

    // The draft is gone: the scan screen opens the camera fallback, not the old form.
    await page.click('#scan-btn');
    await expect(page.locator('#manual-entry-btn')).toBeVisible();
  });
});

test.describe('Sample edit form', () => {
  test('a reload keeps the change; Back then asks and Discard keeps the stored value', async ({ page }) => {
    await openApp(page);
    await createProject(page, { title: 'Creek', customFields: [{ name: 'Site' }] });
    await addSample(page, 'S-010');
    await openSampleDetail(page, 'S-010');
    await page.click('#edit-sample-btn');
    const site = page.locator('#edit-metadata-fields input[type="text"]').first();
    await site.fill('Changed');

    await page.reload();
    await expect(page.locator('#edit-display-sample-id')).toHaveText('S-010');
    await expect(site).toHaveValue('Changed');

    await page.click('[data-view="sample-edit"] .btn-back');
    await expectDiscardQuestion(page, 'Discard your changes?');
    await page.getByRole('button', { name: 'Discard' }).click();
    await expect(detailValue(page, 'Site')).toHaveText('');
    expect((await readStore(page, 'samples'))[0].editLog ?? []).toEqual([]);
  });
});

test.describe('Project form', () => {
  test('a reload keeps the title and fields; Back asks and Discard creates nothing', async ({ page }) => {
    await openApp(page);
    await page.click('#new-project-btn');
    await page.fill('#project-title-input', 'Half done');
    await page.click('#add-field-btn');
    await page.locator('#field-list .field-row input').fill('Depth');

    await page.reload();
    await expect(page.locator('#project-title-input')).toHaveValue('Half done');
    await expect(page.locator('#field-list .field-row input')).toHaveValue('Depth');

    await page.click('#form-back-btn');
    await expectDiscardQuestion(page, 'Discard this project?');
    await page.getByRole('button', { name: 'Discard' }).click();
    await expect(page.locator('#new-project-btn')).toBeVisible();
    expect(await readStore(page, 'projects')).toEqual([]);
  });
});
