// e2e/gps.spec.js
// GPS under real conditions: permission denied, and mocked fixes of known accuracy.
import {
  test, expect, PHONE_VIEWPORT, openApp, createProject, beginSample, openEntryForm, saveSample,
  openSampleDetail, detailValue, stubShare, exportAs, parseCsv, readSqliteTable, readStore,
} from './helpers.js';

test.use({ viewport: PHONE_VIEWPORT });

const SITE = { latitude: 44.5667, longitude: -76.3167 };
const SITE_TEXT = 'Lat: 44.566700, Lon: -76.316700';
const LOW_ACCURACY_NOTE = ' -- low accuracy, wait or retake';

/**
 * Counts geolocation watch calls and records their options, before the app loads.
 *
 * @param {import('@playwright/test').Page} page - Page that has not loaded the app yet.
 * @returns {Promise<void>} The page gets window.__gps = { watch, clear, options }.
 */
async function spyOnGeolocation(page) {
  await page.addInitScript(() => {
    window.__gps = { watch: 0, clear: 0, options: [] };
    const { watchPosition, clearWatch } = Geolocation.prototype;
    Geolocation.prototype.watchPosition = function watchSpy(success, error, options) {
      window.__gps.watch += 1;
      window.__gps.options.push({ ...options });
      return watchPosition.call(this, success, error, options);
    };
    Geolocation.prototype.clearWatch = function clearSpy(id) {
      window.__gps.clear += 1;
      return clearWatch.call(this, id);
    };
  });
}

test.describe('Geolocation denied', () => {
  test('the sample still saves, with empty coordinates everywhere', async ({ page }) => {
    await stubShare(page, 'download');
    await openApp(page);
    // WebKit cannot report this permission; there the "No GPS" pill below is the proof.
    expect(await page.evaluate(() => navigator.permissions.query({ name: 'geolocation' }).then((s) => s.state, () => 'unsupported')))
      .not.toBe('granted');
    await expect(page.locator('#gps-pill')).toHaveClass(/gps-error/);
    await expect(page.locator('#gps-pill')).toHaveText('No GPS');

    await createProject(page, { title: 'No GPS Creek' });
    await openEntryForm(page, 'NG-001');
    const gpsValue = page.locator('#gps-value');
    await expect(gpsValue).toHaveText('Location unavailable -- GPS not captured');
    await expect(gpsValue).toHaveClass(/gps-warning/);
    await page.click('#retake-gps-btn');
    await expect(gpsValue).toHaveText('Location unavailable -- GPS not captured');
    await saveSample(page, 'NG-001');

    const [stored] = await readStore(page, 'samples');
    expect(stored).toMatchObject({ sampleId: 'NG-001', latitude: null, longitude: null, gpsAccuracy: null });

    const csv = parseCsv((await exportAs(page, 'CSV')).buffer);
    expect(csv.rows[0]).toMatchObject({ samp_name: 'NG-001', lat_lon: '', geodeticDatum: '', misc_param: '' });
    const sqlite = await readSqliteTable((await exportAs(page, 'SQLite')).buffer);
    expect(sqlite.rows[0]).toMatchObject({ lat_lon: '', geodeticDatum: '', misc_param: '' });

    await openSampleDetail(page, 'NG-001');
    await expect(detailValue(page, 'GPS Location')).toHaveText('No location recorded');
    await page.click('#edit-sample-btn');
    await expect(page.locator('#edit-gps-value')).toHaveText('No location recorded for this sample');
  });
});

