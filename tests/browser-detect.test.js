// tests/browser-detect.test.js
import { describe, it, expect } from 'vitest';
import { detectBrowser } from '../js/browser-detect.js';

/** Real user-agent strings, one per browser the Offline Access guide covers. */
const UA = {
  iosSafari: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1',
  iosChrome: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/138.0.7204.156 Mobile/15E148 Safari/604.1',
  iosFirefox: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/141.0 Mobile/15E148 Safari/605.1.15',
  iosEdge: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 EdgiOS/138.3351.83 Mobile/15E148 Safari/605.1.15',
  iosOpera: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 OPiOS/16.0.15 Mobile/15E148 Safari/9537.53',
  ipadDesktop: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15',
  androidChrome: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Mobile Safari/537.36',
  androidFirefox: 'Mozilla/5.0 (Android 16; Mobile; rv:161.0) Gecko/161.0 Firefox/161.0',
  androidEdge: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Mobile Safari/537.36 EdgA/138.0.0.0',
  androidSamsung: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36',
  androidOpera: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Mobile Safari/537.36 OPR/90.0.0.0',
  windowsChrome: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36',
  windowsFirefox: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:161.0) Gecko/20100101 Firefox/161.0',
};

describe('detectBrowser', () => {
  it.each([
    ['Safari on iPhone', { userAgent: UA.iosSafari }, 'ios', 'safari'],
    ['Chrome on iPhone (CriOS)', { userAgent: UA.iosChrome }, 'ios', 'chrome'],
    ['Firefox on iPhone (FxiOS)', { userAgent: UA.iosFirefox }, 'ios', 'firefox'],
    ['Edge on iPhone (EdgiOS)', { userAgent: UA.iosEdge }, 'ios', 'edge'],
    ['Brave on iPhone (navigator.brave)', { userAgent: UA.iosSafari, brave: {} }, 'ios', 'brave'],
    ['Opera on iPhone', { userAgent: UA.iosOpera }, 'ios', 'other'],
    ['Safari on an iPad that asks for desktop sites', { userAgent: UA.ipadDesktop, platform: 'MacIntel', maxTouchPoints: 5 }, 'ios', 'safari'],
    ['Chrome on Android', { userAgent: UA.androidChrome }, 'android', 'chrome'],
    ['Firefox on Android', { userAgent: UA.androidFirefox }, 'android', 'firefox'],
    ['Edge on Android (EdgA)', { userAgent: UA.androidEdge }, 'android', 'edge'],
    ['Samsung Internet', { userAgent: UA.androidSamsung }, 'android', 'samsung'],
    ['Brave on Android (navigator.brave)', { userAgent: UA.androidChrome, brave: {} }, 'android', 'brave'],
    ['Opera on Android', { userAgent: UA.androidOpera }, 'android', 'other'],
    ['Chrome on a Windows PC', { userAgent: UA.windowsChrome }, 'other', 'chrome'],
    ['Firefox on a Windows PC', { userAgent: UA.windowsFirefox }, 'other', 'firefox'],
    ['Safari on a Mac without a touch screen', { userAgent: UA.ipadDesktop, platform: 'MacIntel', maxTouchPoints: 0 }, 'other', 'safari'],
  ])('%s', (_name, nav, platform, browser) => {
    expect(detectBrowser(nav)).toEqual({ platform, browser });
  });

  it('reads the browser from userAgentData brands when the user agent hides it', () => {
    const nav = {
      userAgent: UA.androidChrome,
      userAgentData: { platform: 'Android', brands: [{ brand: 'Not)A;Brand', version: '8' }, { brand: 'Brave', version: '158' }] },
    };
    expect(detectBrowser(nav)).toEqual({ platform: 'android', browser: 'brave' });
  });

  it('reads Edge and Samsung Internet from userAgentData brands', () => {
    const edge = { userAgent: UA.androidChrome, userAgentData: { platform: 'Android', brands: [{ brand: 'Microsoft Edge', version: '138' }] } };
    const samsung = { userAgent: UA.androidChrome, userAgentData: { platform: 'Android', brands: [{ brand: 'Samsung Internet', version: '28' }] } };
    expect(detectBrowser(edge).browser).toBe('edge');
    expect(detectBrowser(samsung).browser).toBe('samsung');
  });

  it('reads Android from userAgentData.platform when the user agent does not say it', () => {
    const nav = { userAgent: UA.windowsChrome, userAgentData: { platform: 'Android', brands: [] } };
    expect(detectBrowser(nav).platform).toBe('android');
  });

  it('trusts the user agent over userAgentData.platform (a phone emulated on a PC)', () => {
    const nav = { userAgent: UA.androidChrome, userAgentData: { platform: 'Windows', brands: [] } };
    expect(detectBrowser(nav).platform).toBe('android');
  });

  it('returns other/other for an empty user agent', () => {
    expect(detectBrowser({ userAgent: '' })).toEqual({ platform: 'other', browser: 'other' });
  });

  it('reads the live navigator when called without an argument', () => {
    const result = detectBrowser();
    expect(['ios', 'android', 'other']).toContain(result.platform);
  });
});
