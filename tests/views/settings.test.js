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

describe('browser and status bar color (theme-color) follows the chosen theme', () => {
  /** Header green of each theme (--color-primary in css/style.css). */
  const LIGHT_GREEN = '#1a5632';
  const DARK_GREEN = '#2a8449';

  /**
   * Puts the two theme-color tags of index.html in the document head.
   *
   * @returns {HTMLMetaElement[]} The light-scheme tag, then the dark-scheme tag.
   */
  function addThemeColorTags() {
    document.head.innerHTML = `
      <meta name="theme-color" content="${LIGHT_GREEN}" media="(prefers-color-scheme: light)" />
      <meta name="theme-color" content="${DARK_GREEN}" media="(prefers-color-scheme: dark)" />`;
    return [...document.head.querySelectorAll('meta[name="theme-color"]')];
  }

  it('Dark: both tags give the dark header green, whatever the system setting', () => {
    const tags = addThemeColorTags();
    setSetting('edna-theme', 'dark');
    applyTheme();
    expect(tags.map((t) => t.content)).toEqual([DARK_GREEN, DARK_GREEN]);
  });

  it('Light: both tags give the light header green', () => {
    const tags = addThemeColorTags();
    setSetting('edna-theme', 'light');
    applyTheme();
    expect(tags.map((t) => t.content)).toEqual([LIGHT_GREEN, LIGHT_GREEN]);
  });

  it('Auto: each tag gives the green of its own system setting again', () => {
    const tags = addThemeColorTags();
    setSetting('edna-theme', 'dark');
    applyTheme();
    setSetting('edna-theme', 'auto');
    applyTheme();
    expect(tags.map((t) => t.content)).toEqual([LIGHT_GREEN, DARK_GREEN]);
  });
});

describe('stored values that are not valid settings', () => {
  it.each(['abc', 'NaN', '', '9', '0.1'])('scale "%s" is applied and shown as 100%%', async (stored) => {
    setSetting('edna-scale', stored);
    applyScale();
    await renderSettings();

    expect(document.documentElement.style.getPropertyValue('--ui-scale')).toBe('1');
    expect(document.getElementById('scale-value').textContent).toBe('100%');
  });

  it('a scale step from an invalid stored value starts at 100%', async () => {
    setSetting('edna-scale', 'abc');
    await renderSettings();
    document.getElementById('scale-up-btn').click();
    expect(document.getElementById('scale-value').textContent).toBe('110%');
  });

  it('an unknown theme is applied and shown as Auto', async () => {
    setSetting('edna-theme', 'sepia');
    applyTheme();
    await renderSettings();

    expect(document.documentElement.getAttribute('data-theme')).toBe('auto');
    expect(themeButtons().map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false']);
  });
});

describe('renderSettings', () => {
  it('disables the scale button that cannot go further', async () => {
    setSetting('edna-scale', '1.5');
    await renderSettings();
    const up = document.getElementById('scale-up-btn');
    const down = document.getElementById('scale-down-btn');
    expect([down.disabled, up.disabled]).toEqual([false, false]);

    up.click();
    expect([down.disabled, up.disabled]).toEqual([false, true]);

    setSetting('edna-scale', '0.8');
    await renderSettings();
    expect(document.getElementById('scale-down-btn').disabled).toBe(true);
  });

  it('announces the scale value when it changes', async () => {
    await renderSettings();
    expect(document.getElementById('scale-value').getAttribute('aria-live')).toBe('polite');
  });

  it('View Changelog opens the changelog', async () => {
    await renderSettings();
    document.querySelector('.settings-changelog-btn').click();
    expect(navigate).toHaveBeenCalledWith('#/changelog');
  });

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
