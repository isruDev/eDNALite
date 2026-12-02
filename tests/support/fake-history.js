// A session history stand-in for jsdom, whose own history.back() does not
// restore history.state. Entries share the page URL; go() is asynchronous and
// fires popstate like a browser.
import { vi } from 'vitest';

/**
 * Replaces window.history's state, length, pushState, replaceState, back and
 * go with a fake stack of entries.
 *
 * @returns {{ entries: Array<{ state: unknown }>, index: () => number, userBack: () => Promise<void>, settle: () => Promise<void> }}
 *   The entries, the current index, a function that presses the device Back
 *   button, and a function that waits for pending traversals.
 * @remarks Call vi.restoreAllMocks() after each test to put the real history back.
 * @example
 * const fake = installFakeHistory();
 * await fake.userBack();
 */
export function installFakeHistory() {
  /** @type {Array<{ state: unknown }>} */
  const entries = [{ state: null }];
  let index = 0;
  const history = window.history;

  vi.spyOn(history, 'state', 'get').mockImplementation(() => entries[index].state);
  vi.spyOn(history, 'length', 'get').mockImplementation(() => entries.length);
  vi.spyOn(history, 'pushState').mockImplementation(
    /**
     * Drops forward entries and adds one on top.
     *
     * @param {unknown} state - State of the new entry.
     * @returns {void}
     */
    (state) => {
      entries.splice(index + 1);
      entries.push({ state });
      index += 1;
    },
  );
  vi.spyOn(history, 'replaceState').mockImplementation(
    /**
     * Replaces the state of the current entry.
     *
     * @param {unknown} state - New state.
     * @returns {void}
     */
    (state) => {
      entries[index] = { state };
    },
  );
  /**
   * Moves by delta entries on the next task and fires popstate.
   *
   * @param {number} delta - Entries to move; negative goes back.
   * @returns {void}
   */
  const go = (delta) => {
    setTimeout(() => {
      const target = Math.max(0, Math.min(entries.length - 1, index + delta));
      if (target === index) return;
      index = target;
      window.dispatchEvent(new PopStateEvent('popstate', { state: entries[index].state }));
    }, 0);
  };
  vi.spyOn(history, 'go').mockImplementation(go);
  vi.spyOn(history, 'back').mockImplementation(
    /**
     * Goes back one entry.
     *
     * @returns {void}
     */
    () => go(-1),
  );

  /**
   * Waits two tasks, enough for a pending go() and the work it starts.
   *
   * @returns {Promise<void>} Resolves when pending traversals have run.
   */
  const settle = async () => {
    for (let i = 0; i < 4; i += 1) await new Promise((resolve) => setTimeout(resolve, 0));
  };

  /**
   * Returns the index of the current entry.
   *
   * @returns {number} Current index.
   */
  const currentIndex = () => index;

  /**
   * Presses the device Back button and waits for the result.
   *
   * @returns {Promise<void>} Resolves after popstate and its handlers ran.
   */
  const userBack = async () => {
    go(-1);
    await settle();
  };

  return { entries, index: currentIndex, userBack, settle };
}
