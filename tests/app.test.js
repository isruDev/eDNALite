import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.mock('../js/db.js', () => ({
  initDB: vi.fn(),
  requestPersistentStorage: vi.fn(),
}));
vi.mock('../js/gps.js', () => ({ startGpsWatch: vi.fn() }));
vi.mock('../js/gps-pill.js', () => ({ initGpsPill: vi.fn() }));
vi.mock('../js/ui.js', () => ({ showToast: vi.fn() }));
vi.mock('../js/views/more-modal.js', () => ({ openMoreModal: vi.fn() }));
vi.mock('../js/views/settings.js', () => ({
  applyTheme: vi.fn(),
  applyScale: vi.fn(),
  renderSettings: vi.fn(),
}));
vi.mock('../js/views/home.js', () => ({ renderHome: vi.fn() }));
vi.mock('../js/views/project-form.js', () => ({ renderProjectForm: vi.fn() }));
vi.mock('../js/views/project-dashboard.js', () => ({ renderProjectDashboard: vi.fn() }));
vi.mock('../js/views/sample-entry.js', () => ({ renderSampleEntry: vi.fn() }));
vi.mock('../js/views/sample-detail.js', () => ({ renderSampleDetail: vi.fn(), renderSampleEdit: vi.fn() }));
vi.mock('../js/views/offline-guide.js', () => ({ renderOfflineGuide: vi.fn() }));
vi.mock('../js/views/about.js', () => ({ renderAbout: vi.fn() }));
vi.mock('../js/views/changelog.js', () => ({ renderChangelog: vi.fn() }));
vi.mock('../js/modal-history.js', async (importOriginal) => ({
  ...(await importOriginal()),
  dropStaleModalEntries: vi.fn(),
}));
vi.mock('../js/sw-update.js', () => ({ watchForUpdates: vi.fn() }));
vi.mock('../js/unsaved-input.js', () => ({ trackTypedInput: vi.fn() }));
vi.mock('../js/views/unsaved-guard.js', () => ({ allowRouteChange: vi.fn() }));
vi.mock('../js/pipe-guard.js', () => ({ installPipeGuard: vi.fn() }));
vi.mock('../js/views/backup-banner.js', () => ({ refreshBackupBanner: vi.fn(), watchAppInstall: vi.fn() }));

import { parseRoute, navigate, onRouteChange, init } from '../js/app.js';
import { initDB, requestPersistentStorage } from '../js/db.js';
import { showToast } from '../js/ui.js';
import { startGpsWatch } from '../js/gps.js';
import { openMoreModal } from '../js/views/more-modal.js';
import { applyTheme, applyScale, renderSettings } from '../js/views/settings.js';
import { renderHome } from '../js/views/home.js';
import { renderProjectForm } from '../js/views/project-form.js';
import { renderProjectDashboard } from '../js/views/project-dashboard.js';
import { renderSampleEntry } from '../js/views/sample-entry.js';
import { renderSampleDetail, renderSampleEdit } from '../js/views/sample-detail.js';
import { renderOfflineGuide } from '../js/views/offline-guide.js';
import { renderAbout } from '../js/views/about.js';
import { renderChangelog } from '../js/views/changelog.js';
import { openModalEntry, dropStaleModalEntries, resetModalHistory } from '../js/modal-history.js';
import { installFakeHistory } from './support/fake-history.js';
import { watchForUpdates } from '../js/sw-update.js';
import { trackTypedInput } from '../js/unsaved-input.js';
import { allowRouteChange } from '../js/views/unsaved-guard.js';
import { installPipeGuard } from '../js/pipe-guard.js';
import { refreshBackupBanner, watchAppInstall } from '../js/views/backup-banner.js';

beforeEach(() => {
  vi.clearAllMocks();
  initDB.mockResolvedValue({});
  requestPersistentStorage.mockResolvedValue(true);
  window.location.hash = '';
  allowRouteChange.mockResolvedValue(true);
});

