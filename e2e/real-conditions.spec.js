// e2e/real-conditions.spec.js
// Field conditions: no network, no camera permission, GPS denied or weak,
// app restarts, and data stored by the first app version.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { forceDownloads, openApp, createProject, enterSampleId, logSample } from './helpers.js';

const require = createRequire(import.meta.url);

/** Every path the service worker precaches, read from sw.js. */
const PRECACHE_ASSETS = [...readFileSync('sw.js', 'utf8').matchAll(/^\s*'(\.\/[^']*)',$/gm)].map((m) => m[1]);

/**
 * Opens a hash route and waits for its view.
 *
 * @param {import('@playwright/test').Page} page - Playwright page.
 * @param {string} hash - Route, e.g. '#/about'.
 * @param {string} view - data-view name that must become active.
 * @returns {Promise<void>}
 */
async function openRoute(page, hash, view) {
  await page.evaluate((h) => { window.location.hash = h; }, hash);
  await expect(page.locator(`.view.active[data-view="${view}"]`)).toBeVisible();
}

test.describe('offline', () => {
  test('after the first load, every screen and export works with no network', async ({ page, context }) => {
    await forceDownloads(page);
    await openApp(page);
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);

    expect(PRECACHE_ASSETS.length).toBeGreaterThan(30);
    const notCached = await page.evaluate(async (assets) => {
      const missing = [];
      for (const asset of assets) {
        if (!(await caches.match(asset))) missing.push(asset);
      }
      return missing;
    }, PRECACHE_ASSETS);
    expect(notCached).toEqual([]);

    await context.setOffline(true);
    const origin = new URL(page.url()).origin;
    const problems = [];
    page.on('requestfailed', (request) => {
      if (request.url().startsWith(origin)) problems.push(`request failed: ${request.url()}`);
    });
    page.on('pageerror', (error) => problems.push(`page error: ${error.message}`));

    await page.reload();
    await expect(page.locator('#new-project-btn')).toBeVisible();

    await openRoute(page, '#/settings', 'settings');
    await expect(page.locator('.settings-title')).toHaveText('Settings');
    await openRoute(page, '#/changelog', 'changelog');
    await expect(page.locator('.changelog-empty')).toContainText('Connect to the internet');
    await openRoute(page, '#/about', 'about');
    await expect(page.locator('.about-version')).toContainText('Version');
    await openRoute(page, '#/offline/ios', 'offline-ios');
    await expect(page.locator('#offline-ios-content .offline-status')).toHaveText('Ready for offline use');
    await openRoute(page, '#/offline/android', 'offline-android');
    await expect(page.locator('#offline-android-content .offline-status')).toHaveText('Ready for offline use');
    await openRoute(page, '#/', 'home');

    await createProject(page, 'Offline Lake', { preset: 'aquatic' });
    await logSample(page, 'OFF-001');
    await page.click('.sample-card');
    await page.click('#edit-sample-btn');
    await page.fill('#edit-metadata-fields [data-field="ph"]', '7.4');
    await page.click('#edit-sample-form button[type="submit"]');
    await expect(page.locator('#edit-history li')).toContainText('pH: (empty) -> 7.4');
    await page.click('[data-view="sample-detail"] .btn-back');

    await page.click('#export-btn');
    const csvDownload = page.waitForEvent('download');
    await page.click('.modal-dialog button:has-text("Export CSV")');
    expect(readFileSync(await (await csvDownload).path(), 'utf8')).toContain('OFF-001');

    await page.click('#export-btn');
    const dbDownload = page.waitForEvent('download');
    await page.click('.modal-dialog button:has-text("Export SQLite")');
    const SQL = await require('sql.js')();
    const db = new SQL.Database(readFileSync(await (await dbDownload).path()));
    const [result] = db.exec('SELECT * FROM samples');
    db.close();
    expect(result.values[0]).toContain('OFF-001');

    // Everything the page loaded since going offline is a precached file, so
    // the service worker never needed the network.
    const loaded = await page.evaluate(() => performance.getEntriesByType('resource').map((entry) => entry.name));
    const notPrecached = loaded
      .filter((url) => url.startsWith(origin))
      .map((url) => `.${new URL(url).pathname}`)
      .filter((path) => !PRECACHE_ASSETS.includes(path));
    expect(loaded.length).toBeGreaterThan(20);
    expect(notPrecached).toEqual([]);

    // A second offline reload still starts the app and shows the saved data.
    await page.reload();
    await expect(page.locator('#dashboard-title')).toHaveText('Offline Lake');
    await expect(page.locator('.sample-card')).toContainText('OFF-001');
    expect(problems).toEqual([]);
  });
});

