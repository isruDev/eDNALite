// js/browser-guides.js
// Per-browser steps for the Offline Access guide: install to the home screen,
// and clear this site's data.
//
// Sources: notes/browser-matrix-research.md and the Android emulator audits.
// Labels CONFIRMED on a device: Firefox Android and Brave Android (install and
// clear), Chrome Android "Install and create shortcut" (same Chromium menu as
// Brave, and Google's help page). Safari iOS 26.5 install and clear (simulator):
// the Share sheet opens at half height, so "Add to Home Screen" is under
// "View More".
// Labels UNCONFIRMED (no device check, no readable vendor page), so their
// steps describe the button as well as name it:
// - Chrome, Firefox, Edge iOS: the Share button and "Add to Home Screen";
//   every clear-data path in Settings.
// - Brave iOS: no Home Screen install (community reports); "Clear Private Data".
// - Chrome Android clear: "Cookies and site data" in the site panel.
// - Edge Android: "Add to phone" / "Add to home screen"; "Clear browsing data".
// - Samsung Internet install: the "+" icon and "Add page to" > "Home screen".

/** @typedef {'safari'|'chrome'|'firefox'|'brave'|'edge'|'samsung'} BrowserId */

/**
 * One browser's part of the guide. `{site}` in a clear step is replaced with
 * this site's host name when the guide renders.
 *
 * @typedef {object} BrowserGuide
 * @property {BrowserId} id - Stable key, matches detectBrowser().browser.
 * @property {string} name - Name shown to the user.
 * @property {string} [best] - Tag text; only where the research supports it.
 * @property {string} [installLead] - Shown before the install steps.
 * @property {string[]} install - Install steps, one per entry.
 * @property {string[]} installNotes - Short lines shown after the install steps.
 * @property {string[]} clear - Steps that clear this site's data.
 * @property {string} clearEffect - What clearing deletes.
 */

/** Tag for the one browser per platform that makes a full installed app. */
const BEST_FOR_INSTALLING = 'Best choice for installing';

/**
 * Builds the iOS install steps for a browser that installs through the
 * system Share sheet (Chrome, Edge, Firefox on iOS 16.4 and later).
 *
 * @param {string} name - Browser name, e.g. "Chrome".
 * @param {string} menu - How the browser's menu button looks, e.g. 'the "..." menu'.
 * @returns {string[]} Four steps from opening the page to tapping "Add".
 */
function iosShareInstall(name, menu) {
  return [
    `Open this page in ${name}.`,
    `Tap the Share button (a square with an arrow). If you do not see it, tap ${menu}, then "Share".`,
    'Tap "Add to Home Screen". If you do not see it, tap "View More" first.',
    'If you see "Open as Web App", keep it turned on. Tap "Add".',
  ];
}

/**
 * Builds the line shown when a browser may make only a shortcut on iOS.
 *
 * @param {string} name - Browser name, e.g. "Edge".
 * @returns {string} How to tell a shortcut from an app, and what to use instead.
 */
function iosShortcutCheck(name) {
  return `If the new icon opens ${name} with its address bar, ${name} made only a shortcut. For a full Home Screen app, use Safari.`;
}

/**
 * Builds the clear-effect line for a browser that can only clear every site.
 *
 * @param {string} name - Browser name, e.g. "Samsung Internet".
 * @returns {string} What clearing deletes, in plain words.
 */
function allSitesEffect(name) {
  return `This clears every website in ${name}, not only this one. Expect it to delete every project and sample saved in ${name}.`;
}

/**
 * Per-platform browser guides, in default order: the best choice first.
 *
 * @type {Readonly<Record<'ios'|'android', ReadonlyArray<BrowserGuide>>>}
 */
