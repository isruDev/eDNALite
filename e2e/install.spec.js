// e2e/install.spec.js
// What a phone needs to add the app to its home screen: manifest, icons, iOS tags.
import { test, expect } from './helpers.js';

/** The eight bytes every PNG file starts with. */
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/**
 * Reads the pixel size from a PNG file header.
 *
 * @param {Buffer} png - File contents.
 * @returns {string|null} Size as '<width>x<height>', or null when the file is not a PNG.
 */
function pngSize(png) {
  if (!png.subarray(0, 8).equals(PNG_SIGNATURE)) return null;
  return `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`;
}

test('the manifest makes the app installable as a standalone app', async ({ page, request }) => {
  await page.goto('/');
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  const manifest = await (await request.get(new URL(href, page.url()).href)).json();
  expect(manifest).toMatchObject({ name: 'eDNALite', short_name: 'eDNALite', display: 'standalone', start_url: './' });
  expect(manifest.icons.map((icon) => icon.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']));
});

test('the installed app is not locked to portrait, so a landscape tablet is not letterboxed', async ({ page, request }) => {
  await page.goto('/');
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  const manifest = await (await request.get(new URL(href, page.url()).href)).json();
  expect(manifest.orientation).toBe('any');
});

test('index.html carries the iOS home screen tags', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('meta[name="apple-mobile-web-app-capable"]')).toHaveAttribute('content', 'yes');
  await expect(page.locator('meta[name="apple-mobile-web-app-title"]')).toHaveAttribute('content', 'eDNALite');
  await expect(page.locator('meta[name="viewport"]')).toHaveAttribute('content', /viewport-fit=cover/);
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveCount(1);
});

test('home screen icons are PNG images of the declared size', async ({ page, request }) => {
  await page.goto('/');
  const manifestUrl = new URL(await page.locator('link[rel="manifest"]').getAttribute('href'), page.url());
  const manifest = await (await request.get(manifestUrl.href)).json();
  const touchIcon = await page.locator('link[rel="apple-touch-icon"]').getAttribute('href');
  const expected = [
    ...manifest.icons.map((icon) => ({ url: new URL(icon.src, manifestUrl).href, size: icon.sizes })),
    { url: new URL(touchIcon, page.url()).href, size: '180x180' },
  ];

  const actual = [];
  for (const { url } of expected) {
    actual.push({ url, size: pngSize(await (await request.get(url)).body()) });
  }
  expect(actual).toEqual(expected);
});
