// js/views/unsaved-guard.js
// Asks "Discard this sample?" before a half-filled form is left: on the
// form's own Back or Cancel button, and on any route change (Android Back,
// browser Back, the header's home tap, a More menu entry).
import { showChoiceDialog } from './choice-dialog.js';
import { registerUnsavedInputCheck, hasUnsavedInput, markInputSaved } from '../unsaved-input.js';
import { saveDraft, readDraft, clearDraft } from '../form-draft.js';
import { goToRoute } from '../modal-history.js';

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
 * @property {() => void} [stop] - Called once when the guard is released.
 */

/**
 * The guarded form, the route it is shown at, its unregister function, and
 * whether the user chose to leave it (Discard on the form's own button; the
 * guard then waits for the route change).
 *
 * @type {{ guard: FormGuard, hash: string, unregister: () => void, leaving: boolean }|null}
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
  current = { guard, hash: window.location.hash, unregister: registerUnsavedInputCheck(guard.check), leaving: false };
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
  const { unregister, guard: released } = current;
  current = null;
  released.stop?.();
  unregister();
}

/**
 * A stored draft of a guarded form.
 *
 * @typedef {object} FormDraft
 * @property {unknown} state - The form's entries when the draft was stored.
 * @property {unknown} baseline - What the form showed when it first opened.
 */

/**
 * What a view gets back from guardFormState.
 *
 * @typedef {object} GuardedForm
 * @property {() => void} persist - Stores the draft now. For a change that no
 *   input, change, or click event reports (a photo back from the camera).
 * @property {() => void} saved - Call after a successful save, before
 *   navigating: drops the draft and the guard.
 */

/**
 * Guards a form whose entries can be read as plain data, and keeps a draft of
 * them for the current route while the form is shown.
 *
 * @param {object} options - The form.
 * @param {HTMLElement} options.root - Element holding the form's controls and
 *   buttons. Its input, change, and click events update the draft.
 * @param {() => unknown} options.read - Returns the form's entries as
 *   JSON-serialisable data.
 * @param {unknown} options.baseline - What read() returned when the form
 *   first opened (from the draft when the form was restored).
 * @param {string} options.title - Question asked on leave.
 * @param {string} options.message - What is lost.
 * @returns {GuardedForm} Handles for an unreported change and for a save.
 * @remarks The draft is stored even while nothing has changed, so a page
 * reload (Chrome recreates the installed app on a dark/light switch; the
 * update flow reloads a form with no changes) reopens the same form. The form
 * counts as unsaved only while read() differs from the baseline. The draft is
 * also stored on pagehide and when the page is hidden.
 * @example
 * const guarded = guardFormState({ root: view, read, baseline: draft?.baseline ?? read(), title, message });
 * // after the record is stored:
 * guarded.saved();
 */
export function guardFormState({ root, read, baseline, title, message }) {
  const hash = window.location.hash;
  const baselineJson = JSON.stringify(baseline);

  /** @type {FormGuard} */
  const guard = {
    title,
    message,
    check: () => JSON.stringify(read()) !== baselineJson,
    saveDraft: () => saveDraft(hash, { state: read(), baseline }),
    discard: () => clearDraft(hash),
  };

  /**
   * Stores the draft while this form is the guarded one.
   *
   * @returns {void}
   */
  const persist = () => {
    if (current?.guard === guard && !current.leaving) guard.saveDraft();
  };

  /**
   * Stores the draft after the event's own handlers have run.
   *
   * @returns {void}
   */
  const persistSoon = () => { setTimeout(persist, 0); };

  /**
   * Stores the draft when the page is hidden (app switch, camera, reload).
   *
   * @returns {void}
   */
  const persistIfHidden = () => {
    if (document.visibilityState === 'hidden') persist();
  };

  const events = ['input', 'change', 'click'];
  events.forEach((type) => root.addEventListener(type, persistSoon));
  window.addEventListener('pagehide', persist);
  document.addEventListener('visibilitychange', persistIfHidden);
  guard.stop = () => {
    events.forEach((type) => root.removeEventListener(type, persistSoon));
    window.removeEventListener('pagehide', persist);
    document.removeEventListener('visibilitychange', persistIfHidden);
  };

  guardForm(guard);
  persist();
  /**
   * Drops the guard and the draft after the form's record was stored.
   *
   * @returns {void}
   */
  const saved = () => {
    releaseForm(guard);
    clearDraft(hash);
    markInputSaved();
  };
  return { persist, saved };
}

