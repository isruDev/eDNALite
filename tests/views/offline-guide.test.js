// tests/views/offline-guide.test.js
import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('../../js/ui.js', () => ({
  showView: vi.fn(),
  clearElement: vi.fn((el) => { el.innerHTML = ''; }),
}));

vi.mock('../../js/app.js', () => ({
  navigate: vi.fn(),
}));

import { showView } from '../../js/ui.js';
import { navigate } from '../../js/app.js';
import { renderOfflineGuide } from '../../js/views/offline-guide.js';

/** A detection result that matches no guide: every page keeps its default order. */
const DESKTOP = { platform: 'other', browser: 'chrome' };

/**
 * Builds the view shell index.html provides for one platform's guide.
 *
 * @param {'ios'|'android'} platform - Which guide view to build.
 * @returns {void}
 */
function setupDOM(platform) {
  document.body.innerHTML = `
    <div class="view" data-view="offline-${platform}">
      <button class="btn-back">Back</button>
      <div id="offline-${platform}-content"></div>
    </div>
  `;
}

/**
 * Lists the rendered browser sections in page order.
 *
 * @param {'ios'|'android'} platform - Which guide to read.
 * @returns {HTMLDetailsElement[]} The details element of every browser.
 */
function sections(platform) {
  return [...document.querySelectorAll(`#offline-${platform}-content details.browser-guide`)];
}

beforeEach(() => {
  vi.clearAllMocks();
  Object.defineProperty(navigator, 'serviceWorker', { value: undefined, configurable: true, writable: true });
});

describe('renderOfflineGuide: view shell', () => {
  it.each(['ios', 'android'])('%s: shows its view and the back button goes home', async (platform) => {
    setupDOM(platform);
    await renderOfflineGuide(platform, DESKTOP);
    expect(showView).toHaveBeenCalledWith(`offline-${platform}`);
    document.querySelector(`[data-view="offline-${platform}"] .btn-back`).click();
    expect(navigate).toHaveBeenCalledWith('#/');
  });

  it('detects the browser itself when no detection is passed', async () => {
    setupDOM('android');
    await renderOfflineGuide('android');
    expect(sections('android')).toHaveLength(5);
  });
});

