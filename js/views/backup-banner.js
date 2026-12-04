// js/views/backup-banner.js
// The one-line backup warning at the top of the home screen and the project
// dashboard (#41): samples are at risk (browser may delete them, phone almost
// full, many samples or days without a backup). One big "Back up now" button
// and "Not now". The rules live in js/backup-status.js.
import { getAllRecords, requestPersistentStorage } from '../db.js';
import { createElement } from '../ui.js';
import {
  hasBackupStatus, readBackupStatus, seedBackupStatus, catchUpBackupStatus, recordNewSample, recordDismissal,
  saveDismissals, warningLevels, settleDismissals, pickWarning,
} from '../backup-status.js';
import { isStoragePersisted, estimateFreeBytes } from '../storage-health.js';
import { backUpAllData } from './backup-dialogs.js';

/** Id of the banner element; at most one exists. */
export const BACKUP_BANNER_ID = 'backup-banner';

/** Views that show the banner: the screens between samples. */
const HOST_SELECTOR = '.view.active[data-view="home"], .view.active[data-view="project-dashboard"]';

/**
 * What the banner reads; tests pass stand-ins.
 *
 * @typedef {Object} BannerDeps
 * @property {import('../storage-health.js').StorageNavigator} [nav] - The navigator.
 * @property {import('../backup-status.js').KeyValueStore} [storage] - Where the backup status is stored.
 * @property {Document} [doc] - The document.
 */

/** Number of the newest refresh; an older refresh that finishes later draws nothing. */
let refreshSeq = 0;

/** True once persistence was asked for again after a saved sample in this session. */
let askedAfterSave = false;

/** True once the backup status was checked against the database in this session. */
let checkedAgainstDatabase = false;

/**
 * Resets the module's session state.
 *
 * @returns {void}
 * @remarks For tests: each test starts as a fresh app session.
 * @example
 * beforeEach(() => resetBackupBannerState());
 */
export function resetBackupBannerState() {
  refreshSeq = 0;
  askedAfterSave = false;
  checkedAgainstDatabase = false;
}

/**
 * Removes the banner when it shows.
 *
 * @param {Document} doc - The document.
 * @returns {void}
 */
function removeBanner(doc) {
  doc.getElementById(BACKUP_BANNER_ID)?.remove();
}

/**
 * Checks the backup status against the samples in the database, once per
 * app session: stores the first status on first use, and otherwise counts
 * saved samples whose count was lost (catchUpBackupStatus).
 *
 * @param {import('../backup-status.js').KeyValueStore} storage - Where the status is stored.
 * @returns {Promise<void>} Never rejects: when the database cannot be read,
 *   nothing is stored and the next refresh tries again.
 * @remarks Once per session is enough: a count is lost only when the app is
 * killed before the browser writes localStorage to disk, and the next start
 * is a new session.
 */
async function checkAgainstDatabaseOnce(storage) {
  if (checkedAgainstDatabase) return;
  try {
    const { samples } = await getAllRecords();
    if (hasBackupStatus(storage)) catchUpBackupStatus(samples, storage);
    else seedBackupStatus(samples, storage);
    checkedAgainstDatabase = true;
  } catch (err) {
    console.warn('Backup banner: could not count stored samples:', err);
  }
}

/**
 * Builds the banner for one warning.
 *
 * @param {import('../backup-status.js').BackupWarning} warning - What to show.
 * @param {Required<BannerDeps>} deps - Navigator, storage, and document.
 * @returns {HTMLElement} The banner element.
 */
