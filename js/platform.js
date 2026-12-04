// js/platform.js
// Which phone the app runs on, where a feature check cannot tell.

/**
 * Tells whether the app runs on an iPhone, iPod, or iPad.
 *
 * @param {{ userAgent: string, platform?: string, maxTouchPoints?: number }} [nav] - The navigator to read. Defaults to the browser's.
 * @returns {boolean} True on iOS and iPadOS. iPadOS reports a Mac user agent,
 *   so a "MacIntel" platform with a touch screen counts as an iPad.
 * @example
 * if (isIOSDevice()) details.push(IOS_RESTORE_NOTE);
 */
export function isIOSDevice(nav = navigator) {
  if (/iPhone|iPad|iPod/.test(nav.userAgent)) return true;
  return nav.platform === 'MacIntel' && (nav.maxTouchPoints ?? 0) > 1;
}

/**
 * Tells whether the app runs as an installed app (Home Screen on iOS, installed PWA on Android) rather than a browser tab.
 *
 * @param {{ navigator: { standalone?: boolean }, matchMedia?: (query: string) => { matches: boolean } }} [win] - The window to read. Defaults to the browser's.
 * @returns {boolean} True when iOS reports navigator.standalone, or the display mode is standalone.
 * @example
 * if (isIOSDevice() && !isInstalledApp()) details.push(IOS_RESTORE_NOTE);
 */
export function isInstalledApp(win = window) {
  if (win.navigator.standalone === true) return true;
  return typeof win.matchMedia === 'function' && win.matchMedia('(display-mode: standalone)').matches;
}
