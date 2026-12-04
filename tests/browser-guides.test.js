// tests/browser-guides.test.js
import { describe, it, expect } from 'vitest';
import { BROWSER_GUIDES, orderGuides } from '../js/browser-guides.js';

describe('BROWSER_GUIDES', () => {
  it('covers Safari, Chrome, Firefox, Brave and Edge on iOS, in that order', () => {
    expect(BROWSER_GUIDES.ios.map((g) => g.id)).toEqual(['safari', 'chrome', 'firefox', 'brave', 'edge']);
  });

  it('covers Chrome, Firefox, Brave, Edge and Samsung Internet on Android, in that order', () => {
    expect(BROWSER_GUIDES.android.map((g) => g.id)).toEqual(['chrome', 'firefox', 'brave', 'edge', 'samsung']);
  });

  it.each(['ios', 'android'])('%s: every browser has install steps, clear steps and what clearing deletes', (platform) => {
    for (const guide of BROWSER_GUIDES[platform]) {
      expect(guide.name, guide.id).toBeTruthy();
      expect(guide.install.length, guide.id).toBeGreaterThan(1);
      expect(guide.clear.length, guide.id).toBeGreaterThan(1);
      expect(guide.clearEffect, guide.id).toMatch(/delet/i);
    }
  });

  it('marks only Safari (iOS) and Chrome (Android) as the best choice for installing', () => {
    const best = [...BROWSER_GUIDES.ios, ...BROWSER_GUIDES.android]
      .filter((g) => g.best)
      .map((g) => `${g.id}:${g.best}`);
    expect(best).toEqual(['safari:Best choice for installing', 'chrome:Best choice for installing']);
  });

  it('uses the Firefox Android labels confirmed on the emulator', () => {
    const firefox = BROWSER_GUIDES.android.find((g) => g.id === 'firefox');
    expect(firefox.install).toEqual([
      'Open this page in Firefox.',
      'Tap the three-dot menu in the top-right corner.',
      'Tap "More", then "Add app to Home screen".',
      'Tap "Add to home screen".',
    ]);
    expect(firefox.installNotes).toContain(
      'Firefox adds a shortcut that opens the app in its own window; it still works offline once opened.',
    );
    expect(firefox.clear).toContain('Tap "Clear cookies and site data", then "Clear".');
  });

  it('uses the Brave Android labels confirmed on the emulator', () => {
    const brave = BROWSER_GUIDES.android.find((g) => g.id === 'brave');
    expect(brave.install).toEqual([
      'Open this page in Brave.',
      'Tap the three-dot menu (bottom right, or top right).',
      'Tap "Install and create shortcut".',
      'Tap "Install", then "Install" again.',
      'Tap "Add to home screen".',
    ]);
    expect(brave.installNotes).toContain(
      'Brave adds a shortcut that opens the app in its own window; it still works offline once opened.',
    );
    expect(brave.clear).toContain('Tap the three-dot menu, then "Shred site data".');
  });

  it('tells Chrome Android users it makes a full app, and Edge users that Edge makes a shortcut', () => {
    const chrome = BROWSER_GUIDES.android.find((g) => g.id === 'chrome');
    const edge = BROWSER_GUIDES.android.find((g) => g.id === 'edge');
    expect(chrome.install).toContain('Tap "Install and create shortcut". Older Chrome: "Add to Home screen" or "Install app".');
    expect(chrome.installNotes.join(' ')).toMatch(/full app/);
    expect(edge.installNotes.join(' ')).toMatch(/shortcut/);
  });

  it('sends Brave iOS users to Safari, since Brave on iPhone cannot install the app', () => {
    const brave = BROWSER_GUIDES.ios.find((g) => g.id === 'brave');
    expect(brave.installLead).toMatch(/Safari/);
    expect(brave.install.join(' ')).toMatch(/Safari/);
  });

  it('keeps the iOS 26 Safari steps and the note for older iOS', () => {
    const safari = BROWSER_GUIDES.ios.find((g) => g.id === 'safari');
    expect(safari.install).toEqual([
      'Open this page in Safari.',
      'Tap the "..." button next to the address bar.',
      'Tap "Share".',
      'Tap "View More", then tap "Add to Home Screen".',
      'Keep "Open as Web App" turned on, then tap "Add".',
    ]);
    expect(safari.installNotes).toContain(
      'Older iPhone or iPad (iOS 18 or earlier), or no "..." button: tap the Share button (square with an arrow) in the Safari toolbar, then go on at step 4.',
    );
  });

  it('tells Share-sheet browsers on iOS to tap "View More" when the half-height sheet hides the button', () => {
    for (const id of ['chrome', 'firefox', 'edge']) {
      const guide = BROWSER_GUIDES.ios.find((g) => g.id === id);
      expect(guide.install).toContain('Tap "Add to Home Screen". If you do not see it, tap "View More" first.');
      expect(guide.install.join(' ')).not.toMatch(/Scroll down/);
    }
  });

  it('names this site in the steps that pick one site from a list', () => {
    const safari = BROWSER_GUIDES.ios.find((g) => g.id === 'safari');
    expect(safari.clear.join(' ')).toContain('{site}');
  });
});

describe('orderGuides', () => {
  it('puts the detected browser first when the platform matches', () => {
    const { guides, matched } = orderGuides('android', { platform: 'android', browser: 'firefox' });
    expect(guides.map((g) => g.id)).toEqual(['firefox', 'chrome', 'brave', 'edge', 'samsung']);
    expect(matched).toBe(true);
  });

  it('keeps the default order, best choice first, when the platform differs', () => {
    const { guides, matched } = orderGuides('ios', { platform: 'android', browser: 'firefox' });
    expect(guides.map((g) => g.id)).toEqual(['safari', 'chrome', 'firefox', 'brave', 'edge']);
    expect(matched).toBe(false);
  });

  it('keeps the default order for a browser the guide does not cover', () => {
    const { guides, matched } = orderGuides('android', { platform: 'android', browser: 'other' });
    expect(guides[0].id).toBe('chrome');
    expect(matched).toBe(false);
  });

  it('does not change BROWSER_GUIDES', () => {
    orderGuides('android', { platform: 'android', browser: 'samsung' });
    expect(BROWSER_GUIDES.android[0].id).toBe('chrome');
  });
});
