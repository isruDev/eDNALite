// UI side of the reserved pipe rule (js/reserved-pipe.js): one guard for every
// text field of the app, including fields rendered later.
//
// - A capture-phase `input` listener on the document replaces "|" and "｜"
//   with "/" before any field's own listener runs. Typing, soft-keyboard
//   symbol keys, paste, drop, autocorrect, text replacement, dictation, and
//   autofill all fire `input`, so one listener covers every route.
// - During an IME composition (Gboard's underlined word, CJK input) nothing is
//   changed; the field is cleaned at compositionend.
// - A message says what happened. It stays at least PIPE_NOTICE_MIN_MS, then
//   goes on the next keystroke in that field; leaving the field removes it at
//   once. The page scrolls so the field and the message are above the keyboard
//   (js/keep-in-view.js). Android phones also vibrate.
// - The message is an overlay: absolutely positioned just above the field
//   (over the field's own label), so showing or hiding it never moves any
//   other element. A Save button under the field cannot jump away from a
//   finger that is tapping it when the message goes on focusout. Only when
//   there is no room above the field in the visible area does it go below.
// - The `value` setter of inputs and textareas is wrapped, so a value set from
//   code (draft restore, scanner, defaults) is cleaned too, silently.
// `beforeinput` is not used: Android keyboards send composition text without
// beforeinput data, so only `input` sees every route.
import { sanitizePipes, hasReservedPipe } from './reserved-pipe.js';
import { keepInView, visibleArea } from './keep-in-view.js';

/** The message shown under a field after a "|" was replaced. */
export const PIPE_NOTICE_TEXT = '| is reserved by the app. Used / instead.';

/**
 * Shortest time (ms) the message stays, whatever is typed. iOS Text
 * Replacement sends the replaced text and then a space as two input events a
 * few ms apart; without this the space would hide the message at once.
 */
export const PIPE_NOTICE_MIN_MS = 4000;

/** Class of the message element (styled in css/style.css). */
export const PIPE_NOTICE_CLASS = 'pipe-notice';

/**
 * Class of the element that holds a shown message (position: relative in
 * css/style.css), so the message is positioned against it and scrolls with it.
 */
export const PIPE_NOTICE_HOST_CLASS = 'pipe-notice-host';

/** Space (CSS px) between the message and the field box. */
export const PIPE_NOTICE_GAP_PX = 2;

/** Tolerance (CSS px) for sub-pixel rounding when checking the room above a field. */
const ROOM_TOLERANCE_PX = 0.5;

/**
 * Box of an element inside its host, in CSS px (offsetTop/offsetLeft based).
 *
 * @typedef {{ top: number, left: number, width: number, height: number }} HostBox
 */

/**
 * Side of the field box the message is placed on.
 *
 * @typedef {'above'|'below'} NoticeSide
 */

/**
 * Computes where the message overlay goes in its host.
 *
 * @param {HostBox} box - The field box (field or its row) inside the host.
 * @param {number} noticeHeight - Height of the message at the box's width.
 * @param {NoticeSide} side - Above or below the box.
 * @returns {{ top: number, left: number, width: number }} Position and width
 *   of the message, in CSS px inside the host.
 * @example
 * noticePlacement({ top: 100, left: 12, width: 366, height: 64 }, 24, 'above');
 * // { top: 74, left: 12, width: 366 }
 */
export function noticePlacement(box, noticeHeight, side) {
  const top = side === 'above'
    ? box.top - noticeHeight - PIPE_NOTICE_GAP_PX
    : box.top + box.height + PIPE_NOTICE_GAP_PX;
  return { top, left: box.left, width: box.width };
}

/** Vibration length (ms) on devices that support navigator.vibrate (Android). */
const VIBRATE_MS = 50;

/** Input types that hold no typed text; the guard leaves them alone. */
const NON_TEXT_TYPES = new Set([
  'checkbox', 'radio', 'file', 'hidden', 'button', 'submit', 'reset', 'image',
  'color', 'range', 'date', 'datetime-local', 'month', 'week', 'time',
]);

/** Stops the installed guard; null while no guard is installed. */
let activeUninstall = null;

/**
 * Tests whether an element is a field the user can type text into.
 *
 * @param {unknown} el - Any event target or element.
 * @returns {el is HTMLInputElement|HTMLTextAreaElement} True for textareas and
 *   text-like inputs (text, search, email, url, tel, password, number).
 */