test.describe('camera', () => {
  test('permission denied: the scanner says so and manual entry works', async ({ page }) => {
    await page.addInitScript(() => {
      navigator.mediaDevices.getUserMedia = () =>
        Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
    });
    await openApp(page);
    await createProject(page, 'No Camera');
    await page.click('#scan-btn');
    await expect(page.locator('#qr-reader')).toHaveText(
      'Camera permission denied. Please enable camera access in your browser settings.',
    );
    await page.click('#manual-entry-btn');
    await page.fill('#manual-sample-id', 'NC-001');
    await page.click('#scanner-container .btn-primary');
    await page.click('#skip-photo-btn');
    await page.click('#sample-form button[type="submit"]');
    await expect(page.locator('.sample-card')).toContainText('NC-001');
  });
});

test.describe('GPS denied', () => {
  test('the app says there is no GPS and the sample saves without coordinates', async ({ page }) => {
    await openApp(page);
    await expect(page.locator('#gps-pill')).toHaveClass(/gps-error/);
    await expect(page.locator('#gps-pill')).toHaveText('No GPS');

    await createProject(page, 'No GPS');
    await enterSampleId(page, 'NG-001');
    await page.click('#skip-photo-btn');
    await expect(page.locator('#gps-value')).toContainText('Location unavailable');
    await expect(page.locator('#gps-value')).toHaveClass(/gps-warning/);
    await page.click('#sample-form button[type="submit"]');

    await page.click('.sample-card');
    await expect(page.locator('#sample-detail-content .detail-row', { hasText: 'GPS Location' }))
      .toContainText('No location recorded');
  });
});

test.describe('GPS granted', () => {
  const FIX = { latitude: 44.5653, longitude: -76.3247 };
  test.use({ permissions: ['geolocation'], geolocation: { ...FIX, accuracy: 6 } });

  test('a fix locks at 15 m or better and warns above that', async ({ page, context }) => {
    await openApp(page);
    const pill = page.locator('#gps-pill');
    await expect(pill).toHaveClass(/gps-locked/);
    await expect(pill).toHaveText('GPS 6m');

    await createProject(page, 'GPS Lock');
    await enterSampleId(page, 'GL-001');
    await page.click('#skip-photo-btn');
    const gpsValue = page.locator('#gps-value');
    await expect(gpsValue).toHaveText('Lat: 44.565300, Lon: -76.324700 (+-6m)');
    await expect(gpsValue).not.toHaveClass(/gps-warning/);

    await context.setGeolocation({ ...FIX, accuracy: 15 });
    await expect(gpsValue).toHaveText('Lat: 44.565300, Lon: -76.324700 (+-15m)');
    await expect(gpsValue).not.toHaveClass(/gps-warning/);
    await expect(pill).toHaveClass(/gps-locked/);

    await context.setGeolocation({ ...FIX, accuracy: 16 });
    await expect(gpsValue).toContainText('(+-16m) -- low accuracy, wait or retake');
    await expect(gpsValue).toHaveClass(/gps-warning/);
    await expect(pill).toHaveClass(/gps-locking/);
    await expect(pill).toHaveText('GPS 16m');

    await context.setGeolocation({ ...FIX, accuracy: 5000 });
    await expect(pill).toHaveText('GPS 5000m - check Precise Location');
  });

  test('Retake GPS starts a new watch and the new fix is saved', async ({ page, context }) => {
    await page.addInitScript(() => {
      window.gpsCalls = { watch: 0, clear: 0 };
      const geo = navigator.geolocation;
      const watch = geo.watchPosition.bind(geo);
      const clear = geo.clearWatch.bind(geo);
      geo.watchPosition = (...args) => { window.gpsCalls.watch += 1; return watch(...args); };
      geo.clearWatch = (...args) => { window.gpsCalls.clear += 1; return clear(...args); };
    });
    await openApp(page);
    await createProject(page, 'GPS Retake');
    await enterSampleId(page, 'GR-001');
    await page.click('#skip-photo-btn');
    const gpsValue = page.locator('#gps-value');
    await expect(gpsValue).toContainText('Lat: 44.565300');
    expect(await page.evaluate(() => window.gpsCalls)).toEqual({ watch: 1, clear: 0 });

    await context.setGeolocation({ latitude: 45.25, longitude: -75.5, accuracy: 4 });
    await page.click('#retake-gps-btn');
    await expect(gpsValue).toHaveText('Lat: 45.250000, Lon: -75.500000 (+-4m)');
    expect(await page.evaluate(() => window.gpsCalls)).toEqual({ watch: 2, clear: 1 });

    await page.click('#sample-form button[type="submit"]');
    await page.click('.sample-card');
    await expect(page.locator('#sample-detail-content .detail-row', { hasText: 'GPS Location' }))
      .toContainText('Lat: 45.250000, Lon: -75.500000 (+-4m)');
  });
});

