// e2e/app.spec.js
// Smoke test of the shortest path through the app: home, project, sample, home.
import { test, expect, openApp, createProject, saveSample } from './helpers.js';

test.describe('eDNALite PWA', () => {
  test('loads home screen with New Project button', async ({ page }) => {
    await openApp(page);
    await expect(page.locator('h1')).toHaveText('eDNALite');
  });

  test('create a project and navigate to dashboard', async ({ page }) => {
    await openApp(page);
    await createProject(page, { title: 'Test River Survey', customFields: [{ name: 'Water Depth' }, { name: 'Turbidity' }] });
    await expect(page.locator('.field-tag')).toHaveText(['Water Depth', 'Turbidity']);
  });

  test('manual sample entry saves and appears in dashboard', async ({ page }) => {
    await openApp(page);
    await createProject(page, { title: 'Sample Test Project', customFields: [{ name: 'Site Name' }] });

    await page.click('#scan-btn');
    await page.click('#manual-entry-btn');
    await page.fill('#manual-sample-id', 'SAMPLE-001');
    await page.click('#scanner-container .btn-primary');
    await expect(page.locator('#skip-photo-btn')).toHaveText('Not Now');
    await page.click('#skip-photo-btn');
    await expect(page.locator('#display-sample-id')).toHaveText('SAMPLE-001');

    await page.locator('#metadata-fields').getByLabel('Site Name').fill('North Bank');
    await saveSample(page, 'SAMPLE-001');
    await expect(page.locator('#sample-count')).toHaveText('1 sample');
  });

  test('project appears on home after creation', async ({ page }) => {
    await openApp(page);
    await createProject(page, { title: 'Home List Test' });

    await page.goto('/');
    await expect(page.locator('.project-card')).toContainText('Home List Test');
  });
});