function isTextField(el) {
  if (typeof HTMLTextAreaElement !== 'undefined' && el instanceof HTMLTextAreaElement) return true;
  return typeof HTMLInputElement !== 'undefined' && el instanceof HTMLInputElement && !NON_TEXT_TYPES.has(el.type);
}

/**
 * Tests whether an element lays its children out side by side.
 *
 * @param {Element|null} el - Element to check.
 * @returns {boolean} True for flex rows and grids.
 */
function isRowLayout(el) {
  if (!el || typeof getComputedStyle !== 'function') return false;
  const style = getComputedStyle(el);
  if (style.display.includes('grid')) return true;
  return style.display.includes('flex') && !style.flexDirection.startsWith('column');
}

/**
 * Finds the box the message is placed against: the field, or the row it sits in.
 *
 * @param {HTMLInputElement|HTMLTextAreaElement} field - The field.
 * @returns {HTMLElement} The field, or its parent when that is a row layout.
 */
function fieldBox(field) {
  return isRowLayout(field.parentElement) ? /** @type {HTMLElement} */ (field.parentElement) : field;
}

/**
 * Finds the element the message goes after in the DOM.
 *
 * @param {HTMLInputElement|HTMLTextAreaElement} field - The field.
 * @returns {Element} The field box, or the last .field-error directly after it.
 * @remarks Existing .field-error lines directly under the box stay first:
 * views find their own error as the next sibling of the row.
 */
function noticeAnchor(field) {
  /** @type {Element} */
  let anchor = fieldBox(field);
  while (anchor.nextElementSibling?.classList.contains('field-error')) anchor = anchor.nextElementSibling;
  return anchor;
}

/**
 * Reads an element's box inside its offset parent.
 *
 * @param {HTMLElement} el - The element.
 * @returns {HostBox} offsetTop, offsetLeft, offsetWidth, and offsetHeight.
 */
function hostBox(el) {
  return { top: el.offsetTop, left: el.offsetLeft, width: el.offsetWidth, height: el.offsetHeight };
}

/**
 * Vibrates briefly where the device supports it.
 *
 * @param {Navigator} nav - The navigator.
 * @returns {void}
 * @remarks iOS has no navigator.vibrate; a browser may also refuse or throw.
 * Neither is an error here.
 */
function buzz(nav) {
  if (typeof nav?.vibrate !== 'function') return;
  try {
    nav.vibrate(VIBRATE_MS);
  } catch {
    // Vibration is a hint only.
  }
}

/**
 * Wraps the `value` setter of a field prototype so every value set from code
 * is cleaned.
 *
 * @param {object} proto - HTMLInputElement.prototype or HTMLTextAreaElement.prototype.
 * @returns {() => void} Restores the original setter.
 */
function wrapValueSetter(proto) {
  const original = Object.getOwnPropertyDescriptor(proto, 'value');
  if (!original?.set || !original.configurable) return () => {};
  Object.defineProperty(proto, 'value', {
    ...original,
    /**
     * Writes the value with reserved pipes as "/" for text fields.
     *
     * @param {unknown} value - Value being assigned.
     * @returns {void}
     */
    set(value) {
      original.set.call(this, isTextField(this) ? sanitizePipes(value) : value);
    },
  });
  return () => Object.defineProperty(proto, 'value', original);
}

/**
 * Replaces reserved pipes in a field's value, keeping the caret and selection.
 *
 * @param {HTMLInputElement|HTMLTextAreaElement} field - The field.
 * @returns {boolean} True when something was replaced.
 * @remarks Each reserved pipe and "/" are one UTF-16 code unit, so the
 * selection indexes stay valid: the caret stays right after the replaced
 * character. Some input types (email, number) have no selection API; their
 * caret moves to the end.
 */
function cleanField(field) {
  if (!hasReservedPipe(field.value)) return false;
  let start = null;
  let end = null;
  let direction;
  try {
    start = field.selectionStart;
    end = field.selectionEnd;
    direction = field.selectionDirection ?? undefined;
  } catch {
    start = null;
  }
  field.value = sanitizePipes(field.value);
  if (start !== null && end !== null) {
    try {
      field.setSelectionRange(start, end, direction);
    } catch {
      // No selection API for this input type.
    }
  }
  return true;
}

