// js/views/settings.js
// Settings view, and the stored theme and form-scale settings it edits.
import { showView, clearElement } from '../ui.js';
import { navigate } from '../app.js';

/** Theme choices, in display order. 'auto' follows the device. */
const THEMES = [
  { value: 'auto', label: 'Auto' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

/** Smallest and largest sample form scale, and the size of one step. */
const SCALE_MIN = 0.8;
const SCALE_MAX = 1.6;
const SCALE_STEP = 0.1;

/**
 * Reads a setting from localStorage.
 *
 * @param {string} key - The setting key.
 * @param {string} defaultValue - Default if not set.
 * @returns {string} The stored value, or the default when nothing is stored or storage is unavailable.
 * @example
 * getSetting('edna-theme', 'auto'); // 'auto' | 'light' | 'dark'
 */
export function getSetting(key, defaultValue) {
  try {
    return localStorage.getItem(key) ?? defaultValue;
  } catch {
    return defaultValue;
  }
}

/**
 * Writes a setting to localStorage.
 *
 * @param {string} key - The setting key.
 * @param {string} value - The value to store.
 * @returns {void}
 * @remarks When storage is unavailable (private browsing on some browsers)
 * the setting applies until the app is closed and is not kept.
 * @example
 * setSetting('edna-theme', 'dark');
 */
export function setSetting(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Not stored; see @remarks.
  }
}

/**
 * Returns the stored theme, or 'auto' when the stored value is not a theme.
 *
 * @returns {string} 'auto', 'light', or 'dark'.
 */
function storedTheme() {
  const theme = getSetting('edna-theme', 'auto');
  return THEMES.some((t) => t.value === theme) ? theme : 'auto';
}

/**
 * Returns the stored sample form scale, or 1 when the stored value is not a
 * number from SCALE_MIN to SCALE_MAX.
 *
 * @returns {number} Scale factor, e.g. 1.2 for 120%.
 */
function storedScale() {
  const scale = Number.parseFloat(getSetting('edna-scale', '1'));
  return Number.isFinite(scale) && scale >= SCALE_MIN && scale <= SCALE_MAX ? scale : 1;
}

/**
 * Header green of each theme: --color-primary in css/style.css. The browser
 * and system status bar take this color from the theme-color tags.
 *
 * @type {Readonly<Record<'light'|'dark', string>>}
 */
const HEADER_COLORS = Object.freeze({ light: '#1a5632', dark: '#2a8449' });

/**
 * Applies the stored theme to the document as the data-theme attribute on
 * <html>, which the stylesheet uses to override prefers-color-scheme, and
 * gives the theme-color tags the matching header green.
 *
 * @returns {void}
 * @remarks index.html has one theme-color tag per system color scheme. A
 * theme chosen in Settings sets both tags to its own green, so the status bar
 * matches the header even when the system scheme differs; Auto gives each
 * tag the green of its own scheme again.
 * @example
 * applyTheme();
 */
export function applyTheme() {
  const theme = storedTheme();
  document.documentElement.setAttribute('data-theme', theme);
  for (const tag of document.querySelectorAll('meta[name="theme-color"]')) {
    const scheme = (tag.getAttribute('media') ?? '').includes('dark') ? 'dark' : 'light';
    tag.setAttribute('content', HEADER_COLORS[theme === 'auto' ? scheme : theme]);
  }
}

/**
 * Applies the stored sample form scale to the document as the --ui-scale
 * custom property on <html>.
 *
 * @returns {void}
 * @example
 * applyScale();
 */
export function applyScale() {
  document.documentElement.style.setProperty('--ui-scale', String(storedScale()));
}

/**
 * Builds a settings section with an optional heading.
 *
 * @param {string} [heading] - Section heading text.
 * @returns {HTMLElement} The section element.
 */
function buildSection(heading) {
  const section = document.createElement('section');
  section.className = 'settings-section';
  if (heading) {
    const title = document.createElement('h3');
    title.className = 'settings-section-title';
    title.textContent = heading;
    section.appendChild(title);
  }
  return section;
}

/**
 * Builds the theme section: one toggle button per theme, the stored one pressed.
 *
 * @returns {HTMLElement} The section element.
 */
function buildThemeSection() {
  const section = buildSection('Theme');
  const group = document.createElement('div');
  group.className = 'settings-toggle-group';
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', 'Theme');

  /**
   * Marks the button of the stored theme as pressed.
   *
   * @returns {void}
   */
  const showPressed = () => {
    const current = storedTheme();
    group.querySelectorAll('.settings-toggle-btn').forEach((btn) => {
      const pressed = btn.dataset.value === current;
      btn.classList.toggle('active', pressed);
      btn.setAttribute('aria-pressed', String(pressed));
    });
  };

  for (const theme of THEMES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'settings-toggle-btn';
    btn.textContent = theme.label;
    btn.dataset.value = theme.value;
    btn.addEventListener('click', () => {
      setSetting('edna-theme', theme.value);
      applyTheme();
      showPressed();
    });
    group.appendChild(btn);
  }
  showPressed();

  section.appendChild(group);
  return section;
}

/**
 * Builds a button of the scale control.
 *
 * @param {string} id - Element id.
 * @param {string} text - Visible text.
 * @param {string} [ariaLabel] - Accessible name, when the text is a symbol.
 * @returns {HTMLButtonElement} The button.
 */
function buildScaleButton(id, text, ariaLabel) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn-secondary settings-scale-btn';
  btn.id = id;
  btn.textContent = text;
  if (ariaLabel) btn.setAttribute('aria-label', ariaLabel);
  return btn;
}

