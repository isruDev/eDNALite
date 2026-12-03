// One continuous high-accuracy GPS watch for the whole app, with listeners.

/** @typedef {'waiting'|'locking'|'locked'|'error'} GpsState */
/**
 * @typedef {{ latitude: number|null, longitude: number|null, accuracy: number|null, state: GpsState, stale: boolean }} GpsStatus
 * stale is true when the last fix is older than GPS_STALE_MS: the coordinates
 * are kept, but the state is 'locking', never 'locked'.
 */

/** @type {number|null} */
let watchId = null;

/** @type {GpsStatus} */
let currentStatus = { latitude: null, longitude: null, accuracy: null, state: 'waiting', stale: false };

/** @type {ReturnType<typeof setTimeout>|null} */
let staleTimer = null;

/** @type {Set<(status: GpsStatus) => void>} */
const listeners = new Set();

/**
 * Horizontal accuracy (meters) at or below which a fix counts as locked.
 * Worse accuracy shows the yellow "locking" warning pill.
 *
 * @type {number}
 */
export const GPS_LOCK_THRESHOLD_M = 15;

/**
 * Horizontal accuracy (meters) above which the fix is so coarse that the
 * device is most likely using network location instead of GNSS (for example
 * iOS "Precise Location" or Android location accuracy turned off).
 *
 * @type {number}
 */
export const GPS_COARSE_THRESHOLD_M = 1000;

/**
 * Time (milliseconds) without a new fix after which the last fix no longer
 * counts as locked. Android Chrome stops sending fixes without an error when
 * the signal is lost (indoors, under rock, location switched off).
 *
 * @type {number}
 */
export const GPS_STALE_MS = 30000;

/**
 * Computes the GPS state from an accuracy value.
 *
 * @param {number} accuracy - GPS accuracy in meters.
 * @returns {'locking'|'locked'} The computed state.
 */
function stateFromAccuracy(accuracy) {
  return accuracy <= GPS_LOCK_THRESHOLD_M ? 'locked' : 'locking';
}

/**
 * Sets the status to "no fix" in the given state.
 *
 * @param {'waiting'|'error'} state - Why there is no fix.
 * @returns {void}
 */
function clearFix(state) {
  cancelStaleTimer();
  currentStatus = { latitude: null, longitude: null, accuracy: null, state, stale: false };
}

/**
 * Stops the count towards a stale fix.
 *
 * @returns {void}
 */
function cancelStaleTimer() {
  if (staleTimer !== null) clearTimeout(staleTimer);
  staleTimer = null;
}

/**
 * Marks the current fix as stale: coordinates and accuracy stay, the state
 * drops to 'locking', and listeners are notified.
 *
 * @returns {void}
 */
function markStale() {
  staleTimer = null;
  currentStatus = { ...currentStatus, state: 'locking', stale: true };
  notifyListeners();
}

/**
 * Calls every listener with its own copy of the current status.
 *
 * @returns {void}
 * @remarks A listener that throws is logged and skipped, so one broken screen
 * cannot stop the GPS pill or the entry form from updating.
 */
function notifyListeners() {
  for (const listener of listeners) {
    try {
      listener({ ...currentStatus });
    } catch (err) {
      console.error('GPS listener failed:', err);
    }
  }
}

/**
 * Stores a fix reported by the browser, restarts the count towards a stale
 * fix, and notifies listeners.
 *
 * @param {GeolocationPosition} position - Fix from watchPosition.
 * @returns {void}
 */
function handlePosition(position) {
  const { latitude, longitude, accuracy } = position.coords;
  currentStatus = { latitude, longitude, accuracy, state: stateFromAccuracy(accuracy), stale: false };
  cancelStaleTimer();
  staleTimer = setTimeout(markStale, GPS_STALE_MS);
  notifyListeners();
}

/**
 * Discards the fix after a geolocation failure and notifies listeners.
 *
 * @returns {void}
 * @remarks Runs for a denied permission and for a lost signal alike. The fix
 * is dropped in both cases so a sample is never saved with coordinates the
 * device can no longer confirm.
 */
function handleError() {
  clearFix('error');
  notifyListeners();
}

/**
 * Stops the browser's position watch, if one is running.
 *
 * @returns {void}
 */
function clearWatch() {
  if (watchId !== null && navigator.geolocation) {
    navigator.geolocation.clearWatch(watchId);
  }
  watchId = null;
}

/**
 * Starts the GPS watch. Called once at app startup; does nothing when a
 * watch is already running.
 *
 * @returns {void}
 * @remarks Uses high accuracy, no cached positions, and no timeout. When
 * geolocation is missing, denied, or fails, the state becomes 'error'; a later
 * fix from the same watch moves it back to 'locking' or 'locked'.
 * @example
 * startGpsWatch();
 */
export function startGpsWatch() {
  if (watchId !== null) return;

  if (!navigator.geolocation) {
    handleError();
    return;
  }

  watchId = navigator.geolocation.watchPosition(
    handlePosition,
    handleError,
    { enableHighAccuracy: true, maximumAge: 0 },
  );
}

/**
 * Discards the current fix and starts a fresh GPS watch, keeping listeners.
 * Listeners are notified of the reset ('waiting') and then of each new fix.
 *
 * @returns {void}
 * @remarks Used by the "Retake GPS" button. Unlike stopGpsWatch, this does not
 * clear listeners, so the GPS pill and entry form keep updating.
 * @example
 * retakeBtn.onclick = () => restartGpsWatch();
 */
export function restartGpsWatch() {
  clearWatch();
  clearFix('waiting');
  notifyListeners();
  startGpsWatch();
}

/**
 * Stops the GPS watch, forgets the fix, and removes all listeners.
 *
 * @returns {void}
 * @remarks The app keeps its watch for its whole lifetime; tests call this to
 * reset the module between cases.
 * @example
 * afterEach(() => stopGpsWatch());
 */
export function stopGpsWatch() {
  clearWatch();
  clearFix('waiting');
  listeners.clear();
}

/**
 * Returns the current GPS status snapshot.
 *
 * @returns {GpsStatus} Current GPS state including coordinates and accuracy.
 * @example
 * if (getGpsStatus().state === 'waiting') showSpinner();
 */
export function getGpsStatus() {
  return { ...currentStatus };
}

/**
 * Returns the latest fix, or null when there is none.
 *
 * @returns {{ latitude: number, longitude: number, accuracy: number }|null} The latest fix.
 * @example
 * const fix = getCurrentPosition(); // { latitude: 44.5653, longitude: -76.3247, accuracy: 6 } or null
 */
export function getCurrentPosition() {
  if (currentStatus.latitude === null) return null;
  return {
    latitude: currentStatus.latitude,
    longitude: currentStatus.longitude,
    accuracy: currentStatus.accuracy,
  };
}

/**
 * Registers a callback that fires on every GPS status change.
 *
 * @param {(status: GpsStatus) => void} callback - Listener function.
 * @returns {() => void} Unsubscribe function.
 * @example
 * const unsubscribe = onGpsChange((status) => console.info(status.state));
 * unsubscribe();
 */
export function onGpsChange(callback) {
  listeners.add(callback);
  return () => listeners.delete(callback);
}