/**
 * Starts the reserved pipe guard on a document.
 *
 * @param {{ doc?: Document, win?: Window & typeof globalThis }} [options] - Document
 *   whose fields are guarded (default `document`) and its window (default `window`).
 * @returns {() => void} Stops the guard, removes shown messages, and restores
 *   the value setters. A second install while one is active returns a no-op.
 * @remarks Listeners run in the capture phase, so a view's own `input`
 * listener (validation, the +/- button, unsaved-input tracking) reads the
 * cleaned value.
 * @example
 * installPipeGuard(); // once, at app start
 */
export function installPipeGuard({ doc = document, win = window } = {}) {
  if (activeUninstall) return () => {};

  /** @type {WeakSet<Element>} Fields inside an IME composition. */
  const composing = new WeakSet();
  /** @type {Map<Element, HTMLElement>} Shown message of each field. */
  const notices = new Map();
  /** @type {WeakMap<Element, string>} Value of each field right after its pipes were replaced. */
  const cleanedValue = new WeakMap();
  /** @type {WeakMap<Element, number>} Time (Date.now) each field's message was last shown. */
  const shownAt = new WeakMap();
  /** @type {Set<HTMLElement>} Hosts this guard gave PIPE_NOTICE_HOST_CLASS. */
  const markedHosts = new Set();

  /**
   * Places a field's message in its host, above or below the field box.
   *
   * @param {HTMLInputElement|HTMLTextAreaElement} field - The field.
   * @param {HTMLElement} el - The field's message.
   * @param {NoticeSide} side - Side of the field box.
   * @returns {void}
   * @remarks The width is set first, so the measured height includes any
   * line wrap at that width.
   */
  const place = (field, el, side) => {
    const box = hostBox(fieldBox(field));
    el.style.width = `${box.width}px`;
    const { top, left, width } = noticePlacement(box, el.offsetHeight, side);
    el.style.top = `${top}px`;
    el.style.left = `${left}px`;
    el.style.width = `${width}px`;
    el.dataset.side = side;
  };

  /**
   * Places every shown message again (after a host changed size).
   *
   * @returns {void}
   */
  const placeAll = () => {
    for (const [field, el] of notices) {
      if (el.isConnected) place(/** @type {HTMLInputElement} */ (field), el, el.dataset.side === 'below' ? 'below' : 'above');
    }
  };

  /** @type {ResizeObserver|null} Watches marked hosts; null where ResizeObserver is missing. */
  const resizeWatch = typeof win.ResizeObserver === 'function' ? new win.ResizeObserver(placeAll) : null;

  /**
   * Makes a host the positioning box of its messages, unless it already is one.
   *
   * @param {HTMLElement} host - Parent of the field box.
   * @returns {void}
   * @remarks A host that is already positioned (relative, absolute, fixed,
   * sticky) is left alone: overriding its position would move it.
   */
  const markHost = (host) => {
    if (markedHosts.has(host)) return;
    const position = typeof win.getComputedStyle === 'function' ? win.getComputedStyle(host).position : '';
    if (position && position !== 'static') return;
    host.classList.add(PIPE_NOTICE_HOST_CLASS);
    markedHosts.add(host);
    resizeWatch?.observe(host);
  };

  /**
   * Removes the host mark once no shown message is left in that host.
   *
   * @param {HTMLElement|null} host - Host of a message that was removed.
   * @returns {void}
   */
  const unmarkHost = (host) => {
    if (!host || !markedHosts.has(host)) return;
    for (const el of notices.values()) if (el.parentElement === host) return;
    host.classList.remove(PIPE_NOTICE_HOST_CLASS);
    markedHosts.delete(host);
    resizeWatch?.unobserve(host);
  };

  /**
   * Removes a field's message.
   *
   * @param {Element} field - The field.
   * @returns {void}
   * @remarks The message is an overlay, so removing it moves nothing.
   */
  const hideNotice = (field) => {
    const el = notices.get(field);
    const host = el?.parentElement ?? null;
    el?.remove();
    notices.delete(field);
    cleanedValue.delete(field);
    shownAt.delete(field);
    unmarkHost(host);
  };

  /**
   * Shows (or re-announces) the message as an overlay above a field, scrolls
   * both into view, and vibrates.
   *
   * @param {HTMLInputElement|HTMLTextAreaElement} field - The field.
   * @returns {void}
   * @remarks Each call starts the minimum showing time again. The message
   * goes above the field box, over the field's label, so it never covers the
   * field or a button under it. Only when the page cannot scroll it into the
   * visible area (a field at the very top) does it go below the box.
   */
  const showNotice = (field) => {
    let el = notices.get(field);
    if (!el || !el.isConnected) {
      el = doc.createElement('p');
      el.className = PIPE_NOTICE_CLASS;
      el.setAttribute('aria-live', 'polite');
      if (field.id) el.id = `${field.id}-pipe-notice`;
      const anchor = noticeAnchor(field);
      if (anchor.parentElement) markHost(anchor.parentElement);
      anchor.after(el);
      notices.set(field, el);
    }
    el.textContent = '';
    el.textContent = PIPE_NOTICE_TEXT;
    cleanedValue.set(field, field.value);
    shownAt.set(field, Date.now());
    place(field, el, 'above');
    keepInView(el, field, win, doc);
    if (el.getBoundingClientRect().top < visibleArea(win, doc).top - ROOM_TOLERANCE_PX) {
      place(field, el, 'below');
      keepInView(field, el, win, doc);
    }
    buzz(win.navigator);
  };

  /**
   * Cleans a field after user input and shows or hides its message.
   *
   * @param {HTMLInputElement|HTMLTextAreaElement} field - The field.
   * @returns {void}
   * @remarks The message goes away only when the value changed since the
   * replacement and PIPE_NOTICE_MIN_MS have passed. Safari sends one more
   * input event right after compositionend with the value unchanged; that one
   * keeps the message too.
   */
  const afterUserInput = (field) => {
    if (cleanField(field)) {
      showNotice(field);
      return;
    }
    if (!notices.has(field) || field.value === cleanedValue.get(field)) return;
    if (Date.now() - (shownAt.get(field) ?? 0) >= PIPE_NOTICE_MIN_MS) hideNotice(field);
  };

  /**
   * Handles every input event: cleans the field unless a composition is active.
   *
   * @param {Event} event - The input event.
   * @returns {void}
   */
  const onInput = (event) => {
    const field = event.target;
    if (!isTextField(field)) return;
    if (/** @type {InputEvent} */ (event).isComposing || composing.has(field)) return;
    afterUserInput(field);
  };

  /**
   * Marks a field as composing.
   *
   * @param {Event} event - The compositionstart event.
   * @returns {void}
   */
  const onCompositionStart = (event) => {
    if (isTextField(event.target)) composing.add(event.target);
  };

  /**
   * Ends a composition and cleans the committed text.
   *
   * @param {Event} event - The compositionend event.
   * @returns {void}
   */
  const onCompositionEnd = (event) => {
    const field = event.target;
    if (!isTextField(field)) return;
    composing.delete(field);
    afterUserInput(field);
  };

  /**
   * Hides the message of the field the user leaves.
   *
   * @param {Event} event - The focusout event.
   * @returns {void}
   */
  const onFocusOut = (event) => {
    if (event.target instanceof Element) hideNotice(event.target);
  };

  doc.addEventListener('input', onInput, true);
  doc.addEventListener('compositionstart', onCompositionStart, true);
  doc.addEventListener('compositionend', onCompositionEnd, true);
  doc.addEventListener('focusout', onFocusOut, true);
  const restoreSetters = [win.HTMLInputElement?.prototype, win.HTMLTextAreaElement?.prototype]
    .filter(Boolean)
    .map((proto) => wrapValueSetter(proto));

  activeUninstall = () => {
    doc.removeEventListener('input', onInput, true);
    doc.removeEventListener('compositionstart', onCompositionStart, true);
    doc.removeEventListener('compositionend', onCompositionEnd, true);
    doc.removeEventListener('focusout', onFocusOut, true);
    restoreSetters.forEach((restore) => restore());
    for (const el of notices.values()) el.remove();
    notices.clear();
    for (const host of markedHosts) host.classList.remove(PIPE_NOTICE_HOST_CLASS);
    markedHosts.clear();
    resizeWatch?.disconnect();
    activeUninstall = null;
  };
  return activeUninstall;
}
