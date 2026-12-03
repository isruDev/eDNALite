// js/views/choice-dialog.js
// A modal question with one large button per answer, built on trapModal.
import { trapModal } from './more-modal.js';

/**
 * One answer of a choice dialog.
 *
 * @template V, R
 * @typedef {object} Choice
 * @property {string} label - Button text.
 * @property {V} value - What the dialog resolves with when this button is tapped.
 * @property {boolean} [primary] - Shows the button as the main action (btn-primary).
 * @property {() => R|Promise<R>} [run] - Work to start inside the tap, for
 *   example a share sheet that needs the tap's user activation.
 */

/**
 * @template V, R
 * @typedef {object} ChoiceDialogOptions
 * @property {string} title - Dialog heading.
 * @property {string} [fileName] - Name of the file the dialog is about, shown on its own line.
 * @property {string} message - One or two sentences: what happened and what to do.
 * @property {string[]} [details] - Short extra lines under the message, one paragraph each.
 * @property {Array<Choice<V, R>>} choices - The buttons, top to bottom.
 * @property {V} dismissValue - Value for Escape, a tap on the backdrop, or a
 *   route change (Android Back). Pick the answer that loses nothing.
 * @property {string} [className] - Extra class on the dialog box.
 */

/**
 * Builds a full-width dialog button.
 *
 * @param {string} text - Button label.
 * @param {boolean} primary - True for the main action.
 * @returns {HTMLButtonElement} The button.
 */
function choiceButton(text, primary) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = primary ? 'btn-primary' : 'btn-secondary';
  btn.textContent = text;
  return btn;
}

/**
 * Shows a modal question that stays open until the user taps one of its
 * buttons, or dismisses it.
 *
 * @template V, R
 * @param {ChoiceDialogOptions<V, R>} options - Text, buttons, and the dismiss value.
 * @returns {Promise<{ value: V, result?: R }>} Resolves when the dialog closes:
 *   value of the tapped choice (and result, the value of its run()), or
 *   dismissValue when the dialog was dismissed.
 * @throws {unknown} Rejects with the error of a choice whose run() fails.
 * @remarks Uses trapModal for focus, Escape, backdrop, and route-change
 * dismissal. The dialog is removed before run() starts, so run() may open
 * another dialog; run() is still called synchronously inside the tap, which
 * keeps the user activation that navigator.share and downloads need on iOS.
 * @example
 * const { value } = await showChoiceDialog({
 *   title: 'Discard this sample?', message: 'Your entries will be lost.', dismissValue: 'keep',
 *   choices: [{ label: 'Keep editing', value: 'keep', primary: true }, { label: 'Discard', value: 'discard' }],
 * });
 */
export function showChoiceDialog({ title, fileName, message, details = [], choices, dismissValue, className }) {
  return new Promise((resolve, reject) => {
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';

    const dialog = document.createElement('div');
    dialog.className = className ? `modal-dialog choice-dialog ${className}` : 'modal-dialog choice-dialog';
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', 'choice-dialog-title');

    const heading = document.createElement('h2');
    heading.id = 'choice-dialog-title';
    heading.textContent = title;
    dialog.appendChild(heading);

    if (fileName) {
      const nameEl = document.createElement('p');
      nameEl.className = 'choice-dialog-name';
      nameEl.textContent = fileName;
      dialog.appendChild(nameEl);
    }

    const messageEl = document.createElement('p');
    messageEl.textContent = message;
    const detailEls = details.map((text) => {
      const detailEl = document.createElement('p');
      detailEl.className = 'choice-dialog-detail';
      detailEl.textContent = text;
      return detailEl;
    });

    const btnRow = document.createElement('div');
    btnRow.className = 'modal-btn-row';
    dialog.append(messageEl, ...detailEls, btnRow);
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
     * Closes the dialog with the dismiss value.
     *
     * @returns {void}
     */
    function dismiss() {
      close();
      resolve({ value: dismissValue });
    }

    for (const choice of choices) {
      const btn = choiceButton(choice.label, Boolean(choice.primary));
      btn.addEventListener('click', () => {
        close();
        if (!choice.run) {
          resolve({ value: choice.value });
          return;
        }
        let pending;
        try {
          pending = choice.run();
        } catch (err) {
          reject(err);
          return;
        }
        Promise.resolve(pending).then((result) => resolve({ value: choice.value, result }), reject);
      });
      btnRow.appendChild(btn);
    }

    const release = trapModal(overlay, dialog, dismiss);
  });
}
