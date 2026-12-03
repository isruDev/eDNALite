import {
  test, expect, stubShare, captureDownload, seedDatabase, readStore, openFromMore, toast, DB_NAME,
} from './helpers.js';

const T1 = '2026-06-01T10:00:00.000Z';

/** A v1 project (content string), as the first app version stored it. */
const V1_PROJECT = { id: 'v1-creek', content: 'Old Creek\nSite\n[checkbox]Gloves', createdAt: T1, updatedAt: T1 };

/** A v2 project with one field. */
const V2_PROJECT = {
  id: 'v2-lake',
  title: 'Backup Lake',
  templateId: 'custom',
  fields: [{ key: 'ph', label: 'pH', type: 'number', status: 'optional' }],
  createdAt: T1,
  updatedAt: T1,
};

/**
 * Builds a sample record.
 *
 * @param {string} id - Record id.
 * @param {string} projectId - Parent project id.
 * @param {Record<string, string>} metadata - Field values.
 * @returns {Record<string, unknown>} The record.
 */
function sample(id, projectId, metadata) {
  return {
    id, projectId, sampleId: id.toUpperCase(), scannedAt: '2026-06-01T09:00', scannedAtOffset: '-04:00',
    latitude: 44.5, longitude: -76.3, gpsAccuracy: 4.8, metadata, photoFilename: null, editLog: [],
    createdAt: T1, updatedAt: T1,
  };
}

const SAMPLES = [
  sample('c-1', 'v1-creek', { Site: 'Bridge', Gloves: 'true' }),
  sample('l-1', 'v2-lake', { ph: '7.4' }),
  { ...sample('l-2', 'v2-lake', { ph: '7.9' }), photoFilename: 'Backup_Lake_L-2.jpg' },
];

/**
 * Empties both stores of the app database, as on a phone that has never used the app.
 *
 * @param {import('@playwright/test').Page} page - Page on the app origin.
 * @returns {Promise<void>}
 */
async function clearAppData(page) {
  await page.evaluate((dbName) => new Promise((resolve, reject) => {
    const open = indexedDB.open(dbName);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction(['projects', 'samples'], 'readwrite');
      tx.objectStore('projects').clear();
      tx.objectStore('samples').clear();
      tx.onerror = () => reject(tx.error);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
    };
  }), DB_NAME);
}

/**
 * Taps More > Restore backup and picks a file.
 *
 * @param {import('@playwright/test').Page} page - Page showing the app header.
 * @param {{ name: string, buffer: Buffer }} file - File to pick.
 * @returns {Promise<void>}
 */
async function pickBackup(page, file) {
  const chooserPromise = page.waitForEvent('filechooser');
  await openFromMore(page, 'Restore backup');
  const chooser = await chooserPromise;
  await chooser.setFiles({ name: file.name, mimeType: 'application/json', buffer: file.buffer });
}

/**
 * Returns the open dialog box.
 *
 * @param {import('@playwright/test').Page} page - Playwright page.
 * @returns {import('@playwright/test').Locator} The dialog.
 */
function dialog(page) {
  return page.locator('.modal-overlay .modal-dialog');
}

test.describe('Back up all data and restore it (#34)', () => {
  test('back up, clear the data, restore, see the projects; a second restore adds nothing', async ({ page }, testInfo) => {
    await stubShare(page, 'download');
    await seedDatabase(page, { projects: [V1_PROJECT, V2_PROJECT], samples: SAMPLES });
    await page.goto('/');
    await expect(page.locator('.project-card')).toHaveCount(2);

    await openFromMore(page, 'Back up all data');
    await expect(dialog(page).locator('h2')).toHaveText('Back up all data');
    await expect(dialog(page)).toContainText('2 projects and 3 samples go into one file.');
    await expect(dialog(page)).toContainText('This file has no photos. 1 sample has a photo');
    const backup = await captureDownload(page, () => dialog(page).locator('button', { hasText: 'Save backup file' }).click());
    expect(backup.filename).toMatch(/^eDNALite-backup-\d{4}-\d{2}-\d{2}-\d{6}\.json$/);
    await expect(dialog(page).locator('h2')).toHaveText('Did the backup file save?');
    await dialog(page).locator('button', { hasText: 'Yes, it saved' }).click();
    await expect(toast(page, 'Backup saved')).toBeVisible();

    await clearAppData(page);
    await page.reload();
    await expect(page.locator('.empty-state')).toBeVisible();

    await pickBackup(page, { name: backup.filename, buffer: backup.buffer });
    await expect(dialog(page).locator('h2')).toHaveText('Restore this backup?');
    await expect(dialog(page)).toContainText('2 projects, 3 samples: 5 new, 0 replaced, 0 already here.');
    await expect(dialog(page).locator('.btn-primary')).toHaveText('Restore');
    const iosLine = dialog(page).getByText('restore inside the installed app, not in Safari');
    if (testInfo.project.name.startsWith('webkit-')) await expect(iosLine).toBeVisible();
    else await expect(iosLine).toHaveCount(0);

    await dialog(page).locator('button', { hasText: 'Restore' }).click();
    await expect(toast(page, 'Backup restored: 5 new, 0 replaced.')).toBeVisible();
    await expect(page.locator('.project-card')).toHaveCount(2);
    await expect(page.locator('.project-card', { hasText: 'Old Creek' })).toContainText('1 sample');
    await expect(page.locator('.project-card', { hasText: 'Backup Lake' })).toContainText('2 samples');

    await pickBackup(page, { name: backup.filename, buffer: backup.buffer });
    await expect(dialog(page).locator('h2')).toHaveText('Nothing to restore');
    await expect(dialog(page)).toContainText('0 new, 0 replaced, 5 already here.');
    await dialog(page).locator('button', { hasText: 'Done' }).click();
    await expect(page.locator('.project-card')).toHaveCount(2);
    expect(await readStore(page, 'projects')).toHaveLength(2);
    expect(await readStore(page, 'samples')).toHaveLength(3);

    // The v1 project restored as it was and opens like any other.
    await page.locator('.project-card', { hasText: 'Old Creek' }).click();
    await expect(page.locator('#dashboard-title')).toHaveText('Old Creek');
    await expect(page.locator('.sample-card', { hasText: 'C-1' })).toBeVisible();
  });

  test('a damaged backup file changes nothing and offers Pick another file', async ({ page }) => {
    await seedDatabase(page, { projects: [V2_PROJECT], samples: [SAMPLES[1]] });
    await page.goto('/');
    await expect(page.locator('.project-card')).toHaveCount(1);

    const text = JSON.stringify({ format: 'ednalite-backup', version: 1, projects: [V2_PROJECT], samples: [sample('x', 'missing', {})] });
    await pickBackup(page, { name: 'eDNALite-backup-2026-12-03.json', buffer: Buffer.from(text) });

    await expect(dialog(page).locator('h2')).toHaveText('Cannot restore this file');
    await expect(dialog(page)).toContainText('damaged');
    await expect(dialog(page)).toContainText('Nothing was changed.');
    await expect(dialog(page).locator('.btn-primary')).toHaveText('Pick another file');
    await dialog(page).locator('button', { hasText: 'Close' }).click();

    expect(await readStore(page, 'projects')).toEqual([V2_PROJECT]);
    expect(await readStore(page, 'samples')).toEqual([SAMPLES[1]]);
  });
});