/**
 * Reads the draft stored for the form at the current route.
 *
 * @returns {FormDraft|null} The draft, or null when there is none or it is
 *   damaged (not an object with state and baseline).
 * @remarks The draft comes from storage: the view must still check each value
 * it restores.
 * @example
 * const draft = readFormDraft();
 * if (draft) restore(draft.state);
 */
export function readFormDraft() {
  const data = readDraft(window.location.hash);
  if (!data || typeof data !== 'object' || !('state' in data) || !('baseline' in data)) return null;
  return { state: data.state, baseline: data.baseline };
}

/**
 * Removes the draft stored for the form at the current route.
 *
 * @returns {void}
 * @remarks For a draft the view found out of date before it showed the form
 * (for example the record it was for is already stored).
 * @example
 * if (await isAlreadyStored(draft.state)) dropFormDraft();
 */
export function dropFormDraft() {
  clearDraft(window.location.hash);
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
 * Question asked before a reload when the unsaved input is not in a guarded
 * form (typed input that only the built-in tracker saw).
 *
 * @type {Readonly<{ title: string, message: string }>}
 */
const RELOAD_QUESTION = Object.freeze({ title: 'Discard this sample?', message: 'Your entries will be lost.' });

/**
 * Asks whether to discard the guarded form.
 *
 * @param {{ title: string, message: string }} guard - The question and what
 *   is lost (a FormGuard, or RELOAD_QUESTION).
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
 *   guarded, nothing is unsaved, or the user tapped Discard (the draft is then
 *   dropped). False for Keep editing. On true the caller must navigate.
 * @remarks The guard stays until the route changes (allowRouteChange then
 * releases it without asking): released earlier, a waiting app update would
 * reload the page at the form's route instead of the route the user chose.
 * @example
 * cancelBtn.onclick = async () => { if (await confirmLeave()) navigate('#/'); };
 */
export async function confirmLeave() {
  if (!current || current.leaving) return true;
  if (hasUnsavedInput() && !(await askDiscard(current.guard))) return false;
  current.leaving = true;
  current.guard.discard();
  return true;
}

/**
 * Called by "Reload now" on the "Update ready" banner before the page reloads.
 *
 * @returns {Promise<boolean>} True when the page may reload: nothing is
 *   unsaved, the user already chose Discard on the form's own button, or the
 *   user tapped Discard now. False for Keep editing (the form, its entries
 *   and the banner stay).
 * @remarks Asks the same question as Back and Cancel, with Keep editing as the
 * big primary button. The draft is stored before asking, so entries survive
 * if the page dies while the question is open. Discard drops the draft and
 * releases the guard (so pagehide stores no new draft): the reload does not
 * bring the form back, as the question says.
 * @example
 * button.onclick = async () => { if (await confirmReload()) window.location.reload(); };
 */
export async function confirmReload() {
  if (current?.leaving || !hasUnsavedInput()) return true;
  if (current) current.guard.saveDraft();
  const discard = await askDiscard(current ? current.guard : RELOAD_QUESTION);
  if (discard) discardCurrent();
  return discard;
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
  const { guard, hash, leaving } = current;
  if (!leaving && hasUnsavedInput()) {
    guard.saveDraft();
    if (!(await askDiscard(guard))) {
      // The dialog's close queues a step back over its own history entry;
      // goToRoute opens the form route after that step, not before it.
      goToRoute(hash);
      return false;
    }
  }
  discardCurrent();
  return true;
}
