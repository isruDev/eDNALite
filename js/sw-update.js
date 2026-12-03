// Page side of an app update. sw.js installs a new version and takes control
// of open pages, but a page keeps running the files it loaded until it
// reloads. An installed iPhone app is resumed, never reloaded, so without this
// module it would show the old version forever.
//
// Rules:
// 1. Check for a new sw.js at startup, when the app comes back on screen,
//    when iOS restores the page from the back-forward cache, and when the
//    device comes back online. A new version whose files did not all download
//    is not installed (sw.js), so each check is also its next try. At the same
//    times the active worker is asked to fetch offline files it lacks
//    (PRECACHE_TOP_UP), which only a first install can leave out.
// 2. A new worker that is waiting is told to take over (SKIP_WAITING).
// 3. When a new worker controls the page (controllerchange, or a controller
//    change noticed on return to the screen): reload once if no form holds
//    unsaved input; otherwise show the "Update ready" banner and reload as soon
//    as the input is saved or left, or when "Reload now" is tapped and the
//    user answers Discard to the same question Back and Cancel ask.
// 4. Reload-loop guard: at most one automatic reload per RELOAD_GUARD_MS per
//    tab. Inside the guard time, or when sessionStorage is blocked, the banner
//    is shown instead.
import { hasUnsavedInput, onUnsavedInputChange } from './unsaved-input.js';
import { showUpdateBanner, UPDATE_BANNER_ID } from './update-banner.js';
import { confirmReload as confirmReloadQuestion } from './views/unsaved-guard.js';

/** sessionStorage key holding the time (ms) of the last automatic update reload. */
export const UPDATE_RELOAD_KEY = 'ednalite-update-reload-at';

/** Shortest time between two automatic update reloads in one tab, in ms. */
export const RELOAD_GUARD_MS = 30000;

/** Message that tells a waiting worker to activate (handled in sw.js). */
export const SKIP_WAITING_MESSAGE = Object.freeze({ type: 'SKIP_WAITING' });

/** Message that asks the active worker to fetch missing offline files (handled in sw.js). */
export const TOP_UP_MESSAGE = Object.freeze({ type: 'PRECACHE_TOP_UP' });

/**
 * Worker that controlled the page when this module was evaluated, which is
 * before app.js awaits register(). A new version found by the browser's own
 * check on page load can take control during that await; comparing against
 * this value still catches it.
 */
const CONTROLLER_AT_LOAD = globalThis.navigator?.serviceWorker?.controller ?? null;

/**
 * Replacements for browser globals, for tests.
 *
 * @typedef {Object} UpdateDeps
 * @property {ServiceWorkerContainer} [container] - Defaults to navigator.serviceWorker.
 * @property {ServiceWorker|null} [initialController] - Worker that served this page.
 *   Defaults to the controller seen at module load, else container.controller.
 * @property {() => void} [reload] - Defaults to window.location.reload().
 * @property {Pick<Storage, 'getItem'|'setItem'>} [storage] - Defaults to window.sessionStorage.
 * @property {() => number} [now] - Defaults to Date.now().
 * @property {() => Promise<boolean>} [confirmReload] - Asked when "Reload now"
 *   is tapped; true reloads. Defaults to confirmReload in views/unsaved-guard.js.
 */

/**
 * Records an automatic reload unless one happened inside the guard time.
 *
 * @param {Pick<Storage, 'getItem'|'setItem'>|undefined} storage - Store for the
 *   timestamp; undefined means window.sessionStorage.
 * @param {() => number} now - Clock in ms.
 * @returns {boolean} True when an automatic reload may happen now.
 * @remarks Returns false when the storage cannot be used: without a record a
 * reload loop could not be stopped, so the user decides instead.
 */
function claimAutomaticReload(storage, now) {
  try {
    const store = storage ?? window.sessionStorage;
    const last = Number(store.getItem(UPDATE_RELOAD_KEY));
    const time = now();
    if (last > 0 && time - last < RELOAD_GUARD_MS) return false;
    store.setItem(UPDATE_RELOAD_KEY, String(time));
    return true;
  } catch (err) {
    console.warn('[sw-update] sessionStorage unavailable; asking before reloading:', err);
    return false;
  }
}

/**
 * Asks the browser for a new sw.js without letting a failure escape.
 *
 * @param {ServiceWorkerRegistration} registration - The app's registration.
 * @returns {void}
 * @remarks Offline the check fails; that is normal and only logged at debug level.
 */
function requestUpdateCheck(registration) {
  /**
   * Logs a failed update check.
   *
   * @param {unknown} err - Why the check failed.
   * @returns {void}
   */
  const logFailure = (err) => console.debug('[sw-update] Update check failed (offline?):', err);
  try {
    Promise.resolve(registration.update()).catch(logFailure);
  } catch (err) {
    logFailure(err);
  }
}