test.describe('Geolocation granted', () => {
  test.use({ permissions: ['geolocation'], geolocation: { ...SITE, accuracy: 10 } });

  test('a 10 m fix shows locked and is saved with the sample', async ({ page }) => {
    await spyOnGeolocation(page);
    await openApp(page);
    await expect(page.locator('#gps-pill')).toHaveClass(/gps-locked/);
    await expect(page.locator('#gps-pill')).toHaveText('GPS 10m');
    expect(await page.evaluate(() => window.__gps)).toEqual({
      watch: 1,
      clear: 0,
      options: [{ enableHighAccuracy: true, maximumAge: 0 }],
    });

    await createProject(page, { title: 'Locked Lake' });
    await openEntryForm(page, 'GPS-010');
    await expect(page.locator('#gps-value')).toHaveText(`${SITE_TEXT} (±10m)`);
    await expect(page.locator('#gps-value')).not.toHaveClass(/gps-warning/);
    await saveSample(page, 'GPS-010');

    expect((await readStore(page, 'samples'))[0]).toMatchObject({ ...SITE, gpsAccuracy: 10 });
    await openSampleDetail(page, 'GPS-010');
    await expect(detailValue(page, 'GPS Location')).toHaveText(`${SITE_TEXT} (±10m)`);
    await page.click('#edit-sample-btn');
    await expect(page.locator('#edit-gps-value')).toHaveText(`${SITE_TEXT} (±10m)`);
  });

  test('a 40 m fix shows the low-accuracy warning and can still be saved', async ({ page, context }) => {
    await context.setGeolocation({ ...SITE, accuracy: 40 });
    await openApp(page);
    await expect(page.locator('#gps-pill')).toHaveClass(/gps-locking/);
    await expect(page.locator('#gps-pill')).toHaveText('GPS 40m');

    await createProject(page, { title: 'Coarse Lake' });
    await openEntryForm(page, 'GPS-040');
    await expect(page.locator('#gps-value')).toHaveText(`${SITE_TEXT} (±40m)${LOW_ACCURACY_NOTE}`);
    await expect(page.locator('#gps-value')).toHaveClass(/gps-warning/);
    await saveSample(page, 'GPS-040');
    expect((await readStore(page, 'samples'))[0]).toMatchObject({ ...SITE, gpsAccuracy: 40 });
  });

  test('the lock threshold is 15 m: 15 is locked, just above 15 warns', async ({ page, context }) => {
    await context.setGeolocation({ ...SITE, accuracy: 15 });
    await openApp(page);
    const pill = page.locator('#gps-pill');
    await expect(pill).toHaveClass(/gps-locked/);
    await createProject(page, { title: 'Threshold Lake' });
    await openEntryForm(page, 'GPS-015');
    const gpsValue = page.locator('#gps-value');
    await expect(gpsValue).toHaveText(`${SITE_TEXT} (±15m)`);
    await expect(gpsValue).not.toHaveClass(/gps-warning/);

    // The open form follows the live fix.
    await context.setGeolocation({ ...SITE, accuracy: 15.2 });
    await expect(pill).toHaveClass(/gps-locking/);
    await expect(gpsValue).toHaveText(`${SITE_TEXT} (±15m)${LOW_ACCURACY_NOTE}`);
    await expect(gpsValue).toHaveClass(/gps-warning/);

    await context.setGeolocation({ ...SITE, accuracy: 14.8 });
    await expect(pill).toHaveClass(/gps-locked/);
    await expect(gpsValue).toHaveText(`${SITE_TEXT} (±15m)`);
    await expect(gpsValue).not.toHaveClass(/gps-warning/);

    await saveSample(page, 'GPS-015');
    expect((await readStore(page, 'samples'))[0].gpsAccuracy).toBe(14.8);
  });

  test('a fix worse than 1000 m tells the user to check Precise Location', async ({ page, context }) => {
    await context.setGeolocation({ ...SITE, accuracy: 2500 });
    await openApp(page);
    await expect(page.locator('#gps-pill')).toHaveClass(/gps-locking/);
    await expect(page.locator('#gps-pill')).toHaveText('GPS 2500m - check Precise Location');
  });

  test('the coarse-fix message does not overlap the app title', async ({ page, context }) => {
    await context.setGeolocation({ ...SITE, accuracy: 2500 });
    await openApp(page);
    await expect(page.locator('#gps-pill')).toHaveText('GPS 2500m - check Precise Location');
    await expect(page.locator('#gps-pill')).toHaveAttribute('title', 'GPS 2500m - check Precise Location');
    for (const width of [320, 360, 390]) {
      await page.setViewportSize({ width, height: PHONE_VIEWPORT.height });
      const box = await page.evaluate(() => {
        const range = document.createRange();
        range.selectNodeContents(document.getElementById('app-title'));
        const title = range.getBoundingClientRect();
        const pill = document.getElementById('gps-pill').getBoundingClientRect();
        const more = document.getElementById('more-btn').getBoundingClientRect();
        const header = document.getElementById('app-header').getBoundingClientRect();
        return {
          titleLeft: title.left, titleRight: title.right, pillLeft: pill.left, pillRight: pill.right,
          moreLeft: more.left, homeActionsRight: document.getElementById('home-actions').getBoundingClientRect().right,
          pillTop: pill.top, pillBottom: pill.bottom, headerTop: header.top, headerBottom: header.bottom,
        };
      });
      expect(box.pillLeft, `pill starts after the title at ${width} px`).toBeGreaterThanOrEqual(box.titleRight);
      expect(box.pillRight, `pill ends before More at ${width} px`).toBeLessThanOrEqual(box.moreLeft);
      expect(box.titleLeft, `title starts after the left header buttons at ${width} px`).toBeGreaterThanOrEqual(box.homeActionsRight);
      expect(box.pillTop, `pill stays in the header row at ${width} px`).toBeGreaterThanOrEqual(box.headerTop);
      expect(box.pillBottom, `pill stays in the header row at ${width} px`).toBeLessThanOrEqual(box.headerBottom);
    }
  });

  test('a rescan somewhere else keeps the stored coordinates until Retake GPS', async ({ page, context }) => {
    await context.setGeolocation({ ...SITE, accuracy: 5 });
    await openApp(page);
    await createProject(page, { title: 'Rescan Lake' });
    await openEntryForm(page, 'GPS-001');
    await expect(page.locator('#gps-value')).toHaveText(`${SITE_TEXT} (±5m)`);
    await saveSample(page, 'GPS-001');

    await context.setGeolocation({ latitude: 45.4215, longitude: -75.6972, accuracy: 4 });
    await beginSample(page, 'GPS-001');
    page.once('dialog', (dialog) => dialog.accept());
    await page.click('#skip-photo-btn');
    const gpsValue = page.locator('#gps-value');
    await expect(gpsValue).toHaveText(`${SITE_TEXT} (±5m)`);
    await saveSample(page, 'GPS-001');
    expect((await readStore(page, 'samples'))[0]).toMatchObject({ latitude: 44.5667, longitude: -76.3167, gpsAccuracy: 5 });

    await beginSample(page, 'GPS-001');
    page.once('dialog', (dialog) => dialog.accept());
    await page.click('#skip-photo-btn');
    await page.click('#retake-gps-btn');
    await expect(gpsValue).toHaveText('Lat: 45.421500, Lon: -75.697200 (±4m)');
    await saveSample(page, 'GPS-001');
    expect((await readStore(page, 'samples'))[0]).toMatchObject({ latitude: 45.4215, longitude: -75.6972, gpsAccuracy: 4 });
  });

  test('Retake GPS restarts the watch and the form takes the new fix', async ({ page, context }) => {
    await spyOnGeolocation(page);
    await context.setGeolocation({ ...SITE, accuracy: 40 });
    await openApp(page);
    await createProject(page, { title: 'Retake Lake' });
    await openEntryForm(page, 'GPS-RT');
    const gpsValue = page.locator('#gps-value');
    await expect(gpsValue).toHaveClass(/gps-warning/);

    await context.setGeolocation({ latitude: 44.6, longitude: -76.4, accuracy: 6 });
    await page.click('#retake-gps-btn');
    await expect(gpsValue).toHaveText('Lat: 44.600000, Lon: -76.400000 (±6m)');
    await expect(gpsValue).not.toHaveClass(/gps-warning/);
    expect(await page.evaluate(() => [window.__gps.watch, window.__gps.clear])).toEqual([2, 1]);

    await saveSample(page, 'GPS-RT');
    expect((await readStore(page, 'samples'))[0]).toMatchObject({ latitude: 44.6, longitude: -76.4, gpsAccuracy: 6 });
  });
});

test.describe('A fix that stops updating', () => {
  test.use({ permissions: ['geolocation'], geolocation: { ...SITE, accuracy: 5 } });

  test('after 30 s without a new fix the pill no longer says locked, and a new fix locks again', async ({ page, context }) => {
    await page.clock.install();
    await openApp(page);
    const pill = page.locator('#gps-pill');
    await expect(pill).toHaveClass(/gps-locked/);

    await page.clock.fastForward(31_000);
    await expect(pill).toHaveClass(/gps-locking/);
    await expect(pill).not.toHaveClass(/gps-pill-hidden/);
    await expect(pill.locator('.gps-text-value')).toHaveText('5m old');
    await expect(pill).toHaveAttribute('title', 'GPS 5m old - no new position, wait or Retake GPS');

    await context.setGeolocation({ ...SITE, accuracy: 4 });
    await expect(pill).toHaveClass(/gps-locked/);
    await expect(pill).toHaveText('GPS 4m');
  });
});
