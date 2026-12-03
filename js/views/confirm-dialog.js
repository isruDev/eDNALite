// js/views/confirm-dialog.js
// A confirm dialog for actions that cannot be undone, built so that a gloved
// or wet double tap cannot confirm by accident.
import { trapModal } from './more-modal.js';

/**
 * Shortest time, in milliseconds, between the tap that asks and the tap that
 * confirms. A double tap lands both taps well inside this gap, so its second
 * tap never confirms.
 *
 * @type {number}
 */
export const CONFIRM_MIN_GAP_MS = 600;

/**
 * Text of a destructive confirm dialog.
 *
 * @typedef {Object} ConfirmOptions
 * @property {string} title - Dialog heading, for example 'Delete project?'.
 * @property {string} message - What will be lost, for example 'Delete Creek and its 12 samples? This cannot be undone.'.
 * @property {string} confirmLabel - Text of the destructive button, for example 'Delete'.
 */

/**
 * Builds one full-width dialog button.
 *
 * @param {string} text - Button text.
 * @param {string} className - Button style class.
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
 * Asks the user to confirm an action that cannot be undone. Cancel is the
 * large primary button, has focus, and comes first; the destructive button
 * comes second.
 *
 * @param {ConfirmOptions} options - Title, message, and destructive button text.
 * @returns {Promise<boolean>} True when the user tapped the destructive
 *   button, false for Cancel, Escape, a tap on the backdrop, the device Back
 *   button, or a route change.
 * @remarks Every tap in the dialog or on its backdrop within
 * CONFIRM_MIN_GAP_MS of the dialog opening is ignored, so the second tap of a
 * double tap on the button that opened the dialog does nothing.
 * @example
 * if (await confirmDestructive({ title: 'Delete project?', message, confirmLabel: 'Delete' })) await deleteProject(id);
 */
export function confirmDestructive({ title, message, confirmLabel }) {
  return new Promise((resolve) => {
    const openedAt = Date.now();

    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';

    const dialog = document.createElement('div');
    dialog.className = 'modal-dialog confirm-dialog';
    dialog.setAttribute('role', 'alertdialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', 'confirm-dialog-title');
    dialog.setAttribute('aria-describedby', 'confirm-dialog-message');

    const heading = document.createElement('h2');
    heading.id = 'confirm-dialog-title';
    heading.textContent = title;

    const messageEl = document.createElement('p');
    messageEl.id = 'confirm-dialog-message';
    messageEl.textContent = message;

    const cancelBtn = dialogButton('Cancel', 'btn-primary');
    const confirmBtn = dialogButton(confirmLabel, 'btn-danger');
    const btnRow = document.createElement('div');
    btnRow.className = 'modal-btn-row';
    btnRow.append(cancelBtn, confirmBtn);

    dialog.append(heading, messageEl, btnRow);
    overlay.appendChild(dialog);
    document.body.appendChild(overlay);

    /**
     * Removes the dialog and gives the answer.
     *
     * @param {boolean} confirmed - The answer.
     * @returns {void}
     */
    const close = (confirmed) => {
      overlay.remove();
      release();
      resolve(confirmed);
    };

    /**
     * Closes with "no": Cancel, Escape, backdrop, Back, or a route change.
     *
     * @returns {void}
     */
    const decline = () => close(false);

    /**
     * Closes with "yes".
     *
     * @returns {void}
     */
    const accept = () => close(true);

    /**
     * Swallows a tap that is the second half of a double tap: on Delete it
     * would confirm, on Cancel or the backdrop it would close the dialog
     * before the user has read it.
     *
     * @param {MouseEvent} event - Click on the overlay or anywhere inside it.
     * @returns {void}
     * @remarks Runs in the capture phase on the overlay, before the button
     * handlers and trapModal's backdrop handler.
     */
    const ignoreEarlyTap = (event) => {
      if (Date.now() - openedAt < CONFIRM_MIN_GAP_MS) {
        event.stopImmediatePropagation();
        event.preventDefault();
      }
    };
    overlay.addEventListener('click', ignoreEarlyTap, true);

    const release = trapModal(overlay, dialog, decline);
    cancelBtn.addEventListener('click', decline);
    confirmBtn.addEventListener('click', accept);
    cancelBtn.focus();
  });
}
