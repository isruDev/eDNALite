// e2e/other-choice.spec.js
// Other on every pick list: choose it, type a value, save, reopen, export.
import {
  test, expect, PHONE_VIEWPORT, PRESET_REQUIRED,
  openApp, createProject, openEntryForm, fillFields, saveSample, openSampleDetail, detailValue,
  stubShare, exportAs, parseCsv,
} from './helpers.js';

test.use({
  viewport: PHONE_VIEWPORT,
  timezoneId: 'America/Toronto',
  locale: 'en-US',
});

/**
 * Picks Other on a pick list, checks the box under it shows with its label,
 * and types a value into it.
 *
 * @param {import('@playwright/test').Page} page - Page showing a sample form.
 * @param {string} container - Selector of the element that holds the controls.
 * @param {string} key - Field key (data-field of the pick list).
 * @param {string} text - Value to type.
 * @returns {Promise<void>}
 */
async function typeOther(page, container, key, text) {
  const select = page.locator(`${container} select[data-field="${key}"]`);
  const box = page.locator(`${container} [data-other-for="${key}"]`);
  await select.selectOption('Other');
  await expect(box).toBeVisible();
  await expect(page.locator(`${container} label[for="${await box.getAttribute('id')}"]`)).toHaveText('Type the value');
  await box.fill(text);
}

/**
 * Opens a saved sample's edit form and checks that a pick list shows Other
 * with the typed value in its box.
 *
 * @param {import('@playwright/test').Page} page - Page showing the sample detail screen.
 * @param {Record<string, string>} typed - Typed values by field key.
 * @returns {Promise<void>}
 */
async function expectOtherOnEdit(page, typed) {
  await page.click('#edit-sample-btn');
  for (const [key, text] of Object.entries(typed)) {
    await expect(page.locator(`#edit-metadata-fields select[data-field="${key}"]`)).toHaveValue('Other');
    const box = page.locator(`#edit-metadata-fields [data-other-for="${key}"]`);
    await expect(box).toBeVisible();
    await expect(box).toHaveValue(text);
  }
}

/**
 * Goes to a project's dashboard by its route.
 *
 * @param {import('@playwright/test').Page} page - Page with the app loaded.
 * @param {string} projectId - Project UUID.
 * @param {string} title - Project title the dashboard shows.
 * @returns {Promise<void>} Resolves when the dashboard title shows.
 */
async function openDashboard(page, projectId, title) {
  await page.evaluate((id) => { window.location.hash = `#/project/${id}`; }, projectId);
  await expect(page.locator('#dashboard-title')).toHaveText(title);
}

test.describe('Other on pick lists', () => {
  test('Aquatic: typed filter and storage temperature save, reopen, and export', async ({ page }) => {
    await stubShare(page, 'download');
    await openApp(page);
    const projectId = await createProject(page, { title: 'Other Lake', preset: 'aquatic' });
    await openEntryForm(page, 'OT-001');
    const { filter, samp_store_temp, ...rest } = PRESET_REQUIRED.aquatic;
    await fillFields(page, rest);

    await expect(page.locator('#metadata-fields [data-other-for="filter"]')).toBeHidden();
    await page.locator('#metadata-fields select[data-field="filter"]').selectOption('Other');
    await page.click('#sample-form button[type="submit"]');
    await expect(page.locator('#metadata-fields [data-field="filter"]').locator('xpath=ancestor::div[contains(@class,"form-field")]'))
      .toHaveClass(/field-missing/);

    await typeOther(page, '#metadata-fields', 'filter', 'Nylon mesh 20 µm');
    await typeOther(page, '#metadata-fields', 'samp_store_temp', 'Dry ice');
    await saveSample(page, 'OT-001');

    await openSampleDetail(page, 'OT-001');
    await expect(detailValue(page, 'Filter Material & Pore Size')).toHaveText('Nylon mesh 20 µm');
    await expectOtherOnEdit(page, { filter: 'Nylon mesh 20 µm', samp_store_temp: 'Dry ice' });
    await openDashboard(page, projectId, 'Other Lake');
    const { rows } = parseCsv((await exportAs(page, 'CSV')).buffer);
    expect(rows[0]).toMatchObject({
      samp_name: 'OT-001',
      size_frac: '',
      samp_store_temp: 'Dry ice',
    });
    expect(rows[0].misc_param).toContain('Filter material;Nylon mesh 20 µm');
    expect(rows[0].misc_param).not.toContain('Other');
  });

  test('Organismal: typed sex goes to host_sex', async ({ page }) => {
    await stubShare(page, 'download');
    await openApp(page);
    const projectId = await createProject(page, { title: 'Other Bog', preset: 'organismal' });
    await openEntryForm(page, 'OT-101');
    await fillFields(page, PRESET_REQUIRED.organismal);
    await typeOther(page, '#metadata-fields', 'sex', 'Gynodioecious');
    await saveSample(page, 'OT-101');

    await openSampleDetail(page, 'OT-101');
    await expectOtherOnEdit(page, { sex: 'Gynodioecious' });

    await openDashboard(page, projectId, 'Other Bog');
    const { rows } = parseCsv((await exportAs(page, 'CSV')).buffer);
    expect(rows[0]).toMatchObject({ samp_name: 'OT-101', host_sex: 'Gynodioecious', plant_sex: '' });
  });
});
