// e2e/persistence.spec.js
// Stored data survives reloads and new tabs, and data written by v1 still opens.
import {
  test, expect, PHONE_VIEWPORT, PRESET_REQUIRED,
  openApp, createProject, addSample, openEntryForm, saveSample, openSampleDetail, detailValue,
  fillFields, stubShare, exportAs, parseCsv, readStore, seedDatabase, openFromMore, toast,
} from './helpers.js';

test.use({ viewport: PHONE_VIEWPORT, timezoneId: 'America/Toronto', locale: 'en-US' });

test.describe('Persistence', () => {
  test('projects, samples, and settings survive a reload and a new page', async ({ page, context }) => {
    await openApp(page);
    await createProject(page, { title: 'Durable Lake', preset: 'aquatic' });
    await addSample(page, 'DUR-001', PRESET_REQUIRED.aquatic);

    await page.reload();
    await expect(page.locator('#dashboard-title')).toHaveText('Durable Lake');
    await expect(page.locator('.sample-card')).toContainText('DUR-001');

    await openSampleDetail(page, 'DUR-001');
    await page.reload();
    await expect(detailValue(page, 'Sampler(s)')).toHaveText('LS, AT');

    await openFromMore(page, 'Settings');
    await page.locator('.settings-toggle-btn', { hasText: 'Dark' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    const second = await context.newPage();
    await second.goto('/');
    await expect(second.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(second.locator('.project-card h2')).toHaveText('Durable Lake');
    await expect(second.locator('.project-card .card-meta')).toHaveText('23 fields | 1 sample');
    await second.locator('.project-card').click();
    await openSampleDetail(second, 'DUR-001');
    await expect(detailValue(second, 'Location (Country: Region, Site)')).toHaveText('Canada: Ontario, Lake Opinicon');
  });
});

/** A project and two samples exactly as v1 stored them: content string, metadata keyed by field name. */
const V1_DATA = {
  projects: [{
    id: 'v1-project-0001',
    content: 'Creek Survey 2025\nSamplers\npH\nSite Description\n[checkbox]Field Blank Used?',
    createdAt: '2025-08-14T13:00:00.000Z',
    updatedAt: '2025-08-14T13:20:00.000Z',
  }],
  samples: [
    {
      id: 'v1-sample-0001',
      projectId: 'v1-project-0001',
      sampleId: 'CRK-001',
      scannedAt: '2025-08-14T09:15',
      latitude: 44.5667,
      longitude: -76.3167,
      gpsAccuracy: 6,
      metadata: { Samplers: 'AT', pH: '7.2', 'Site Description': 'Riffle below the bridge', 'Field Blank Used?': 'true' },
      createdAt: '2025-08-14T13:15:00.000Z',
      updatedAt: '2025-08-14T13:15:00.000Z',
    },
    {
      id: 'v1-sample-0002',
      projectId: 'v1-project-0001',
      sampleId: 'CRK-002',
      scannedAt: '2025-08-14T09:40',
      latitude: null,
      longitude: null,
      gpsAccuracy: null,
      metadata: { Samplers: 'AT', pH: '', 'Site Description': 'Pool', 'Field Blank Used?': 'false' },
      createdAt: '2025-08-14T13:40:00.000Z',
      updatedAt: '2025-08-14T13:40:00.000Z',
    },
  ],
};

test.describe('Data written by v1', () => {
  test('a v1 project opens with its samples, and stays intact through edits and export', async ({ page }) => {
    await stubShare(page, 'download');
    await page.clock.setFixedTime(new Date('2026-06-15T10:30:00-04:00'));
    await seedDatabase(page, V1_DATA);
    await openApp(page);

    await expect(page.locator('.project-card h2')).toHaveText('Creek Survey 2025');
    await expect(page.locator('.project-card .card-meta')).toHaveText('4 fields | 2 samples');
    await page.locator('.project-card').click();
    await expect(page.locator('#dashboard-title')).toHaveText('Creek Survey 2025');
    await expect(page.locator('#dashboard-fields .field-tag'))
      .toHaveText(['Samplers', 'pH', 'Site Description', 'Field Blank Used?']);
    await expect(page.locator('.sample-card strong')).toHaveText(['CRK-002', 'CRK-001']);

    await openSampleDetail(page, 'CRK-001');
    await expect(detailValue(page, 'Date / Time')).toHaveText('Aug 14, 2025, 9:15 AM');
    await expect(detailValue(page, 'GPS Location')).toHaveText('Lat: 44.566700, Lon: -76.316700 (±6m)');
    await expect(detailValue(page, 'Samplers')).toHaveText('AT');
    await expect(detailValue(page, 'pH')).toHaveText('7.2');
    await expect(detailValue(page, 'Site Description')).toHaveText('Riffle below the bridge');
    await expect(detailValue(page, 'Field Blank Used?')).toHaveText('Yes');
    await expect(page.locator('#edit-history')).toHaveCount(0);

    // Editing a v1 sample starts its edit log.
    await page.click('#edit-sample-btn');
    await expect(page.locator('#edit-sample-datetime')).toHaveValue('2025-08-14T09:15');
    await fillFields(page, { pH: '7.4' }, '#edit-metadata-fields');
    await page.click('#edit-sample-form button[type="submit"]');
    await expect(page.locator('#edit-history li')).toHaveText(['2026-06-15T14:30:00.000Z pH: 7.2 -> 7.4']);
    await page.locator('[data-view="sample-detail"] .btn-back').click();

    // Renaming a field converts the project to the v2 format without moving any value.
    await page.click('#edit-project-btn');
    const rows = page.locator('#field-list .field-row');
    await expect(rows).toHaveCount(4);
    await expect(rows.nth(1)).toHaveAttribute('data-key', 'pH');
    await expect(rows.nth(3).locator('.btn-field-type')).toHaveAttribute('data-field-type', 'checkbox');
    await rows.nth(1).locator('input').fill('pH (field meter)');
    await page.click('#save-project-btn');
    await expect(toast(page, 'Project updated.')).toBeVisible();
    await expect(page.locator('#dashboard-fields .field-tag'))
      .toHaveText(['Samplers', 'pH (field meter)', 'Site Description', 'Field Blank Used?']);

    const [project] = await readStore(page, 'projects');
    expect(project.content).toBeUndefined();
    expect(project).toMatchObject({ id: 'v1-project-0001', title: 'Creek Survey 2025', createdAt: '2025-08-14T13:00:00.000Z' });
    expect(project.fields.map((f) => [f.key, f.label, f.type])).toEqual([
      ['Samplers', 'Samplers', 'text'],
      ['pH', 'pH (field meter)', 'text'],
      ['Site Description', 'Site Description', 'text'],
      ['Field Blank Used?', 'Field Blank Used?', 'checkbox'],
    ]);

    await openSampleDetail(page, 'CRK-001');
    await expect(detailValue(page, 'pH (field meter)')).toHaveText('7.4');
    await page.locator('[data-view="sample-detail"] .btn-back').click();

    // New samples go into the converted project next to the old ones.
    await openEntryForm(page, 'CRK-003');
    await fillFields(page, { Samplers: 'LS', pH: '6.9' });
    await page.fill('#sample-datetime', '2026-06-15T10:00');
    await saveSample(page, 'CRK-003');
    await expect(page.locator('#sample-count')).toHaveText('3 samples');

    const { headers, rows: csvRows } = parseCsv((await exportAs(page, 'CSV')).buffer);
    // A project made before templates has no standard terms: its fields go to misc_param.
    expect(headers).toEqual(['samp_name', 'project_name', 'collection_date', 'lat_lon', 'geodeticDatum',
      'preparations', 'dynamicProperties', 'misc_param', 'edit_log']);
    expect(csvRows.map((r) => [r.samp_name, r.lat_lon])).toEqual([
      ['CRK-003', ''],
      ['CRK-002', ''],
      ['CRK-001', '44.5667 -76.3167'],
    ]);
    expect(csvRows[0].misc_param).toContain('Samplers;LS | pH (field meter);6.9');
    expect(csvRows[1].misc_param).toContain('Site Description;Pool');
    expect(csvRows[1].misc_param).not.toContain('pH (field meter)');
    expect(csvRows[2].misc_param).toContain(
      'GPS accuracy;6 m | Samplers;AT | pH (field meter);7.4 | Site Description;Riffle below the bridge | Field Blank Used?;true',
    );
  });

  test('Create Sample Project works twice and numbers the second one', async ({ page }) => {
    await openApp(page);
    await openFromMore(page, 'Create Sample Project');
    await expect(page.locator('#dashboard-title')).toHaveText('Sample Project');
    await expect(page.locator('#dashboard-fields .field-tag')).toHaveCount(13);
    await openFromMore(page, 'Create Sample Project');
    await expect(page.locator('#dashboard-title')).toHaveText('Sample Project 2');

    await openEntryForm(page, 'SMP-001');
    await fillFields(page, { Samplers: 'LS', 'Waders Bleached?': true });
    await saveSample(page, 'SMP-001');
    await openSampleDetail(page, 'SMP-001');
    await expect(detailValue(page, 'Waders Bleached?')).toHaveText('Yes');
    await expect(detailValue(page, 'Field Blank Used?')).toHaveText('No');
  });
});
