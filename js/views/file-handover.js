// js/views/file-handover.js
// Tells the user where a shared or downloaded file went, and asks for a tap
// when the phone refuses to open the share sheet for a photo.
import { showToast } from '../ui.js';
import { SHARE_OUTCOME } from '../file-share.js';
import { savePhotoToDevice } from '../photo.js';
import { trapModal } from './more-modal.js';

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
 * Builds a full-width dialog button.
 *
 * @param {string} text - Button label.
 * @param {string} className - 'btn-primary' or 'btn-secondary'.
 * @returns {HTMLButtonElement} The button.
 */
function dialogButton(text, className) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = className;
  btn.textContent = text;
  return btn;
}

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
 * @remarks Uses trapModal for focus, Escape, backdrop and route-change
 * dismissal. The dialog is removed before run() starts, so run() may open
 * another dialog; run() is still called synchronously inside the tap, which
 * keeps the user activation that navigator.share needs.
 * @example
 * const { acted } = await showFileDialog({ title: 'Saved to Downloads', fileName: 'Lake.db', message: IN_DOWNLOADS_MESSAGE, closeLabel: 'Done' });
 */
export function showFileDialog({ title, fileName, message, closeLabel, action }) {
  return new Promise((resolve, reject) => {
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';

    const dialog = document.createElement('div');
    dialog.className = 'modal-dialog file-dialog';
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', 'file-dialog-title');

    const heading = document.createElement('h2');
    heading.id = 'file-dialog-title';
    heading.textContent = title;

    const nameEl = document.createElement('p');
    nameEl.className = 'file-dialog-name';
    nameEl.textContent = fileName;

    const messageEl = document.createElement('p');
    messageEl.textContent = message;

    const btnRow = document.createElement('div');
    btnRow.className = 'modal-btn-row';
    const closeBtn = dialogButton(closeLabel, action ? 'btn-secondary' : 'btn-primary');
    if (action) {
      const actionBtn = dialogButton(action.label, 'btn-primary');
      actionBtn.addEventListener('click', () => {
        close();
        let pending;
        try {
          pending = action.run();
        } catch (err) {
          reject(err);
          return;
        }
        Promise.resolve(pending).then((result) => resolve({ acted: true, result }), reject);
      });
      btnRow.appendChild(actionBtn);
    }
    btnRow.appendChild(closeBtn);

    dialog.append(heading, nameEl, messageEl, btnRow);
    overlay.appendChild(dialog);
    document.body.appendChild(overlay);

    /**
     * Removes the dialog and releases the modal trap.
     *
     * @returns {void}
     */
    function close() {
      overlay.remove();
      release();
    }

    /**
     * Closes the dialog without running the action.
     *
     * @returns {void}
     */
    function dismiss() {
      close();
      resolve({ acted: false });
    }

    const release = trapModal(overlay, dialog, dismiss);
    closeBtn.addEventListener('click', dismiss);
  });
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
