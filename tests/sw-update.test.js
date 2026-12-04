// The page side of an app update: find a new version, then reload into it
// without throwing away typed input.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

/** @type {typeof import('../js/sw-update.js')} */
let updates;
/** @type {typeof import('../js/unsaved-input.js')} */
let unsaved;
/** @type {Array<() => void>} */
let cleanups;

beforeEach(async () => {
  vi.resetModules();
  updates = await import('../js/sw-update.js');
  unsaved = await import('../js/unsaved-input.js');
  cleanups = [];
  document.body.innerHTML = '<main id="main-content"></main>';
  sessionStorage.clear();
});

afterEach(() => {
  cleanups.forEach((cleanup) => cleanup());
  document.body.innerHTML = '';
  setVisibility('visible');
});

/**
 * Builds a fake ServiceWorker (the worker object a page sees).
 *
 * @param {string} [state='activated'] - Worker state.
 * @returns {EventTarget & { state: string, postMessage: import('vitest').Mock }} The worker.
 */
function fakeWorker(state = 'activated') {
  return Object.assign(new EventTarget(), { state, postMessage: vi.fn() });
}

/**
 * Builds a fake navigator.serviceWorker.
 *
 * @param {object|null} controller - Worker controlling the page at load.
 * @returns {EventTarget & { controller: object|null }} The container.
 */
function fakeContainer(controller) {
  return Object.assign(new EventTarget(), { controller });
}

/**
 * Builds a fake ServiceWorkerRegistration.
 *
 * @param {{ waiting?: object|null, update?: import('vitest').Mock }} [init={}] - Overrides.
 * @returns {EventTarget & { waiting: object|null, installing: object|null, update: import('vitest').Mock }}
 *   The registration.
 */
function fakeRegistration({ waiting = null, update = vi.fn().mockResolvedValue(undefined) } = {}) {
  return Object.assign(new EventTarget(), { waiting, installing: null, update });
}

/**
 * Sets document.visibilityState and fires visibilitychange.
 *
 * @param {'visible'|'hidden'} state - The new state.
 * @returns {void}
 */
function setVisibility(state) {
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
  document.dispatchEvent(new Event('visibilitychange'));
}

/**
 * Starts the update flow with fakes and registers its cleanup.
 *
 * @param {{ controller?: object|null, registration?: object, storage?: Storage|null, now?: () => number,
 *   confirmReload?: () => Promise<boolean> }} [opts={}]
 *   Fakes to use. storage null makes storage access throw. Without
 *   confirmReload the real discard question is used.
 * @returns {{ container: EventTarget & { controller: object|null }, registration: object,
 *   reload: import('vitest').Mock }} The fakes.
 */
function start({ controller = fakeWorker(), registration = fakeRegistration(), storage, now, confirmReload } = {}) {
  const container = fakeContainer(controller);
  const reload = vi.fn();
  const deps = { container, reload, now };
  if (storage !== undefined) deps.storage = storage;
  if (confirmReload) deps.confirmReload = confirmReload;
  cleanups.push(updates.watchForUpdates(registration, deps));
  return { container, registration, reload };
}

/**
 * Simulates a new service worker taking control of the page.
 *
 * @param {EventTarget & { controller: object|null }} container - The fake container.
 * @returns {void}
 */
function takeControl(container) {
  container.controller = fakeWorker();
  container.dispatchEvent(new Event('controllerchange'));
}

/**
 * Returns the update banner, or null when it is not shown.
 *
 * @returns {HTMLElement|null} The banner.
 */
function banner() {
  return document.getElementById('update-banner');
}