describe('parseRoute', () => {
  it.each([
    ['', 'home', {}],
    ['#', 'home', {}],
    ['#/', 'home', {}],
    ['#/project/new', 'project-new', {}],
    ['#/project/abc-123', 'project-dashboard', { id: 'abc-123' }],
    ['#/project/xyz-789/edit', 'project-edit', { id: 'xyz-789' }],
    ['#/project/proj-1/scan', 'project-scan', { id: 'proj-1' }],
    ['#/sample/samp-456', 'sample-detail', { id: 'samp-456' }],
    ['#/sample/samp-456/edit', 'sample-edit', { id: 'samp-456' }],
    ['#/offline/ios', 'offline-ios', {}],
    ['#/offline/android', 'offline-android', {}],
    ['#/about', 'about', {}],
    ['#/settings', 'settings', {}],
    ['#/changelog', 'changelog', {}],
  ])('maps "%s" to the %s route', (hash, route, params) => {
    expect(parseRoute(hash)).toEqual({ route, params });
  });

  it.each([
    '#/unknown/path',
    '#/project',
    '#/project/a/b/c',
    '#/sample/',
    '#/settings/extra',
  ])('maps "%s" to the 404 route', (hash) => {
    expect(parseRoute(hash)).toEqual({ route: '404', params: {} });
  });
});

describe('navigate', () => {
  it('sets the location hash', () => {
    navigate('#/project/abc-123');
    expect(window.location.hash).toBe('#/project/abc-123');
  });

  it('removes an open modal history entry before it changes the route', async () => {
    const fake = installFakeHistory();
    try {
      openModalEntry(vi.fn());
      navigate('#/project/abc-123');
      await fake.settle();
      expect(window.history.go).toHaveBeenCalledWith(-1);
      expect(fake.index()).toBe(0);
      expect(window.location.hash).toBe('#/project/abc-123');
    } finally {
      resetModalHistory();
      vi.restoreAllMocks();
    }
  });
});

describe('onRouteChange', () => {
  it.each([
    ['#/', renderHome, []],
    ['#/project/new', renderProjectForm, []],
    ['#/project/p1/edit', renderProjectForm, ['p1']],
    ['#/project/p1', renderProjectDashboard, ['p1']],
    ['#/project/p1/scan', renderSampleEntry, ['p1']],
    ['#/sample/s1', renderSampleDetail, ['s1']],
    ['#/sample/s1/edit', renderSampleEdit, ['s1']],
    ['#/offline/ios', renderOfflineGuide, ['ios']],
    ['#/offline/android', renderOfflineGuide, ['android']],
    ['#/about', renderAbout, []],
    ['#/settings', renderSettings, []],
    ['#/changelog', renderChangelog, []],
  ])('renders the view for "%s"', async (hash, render, args) => {
    window.location.hash = hash;
    await onRouteChange();
    expect(render).toHaveBeenCalledTimes(1);
    expect(render).toHaveBeenCalledWith(...args);
  });

  it('does not render the new route when the user keeps editing a half-filled form', async () => {
    allowRouteChange.mockResolvedValue(false);
    window.location.hash = '#/project/p1';
    await onRouteChange();
    expect(allowRouteChange).toHaveBeenCalledTimes(1);
    expect(renderProjectDashboard).not.toHaveBeenCalled();
    expect(refreshBackupBanner).not.toHaveBeenCalled();
  });

  it('redraws the backup banner after the view has rendered', async () => {
    window.location.hash = '#/project/p1';
    await onRouteChange();
    expect(refreshBackupBanner).toHaveBeenCalledTimes(1);
    expect(refreshBackupBanner.mock.invocationCallOrder[0])
      .toBeGreaterThan(renderProjectDashboard.mock.invocationCallOrder[0]);
  });

  it('renders the home view for an unknown route', async () => {
    window.location.hash = '#/no/such/screen';
    await onRouteChange();
    expect(renderHome).toHaveBeenCalledTimes(1);
  });

  it('shows an error toast and does not throw when a view fails to render', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    renderAbout.mockRejectedValueOnce(new Error('render failed'));
    window.location.hash = '#/about';

    await expect(onRouteChange()).resolves.toBeUndefined();

    expect(showToast).toHaveBeenCalledWith('Could not open this screen. Reload the app and try again.', 'error');
  });
});

