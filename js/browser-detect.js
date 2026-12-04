// js/browser-detect.js
// Which browser and phone platform the app runs in, for the Offline Access guide.
import { isIOSDevice } from './platform.js';

/** @typedef {'ios'|'android'|'other'} DetectedPlatform */
/** @typedef {'safari'|'chrome'|'firefox'|'brave'|'edge'|'samsung'|'other'} DetectedBrowser */

/**
 * The parts of `navigator` the detection reads. `brave` exists only in Brave.
 *
 * @typedef {object} BrowserNavigator
 * @property {string} userAgent - The user-agent string.
 * @property {string} [platform] - Legacy platform string ("MacIntel" on an iPad asking for desktop sites).
 * @property {number} [maxTouchPoints] - Touch points; above 1 on a touch screen.
 * @property {{ platform?: string, brands?: Array<{ brand: string }> }} [userAgentData] - Client hints (Chromium only).
 * @property {unknown} [brave] - Brave's own object.
 */

/** User-agent tokens of browsers the guide does not cover (Opera, DuckDuckGo, Yandex, UC, Mi). */
const UNCOVERED = /OPR\/|OPiOS|Opera|DuckDuckGo|Ddg\/|YaBrowser|UCBrowser|MiuiBrowser/;

/**
 * Tells whether a client-hint brand list names a brand.
 *
 * @param {BrowserNavigator} nav - The navigator to read.
 * @param {string} name - Exact brand name, e.g. "Microsoft Edge".
 * @returns {boolean} True when userAgentData.brands has that brand.
 */
function hasBrand(nav, name) {
  const brands = nav.userAgentData?.brands;
  return Array.isArray(brands) && brands.some((b) => b.brand === name);
}

/**
 * Finds the phone platform. The user-agent string wins over client hints,
 * because a phone emulated on a PC keeps the PC's client hints.
 *
 * @param {BrowserNavigator} nav - The navigator to read.
 * @returns {DetectedPlatform} 'ios', 'android', or 'other' (a computer, or unknown).
 */
function detectPlatform(nav) {
  // navigator's fields are prototype getters, so they are copied one by one.
  if (isIOSDevice({ userAgent: nav.userAgent ?? '', platform: nav.platform, maxTouchPoints: nav.maxTouchPoints })) return 'ios';
  if (/Android/i.test(nav.userAgent ?? '')) return 'android';
  if (nav.userAgentData?.platform === 'Android') return 'android';
  return 'other';
}

/**
 * Finds the browser on iOS. Every iOS browser runs on WebKit and sends a
 * Safari-like user agent with its own token (CriOS, FxiOS, EdgiOS).
 *
 * @param {string} ua - The user-agent string.
 * @returns {DetectedBrowser} The browser, 'safari' when no other token is present.
 */
function detectIOSBrowser(ua) {
  if (/EdgiOS/.test(ua)) return 'edge';
  if (/FxiOS/.test(ua)) return 'firefox';
  if (/CriOS/.test(ua)) return 'chrome';
  if (UNCOVERED.test(ua)) return 'other';
  return 'safari';
}

/**
 * Finds the browser on Android or a computer. Edge and Samsung Internet also
 * send "Chrome/", so their own tokens are checked first.
 *
 * @param {BrowserNavigator} nav - The navigator to read.
 * @returns {DetectedBrowser} The browser, or 'other' when none matches.
 */
function detectOtherBrowser(nav) {
  const ua = nav.userAgent ?? '';
  if (/SamsungBrowser/.test(ua) || hasBrand(nav, 'Samsung Internet')) return 'samsung';
  if (/EdgA?\//.test(ua) || hasBrand(nav, 'Microsoft Edge')) return 'edge';
  if (UNCOVERED.test(ua)) return 'other';
  if (/Firefox\//.test(ua)) return 'firefox';
  if (/Chrome\//.test(ua)) return 'chrome';
  if (/Safari\//.test(ua)) return 'safari';
  return 'other';
}

/**
 * Tells which browser and phone platform the app runs in.
 *
 * @param {BrowserNavigator} [nav] - The navigator to read. Defaults to the browser's.
 * @returns {{ platform: DetectedPlatform, browser: DetectedBrowser }} The
 *   platform and browser; 'other' for either when it is not one the guide covers.
 * @remarks Brave sends Chrome's (or Safari's) user agent, so it is found by
 *   `navigator.brave` or a "Brave" client-hint brand before any string check.
 * @example
 * detectBrowser(); // { platform: 'android', browser: 'firefox' }
 */
export function detectBrowser(nav = navigator) {
  const platform = detectPlatform(nav);
  const ua = nav.userAgent ?? '';
  if (!ua) return { platform, browser: 'other' };
  if (nav.brave || hasBrand(nav, 'Brave')) return { platform, browser: 'brave' };
  const browser = platform === 'ios' ? detectIOSBrowser(ua) : detectOtherBrowser(nav);
  return { platform, browser };
}
