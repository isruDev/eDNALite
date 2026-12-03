// e2e/minus-sign.spec.js
// "+/-" button on number fields that can be negative (the iOS decimal keypad has no minus key).
import { test, expect, openApp, createProject, openEntryForm } from './helpers.js';

for (const scheme of ['light', 'dark']) {
  test(`water temperature: +/- makes the value negative and keeps the field focused (${scheme})`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await page.emulateMedia({ colorScheme: scheme });
    await openApp(page);
    await createProject(page, { title: `Minus ${scheme}`, preset: 'aquatic' });
    await openEntryForm(page, `MINUS-${scheme}`);

    const input = page.locator('#metadata-fields [data-field="water_temp_c"]');
    const button = page.locator('#metadata-fields [data-field="water_temp_c"] + .btn-sign');
    await input.fill('3,5');
    await input.focus();
    await button.click();
    await expect(input).toHaveValue('-3,5');
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    expect(await input.evaluate((el) => document.activeElement === el)).toBe(true);

    const inputBox = await input.boundingBox();
    const buttonBox = await button.boundingBox();
    expect(buttonBox.width).toBeGreaterThanOrEqual(48);
    expect(buttonBox.height).toBeGreaterThanOrEqual(48);
    expect(buttonBox.x).toBeGreaterThanOrEqual(inputBox.x + inputBox.width);
    expect(buttonBox.x + buttonBox.width).toBeLessThanOrEqual(320);
    expect(inputBox.width).toBeGreaterThan(150);

    await expect(page.locator('#metadata-fields [data-field="volume_filtered_ml"] + .btn-sign')).toHaveCount(0);
  });
}
