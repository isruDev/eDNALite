// js/modal-history.js
// One history entry per open modal, so the device Back button (Android Back,
// iOS back swipe) closes the top modal and the page behind it stays.
//
// Every modal entry has the same URL as the page under it, so moving between
// them fires popstate but not hashchange. Steps back that the app starts
// itself are queued: a navigation or a new modal waits until they are done.

/** Key of the modal depth in history.state. */
const DEPTH_KEY = 'ednaliteModalDepth';

/** Longest wait for the popstate of a step back the app started itself. */
const TRAVERSAL_TIMEOUT_MS = 1000;

/**
 * An open modal: its depth in the history stack and what closes it.
 *
 * @typedef {{ depth: number, onBack: () => void }} ModalEntry
 */

/** @type {ModalEntry[]} */
let openEntries = [];

/** True while queued history work has not finished. */
let busy = false;

/** @type {Promise<void>} */
let queue = Promise.resolve();

/** Modal depth that the history will have when the queued work is done. */
let plannedDepth = 0;

/**
 * Ends the step back in progress. Null when the app is not stepping back.
 *
 * @type {(() => void)|null}
 */
let finishTraversal = null;

/**
 * Reads the modal depth of the current history entry.
 *
 * @returns {number} 0 for a page entry, n for the entry of the n-th open modal.
 */
function stateDepth() {
  const state = window.history.state;
  if (state && typeof state === 'object' && typeof state[DEPTH_KEY] === 'number') {
    return state[DEPTH_KEY];
  }
  return 0;
}

/**
 * Returns the modal depth the history has, or will have once queued work is done.
 *
 * @returns {number} The depth.
 */
function currentDepth() {
  return busy ? plannedDepth : stateDepth();
}

/**
 * Runs history work now when nothing is queued, otherwise after the queued work.
 *
 * @param {() => (void|Promise<void>)} op - The work. A returned promise keeps the queue busy until it settles.
 * @returns {void}
 */
function schedule(op) {
  if (!busy) {
    const result = op();
    if (!(result instanceof Promise)) return;
    busy = true;
    queue = result;
  } else {
    queue = queue.then(op);
  }
  queue = queue.catch(
    /**
     * Logs failed history work so the queue keeps running.
     *
     * @param {unknown} err - The failure.
     * @returns {void}
     */
    (err) => console.error('History update failed:', err),
  );
  const mine = queue;
  mine.then(
    /**
     * Marks the queue idle when no newer work was added.
     *
     * @returns {void}
     */
    () => {
      if (queue === mine) busy = false;
    },
  );
}

/**
 * Steps back in history and waits for the popstate that ends the step.
 *
 * @param {number} steps - How many entries to go back. Greater than 0.
 * @returns {Promise<void>} Resolves on popstate, or after TRAVERSAL_TIMEOUT_MS.
 */
function traverse(steps) {
  return new Promise((resolve) => {
    /**
     * Ends this step back.
     *
     * @returns {void}
     */
    const done = () => {
      clearTimeout(timer);
      finishTraversal = null;
      resolve();
    };
    const timer = setTimeout(done, TRAVERSAL_TIMEOUT_MS);
    finishTraversal = done;
    window.history.go(-steps);
  });
}

/**
 * Removes modal entries from the top of the history until the given depth.
 *
 * @param {number} target - Modal depth to step back to.
 * @returns {void}
 */
function stepBackTo(target) {
  const steps = currentDepth() - target;
  if (steps <= 0) return;
  schedule(() => traverse(steps));
  plannedDepth = target;
}

/**
 * Closes the modals whose entries the device Back button removed, and steps
 * over entries of modals that are no longer open.
 *
 * @returns {void}
 * @remarks A step back that the app started itself only ends that step.
 */
function onPopstate() {
  if (finishTraversal) {
    finishTraversal();
    return;
  }
  const depth = stateDepth();
  const closing = openEntries.filter((entry) => entry.depth > depth).reverse();
  openEntries = openEntries.filter((entry) => entry.depth <= depth);
  for (const entry of closing) entry.onBack();
  const topOpen = openEntries.length ? openEntries[openEntries.length - 1].depth : 0;
  if (depth > topOpen) stepBackTo(topOpen);
}

window.addEventListener('popstate', onPopstate);

/**
 * Adds a history entry for a modal that has just opened.
 *
 * @param {() => void} onBack - Closes the modal. Called when the device Back button removes its entry.
 * @returns {ModalEntry} Handle for closeModalEntry.
 * @example
 * const entry = openModalEntry(() => closeDialog());
 */
export function openModalEntry(onBack) {
  const entry = { depth: currentDepth() + 1, onBack };
  openEntries.push(entry);
  schedule(() => window.history.pushState({ [DEPTH_KEY]: entry.depth }, ''));
  plannedDepth = entry.depth;
  return entry;
}

/**
 * Removes the history entry of a modal that closed by its own buttons,
 * Escape, or the backdrop. Does nothing for a modal that is already closed.
 *
 * @param {ModalEntry} entry - Handle from openModalEntry.
 * @returns {void}
 * @remarks When a navigation already replaced the modal entry, nothing is
 * removed: stepping back then would undo the navigation.
 * @example
 * closeModalEntry(entry);
 */
export function closeModalEntry(entry) {
  const index = openEntries.indexOf(entry);
  if (index === -1) return;
  openEntries.splice(index, 1);
  if (currentDepth() >= entry.depth) stepBackTo(entry.depth - 1);
}

/**
 * Opens a hash route. Modal entries are removed first, so Back from the new
 * route returns to the page and not to a closed modal.
 *
 * @param {string} hash - Target hash, for example '#/settings'.
 * @returns {void}
 * @remarks The hash is set at once when no modal entry and no history work
 * is pending, otherwise after that work.
 * @example
 * goToRoute('#/project/abc-123');
 */
export function goToRoute(hash) {
  if (currentDepth() > 0) stepBackTo(0);
  schedule(() => {
    window.location.hash = hash;
  });
  plannedDepth = 0;
}

/**
 * Removes modal entries that no open modal owns, for example after a reload
 * while a modal was open. Called once at startup.
 *
 * @returns {void}
 * @example
 * dropStaleModalEntries();
 */
export function dropStaleModalEntries() {
  if (openEntries.length === 0 && currentDepth() > 0) stepBackTo(0);
}

/**
 * Forgets all open modals and queued history work.
 *
 * @returns {void}
 * @remarks For tests only: the app keeps one state for its whole lifetime.
 * @example
 * afterEach(() => resetModalHistory());
 */
export function resetModalHistory() {
  openEntries = [];
  busy = false;
  queue = Promise.resolve();
  plannedDepth = 0;
  finishTraversal = null;
}
