// js/views/file-handover.js
// Tells the user where a shared or downloaded file went, and asks for a tap
// when the phone refuses to open the share sheet for a photo.
import { showToast } from '../ui.js';
import { SHARE_OUTCOME } from '../file-share.js';
import { savePhotoToDevice } from '../photo.js';
import { showChoiceDialog } from './choice-dialog.js';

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
 * Saves a photo through the share sheet. When the phone refuses the share
 * (iOS: the share did not follow a tap), asks for one tap and tries again.
 *
 * @param {File} file - The photo to save.
 * @returns {Promise<boolean>} True when the photo was shared, downloaded, or
 *   the share sheet was closed by the user; false when the user tapped Not now
 *   (or dismissed the dialog).
 * @throws {DOMException} Any share failure that shareOrDownloadFile does not handle.
 * @remarks The first try does not download on refusal: on iOS a download
 * also needs a tap, and standalone apps handle downloads badly. The retry
 * runs inside the Save photo tap and downloads if the share is refused again.
 * A closed share sheet counts as saved, as it always has.
 * @example
 * if (!(await savePhotoOrAsk(photo))) showToast('Photo not saved', 'warning');
 */
export async function savePhotoOrAsk(file) {
  const outcome = await savePhotoToDevice(file, { downloadIfRefused: false });
  if (outcome !== SHARE_OUTCOME.REFUSED) return true;
  const { acted } = await showFileDialog({
    title: 'Save the photo to this phone',
    fileName: file.name,
    message: 'The phone did not open the save screen on its own. Tap Save photo to save it.',
    closeLabel: 'Not now',
    action: { label: 'Save photo', run: () => savePhotoToDevice(file) },
  });
  return acted;
}