/**
 * Builds the sample form scale section: decrease, current value, increase, reset.
 *
 * @returns {HTMLElement} The section element.
 */
function buildScaleSection() {
  const section = buildSection('Sample Form Scale');

  const description = document.createElement('p');
  description.className = 'settings-description';
  description.textContent = 'Adjust the size of labels, inputs, and checkboxes on the sample entry form.';

  const down = buildScaleButton('scale-down-btn', '−', 'Decrease scale');
  const up = buildScaleButton('scale-up-btn', '+', 'Increase scale');
  const reset = buildScaleButton('scale-reset-btn', 'Reset');

  const value = document.createElement('span');
  value.className = 'settings-scale-value';
  value.id = 'scale-value';
  value.setAttribute('aria-live', 'polite');

  /**
   * Shows the stored scale and disables the button that cannot go further.
   *
   * @returns {void}
   */
  const showScale = () => {
    const scale = storedScale();
    value.textContent = `${Math.round(scale * 100)}%`;
    down.disabled = scale <= SCALE_MIN;
    up.disabled = scale >= SCALE_MAX;
  };

  /**
   * Stores and applies a scale, limited to SCALE_MIN..SCALE_MAX and rounded
   * to one decimal place.
   *
   * @param {number} scale - Requested scale factor.
   * @returns {void}
   */
  const setScale = (scale) => {
    const clamped = Math.max(SCALE_MIN, Math.min(SCALE_MAX, Math.round(scale * 10) / 10));
    setSetting('edna-scale', String(clamped));
    applyScale();
    showScale();
  };

  down.addEventListener('click', () => setScale(storedScale() - SCALE_STEP));
  up.addEventListener('click', () => setScale(storedScale() + SCALE_STEP));
  reset.addEventListener('click', () => setScale(1));
  showScale();

  const controls = document.createElement('div');
  controls.className = 'settings-scale-controls';
  controls.append(down, value, up, reset);

  section.append(description, controls);
  return section;
}

/**
 * Renders the Settings view: theme, sample form scale, and a link to the changelog.
 *
 * @returns {Promise<void>}
 * @example
 * await renderSettings();
 */
export async function renderSettings() {
  showView('settings');

  const container = document.getElementById('settings-content');
  if (!container) return;
  clearElement(container);

  const title = document.createElement('h2');
  title.className = 'settings-title';
  title.textContent = 'Settings';

  const changelogBtn = document.createElement('button');
  changelogBtn.type = 'button';
  changelogBtn.className = 'btn-secondary settings-changelog-btn';
  changelogBtn.textContent = 'View Changelog';
  changelogBtn.addEventListener('click', () => navigate('#/changelog'));
  const changelogSection = buildSection();
  changelogSection.appendChild(changelogBtn);

  const wrapper = document.createElement('div');
  wrapper.className = 'settings-page';
  wrapper.append(title, buildThemeSection(), buildScaleSection(), changelogSection);
  container.appendChild(wrapper);

  const backBtn = document.querySelector('[data-view="settings"] .btn-back');
  if (backBtn) backBtn.onclick = () => navigate('#/');
}
