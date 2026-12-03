// js/views/backup-dialogs.js
// More > Back up all data and More > Restore backup: the dialogs around the
// backup file (js/backup.js) and the restore transaction (js/db.js).
import { getAllRecords, planRestore, restoreRecords } from '../db.js';
import { buildBackup, backupFileName, parseBackupFile, restoreSummary, plural, BackupFileError } from '../backup.js';
import { pickFile, showToast } from '../ui.js';
import { shareOrDownloadFile, SHARE_OUTCOME } from '../file-share.js';
import { goToRoute } from '../modal-history.js';
import { showChoiceDialog } from './choice-dialog.js';
import { recordBackup } from '../backup-status.js';
import { isIOSDevice } from '../platform.js';

/** The one line iOS users see before a restore. */
export const IOS_RESTORE_NOTE = 'On iPhone and iPad, restore inside the installed app, not in Safari: they do not share storage.';

/** Line under a restore summary: what a restore never does. */
const RESTORE_RULE = 'Nothing on this phone is deleted. A record is replaced only when the backup copy is newer.';

/** Route patterns of the home screen (js/app.js ROUTES). */
const HOME_HASH = /^#?\/?$/;

export { isIOSDevice };

/**
 * Writes the photo line of the backup dialog.
 *
 * @param {number} photos - Samples that name a photo file.
 * @returns {string} Plain sentence that the photos are not in the file.
 */
function photosLeftOutLine(photos) {
  return photos === 1
    ? 'This file has no photos. 1 sample has a photo: copy that picture from this phone yourself.'
    : `This file has no photos. ${photos} samples have a photo: copy those pictures from this phone yourself.`;
}

/**
 * Result of one tap on Save backup file or Try again.
 *
 * @typedef {{ outcome: import('../file-share.js').SHARE_OUTCOME, fileName: string }|{ failed: true }} SaveAttempt
 */

/**
 * Names the backup file after the moment of the tap, then hands it to the
 * share sheet, or downloads it.
 *
 * @param {string} text - JSON text of the backup file (buildBackup).
 * @returns {Promise<SaveAttempt>} What happened to the file, and the name it
 *   was handed over under. Never rejects: a failure is logged and returned as
 *   failed, so the dialog can ask again.
 * @remarks A new name per save (backupFileName) keeps Chrome from asking
 * "Download file again?" on Try again or a second backup the same day.
 */
async function attemptBackupSave(text) {
  try {
    const file = new File([text], backupFileName(new Date()), { type: 'application/json' });
    return { outcome: await shareOrDownloadFile(file), fileName: file.name };
  } catch (err) {
    console.error('Backup save error:', err);
    return { failed: true };
  }
}

/**
 * Tells whether a save attempt ended in a download: the browser gives no sign
 * whether the file reached the phone (Chrome's "Download file again?" Cancel
 * looks the same as a saved file).
 *
 * @param {SaveAttempt} attempt - Result of one tap on Save backup file or Try again.
 * @returns {boolean} True for DOWNLOADED and REFUSED_DOWNLOADED.
 */
function endedInDownload(attempt) {
  return 'outcome' in attempt
    && (attempt.outcome === SHARE_OUTCOME.DOWNLOADED || attempt.outcome === SHARE_OUTCOME.REFUSED_DOWNLOADED);
}

/**
 * Answer to "Did the backup file save?".
 *
 * @typedef {{ value: 'yes'|'skip' }|{ value: 'retry', result?: SaveAttempt }} SavedAnswer
 */

/**
 * Asks the user whether a downloaded backup file saved, because a download
 * gives the app no sign of it. Try again saves the file again inside the tap.
 *
 * @param {string} text - JSON text of the backup file.
 * @returns {Promise<SavedAnswer>} 'yes' when the user says it saved; 'retry'
 *   with the new attempt after Try again; 'skip' after Not now or a dismissal.
 * @remarks Try again is the main button: a habit tap must never mark a
 * cancelled download as a backup. The dialog names no exact file: the
 * browser may have renamed the download ("(1)"), so only the name's start is
 * certain.
 */
function askIfBackupSaved(text) {
  return showChoiceDialog({
    title: 'Did the backup file save?',
    message: 'If you tapped Cancel, it did not save. Tap Try again.',
    details: ['A saved file is in the Downloads folder on this phone. Its name starts with eDNALite-backup.'],
    dismissValue: 'skip',
    choices: [
      { label: 'Try again', value: 'retry', primary: true, run: () => attemptBackupSave(text) },
      { label: 'Yes, it saved', value: 'yes' },
      { label: 'Not now', value: 'skip' },
    ],
  });
}