describe('init', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <header class="app-header" id="app-header">
        <h1 id="app-title">eDNALite</h1>
        <button class="more-btn" id="more-btn" aria-label="More options">More</button>
      </header>
      <main id="main-content"></main>
    `;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    window.removeEventListener('hashchange', onRouteChange);
    delete navigator.serviceWorker;
  });

  it('applies the saved settings, starts GPS, and renders the current route', async () => {
    window.location.hash = '#/about';
    await init();
    expect(applyTheme).toHaveBeenCalledTimes(1);
    expect(applyScale).toHaveBeenCalledTimes(1);
    expect(startGpsWatch).toHaveBeenCalledTimes(1);
    expect(renderAbout).toHaveBeenCalledTimes(1);
  });

  it('removes modal history entries left by a reload', async () => {
    await init();
    expect(dropStaleModalEntries).toHaveBeenCalledTimes(1);
  });

  it('asks the browser to keep the stored data', async () => {
    await init();
    expect(requestPersistentStorage).toHaveBeenCalledTimes(1);
  });

  it('redraws the backup banner once the browser has answered', async () => {
    /** @type {(granted: boolean) => void} */
    let answer = () => {};
    requestPersistentStorage.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    await init();
    const before = refreshBackupBanner.mock.calls.length;
    answer(false);
    await vi.waitFor(() => expect(refreshBackupBanner.mock.calls.length).toBeGreaterThan(before));
  });

  it('asks again to keep the data when the app is installed', async () => {
    await init();
    expect(watchAppInstall).toHaveBeenCalledTimes(1);
  });

  it('tells the user when storage cannot be opened, and still renders', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    initDB.mockRejectedValueOnce(new DOMException('blocked', 'SecurityError'));

    await expect(init()).resolves.toBeUndefined();

    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('cannot be saved'), 'error');
    expect(renderHome).toHaveBeenCalledTimes(1);
  });

  it('registers the service worker', async () => {
    const register = vi.fn().mockResolvedValue({});
    Object.defineProperty(navigator, 'serviceWorker', { value: { register }, configurable: true });
    await init();
    expect(register).toHaveBeenCalledWith('./sw.js');
  });

  it('watches the registered service worker for a new app version', async () => {
    const registration = { scope: '/' };
    const register = vi.fn().mockResolvedValue(registration);
    Object.defineProperty(navigator, 'serviceWorker', { value: { register }, configurable: true });
    await init();
    expect(watchForUpdates).toHaveBeenCalledWith(registration);
  });

  it('does not watch for updates when the service worker could not register', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const register = vi.fn().mockRejectedValue(new Error('insecure origin'));
    Object.defineProperty(navigator, 'serviceWorker', { value: { register }, configurable: true });
    await init();
    expect(watchForUpdates).not.toHaveBeenCalled();
  });

  it('tracks typed form input, so an update never reloads over it', async () => {
    await init();
    expect(trackTypedInput).toHaveBeenCalledTimes(1);
  });

  it('installs the reserved pipe guard before the first view renders', async () => {
    renderHome.mockImplementationOnce(() => {
      expect(installPipeGuard).toHaveBeenCalledTimes(1);
    });
    await init();
    expect(installPipeGuard).toHaveBeenCalledTimes(1);
    expect(renderHome).toHaveBeenCalled();
  });

  it('starts the app when service worker registration fails', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const register = vi.fn().mockRejectedValue(new Error('insecure origin'));
    Object.defineProperty(navigator, 'serviceWorker', { value: { register }, configurable: true });
    await init();
    expect(renderHome).toHaveBeenCalledTimes(1);
  });

  it('renders again when the hash changes', async () => {
    await init();
    window.location.hash = '#/settings';
    await vi.waitFor(() => expect(renderSettings).toHaveBeenCalled());
  });

  it('goes home when the title is tapped', async () => {
    await init();
    window.location.hash = '#/somewhere';
    document.getElementById('app-title').click();
    expect(window.location.hash).toBe('#/');
  });

  it('goes home when the header is tapped outside its buttons', async () => {
    await init();
    window.location.hash = '#/somewhere';
    document.getElementById('app-header').click();
    expect(window.location.hash).toBe('#/');
    expect(document.getElementById('app-header').style.cursor).toBe('pointer');
  });

  it('opens the More menu, without going home, when the More button is tapped', async () => {
    await init();
    window.location.hash = '#/somewhere';
    document.getElementById('more-btn').click();
    expect(openMoreModal).toHaveBeenCalledTimes(1);
    expect(window.location.hash).toBe('#/somewhere');
  });
});
