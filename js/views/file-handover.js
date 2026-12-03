// js/views/file-handover.js
// Tells the user where a shared or downloaded file went, and asks how to save
// a new photo (download or share sheet).
import { showToast } from '../ui.js';
import { SHARE_OUTCOME } from '../file-share.js';
import { downloadPhoto, sharePhoto } from '../photo.js';
import { showChoiceDialog } from './choice-dialog.js';
import { isIOSDevice } from '../platform.js';

/** Sentence for a refused share whose file is now in the Downloads folder. */
export const IN_DOWNLOADS_MESSAGE = 'The file is in the Downloads folder on this phone.';

/**
 * @template T
 * @typedef {object} FileDialogOptions
 * @property {string} title - Dialog heading.
 * @property {string} fileName - Name of the file the dialog is about.
 * @property {string} message - One or two sentences: what happened and what to do.
 * @property {string} closeLabel - Label of the button that closes the dialog ('Done', 'Not now').
 * @property {{ label: string, run: () => Promise<T> }} [action] - Optional
 *   primary button. run() is called inside the tap, so it can open a share sheet.
 */

/**
 * Shows a modal dialog about one file, which stays open until the user taps
 * one of its buttons (or dismisses it with Escape, the backdrop, or Back).
 *
 * @template T
 * @param {FileDialogOptions<T>} options - Text, buttons, and the optional action.
 * @returns {Promise<{ acted: boolean, result?: T }>} Resolves when the dialog
 *   closes: acted is true and result holds run()'s value when the action
 *   button was tapped, otherwise acted is false.
 * @throws {unknown} Rejects with the error of a failed action.
 * @remarks A choice dialog (showChoiceDialog) with the file name line: the
 * action, when given, is the primary button and runs inside the tap.
 * @example
 * const { acted } = await showFileDialog({ title: 'Saved to Downloads', fileName: 'Lake.db', message: IN_DOWNLOADS_MESSAGE, closeLabel: 'Done' });
 */
export async function showFileDialog({ title, fileName, message, closeLabel, action }) {
  /** @type {Array<import('./choice-dialog.js').Choice<'act'|'close', T>>} */
  const choices = [];
  if (action) choices.push({ label: action.label, value: 'act', primary: true, run: action.run });
  choices.push({ label: closeLabel, value: 'close', primary: !action });
  const { value, result } = await showChoiceDialog({
    title, fileName, message, choices, dismissValue: 'close', className: 'file-dialog',
  });
  return value === 'act' ? { acted: true, result } : { acted: false };
}

/**
 * Tells the user where a file went after shareOrDownloadFile.
 *
 * @template T
 * @param {import('../file-share.js').SHARE_OUTCOME} outcome - What happened to the file.
 * @param {string} fileName - Name of the file.
 * @param {{ refusedMessage: string, action?: { label: string, run: () => Promise<T> } }} options -
 *   refusedMessage explains a refused share in the dialog; action adds a primary button to it.
 * @returns {Promise<void>} Resolves at once, or when the dialog closes.
 * @throws {unknown} Rejects with the error of a failed action.
 * @remarks Shared, dismissed: nothing to say. Plain download: a toast with the
 * file name. Refused share that was downloaded: a dialog that stays until
 * tapped, because the user expected a share sheet. REFUSED needs no message
 * here: callers that ask for no download handle it themselves.
 * @example
 * await reportHandover(outcome, 'Lake_template.json', { refusedMessage: IN_DOWNLOADS_MESSAGE });
 */
export async function reportHandover(outcome, fileName, { refusedMessage, action }) {
  switch (outcome) {
    case SHARE_OUTCOME.DOWNLOADED:
      showToast(`Saved to Downloads: ${fileName}`);
      return;
    case SHARE_OUTCOME.REFUSED_DOWNLOADED:
      await showFileDialog({ title: 'Saved to Downloads', fileName, message: refusedMessage, closeLabel: 'Done', action });
      return;
    case SHARE_OUTCOME.SHARED:
    case SHARE_OUTCOME.DISMISSED:
    case SHARE_OUTCOME.REFUSED:
    default:
      return;
  }
}

/**
 * Result of one tap in the photo dialog.
 *
 * @typedef {{ saved: true }|{ saved: false, reason: string }} PhotoAttempt
 */