/**
 * Records a backup the user can count on and says so.
 *
 * @param {string} toastText - Toast that says how the backup left the app.
 * @returns {void}
 */
function markBackedUp(toastText) {
  recordBackup(new Date());
  showToast(toastText);
}

/**
 * Follows one save attempt until it is a backup, the user stops, or it needs
 * the Save backup file dialog again.
 *
 * @param {string} text - JSON text of the backup file.
 * @param {SaveAttempt} attempt - Result of the tap on Save backup file.
 * @returns {Promise<'saved'|'stopped'|SaveAttempt>} 'saved' when the backup
 *   is recorded; 'stopped' after Not now; otherwise the attempt that failed
 *   or was dismissed, for the "Backup not saved yet" dialog.
 * @remarks Only a share the share sheet took, or a download the user says
 * saved, records the backup (js/backup-status.js), which resets the backup
 * reminder. A share names its file (the share sheet got that exact name); a
 * download does not, because the browser may have renamed it.
 */
async function settleAttempt(text, attempt) {
  let current = attempt;
  for (;;) {
    if ('outcome' in current && current.outcome === SHARE_OUTCOME.SHARED) {
      markBackedUp(`Backup sent: ${current.fileName}`);
      return 'saved';
    }
    if (!endedInDownload(current)) return current;
    const answer = await askIfBackupSaved(text);
    if (answer.value === 'yes') {
      markBackedUp('Backup saved.');
      return 'saved';
    }
    if (answer.value !== 'retry' || !answer.result) return 'stopped';
    current = answer.result;
  }
}

/**
 * Reports a backup that could not be made, with one Try again button.
 *
 * @returns {Promise<void>} Resolves when the dialog closes (after a retry, when that one ends).
 */
async function reportBackupNotMade() {
  await showChoiceDialog({
    title: 'Backup not made',
    message: 'The app could not read its data. Tap Try again. If it fails again, close and reopen the app.',
    dismissValue: 'close',
    choices: [
      { label: 'Try again', value: 'retry', primary: true, run: () => backUpAllData() },
      { label: 'Close', value: 'close' },
    ],
  });
}

/**
 * Backs up every project and sample to one file: a dialog says what goes in
 * it (and that photos do not), then Save backup file hands the file to the
 * share sheet, or downloads it.
 *
 * @returns {Promise<void>} Resolves when the file is handed over, or the user cancels.
 * @remarks Never rejects: every failure ends in a dialog with one main
 * recovery button. The share starts inside the tap on Save backup file, which
 * gives the share sheet the fresh user activation iOS needs. A closed share
 * screen or a failed save is NOT a backup: the dialog comes back as "Backup
 * not saved yet". A download (no file sharing, or a share the phone refused)
 * gives no sign that the file saved, so the user is asked "Did the backup
 * file save?" and only "Yes, it saved" counts. A share the share sheet took,
 * or a confirmed download, records the backup time (js/backup-status.js),
 * which resets the backup reminder.
 * @example
 * menuButton.onclick = () => backUpAllData();
 */
export async function backUpAllData() {
  let records;
  try {
    records = await getAllRecords();
  } catch (err) {
    console.error('Backup read error:', err);
    await reportBackupNotMade();
    return;
  }
  if (records.projects.length === 0) {
    showToast('Nothing to back up yet: there are no projects on this phone.', 'warning');
    return;
  }

  const backup = buildBackup(records, new Date());
  const details = backup.photosLeftOut > 0 ? [photosLeftOutLine(backup.photosLeftOut)] : [];
  let title = 'Back up all data';
  let message = `${plural(backup.projectCount, 'project')} and ${plural(backup.sampleCount, 'sample')} go into one file. `
    + 'Save it somewhere off this phone, for example send it to your email.';

  for (;;) {
    /** @type {{ value: 'save'|'cancel', result?: SaveAttempt }} */
    const { value, result } = await showChoiceDialog({
      title,
      message,
      details,
      dismissValue: 'cancel',
      choices: [
        { label: 'Save backup file', value: 'save', primary: true, run: () => attemptBackupSave(backup.text) },
        { label: 'Cancel', value: 'cancel' },
      ],
    });
    if (value === 'cancel' || !result) return;
    const settled = await settleAttempt(backup.text, result);
    if (settled === 'saved' || settled === 'stopped') return;
    title = 'Backup not saved yet';
    message = 'outcome' in settled
      ? 'The share screen closed before the file was sent. Tap Save backup file to try again.'
      : 'The phone could not save the file. Check the free storage on this phone, then tap Save backup file.';
  }
}

/**
 * Shows the project list, so restored projects appear.
 *
 * @returns {Promise<void>}
 * @remarks On the home screen the list is drawn again in place (setting the
 * same hash fires no route change); on any other screen the app goes home.
 */
