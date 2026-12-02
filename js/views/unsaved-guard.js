// js/views/unsaved-guard.js
// Asks "Discard this sample?" before a half-filled form is left: on the
// form's own Back or Cancel button, and on any route change (Android Back,
// browser Back, the header's home tap, a More menu entry).
import { showChoiceDialog } from './choice-dialog.js';
import { registerUnsavedInputCheck, hasUnsavedInput, markInputSaved } from '../unsaved-input.js';

/**
 * A form that must not be left silently.
 *
 * @typedef {object} FormGuard
 * @property {() => boolean} check - True while the form differs from what it
 *   showed when it opened. Registered with registerUnsavedInputCheck, so the
 *   app-update flow sees the same answer.
 * @property {() => void} saveDraft - Stores the form's entries as a draft.
 * @property {() => void} discard - Drops the draft and the form's state.
 * @property {string} title - Question, e.g. 'Discard this sample?'.
 * @property {string} message - What is lost, e.g. 'Your entries will be lost.'.
 */

/**
 * The guarded form, the route it is shown at, and its unregister function.
 *
 * @type {{ guard: FormGuard, hash: string, unregister: () => void }|null}
 */
let current = null;

/**
 * Guards the form shown at the current route. Replaces an earlier guard.
 *
 * @param {FormGuard} guard - The form's check, draft, discard, and question.
 * @returns {void}
 * @example
 * guardForm({ check: () => formChanged(), saveDraft, discard, title: 'Discard this sample?', message: 'Your entries will be lost.' });
 */
export function guardForm(guard) {
  releaseForm();
  current = { guard, hash: window.location.hash, unregister: registerUnsavedInputCheck(guard.check) };
}

/**
 * Stops guarding a form (after a save, or when it is left).
 *
 * @param {FormGuard} [guard] - Release only when this guard is the current
 *   one. Omit to release whatever is guarded.
 * @returns {void}
 * @example
 * releaseForm(guard);
 */
export function releaseForm(guard) {
  if (!current || (guard && current.guard !== guard)) return;
  const { unregister } = current;
  current = null;
  unregister();
}

/**
 * Drops the guarded form: its draft, its state, and the guard.
 *
 * @returns {void}
 */
function discardCurrent() {
  if (!current) return;
  const { guard } = current;
  releaseForm();
  guard.discard();
  markInputSaved();
}

/**
 * Asks whether to discard the guarded form.
 *
 * @param {FormGuard} guard - The guarded form.
 * @returns {Promise<boolean>} True for Discard; false for Keep editing,
 *   Escape, a backdrop tap, or Back.
 */
async function askDiscard(guard) {
  const { value } = await showChoiceDialog({
    title: guard.title,
    message: guard.message,
    dismissValue: 'keep',
    choices: [
      { label: 'Keep editing', value: 'keep', primary: true },
      { label: 'Discard', value: 'discard' },
    ],
  });
  return value === 'discard';
}

/**
 * Called by a form's Back or Cancel button before it navigates away.
 *
 * @returns {Promise<boolean>} True when the form may be left: nothing is
 *   guarded, nothing is unsaved, or the user tapped Discard (the form is then
 *   dropped). False for Keep editing.
 * @example
 * cancelBtn.onclick = async () => { if (await confirmLeave()) navigate('#/'); };
 */
export async function confirmLeave() {
  if (!current) return true;
  if (hasUnsavedInput() && !(await askDiscard(current.guard))) return false;
  discardCurrent();
  return true;
}

/**
 * Called by the router before it renders a new route.
 *
 * @returns {Promise<boolean>} True when the new route may render. False when
 *   the user kept editing: the form's draft is saved and the form's route is
 *   opened again, which renders the form from the draft.
 * @remarks The route has already changed when this runs (Android Back gives
 * no way to stop it), so Keep editing navigates back to the form.
 * @example
 * if (!(await allowRouteChange())) return;
 */
export async function allowRouteChange() {
  if (!current || window.location.hash === current.hash) return true;
  const { guard, hash } = current;
  if (hasUnsavedInput()) {
    guard.saveDraft();
    if (!(await askDiscard(guard))) {
      window.location.hash = hash;
      return false;
    }
  }
  discardCurrent();
  return true;
}