/** Sentence under "Photo not saved yet", per way a save can fail. */
const PHOTO_NOT_SAVED = Object.freeze({
  [SHARE_OUTCOME.DISMISSED]: 'The share screen closed before the photo was sent.',
  [SHARE_OUTCOME.REFUSED]: 'This phone did not open the share screen.',
  failed: 'The phone could not save the photo.',
});

/**
 * Runs one save of the photo dialog and says whether the photo is now safe.
 *
 * @param {() => Promise<import('../file-share.js').SHARE_OUTCOME>} save - downloadPhoto or sharePhoto, bound to the photo.
 * @returns {Promise<PhotoAttempt>} saved true for a share or a download; otherwise why not.
 * @remarks Never rejects: a failure is logged and reported as not saved, so
 * the dialog can offer the other button.
 */
async function attemptPhotoSave(save) {
  try {
    const outcome = await save();
    if (outcome === SHARE_OUTCOME.SHARED || outcome === SHARE_OUTCOME.DOWNLOADED) return { saved: true };
    return { saved: false, reason: PHOTO_NOT_SAVED[outcome] ?? PHOTO_NOT_SAVED.failed };
  } catch (err) {
    console.error('Photo save error:', err);
    return { saved: false, reason: PHOTO_NOT_SAVED.failed };
  }
}

/**
 * Text and save action of the photo dialog for one platform.
 *
 * @typedef {object} PhotoSaveWay
 * @property {(file: File) => Promise<import('../file-share.js').SHARE_OUTCOME>} save - What "Save to phone" runs.
 * @property {string} firstMessage - Message of the first dialog.
 * @property {string} retryHint - Sentence after the reason in "Photo not saved yet".
 */

/**
 * Android and other browsers: "Save to phone" downloads, which puts the photo
 * in the Downloads folder.
 *
 * @type {Readonly<PhotoSaveWay>}
 */
const SAVE_BY_DOWNLOAD = Object.freeze({
  save: downloadPhoto,
  firstMessage: 'Save it to this phone, or send it to an app or a person.',
  retryHint: 'Tap Save to phone to keep it on this phone, or Send / share to try again.',
});

/**
 * iOS: a download only opens a file preview, and nothing is saved until the
 * user also taps Share > Save Image. "Save to phone" opens the share sheet,
 * where iOS offers Save Image directly.
 *
 * @type {Readonly<PhotoSaveWay>}
 */
const SAVE_BY_SHARE_SHEET = Object.freeze({
  save: sharePhoto,
  firstMessage: 'Tap Save to phone, then Save Image. Or send it to an app or a person.',
  retryHint: 'Tap Save to phone, then Save Image.',
});

/**
 * Asks how to keep a new photo: "Save to phone" or "Send / share" (share
 * sheet). Asks again until the photo is saved or the user taps Not now.
 *
 * @param {File} file - The photo to save.
 * @returns {Promise<boolean>} True when the photo was downloaded or shared;
 *   false when the user tapped Not now or dismissed the dialog.
 * @remarks "Save to phone" downloads the photo, except on iOS: there it opens
 * the share sheet (Save Image), because a download in the installed app only
 * opens a preview and saves nothing. Every attempt starts inside a tap on the
 * dialog, which gives the fresh user activation that iOS needs for a share or
 * a download. A closed share sheet, a refused share, or a failed save is NOT
 * a save: the dialog comes back as "Photo not saved yet" with the same
 * buttons, "Save to phone" as the big primary one.
 * @example
 * if (!(await askToSavePhoto(photo))) showToast('The photo was not saved to this phone.', 'warning');
 */
export async function askToSavePhoto(file) {
  const way = isIOSDevice() ? SAVE_BY_SHARE_SHEET : SAVE_BY_DOWNLOAD;
  let title = 'Save the photo';
  let message = way.firstMessage;
  for (;;) {
    /** @type {{ value: 'save'|'share'|'skip', result?: PhotoAttempt }} */
    const { value, result } = await showChoiceDialog({
      title,
      fileName: file.name,
      message,
      className: 'file-dialog photo-dialog',
      dismissValue: 'skip',
      choices: [
        { label: 'Save to phone', value: 'save', primary: true, run: () => attemptPhotoSave(() => way.save(file)) },
        { label: 'Send / share', value: 'share', run: () => attemptPhotoSave(() => sharePhoto(file)) },
        { label: 'Not now', value: 'skip' },
      ],
    });
    if (value === 'skip' || !result) return false;
    if (result.saved) return true;
    title = 'Photo not saved yet';
    message = `${result.reason} ${way.retryHint}`;
  }
}