describe('renderOfflineGuide: browser order and open state', () => {
  it('iOS: lists Safari, Chrome, Firefox, Brave, Edge; Safari open by default', async () => {
    setupDOM('ios');
    await renderOfflineGuide('ios', DESKTOP);
    const list = sections('ios');
    expect(list.map((d) => d.dataset.browser)).toEqual(['safari', 'chrome', 'firefox', 'brave', 'edge']);
    expect(list.map((d) => d.open)).toEqual([true, false, false, false, false]);
  });

  it('Android: lists Chrome, Firefox, Brave, Edge, Samsung Internet; Chrome open by default', async () => {
    setupDOM('android');
    await renderOfflineGuide('android', DESKTOP);
    const list = sections('android');
    expect(list.map((d) => d.dataset.browser)).toEqual(['chrome', 'firefox', 'brave', 'edge', 'samsung']);
    expect(list.map((d) => d.open)).toEqual([true, false, false, false, false]);
  });

  it('puts the detected browser first, open, and tags it "Your browser"', async () => {
    setupDOM('android');
    await renderOfflineGuide('android', { platform: 'android', browser: 'firefox' });
    const list = sections('android');
    expect(list[0].dataset.browser).toBe('firefox');
    expect(list[0].open).toBe(true);
    expect(list[0].querySelector('summary').textContent).toContain('Your browser');
    expect(list.slice(1).every((d) => !d.open)).toBe(true);
    expect(document.querySelectorAll('.browser-tag-yours')).toHaveLength(1);
  });

  it('puts Brave first on an iPhone running Brave', async () => {
    setupDOM('ios');
    await renderOfflineGuide('ios', { platform: 'ios', browser: 'brave' });
    expect(sections('ios')[0].dataset.browser).toBe('brave');
  });

  it('tags no browser "Your browser" when the phone runs another platform', async () => {
    setupDOM('ios');
    await renderOfflineGuide('ios', { platform: 'android', browser: 'chrome' });
    expect(sections('ios')[0].dataset.browser).toBe('safari');
    expect(document.querySelector('.browser-tag-yours')).toBeNull();
  });

  it('puts an "Other browsers" heading between the first browser and the rest', async () => {
    setupDOM('android');
    await renderOfflineGuide('android', DESKTOP);
    const heading = document.querySelector('.other-browsers-heading');
    expect(heading.textContent).toBe('Other browsers');
    const [first, second] = sections('android');
    expect(first.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(heading.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('shows the "Best choice for installing" tag on Chrome only (Android)', async () => {
    setupDOM('android');
    await renderOfflineGuide('android', DESKTOP);
    const tagged = sections('android').filter((d) => d.querySelector('.browser-tag-best'));
    expect(tagged.map((d) => d.dataset.browser)).toEqual(['chrome']);
    expect(tagged[0].querySelector('.browser-tag-best').textContent).toBe('Best choice for installing');
  });
});

describe('renderOfflineGuide: one browser section', () => {
  it('shows the browser name, install steps, notes, then the clear-data part', async () => {
    setupDOM('android');
    await renderOfflineGuide('android', { platform: 'android', browser: 'firefox' });
    const firefox = sections('android')[0];
    expect(firefox.querySelector('.browser-guide-name').textContent).toBe('Firefox');
    const installSteps = [...firefox.querySelectorAll('.install-steps:not(.clear-steps) .install-step-text')].map((s) => s.textContent);
    expect(installSteps[2]).toBe('Tap "More", then "Add app to Home screen".');
    expect(firefox.querySelector('.install-note').textContent).toBe(
      'Firefox adds a shortcut that opens the app in its own window; it still works offline once opened.',
    );
    const headings = [...firefox.querySelectorAll('.browser-guide-subheading')].map((h) => h.textContent);
    expect(headings).toEqual(['Install to Home Screen', "Clear this site's data"]);
  });

  it('warns to back up or export before the clear steps, and says what clearing deletes', async () => {
    setupDOM('android');
    await renderOfflineGuide('android', DESKTOP);
    for (const section of sections('android')) {
      const warning = section.querySelector('.troubleshoot-warning');
      const effect = section.querySelector('.clear-effect');
      const steps = section.querySelector('.clear-steps');
      expect(warning.textContent).toMatch(/back up/i);
      expect(warning.textContent).toMatch(/export/i);
      expect(effect.textContent).toMatch(/delet/i);
      expect(warning.compareDocumentPosition(steps) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });

  it('shows the Brave iOS lead (use Safari) before its steps', async () => {
    setupDOM('ios');
    await renderOfflineGuide('ios', { platform: 'ios', browser: 'brave' });
    const brave = sections('ios')[0];
    const lead = brave.querySelector('.install-lead');
    expect(lead.textContent).toMatch(/Safari/);
    expect(lead.compareDocumentPosition(brave.querySelector('.install-steps')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('puts this site\'s name into the steps that pick it from a list', async () => {
    setupDOM('ios');
    await renderOfflineGuide('ios', DESKTOP);
    const safari = sections('ios')[0];
    const clearText = safari.querySelector('.clear-steps').textContent;
    expect(clearText).toContain(`"${location.hostname}"`);
    expect(clearText).not.toContain('{site}');
  });

  it('numbers the steps for sight only; screen readers count the list items', async () => {
    setupDOM('ios');
    await renderOfflineGuide('ios', DESKTOP);
    const numbers = [...sections('ios')[0].querySelectorAll('.install-steps:not(.clear-steps) .install-step-number')];
    expect(numbers.map((n) => n.textContent)).toEqual(['1', '2', '3', '4', '5']);
    expect(numbers.every((n) => n.getAttribute('aria-hidden') === 'true')).toBe(true);
  });
});

describe('renderOfflineGuide: iOS storage note', () => {
  it('iOS: says the Home Screen app keeps its own data, before the browser list', async () => {
    setupDOM('ios');
    await renderOfflineGuide('ios', DESKTOP);
    const note = document.querySelector('#offline-ios-content .storage-note');
    expect(note.textContent).toBe(
      'On iPhone and iPad, the Home Screen app keeps its own data, separate from the browser tab. Use the same one every time, and back up before you switch.',
    );
    expect(note.compareDocumentPosition(sections('ios')[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('Android: has no iOS storage note', async () => {
    setupDOM('android');
    await renderOfflineGuide('android', DESKTOP);
    expect(document.querySelector('#offline-android-content .storage-note')).toBeNull();
  });
});

describe('offline status indicator', () => {
  it('shows "Ready for offline use" when navigator.serviceWorker.controller is set', async () => {
    setupDOM('ios');
    Object.defineProperty(navigator, 'serviceWorker', { value: { controller: {} }, configurable: true, writable: true });
    await renderOfflineGuide('ios', DESKTOP);
    const status = document.querySelector('#offline-ios-content .offline-status');
    expect(status.textContent).toContain('Ready');
    expect(status.classList.contains('ready')).toBe(true);
  });

  it('shows "Not ready for offline use" when navigator.serviceWorker is absent', async () => {
    setupDOM('android');
    await renderOfflineGuide('android', DESKTOP);
    const status = document.querySelector('#offline-android-content .offline-status');
    expect(status.textContent).toContain('Not ready');
    expect(status.classList.contains('not-ready')).toBe(true);
  });

  it('shows "Not ready" when serviceWorker exists but controller is null', async () => {
    setupDOM('ios');
    Object.defineProperty(navigator, 'serviceWorker', { value: { controller: null }, configurable: true, writable: true });
    await renderOfflineGuide('ios', DESKTOP);
    expect(document.querySelector('#offline-ios-content .offline-status').classList.contains('not-ready')).toBe(true);
  });
});