export const BROWSER_GUIDES = Object.freeze({
  ios: Object.freeze([
    {
      id: 'safari',
      name: 'Safari',
      best: BEST_FOR_INSTALLING,
      install: [
        'Open this page in Safari.',
        'Tap the "..." button next to the address bar.',
        'Tap "Share".',
        'Tap "View More", then tap "Add to Home Screen".',
        'Keep "Open as Web App" turned on, then tap "Add".',
      ],
      installNotes: [
        'Older iPhone or iPad (iOS 18 or earlier), or no "..." button: tap the Share button (square with an arrow) in the Safari toolbar, then go on at step 4.',
        'Safari makes a full Home Screen app that opens without the address bar.',
      ],
      clear: [
        'Open the Settings app (not Safari).',
        'Tap "Apps", then "Safari". On older iPhones, "Safari" is in the main Settings list.',
        'Tap "Advanced", then "Website Data".',
        'Find "{site}", swipe left on it, and tap "Delete".',
      ],
      clearEffect: 'Deletes the projects and samples saved in Safari tabs. The Home Screen app keeps its own data: deleting the app icon from the Home Screen deletes that data.',
    },
    {
      id: 'chrome',
      name: 'Chrome',
      install: iosShareInstall('Chrome', 'the "..." menu'),
      installNotes: [iosShortcutCheck('Chrome')],
      clear: [
        'In Chrome, tap the "..." menu, then "Settings".',
        'Tap "Privacy and Security", then "Delete Browsing Data" (older versions: "Clear Browsing Data").',
        'Set the time range to "All Time" and tick "Cookies, Site Data".',
        'Tap the delete button at the bottom to confirm.',
      ],
      clearEffect: allSitesEffect('Chrome'),
    },
    {
      id: 'firefox',
      name: 'Firefox',
      install: [
        'Open this page in Firefox.',
        'Tap the Share button (a square with an arrow). If you do not see it, tap the menu button (three lines), then "Share".',
        'Tap "Add to Home Screen". If you do not see it, tap "View More" first.',
        'Tap "Add" in the top-right corner.',
      ],
      installNotes: ['If "Add to Home Screen" is missing, open this page in Safari and add the app from there.'],
      clear: [
        'In Firefox, tap the menu button (three lines), then "Settings".',
        'Tap "Data Management", then "Website Data".',
        'Find "{site}", swipe left on it, and tap "Delete".',
      ],
      clearEffect: 'Deletes the projects and samples saved in Firefox tabs.',
    },
    {
      id: 'brave',
      name: 'Brave',
      installLead: 'Brave on iPhone and iPad cannot add this app to the Home Screen. Use Safari to install it:',
      install: [
        'Tap the address bar and copy this page\'s address.',
        'Open Safari and paste the address.',
        'Follow the Safari steps in this guide.',
      ],
      installNotes: [],
      clear: [
        'In Brave, tap the "..." menu, then "Settings".',
        'Tap "Brave Shields & Privacy", then "Clear Private Data".',
        'Tick "Cookies and Site Data", then tap "Clear Data Now".',
      ],
      clearEffect: allSitesEffect('Brave'),
    },
    {
      id: 'edge',
      name: 'Edge',
      install: iosShareInstall('Edge', 'the "..." menu at the bottom'),
      installNotes: [iosShortcutCheck('Edge')],
      clear: [
        'In Edge, tap the "..." menu at the bottom, then "Settings".',
        'Tap "Privacy and security", then "Clear browsing data".',
        'Tick "Cookies and other site data", then tap "Clear now".',
      ],
      clearEffect: allSitesEffect('Edge'),
    },
  ]),
  android: Object.freeze([
    {
      id: 'chrome',
      name: 'Chrome',
      best: BEST_FOR_INSTALLING,
      install: [
        'Open this page in Chrome.',
        'Tap the three-dot menu in the top-right corner.',
        'Tap "Install and create shortcut". Older Chrome: "Add to Home screen" or "Install app".',
        'Tap "Install" (not "Create shortcut").',
        'If asked again, tap "Install", then "Add to home screen".',
      ],
      installNotes: ['Chrome installs a full app: it shows in your app list and opens without the address bar.'],
      clear: [
        'Open this page in a Chrome tab (not the installed app).',
        'Tap the icon to the left of the web address.',
        'Tap the trash can next to "Cookies and site data", then confirm.',
      ],
      clearEffect: 'Expect this to delete every project and sample, in Chrome tabs and in the installed app.',
    },
    {
      id: 'firefox',
      name: 'Firefox',
      install: [
        'Open this page in Firefox.',
        'Tap the three-dot menu in the top-right corner.',
        'Tap "More", then "Add app to Home screen".',
        'Tap "Add to home screen".',
      ],
      installNotes: ['Firefox adds a shortcut that opens the app in its own window; it still works offline once opened.'],
      clear: [
        'Open this page in a Firefox tab.',
        'Tap the shield or padlock icon to the left of the web address.',
        'Tap "Clear cookies and site data", then "Clear".',
      ],
      clearEffect: 'Deletes every project and sample, in Firefox tabs and in the Home screen app (they share the same data). It also resets this site\'s permissions, such as location.',
    },
    {
      id: 'brave',
      name: 'Brave',
      install: [
        'Open this page in Brave.',
        'Tap the three-dot menu (bottom right, or top right).',
        'Tap "Install and create shortcut".',
        'Tap "Install", then "Install" again.',
        'Tap "Add to home screen".',
      ],
      installNotes: ['Brave adds a shortcut that opens the app in its own window; it still works offline once opened.'],
      clear: [
        'Open this page in a Brave tab.',
        'Tap the three-dot menu, then "Shred site data".',
        'Tap "Shred data".',
      ],
      clearEffect: 'Deletes every project and sample, in Brave tabs and in the Home screen app (they share the same data). It also closes this site\'s tabs.',
    },
    {
      id: 'edge',
      name: 'Edge',
      install: [
        'Open this page in Edge.',
        'Tap the menu button (three lines or three dots) at the bottom of the screen.',
        'Tap "Add to phone" or "Add to home screen".',
        'Tap "Install" or "Add".',
      ],
      installNotes: ['Edge adds a shortcut that opens the app in Edge. For a full installed app, use Chrome.'],
      clear: [
        'In Edge, tap the menu button, then "Settings".',
        'Tap "Privacy and security", then "Clear browsing data".',
        'Tick "Cookies and site data", then tap "Clear data".',
      ],
      clearEffect: allSitesEffect('Edge'),
    },
    {
      id: 'samsung',
      name: 'Samsung Internet',
      install: [
        'Open this page in Samsung Internet.',
        'If you see a "+" icon in the address bar, tap it. Otherwise tap the menu button (three lines), then "Add page to", then "Home screen".',
        'Tap "Add" or "Install".',
      ],
      installNotes: ['On a Samsung phone this installs a full app. On other phones it adds a shortcut that opens in Samsung Internet.'],
      clear: [
        'Tap the menu button (three lines), then "Settings".',
        'Tap "Personal browsing data", then "Delete browsing data".',
        'Tick "Cookies and site data", then tap "Delete data".',
      ],
      clearEffect: allSitesEffect('Samsung Internet'),
    },
  ]),
});

/**
 * Orders one platform's guides so the detected browser comes first.
 *
 * @param {'ios'|'android'} platform - Which guide page is shown.
 * @param {{ platform: string, browser: string }} detected - Result of detectBrowser().
 * @returns {{ guides: BrowserGuide[], matched: boolean }} The guides, detected
 *   browser first when it runs on this platform and has a guide (`matched`
 *   true); otherwise the default order with the best choice first.
 * @example
 * orderGuides('android', { platform: 'android', browser: 'firefox' }).guides[0].id; // 'firefox'
 */
export function orderGuides(platform, detected) {
  const all = [...BROWSER_GUIDES[platform]];
  const index = detected.platform === platform ? all.findIndex((g) => g.id === detected.browser) : -1;
  if (index < 0) return { guides: all, matched: false };
  const [mine] = all.splice(index, 1);
  return { guides: [mine, ...all], matched: true };
}
