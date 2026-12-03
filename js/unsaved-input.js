// Registry that answers one question for the update flow: would reloading the
// page now throw away something the user typed?
//
// Two sources feed it:
// 1. Checks that views register (registerUnsavedInputCheck). A form view
//    registers one when it renders and calls the returned function when it
//    leaves, or calls markInputSaved() after a save.
// 2. A built-in tracker (trackTypedInput): any input or change event inside a
//    <form> marks the page dirty until the screen changes (hashchange) or
//    markInputSaved() is called. Every form save navigates away, so a
//    hashchange means the typed data was saved or abandoned.

/** @type {Set<() => boolean>} */
const checks = new Set();

/** @type {Set<() => void>} */
const listeners = new Set();

/** True while a form field has been typed into since the last screen change or save. */
let typed = false;

/**
 * Calls every change listener.
 *
 * @returns {void}
 * @remarks A listener that throws is logged and does not stop the others.
 */
function notifyListeners() {
  for (const listener of [...listeners]) {
    try {
      listener();
    } catch (err) {
      console.error('[unsaved-input] Listener failed:', err);
    }
  }
}

/**
 * Registers a function that reports whether a view holds unsaved input.
 *
 * @param {() => boolean} check - Returns true while the view has input that is not saved.
 *   It is called on demand (for example when an update is ready), so it must be cheap.
 * @returns {() => void} Unregisters the check and tells the listeners. Call it when
 *   the view is left or its input is saved.
 * @remarks A check that throws counts as unsaved input, so a broken check can only
 * delay a reload, never lose data.
 * @example
 * const release = registerUnsavedInputCheck(() => form.isConnected && isDirty(form));
 * // after a successful save, or when the view is left:
 * release();
 */
export function registerUnsavedInputCheck(check) {
  checks.add(check);
  return () => {
    checks.delete(check);
    notifyListeners();
  };
}

/**
 * Reports whether any form on the page holds input that a reload would lose.
 *
 * @returns {boolean} True when typed input is tracked or any registered check returns true.
 * @example
 * if (!hasUnsavedInput()) window.location.reload();
 */
export function hasUnsavedInput() {
  if (typed) return true;
  for (const check of checks) {
    try {
      if (check()) return true;
    } catch (err) {
      console.error('[unsaved-input] Check failed; treating the form as unsaved:', err);
      return true;
    }
  }
  return false;
}

/**
 * Tells the registry that the current input was saved: clears the typed-input
 * flag and asks the listeners to look again.
 *
 * @returns {void}
 * @remarks Registered checks are still asked; a view whose check stays true keeps
 * the page counted as unsaved.
 * @example
 * await saveSample(sample);
 * markInputSaved();
 */
export function markInputSaved() {
  typed = false;
  notifyListeners();
}

/**
 * Subscribes to changes of the unsaved-input state.
 *
 * @param {() => void} listener - Called after typing starts, after a save, after a
 *   screen change, and after a check is unregistered. Call hasUnsavedInput() inside it.
 * @returns {() => void} Unsubscribes the listener.
 * @example
 * const stop = onUnsavedInputChange(() => { if (!hasUnsavedInput()) reload(); });
 */
export function onUnsavedInputChange(listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Starts the built-in tracker: typing into any field inside a form marks the
 * page as holding unsaved input until the screen changes or markInputSaved().
 *
 * @param {Document} [doc=document] - Document whose form fields are watched.
 * @param {Window} [win=window] - Window whose hashchange clears the flag.
 * @returns {() => void} Stops the tracker.
 * @remarks Programmatic value changes (GPS, scanner, defaults) fire no input
 * event, so only what the user typed or picked counts.
 * @example
 * trackTypedInput(); // once, at app start
 */
export function trackTypedInput(doc = document, win = window) {
  /**
   * Marks the page dirty when the event came from a field inside a form.
   *
   * @param {Event} event - An input or change event.
   * @returns {void}
   */
  const onInput = (event) => {
    if (typed) return;
    const target = event.target;
    if (!(target instanceof Element) || !target.closest('form')) return;
    typed = true;
    notifyListeners();
  };

  /**
   * Clears the dirty flag when the user moves to another screen.
   *
   * @returns {void}
   */
  const onScreenChange = () => {
    typed = false;
    notifyListeners();
  };

  doc.addEventListener('input', onInput, true);
  doc.addEventListener('change', onInput, true);
  win.addEventListener('hashchange', onScreenChange);
  return () => {
    doc.removeEventListener('input', onInput, true);
    doc.removeEventListener('change', onInput, true);
    win.removeEventListener('hashchange', onScreenChange);
    typed = false;
  };
}
