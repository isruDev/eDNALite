// e2e/camera.spec.js
// Scanner behaviour when a camera exists: permission denied and permission granted.
import {
  test, expect, PHONE_VIEWPORT, openApp, createProject, saveSample,
} from './helpers.js';

// Full Chromium (new headless mode) with its fake capture device stands in for
// the phone camera, so the permission decision decides what the scanner shows.
// The default headless shell has no media capture at all. Full Chromium also
// asks for /favicon.ico, which the app does not ship.
test.use({
  viewport: PHONE_VIEWPORT,
  channel: [async ({ browserName }, use) => use(browserName === 'chromium' ? 'chromium' : undefined), { scope: 'worker' }],
  launchOptions: [
    async ({ browserName }, use) => use(browserName === 'chromium' ? { args: ['--use-fake-device-for-media-stream'] } : {}),
    { scope: 'worker' },
  ],
  allowedConsoleErrors: /favicon\.ico/,
  camera: 'device',
});

// Playwright's WebKit cannot fake a camera or grant camera permission, so only
// the "Camera unavailable" fallback runs there; it is covered by
// text-inset.spec.js and themes.spec.js. Denied and granted camera states on
// iOS are covered by the iOS Simulator and on-device test plans.
test.skip(({ browserName }) => browserName !== 'chromium', 'Camera permission states need Chromium\'s fake capture device');

/**
 * Reads the state of the camera track that feeds the scanner viewfinder.
 *
 * @param {import('@playwright/test').Locator} video - The viewfinder video element.
 * @returns {Promise<string|undefined>} 'live', 'ended', or undefined before the stream is attached.
 */
function trackState(video) {
  return video.evaluate((v) => v.srcObject?.getVideoTracks()[0]?.readyState);
}

test.describe('Camera permission denied', () => {
  test.beforeEach(async ({ context }) => {
    await context.grantPermissions([]); // an explicit empty grant makes the camera state "denied", not "prompt"
  });

  test('the scanner shows a fallback message and Enter ID Manually saves a sample', async ({ page }) => {
    await openApp(page);
    expect(await page.evaluate(async () => (await navigator.permissions.query({ name: 'camera' })).state)).toBe('denied');
    expect(await page.evaluate(() => navigator.mediaDevices.getUserMedia({ video: true }).then(() => 'granted', (e) => e.name)))
      .toBe('NotAllowedError');
    await createProject(page, { title: 'Denied Camera' });
    await page.click('#scan-btn');
    await expect(page.locator('#qr-reader')).toHaveText(/^Camera (permission denied|unavailable)\./);
    await expect(page.locator('#qr-reader video')).toHaveCount(0);

    await page.click('#manual-entry-btn');
    await page.fill('#manual-sample-id', 'CAM-001');
    await page.click('#scanner-container .btn-primary');
    await page.click('#skip-photo-btn');
    await expect(page.locator('#display-sample-id')).toHaveText('CAM-001');
    await saveSample(page, 'CAM-001');
    await expect(page.locator('#sample-count')).toHaveText('1 sample');
  });

  test('the message says the permission was denied and how to fix it', async ({ page }) => {
    await openApp(page);
    await createProject(page, { title: 'Denied Message' });
    await page.click('#scan-btn');
    await expect(page.locator('#qr-reader'))
      .toHaveText('Camera permission denied. Please enable camera access in your browser settings.');
  });
});

test.describe('Camera permission granted', () => {
  test.use({ permissions: ['camera'] });

  test('viewfinder starts; manual entry stops the camera and still saves a sample', async ({ page }) => {
    await openApp(page);
    await createProject(page, { title: 'Granted Camera' });
    await page.click('#scan-btn');
    const video = page.locator('#qr-reader video');
    await expect(video).toBeVisible();
    await expect.poll(() => trackState(video)).toBe('live');
    const track = await video.evaluateHandle((v) => v.srcObject.getVideoTracks()[0]);

    await page.click('#manual-entry-btn');
    await expect(video).toHaveCount(0);
    await expect.poll(() => track.evaluate((t) => t.readyState)).toBe('ended');
    await page.fill('#manual-sample-id', 'CAM-002');
    await page.click('#scanner-container .btn-primary');
    await page.click('#skip-photo-btn');
    await saveSample(page, 'CAM-002');
  });

  test('Back from the viewfinder stops the camera', async ({ page }) => {
    await openApp(page);
    await createProject(page, { title: 'Back Camera' });
    await page.click('#scan-btn');
    const video = page.locator('#qr-reader video');
    await expect.poll(() => trackState(video)).toBe('live');
    const track = await video.evaluateHandle((v) => v.srcObject.getVideoTracks()[0]);

    await page.locator('[data-view="sample-entry"] .btn-back').click();
    await expect(page.locator('#scan-btn')).toBeVisible();
    await expect.poll(() => track.evaluate((t) => t.readyState)).toBe('ended');
  });
});