function buildBanner(warning, deps) {
  const backUp = createElement('button', { type: 'button', className: 'btn-primary btn-large backup-banner-btn' }, 'Back up now');
  const dismiss = createElement('button', { type: 'button', className: 'btn-secondary backup-banner-dismiss' }, 'Not now');
  /**
   * Runs the backup, then redraws the banner (gone when the backup was made).
   *
   * @returns {Promise<void>} Never rejects (both calls never do).
   */
  const onBackUp = async () => {
    await backUpAllData();
    await refreshBackupBanner(deps);
  };
  /**
   * Hides the banner until its reason gets worse.
   *
   * @returns {void}
   */
  const onDismiss = () => {
    recordDismissal(warning, deps.storage);
    removeBanner(deps.doc);
  };
  backUp.addEventListener('click', onBackUp);
  dismiss.addEventListener('click', onDismiss);
  return createElement('div', {
    id: BACKUP_BANNER_ID, className: 'backup-banner', role: 'status', 'data-reason': warning.reason,
  }, [
    createElement('p', { className: 'backup-banner-text' }, warning.text),
    createElement('div', { className: 'backup-banner-actions' }, [backUp, dismiss]),
  ]);
}

/**
 * Shows, updates, or removes the backup banner for the screen now on show.
 *
 * @param {BannerDeps} [deps] - Stand-ins for tests.
 * @returns {Promise<void>} Resolves when the banner is drawn or removed.
 *   Never rejects: the banner is a hint and must not break a screen.
 * @remarks Shows only on the home screen and the project dashboard. A
 * dismissed warning stays away until its level rises (js/backup-status.js).
 * @example
 * refreshBackupBanner(); // after each route change
 */
export async function refreshBackupBanner(deps = {}) {
  const full = { nav: navigator, storage: localStorage, doc: document, ...deps };
  const seq = ++refreshSeq;
  try {
    await checkAgainstDatabaseOnce(full.storage);
    const [persisted, freeBytes] = await Promise.all([isStoragePersisted(full.nav), estimateFreeBytes(full.nav)]);
    if (seq !== refreshSeq) return;
    const now = new Date();
    const status = readBackupStatus(full.storage);
    const input = { status, persisted, freeBytes, now };
    const settled = settleDismissals(status.dismissed, warningLevels(input));
    if (JSON.stringify(settled) !== JSON.stringify(status.dismissed)) saveDismissals(settled, full.storage);
    const warning = pickWarning({ ...input, status: { ...status, dismissed: settled } });
    const host = full.doc.querySelector(HOST_SELECTOR);
    removeBanner(full.doc);
    if (warning && host) host.prepend(buildBanner(warning, full));
  } catch (err) {
    console.warn('Backup banner could not be drawn:', err);
  }
}

/**
 * Asks the browser again to keep the data, then redraws the banner.
 *
 * @param {BannerDeps} deps - Stand-ins for tests.
 * @returns {Promise<void>} Never rejects (requestPersistentStorage and the refresh never do).
 */
async function askAgain(deps) {
  await requestPersistentStorage();
  await refreshBackupBanner(deps);
}

/**
 * Counts a newly saved sample as not backed up. After the first one of the
 * session, asks the browser again to keep the data.
 *
 * @param {BannerDeps} [deps] - Stand-ins for tests.
 * @returns {void}
 * @remarks Chrome grants persistent storage more readily to a site the user
 * keeps using, so a saved sample is a good moment to ask again. Called for
 * new samples only, never for edits.
 * @example
 * noteSampleSaved();
 */
export function noteSampleSaved(deps = {}) {
  recordNewSample(new Date(), deps.storage ?? localStorage);
  if (askedAfterSave) return;
  askedAfterSave = true;
  askAgain(deps);
}

/**
 * Asks the browser again to keep the data when the app is installed.
 *
 * @param {EventTarget} [win=window] - Target of the appinstalled event.
 * @param {BannerDeps} [deps] - Stand-ins for tests.
 * @returns {() => void} Stops watching.
 * @remarks Chrome grants persistent storage to installed apps more readily.
 * @example
 * watchAppInstall();
 */
export function watchAppInstall(win = window, deps = {}) {
  /**
   * Handles the appinstalled event.
   *
   * @returns {void}
   */
  const onInstalled = () => { askAgain(deps); };
  win.addEventListener('appinstalled', onInstalled);
  return () => win.removeEventListener('appinstalled', onInstalled);
}
