// tests/views/settings.test.js
import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('../../js/app.js', () => ({
  navigate: vi.fn(),
}));

import { navigate } from '../../js/app.js';
import { renderSettings, applyTheme, applyScale, getSetting, setSetting } from '../../js/views/settings.js';

/**
 * Returns the theme buttons in display order.
 *
 * @returns {HTMLButtonElement[]} The Auto, Light, and Dark buttons.
 */
function themeButtons() {
  return [...document.querySelectorAll('.settings-toggle-btn')];
}

beforeEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.style.removeProperty('--ui-scale');
  document.body.innerHTML = `
    <div class="view" data-view="settings">
      <button class="btn-back">Back</button>
      <div id="settings-content"></div>
    </div>
  `;
  vi.clearAllMocks();
});

describe('settings storage', () => {
  it('returns the default until a value is stored', () => {
    expect(getSetting('edna-theme', 'auto')).toBe('auto');
    setSetting('edna-theme', 'dark');
    expect(getSetting('edna-theme', 'auto')).toBe('dark');
  });

  it('applyTheme and applyScale write the stored values to the document', () => {
    setSetting('edna-theme', 'light');
    setSetting('edna-scale', '1.2');
    applyTheme();
    applyScale();
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(document.documentElement.style.getPropertyValue('--ui-scale')).toBe('1.2');
  });
});

describe('renderSettings', () => {
  it('marks the current theme as pressed for screen readers', async () => {
    await renderSettings();
    expect(themeButtons().map((b) => [b.textContent, b.getAttribute('aria-pressed')]))
      .toEqual([['Auto', 'true'], ['Light', 'false'], ['Dark', 'false']]);
  });

  it('choosing a theme applies it, stores it, and moves the pressed state', async () => {
    await renderSettings();
    themeButtons()[2].click();

    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(getSetting('edna-theme', 'auto')).toBe('dark');
    expect(themeButtons().map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'true']);
    expect(themeButtons().map((b) => b.classList.contains('active'))).toEqual([false, false, true]);
  });

  it('scale buttons change the scale in steps of 10% between 80% and 160%', async () => {
    await renderSettings();
    const value = document.getElementById('scale-value');
    document.getElementById('scale-up-btn').click();
    expect(value.textContent).toBe('110%');
    for (let i = 0; i < 10; i++) document.getElementById('scale-up-btn').click();
    expect(value.textContent).toBe('160%');
    for (let i = 0; i < 12; i++) document.getElementById('scale-down-btn').click();
    expect(value.textContent).toBe('80%');
    document.getElementById('scale-reset-btn').click();
    expect(value.textContent).toBe('100%');
    expect(getSetting('edna-scale', '1')).toBe('1');
  });

  it('Back navigates home once, however many times the view was rendered', async () => {
    await renderSettings();
    await renderSettings();
    document.querySelector('[data-view="settings"] .btn-back').click();
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith('#/');
  });
});