async function showProjectList() {
  if (HOME_HASH.test(window.location.hash)) {
    const { renderHome } = await import('./home.js');
    await renderHome();
    return;
  }
  goToRoute('#/');
}

/**
 * Reports a picked file that cannot be restored, with Pick another file as
 * the main button.
 *
 * @param {string} fileName - Name of the picked file.
 * @param {string} message - What is wrong and what to do.
 * @returns {Promise<void>} Resolves when the dialog closes (after a new pick, when that restore ends).
 */
async function reportUnusableFile(fileName, message) {
  await showChoiceDialog({
    title: 'Cannot restore this file',
    fileName,
    message,
    dismissValue: 'close',
    choices: [
      { label: 'Pick another file', value: 'pick', primary: true, run: () => restoreBackup() },
      { label: 'Close', value: 'close' },
    ],
  });
}

/**
 * Says what a finished restore did and shows the project list.
 *
 * @param {import('../backup.js').RestoreCounts} done - What the restore stored.
 * @returns {Promise<void>} Never rejects: the records are already stored, so a
 *   failed redraw only asks for a reload.
 */
async function reportRestored(done) {
  showToast(`Backup restored: ${done.added} new, ${done.replaced} replaced.`);
  try {
    await showProjectList();
  } catch (err) {
    console.error('Project list error after restore:', err);
    showToast('Backup restored. Reload the app to see the projects.', 'warning');
  }
}

/**
 * Asks before restoring checked records, then restores them in one transaction.
 *
 * @param {string} fileName - Name of the picked file.
 * @param {import('../backup.js').BackupRecords} records - Records from parseBackupFile.
 * @returns {Promise<void>} Resolves when the restore is done, cancelled, or reported as failed.
 * @remarks Never rejects. A failed check or write changes nothing (one
 * transaction) and ends in a dialog whose Try again runs this again.
 */
async function confirmAndRestore(fileName, records) {
  /** @type {import('../backup.js').RestoreCounts} */
  let done;
  try {
    const counts = await planRestore(records);
    const summary = restoreSummary({ projects: records.projects.length, samples: records.samples.length }, counts);
    const iosLine = isIOSDevice() ? [IOS_RESTORE_NOTE] : [];
    if (counts.added === 0 && counts.replaced === 0) {
      await showChoiceDialog({
        title: 'Nothing to restore',
        fileName,
        message: summary,
        details: ['Everything in this backup is already on this phone.'],
        dismissValue: 'done',
        choices: [{ label: 'Done', value: 'done', primary: true }],
      });
      return;
    }
    const { value } = await showChoiceDialog({
      title: 'Restore this backup?',
      fileName,
      message: summary,
      details: [RESTORE_RULE, ...iosLine],
      dismissValue: 'cancel',
      choices: [
        { label: 'Restore', value: 'restore', primary: true },
        { label: 'Cancel', value: 'cancel' },
      ],
    });
    if (value !== 'restore') return;
    done = await restoreRecords(records);
  } catch (err) {
    console.error('Restore error:', err);
    await showChoiceDialog({
      title: 'Restore failed',
      fileName,
      message: 'Nothing was changed. Check the free storage on this phone, then tap Try again.',
      dismissValue: 'close',
      choices: [
        { label: 'Try again', value: 'retry', primary: true, run: () => confirmAndRestore(fileName, records) },
        { label: 'Close', value: 'close' },
      ],
    });
    return;
  }
  await reportRestored(done);
}

/**
 * Lets the user pick a backup file, checks all of it, shows what a restore
 * will do, and restores it after a tap on Restore.
 *
 * @returns {Promise<void>} Resolves when the restore is done, cancelled, or
 *   reported, or when the picker is cancelled.
 * @remarks pickFile runs first, inside the tap, so the picker opens. The
 * whole file is checked before anything is written; a damaged or foreign
 * file changes nothing and ends in a dialog with Pick another file. Restore
 * only adds: it never deletes, and a stored record is replaced only when the
 * backup copy is newer.
 * @example
 * menuButton.onclick = () => restoreBackup();
 */
export async function restoreBackup() {
  const file = await pickFile('.json,application/json');
  if (!file) return;
  let text;
  try {
    text = await file.text();
  } catch (err) {
    console.error('Backup read error:', err);
    await reportUnusableFile(file.name, 'The phone could not read this file. Pick it again, or pick another copy.');
    return;
  }
  let records;
  try {
    records = parseBackupFile(text);
  } catch (err) {
    if (!(err instanceof BackupFileError)) throw err;
    await reportUnusableFile(file.name, err.message);
    return;
  }
  await confirmAndRestore(file.name, records);
}