describe('checking for a new version', () => {
  it('checks once at startup', () => {
    const { registration } = start();
    expect(registration.update).toHaveBeenCalledTimes(1);
  });

  it('checks again each time the app comes back on screen', () => {
    const { registration } = start();
    setVisibility('hidden');
    setVisibility('visible');
    expect(registration.update).toHaveBeenCalledTimes(2);
  });

  it('checks again when the page is restored from the back-forward cache', () => {
    const { registration } = start();
    const restored = new Event('pageshow');
    restored.persisted = true;
    window.dispatchEvent(restored);
    expect(registration.update).toHaveBeenCalledTimes(2);
  });

  it('checks again when the device comes back online, so a failed update download is retried', () => {
    const { registration } = start();
    window.dispatchEvent(new Event('online'));
    expect(registration.update).toHaveBeenCalledTimes(2);
  });

  it('asks the controlling worker to fetch missing offline files at startup and when back online', () => {
    const controller = fakeWorker();
    start({ controller });
    expect(controller.postMessage).toHaveBeenCalledWith(updates.TOP_UP_MESSAGE);
    expect(updates.TOP_UP_MESSAGE).toEqual({ type: 'PRECACHE_TOP_UP' });

    window.dispatchEvent(new Event('online'));
    expect(controller.postMessage).toHaveBeenCalledTimes(2);
  });

  it('asks nothing when no worker controls the page yet (first visit)', () => {
    expect(() => start({ controller: null })).not.toThrow();
  });

  it('does not check twice on a normal page show, which startup already covers', () => {
    const { registration } = start();
    window.dispatchEvent(new Event('pageshow'));
    expect(registration.update).toHaveBeenCalledTimes(1);
  });

  it('ignores a failed check (offline) without an unhandled rejection', async () => {
    const logged = vi.spyOn(console, 'debug').mockImplementation(() => {});
    cleanups.push(() => logged.mockRestore());
    const update = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    start({ registration: fakeRegistration({ update }) });
    setVisibility('visible');
    await vi.waitFor(() => expect(logged).toHaveBeenCalledTimes(2));
    expect(update).toHaveBeenCalledTimes(2);
  });

  it('tells a waiting new version to take over at startup', () => {
    const waiting = fakeWorker('installed');
    start({ registration: fakeRegistration({ waiting }) });
    expect(waiting.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
  });

  it('tells a newly installed version to take over when the page already has one', () => {
    const registration = fakeRegistration();
    start({ registration });
    const installing = fakeWorker('installing');
    registration.installing = installing;
    registration.dispatchEvent(new Event('updatefound'));

    installing.state = 'installed';
    installing.dispatchEvent(new Event('statechange'));

    expect(installing.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
  });

  it('does not message the first install, which has no older version to replace', () => {
    const registration = fakeRegistration();
    start({ controller: null, registration });
    const installing = fakeWorker('installing');
    registration.installing = installing;
    registration.dispatchEvent(new Event('updatefound'));
    installing.state = 'installed';
    installing.dispatchEvent(new Event('statechange'));
    expect(installing.postMessage).not.toHaveBeenCalled();
  });
});

describe('reloading into the new version', () => {
  it('reloads once when a new version takes control and nothing is unsaved', () => {
    const { container, reload } = start();
    takeControl(container);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('does not reload on the first install, when the page was already loaded from the network', () => {
    const { container, reload } = start({ controller: null });
    takeControl(container);
    expect(reload).not.toHaveBeenCalled();
  });

  it('reloads for an update that follows the first install in the same page', () => {
    const { container, reload } = start({ controller: null });
    takeControl(container);
    takeControl(container);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('reloads only once when the controller changes twice', () => {
    const { container, reload } = start();
    takeControl(container);
    takeControl(container);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('reloads when the app comes back on screen under a new version it missed the event for', () => {
    const { container, reload } = start();
    container.controller = fakeWorker();
    setVisibility('visible');
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('reloads at startup when the new version took control before the watch started', () => {
    const container = fakeContainer(fakeWorker());
    const reload = vi.fn();
    cleanups.push(updates.watchForUpdates(fakeRegistration(), { container, reload, initialController: fakeWorker() }));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('does not reload at startup on a first visit whose worker took control before the watch started', () => {
    const container = fakeContainer(fakeWorker());
    const reload = vi.fn();
    cleanups.push(updates.watchForUpdates(fakeRegistration(), { container, reload, initialController: null }));
    expect(reload).not.toHaveBeenCalled();
  });

  it('does not reload on coming back on screen when the version is unchanged', () => {
    const { reload } = start();
    setVisibility('visible');
    expect(reload).not.toHaveBeenCalled();
  });
});

describe('reload-loop guard', () => {
  it('records when it reloaded for an update', () => {
    const { container } = start({ now: () => 5000 });
    takeControl(container);
    expect(sessionStorage.getItem(updates.UPDATE_RELOAD_KEY)).toBe('5000');
  });

  it('does not reload again right after an update reload, and offers the button instead', () => {
    sessionStorage.setItem(updates.UPDATE_RELOAD_KEY, '100000');
    const { container, reload } = start({ now: () => 100000 + updates.RELOAD_GUARD_MS - 1 });
    takeControl(container);
    expect(reload).not.toHaveBeenCalled();
    expect(banner()).not.toBeNull();
  });

  it('reloads again once the guard time has passed', () => {
    sessionStorage.setItem(updates.UPDATE_RELOAD_KEY, '100000');
    const { container, reload } = start({ now: () => 100000 + updates.RELOAD_GUARD_MS });
    takeControl(container);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('offers the button instead of reloading when session storage is blocked', () => {
    const logged = vi.spyOn(console, 'warn').mockImplementation(() => {});
    cleanups.push(() => logged.mockRestore());
    const blocked = {
      getItem: () => { throw new DOMException('blocked', 'SecurityError'); },
      setItem: () => { throw new DOMException('blocked', 'SecurityError'); },
    };
    const { container, reload } = start({ storage: blocked });
    takeControl(container);
    expect(reload).not.toHaveBeenCalled();
    expect(banner()).not.toBeNull();
  });
});

describe('unsaved input', () => {
  it('shows an "Update ready" banner with a large "Reload now" button instead of reloading', () => {
    cleanups.push(unsaved.registerUnsavedInputCheck(() => true));
    const { container, reload } = start();

    takeControl(container);

    expect(reload).not.toHaveBeenCalled();
    expect(banner().textContent).toContain('Update ready');
    const button = banner().querySelector('button');
    expect(button.textContent).toBe('Reload now');
    expect(button.classList.contains('btn-large')).toBe(true);
    expect(banner().getAttribute('role')).toBe('status');
  });

  it('"Reload now" asks the discard question first; Discard reloads', async () => {
    cleanups.push(unsaved.registerUnsavedInputCheck(() => true));
    const confirmReload = vi.fn().mockResolvedValue(true);
    const { container, reload } = start({ confirmReload });
    takeControl(container);

    banner().querySelector('button').click();

    expect(confirmReload).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
  });

  it('"Reload now", then Keep editing: no reload, the banner stays and can be tapped again', async () => {
    cleanups.push(unsaved.registerUnsavedInputCheck(() => true));
    const confirmReload = vi.fn().mockResolvedValue(false);
    const { container, reload } = start({ confirmReload });
    takeControl(container);

    banner().querySelector('button').click();
    await Promise.resolve();
    await new Promise((resolve) => { setTimeout(resolve, 0); });

    expect(reload).not.toHaveBeenCalled();
    expect(banner()).not.toBeNull();
    expect(banner().hidden).toBe(false);
    banner().querySelector('button').click();
    expect(confirmReload).toHaveBeenCalledTimes(2);
  });

  it('hides the banner while the question is open, so it cannot cover the dialog or ask twice', async () => {
    cleanups.push(unsaved.registerUnsavedInputCheck(() => true));
    /** @type {(value: boolean) => void} */
    let answerQuestion = () => {};
    const confirmReload = vi.fn(() => new Promise((resolve) => { answerQuestion = resolve; }));
    const { container } = start({ confirmReload });
    takeControl(container);

    banner().querySelector('button').click();
    expect(banner().hidden).toBe(true);
    banner().querySelector('button').click();
    expect(confirmReload).toHaveBeenCalledTimes(1);

    answerQuestion(false);
    await vi.waitFor(() => expect(banner().hidden).toBe(false));
  });

  it('"Reload now" shows the "Discard this sample?" dialog by default', async () => {
    cleanups.push(unsaved.registerUnsavedInputCheck(() => true));
    const { container, reload } = start();
    takeControl(container);

    banner().querySelector('button').click();

    await vi.waitFor(() => expect(document.querySelector('.modal-dialog h2')?.textContent).toBe('Discard this sample?'));
    expect(reload).not.toHaveBeenCalled();
    const discard = [...document.querySelectorAll('.modal-dialog button')].find((b) => b.textContent === 'Discard');
    discard.click();
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
  });

  it('keeps the banner while the input stays unsaved', () => {
    cleanups.push(unsaved.registerUnsavedInputCheck(() => true));
    const { container, reload } = start();
    takeControl(container);
    unsaved.markInputSaved();
    expect(reload).not.toHaveBeenCalled();
    expect(banner()).not.toBeNull();
  });

  it('reloads by itself once the form is saved', () => {
    let dirty = true;
    cleanups.push(unsaved.registerUnsavedInputCheck(() => dirty));
    const { container, reload } = start();
    takeControl(container);

    dirty = false;
    unsaved.markInputSaved();

    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('reloads by itself once the user leaves the form with typed input', async () => {
    cleanups.push(unsaved.trackTypedInput());
    document.body.insertAdjacentHTML('beforeend', '<form><input id="title"></form>');
    document.getElementById('title').dispatchEvent(new Event('input', { bubbles: true }));
    const { container, reload } = start();
    takeControl(container);
    expect(reload).not.toHaveBeenCalled();

    window.location.hash = `#/left-${Date.now()}`;

    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
  });

  it('shows one banner however many times an update is reported', () => {
    cleanups.push(unsaved.registerUnsavedInputCheck(() => true));
    const { container } = start();
    takeControl(container);
    takeControl(container);
    expect(document.querySelectorAll('#update-banner')).toHaveLength(1);
  });

  it('stops reacting to updates after the returned stop function is called', () => {
    const { container, reload } = start();
    cleanups.pop()();
    takeControl(container);
    expect(reload).not.toHaveBeenCalled();
  });
});