test.describe('stored data', () => {
  test('projects, samples, and the open screen survive a reload', async ({ page }) => {
    await openApp(page);
    await createProject(page, 'Reload Lake', { customFields: ['Weather'] });
    await logSample(page, 'RL-001', { Weather: 'Sunny' });

    await page.reload();
    await expect(page.locator('#dashboard-title')).toHaveText('Reload Lake');
    await expect(page.locator('.sample-card')).toContainText('RL-001');

    await page.click('.sample-card');
    await expect(page.locator('#sample-detail-content')).toContainText('Sunny');
    await page.reload();
    await expect(page.locator('#sample-detail-content')).toContainText('Sunny');

    await page.goto('/');
    await expect(page.locator('.project-card')).toContainText('Reload Lake');
    await expect(page.locator('.project-card .card-meta')).toHaveText('1 field | 1 sample');
  });

  test('a project stored by app version 1 opens, shows its data, and stays intact after edits', async ({ page }) => {
    await forceDownloads(page);
    await openApp(page);
    await page.evaluate(() => new Promise((resolve, reject) => {
      const request = indexedDB.open('edna-logger', 1);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction(['projects', 'samples'], 'readwrite');
        const at = '2025-08-14T13:30:00.000Z';
        tx.objectStore('projects').put({
          id: 'v1-project',
          content: 'Creek Survey 2025\nCollector\npH\n[checkbox]Field Blank Used?',
          createdAt: at,
          updatedAt: at,
        });
        tx.objectStore('samples').put({
          id: 'v1-sample',
          projectId: 'v1-project',
          sampleId: 'CS-001',
          scannedAt: '2025-08-14T09:30',
          latitude: 44.5,
          longitude: -76.3,
          gpsAccuracy: 8,
          metadata: { Collector: 'AT', pH: '7.2', 'Field Blank Used?': 'true' },
          createdAt: at,
          updatedAt: at,
        });
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => reject(tx.error);
      };
    }));
    await page.reload();

    const card = page.locator('.project-card');
    await expect(card).toContainText('Creek Survey 2025');
    await expect(card.locator('.card-meta')).toHaveText('3 fields | 1 sample');
    await card.click();
    await expect(page.locator('#dashboard-fields .field-tag')).toHaveText(['Collector', 'pH', 'Field Blank Used?']);

    await page.click('.sample-card');
    const detail = page.locator('#sample-detail-content');
    await expect(detail.locator('.detail-row', { hasText: 'Collector' })).toContainText('AT');
    await expect(detail.locator('.detail-row', { hasText: 'pH' })).toContainText('7.2');
    await expect(detail.locator('.detail-row', { hasText: 'Field Blank Used?' })).toContainText('Yes');
    await expect(detail).toContainText('Lat: 44.500000, Lon: -76.300000 (+-8m)');

    await page.click('#edit-sample-btn');
    await expect(page.locator('#edit-sample-datetime')).toHaveValue('2025-08-14T09:30');
    await page.locator('#edit-metadata-fields').getByLabel('pH', { exact: true }).fill('7.4');
    await page.click('#edit-sample-form button[type="submit"]');
    await expect(page.locator('#edit-history li')).toHaveCount(1);
    await expect(page.locator('#edit-history li')).toContainText('pH: 7.2 -> 7.4');

    // Saving the project form rewrites the project in the current format; values stay attached.
    await page.click('[data-view="sample-detail"] .btn-back');
    await page.click('#edit-project-btn');
    await expect(page.locator('#project-title-input')).toHaveValue('Creek Survey 2025');
    await page.locator('#field-list .field-row input').first().fill('Sampler');
    await page.click('#save-project-btn');
    await expect(page.locator('#dashboard-fields .field-tag')).toHaveText(['Sampler', 'pH', 'Field Blank Used?']);
    await page.click('.sample-card');
    await expect(detail.locator('.detail-row', { hasText: 'Sampler' })).toContainText('AT');
    await expect(detail.locator('.detail-row', { hasText: 'Field Blank Used?' })).toContainText('Yes');

    await page.click('[data-view="sample-detail"] .btn-back');
    await page.click('#export-btn');
    const csvDownload = page.waitForEvent('download');
    await page.click('.modal-dialog button:has-text("Export CSV")');
    const Papa = require('papaparse');
    const { data } = Papa.parse(readFileSync(await (await csvDownload).path(), 'utf8'));
    const [header, row] = data;
    expect(row[header.indexOf('Sampler')]).toBe('AT');
    expect(row[header.indexOf('pH')]).toBe('7.4');
    expect(row[header.indexOf('Field Blank Used?')]).toBe('true');
    expect(row).toContain('CS-001');
  });
});
