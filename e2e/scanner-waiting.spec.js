// e2e/scanner-waiting.spec.js
// The scanner box while the browser's camera permission prompt is open.
import { test, expect, PHONE_VIEWPORT, openApp, createProject } from './helpers.js';

test.use({ viewport: PHONE_VIEWPORT, camera: 'device' });

/**
 * Makes getUserMedia wait forever, as it does while the iOS camera prompt is
 * open. Runs in the page, before app code.
 *
 * @returns {void}
 * @remarks WebKit on Windows has no camera API at all; there the stub adds
 * navigator.mediaDevices so every browser reaches the prompt state.
 */
function holdCameraPrompt() {
  const methods = {
    getUserMedia: () => new Promise(() => {}),
    enumerateDevices: () => Promise.resolve([{ kind: 'videoinput', deviceId: 'cam', label: '', groupId: '' }]),
  };
  const target = typeof MediaDevices === 'undefined' ? null : MediaDevices.prototype;
  if (target && navigator.mediaDevices) {
    for (const [name, value] of Object.entries(methods)) {
      Object.defineProperty(target, name, { configurable: true, writable: true, value });
    }
  } else {
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: methods });
  }
}

/**
 * Returns the WCAG contrast ratio of two CSS rgb() colors.
 *
 * @param {string} fg - Text color, e.g. "rgb(242, 242, 242)".
 * @param {string} bg - Background color.
 * @returns {number} Contrast ratio from 1 to 21.
 */
function contrast(fg, bg) {
  /**
   * Relative luminance of an rgb() color.
   *
   * @param {string} color - CSS rgb() or rgba() color.
   * @returns {number} Luminance from 0 to 1.
   */
  const lum = (color) => {
    const [r, g, b] = color.match(/[\d.]+/g).slice(0, 3).map((v) => {
      const c = Number(v) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [hi, lo] = [lum(fg), lum(bg)].sort((a, b) => b - a);
  return (hi + 0.05) / (lo + 0.05);
}

for (const scheme of ['light', 'dark']) {
  test(`camera prompt open: the box says it waits for permission (${scheme})`, async ({ page, context }) => {
    await context.addInitScript(holdCameraPrompt);
    await page.emulateMedia({ colorScheme: scheme });
    await openApp(page);
    await createProject(page, { title: `Waiting ${scheme}` });
    await page.click('#scan-btn');

    const status = page.locator('#qr-reader .scanner-status');
    await expect(status).toHaveText('Waiting for camera permission...');
    await expect(status).toBeVisible();
    const look = await status.evaluate((el) => ({
      color: getComputedStyle(el).color,
      size: parseFloat(getComputedStyle(el).fontSize),
      box: getComputedStyle(document.getElementById('scanner-container')).backgroundColor,
    }));
    expect(look.size).toBeGreaterThanOrEqual(16);
    expect(contrast(look.color, look.box)).toBeGreaterThanOrEqual(4.5);
    await expect(page.locator('#manual-entry-btn')).toBeVisible();
  });
}