/**
 * Watches for a new app version and moves the page onto it (see the rules at
 * the top of this file).
 *
 * @param {ServiceWorkerRegistration} registration - Result of navigator.serviceWorker.register().
 * @param {UpdateDeps} [deps={}] - Replacements for browser globals, for tests.
 * @returns {() => void} Removes every listener this call added.
 * @example
 * const registration = await navigator.serviceWorker.register('./sw.js');
 * watchForUpdates(registration);
 */
export function watchForUpdates(registration, {
  container = navigator.serviceWorker,
  initialController = CONTROLLER_AT_LOAD ?? container.controller,
  reload = () => window.location.reload(),
  storage,
  now = () => Date.now(),
  confirmReload = confirmReloadQuestion,
} = {}) {
  /** Worker that served this page; null until the first install claims it. */
  let knownController = initialController;
  let updateReady = false;
  let reloading = false;
  /** True while the discard question from "Reload now" is open. */
  let asking = false;
  /** @type {(() => void)|null} */
  let stopWatchingInput = null;

  /**
   * Reloads the page into the new version; runs at most once.
   *
   * @returns {void}
   */
  const reloadOnce = () => {
    if (reloading) return;
    reloading = true;
    reload();
  };

  /**
   * Handles a "Reload now" tap: asks the discard question when input is
   * unsaved, then reloads on Discard.
   *
   * @returns {Promise<void>} Resolves after the reload started or the user kept editing.
   * @remarks The banner is hidden while the question is open: it sits above
   * modal dialogs, so it could cover the dialog's buttons, and a second tap
   * would ask twice. A failed question counts as Keep editing.
   */
  const reloadAfterConfirm = async () => {
    if (reloading || asking) return;
    asking = true;
    const banner = document.getElementById(UPDATE_BANNER_ID);
    if (banner) banner.hidden = true;
    let confirmed = false;
    try {
      confirmed = await confirmReload();
    } catch (err) {
      console.error('[sw-update] Reload question failed; keeping the form:', err);
    } finally {
      asking = false;
    }
    if (confirmed) {
      reloadOnce();
      return;
    }
    if (banner) banner.hidden = false;
  };

  /**
   * Reloads when that cannot lose input and the loop guard allows it;
   * otherwise shows the banner.
   *
   * @returns {void}
   */
  const reloadIfSafe = () => {
    if (reloading) return;
    if (!hasUnsavedInput() && claimAutomaticReload(storage, now)) {
      reloadOnce();
      return;
    }
    showUpdateBanner(reloadAfterConfirm);
  };

  /**
   * Handles a new version that controls the page. Later calls do nothing.
   *
   * @returns {void}
   */
  const onUpdateReady = () => {
    if (updateReady) return;
    updateReady = true;
    stopWatchingInput = onUnsavedInputChange(reloadIfSafe);
    reloadIfSafe();
  };

  /**
   * Notes the new controller; an update only when the page had one before.
   *
   * @returns {void}
   */
  const onControllerChange = () => {
    const previous = knownController;
    knownController = container.controller;
    if (previous) onUpdateReady();
  };

  /**
   * Catches a controller change whose event was missed, activates a waiting
   * worker, asks the active worker to fetch missing offline files, and asks
   * the browser for a new sw.js.
   *
   * @returns {void}
   */
  const checkForUpdate = () => {
    const current = container.controller;
    if (knownController && current && current !== knownController) {
      knownController = current;
      onUpdateReady();
    }
    registration.waiting?.postMessage(SKIP_WAITING_MESSAGE);
    current?.postMessage(TOP_UP_MESSAGE);
    requestUpdateCheck(registration);
  };

  /**
   * Tells a newly installed worker to take over when it replaces an older one.
   *
   * @returns {void}
   */
  const onUpdateFound = () => {
    const worker = registration.installing;
    if (!worker) return;
    worker.addEventListener('statechange', () => {
      if (worker.state === 'installed' && container.controller) worker.postMessage(SKIP_WAITING_MESSAGE);
    });
  };

  /**
   * Checks for an update when the app comes back on screen.
   *
   * @returns {void}
   */
  const onVisibilityChange = () => {
    if (document.visibilityState === 'visible') checkForUpdate();
  };

  /**
   * Checks for an update when the page is restored from the back-forward cache.
   *
   * @param {PageTransitionEvent} event - The pageshow event.
   * @returns {void}
   */
  const onPageShow = (event) => {
    if (event.persisted) checkForUpdate();
  };

  container.addEventListener('controllerchange', onControllerChange);
  registration.addEventListener('updatefound', onUpdateFound);
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('pageshow', onPageShow);
  window.addEventListener('online', checkForUpdate);
  checkForUpdate();

  return () => {
    container.removeEventListener('controllerchange', onControllerChange);
    registration.removeEventListener('updatefound', onUpdateFound);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('pageshow', onPageShow);
    window.removeEventListener('online', checkForUpdate);
    stopWatchingInput?.();
  };
}
