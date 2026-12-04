import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.mock('../js/keep-in-view.js', () => ({
  keepInView: vi.fn(),
  visibleArea: vi.fn(() => ({ top: 0, bottom: 1000 })),
}));

import {
  installPipeGuard, noticePlacement, PIPE_NOTICE_TEXT, PIPE_NOTICE_CLASS, PIPE_NOTICE_HOST_CLASS,
  PIPE_NOTICE_MIN_MS, PIPE_NOTICE_GAP_PX,
} from '../js/pipe-guard.js';
import { keepInView, visibleArea } from '../js/keep-in-view.js';
import { renderMetadataInputs, readMetadataInputs } from '../js/views/metadata-inputs.js';

/** Native value setters, captured before any guard is installed. */
const NATIVE_SET = {
  input: Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set,
  textarea: Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set,
};

/** @type {() => void} */
let uninstall;

beforeEach(() => {
  document.body.innerHTML = '';
  uninstall = installPipeGuard();
});

afterEach(() => {
  uninstall();
  vi.useRealTimers();
  delete navigator.vibrate;
});

/**
 * Puts text into a field the way the browser does for typing or paste, then
 * fires the input event.
 *
 * @param {HTMLInputElement|HTMLTextAreaElement} field - Target field.
 * @param {string} value - New value (written through the native setter, as the browser does).
 * @param {number} caret - Caret position after the edit.
 * @param {Partial<InputEventInit>} [init] - Extra event properties.
 * @returns {void}
 */
function userInput(field, value, caret, init = {}) {
  // The browser writes typed text natively, past the guard's setter override,
  // so the test does the same: only the input handler may clean it.
  (field instanceof HTMLTextAreaElement ? NATIVE_SET.textarea : NATIVE_SET.input).call(field, value);
  field.setSelectionRange(caret, caret);
  field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', ...init }));
}

/**
 * Adds a field to the page inside a .form-field wrapper.
 *
 * @param {string} [html='<input type="text" id="f">'] - Field markup.
 * @returns {HTMLInputElement|HTMLTextAreaElement} The field.
 */
function addField(html = '<input type="text" id="f">') {
  const wrapper = document.createElement('div');
  wrapper.className = 'form-field';
  wrapper.innerHTML = html;
  document.body.appendChild(wrapper);
  return /** @type {HTMLInputElement} */ (wrapper.firstElementChild);
}

/**
 * Returns the notice shown for a field, if any.
 *
 * @returns {HTMLElement|null} The notice element.
 */
function notice() {
  return document.querySelector(`.${PIPE_NOTICE_CLASS}`);
}

describe('noticePlacement', () => {
  const box = { top: 100, left: 12, width: 366, height: 64 };

  it('puts the message just above the field box, as wide as the box', () => {
    expect(noticePlacement(box, 24, 'above')).toEqual({ top: 100 - 24 - PIPE_NOTICE_GAP_PX, left: 12, width: 366 });
  });

  it('puts the message just below the field box', () => {
    expect(noticePlacement(box, 24, 'below')).toEqual({ top: 164 + PIPE_NOTICE_GAP_PX, left: 12, width: 366 });
  });
});

describe('typing and pasting', () => {
  it('replaces "|" with "/" and keeps the caret right after it', () => {
    const field = addField();
    userInput(field, 'ab|cd', 3);
    expect(field.value).toBe('ab/cd');
    expect(field.selectionStart).toBe(3);
    expect(field.selectionEnd).toBe(3);
  });

  it('replaces several "|" and "｜" at once (paste) and keeps the caret after the pasted text', () => {
    const field = addField();
    userInput(field, 'x a | b ｜ c y', 12, { inputType: 'insertFromPaste' });
    expect(field.value).toBe('x a / b / c y');
    expect(field.selectionStart).toBe(12);
  });

  it('keeps a selection (selection replaced by text with a pipe)', () => {
    const field = addField();
    userInput(field, 'one|two', 4);
    field.setSelectionRange(0, 3);
    field.dispatchEvent(new InputEvent('input', { bubbles: true }));
    expect([field.selectionStart, field.selectionEnd]).toEqual([0, 3]);
  });

  it('covers textareas and fields added after install', () => {
    const area = addField('<textarea id="t"></textarea>');
    userInput(area, 'a|b', 2);
    expect(area.value).toBe('a/b');
  });

  it('covers the "Type the value" box of a pick list set to Other, and the value read for saving', () => {
    document.body.innerHTML = '<div id="meta"></div>';
    const meta = document.getElementById('meta');
    renderMetadataInputs(meta, [
      { key: 'filter', label: 'Filter', type: 'choice', status: 'required', options: ['A'] },
    ]);
    const select = /** @type {HTMLSelectElement} */ (meta.querySelector('select[data-field="filter"]'));
    select.value = 'Other';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    const box = /** @type {HTMLInputElement} */ (meta.querySelector('[data-other-for="filter"]'));
    userInput(box, 'Nylon|mesh', 6);
    expect(box.value).toBe('Nylon/mesh');
    expect(notice()?.textContent).toBe(PIPE_NOTICE_TEXT);
    expect(readMetadataInputs(meta).filter).toBe('Nylon/mesh');
  });

  it('covers search, email, url, and tel inputs', () => {
    for (const type of ['search', 'url', 'tel']) {
      const field = addField(`<input type="${type}" id="x-${type}">`);
      userInput(field, 'a|b', 2);
      expect(field.value, type).toBe('a/b');
    }
    const email = addField('<input type="email" id="e">');
    email.value = 'a|b@c.d';
    email.dispatchEvent(new InputEvent('input', { bubbles: true }));
    expect(email.value).toBe('a/b@c.d');
  });

  it('leaves checkboxes, files, and other non-text inputs alone', () => {
    const box = addField('<input type="checkbox" id="c" value="a|b">');
    box.dispatchEvent(new Event('input', { bubbles: true }));
    expect(box.value).toBe('a|b');
    expect(notice()).toBeNull();
  });

  it('cleans the value before the field\'s own input listener reads it', () => {
    const field = addField();
    let seen = '';
    field.addEventListener('input', () => { seen = field.value; });
    userInput(field, 'a|', 2);
    expect(seen).toBe('a/');
  });
});

describe('IME composition', () => {
  it('does not change the value during a composition', () => {
    const field = addField();
    field.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    userInput(field, 'wo|rd', 3, { isComposing: true });
    expect(field.value).toBe('wo|rd');
    expect(notice()).toBeNull();
  });

  it('skips input events marked isComposing even without compositionstart', () => {
    const field = addField();
    userInput(field, 'a|b', 2, { isComposing: true });
    expect(field.value).toBe('a|b');
  });

  it('replaces at compositionend and shows the message', () => {
    const field = addField();
    field.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    userInput(field, 'wo|rd', 5, { isComposing: true });
    field.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: 'wo|rd' }));
    expect(field.value).toBe('wo/rd');
    expect(field.selectionStart).toBe(5);
    expect(notice()?.textContent).toBe(PIPE_NOTICE_TEXT);
  });

  it('keeps the message when Safari sends its input event right after compositionend', () => {
    const field = addField();
    field.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    userInput(field, 'a|', 2, { isComposing: true });
    field.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
    field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
    expect(notice()).not.toBeNull();
  });
});

describe('message', () => {
  it('shows the exact text under the field, polite live region, warning class', () => {
    const field = addField();
    userInput(field, 'a|', 2);
    const el = notice();
    expect(el?.textContent).toBe('| is reserved by the app. Used / instead.');
    expect(el?.getAttribute('aria-live')).toBe('polite');
    expect(field.nextElementSibling).toBe(el);
  });

  it('shows one message per field, even after more pipes', () => {
    const field = addField();
    userInput(field, 'a|', 2);
    userInput(field, 'a/|', 3);
    expect(document.querySelectorAll(`.${PIPE_NOTICE_CLASS}`)).toHaveLength(1);
  });

  it('stays until the user types another character in that field, after the minimum time', () => {
    vi.useFakeTimers();
    const field = addField();
    userInput(field, 'a|', 2);
    vi.advanceTimersByTime(PIPE_NOTICE_MIN_MS);
    const other = addField('<input type="text" id="g">');
    userInput(other, 'x', 1);
    expect(notice()).not.toBeNull();
    userInput(field, 'a/b', 3);
    expect(notice()).toBeNull();
  });

  it('stays at least 4 s: an iOS text replacement and its trailing space keep it', () => {
    vi.useFakeTimers();
    expect(PIPE_NOTICE_MIN_MS).toBe(4000);
    const field = addField();
    userInput(field, 'x|y', 3, { inputType: 'insertReplacementText' });
    vi.advanceTimersByTime(30);
    userInput(field, 'x/y ', 4);
    expect(notice()).not.toBeNull();
    vi.advanceTimersByTime(PIPE_NOTICE_MIN_MS - 100);
    userInput(field, 'x/y a', 5);
    expect(notice()).not.toBeNull();
    vi.advanceTimersByTime(100);
    expect(notice()).not.toBeNull();
    userInput(field, 'x/y ab', 6);
    expect(notice()).toBeNull();
  });

  it('a new "|" starts the minimum time again', () => {
    vi.useFakeTimers();
    const field = addField();
    userInput(field, 'a|', 2);
    vi.advanceTimersByTime(3000);
    userInput(field, 'a/b|', 4);
    vi.advanceTimersByTime(3000);
    userInput(field, 'a/b/c', 5);
    expect(notice()).not.toBeNull();
    vi.advanceTimersByTime(1000);
    userInput(field, 'a/b/cd', 6);
    expect(notice()).toBeNull();
  });

  it('scrolls the message above the field and the field into the visible area', () => {
    const field = addField();
    userInput(field, 'a|', 2);
    expect(keepInView).toHaveBeenCalledWith(notice(), field, window, document);
    expect(notice()?.dataset.side).toBe('above');
  });

  it('goes under the field when there is no room above it in the visible area', () => {
    vi.mocked(visibleArea).mockReturnValueOnce({ top: 50, bottom: 1000 });
    const field = addField();
    userInput(field, 'a|', 2);
    expect(notice()?.dataset.side).toBe('below');
    expect(keepInView).toHaveBeenLastCalledWith(field, notice(), window, document);
  });

  it('is an overlay: positioned in its host, which is marked while it shows', () => {
    const field = addField();
    const host = /** @type {HTMLElement} */ (field.parentElement);
    userInput(field, 'a|', 2);
    expect(host.classList.contains(PIPE_NOTICE_HOST_CLASS)).toBe(true);
    expect(notice()?.style.top).toMatch(/px$/);
    expect(notice()?.style.left).toMatch(/px$/);
    expect(notice()?.style.width).toMatch(/px$/);
    field.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    expect(host.classList.contains(PIPE_NOTICE_HOST_CLASS)).toBe(false);
  });

  it('keeps the host marked while another field in it still shows its message', () => {
    const wrapper = addField('<input type="text" id="h1">').parentElement;
    wrapper.insertAdjacentHTML('beforeend', '<input type="text" id="h2">');
    const [a, b] = /** @type {HTMLInputElement[]} */ ([...wrapper.querySelectorAll('input')]);
    userInput(a, 'a|', 2);
    userInput(b, 'b|', 2);
    a.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    expect(wrapper.classList.contains(PIPE_NOTICE_HOST_CLASS)).toBe(true);
  });

  it('uninstall removes the host mark', () => {
    const field = addField();
    userInput(field, 'a|', 2);
    uninstall();
    expect(field.parentElement?.classList.contains(PIPE_NOTICE_HOST_CLASS)).toBe(false);
    uninstall = installPipeGuard();
  });

  it('goes away when the user leaves the field', () => {
    const field = addField();
    userInput(field, 'a|', 2);
    field.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    expect(notice()).toBeNull();
  });

  it('goes under the whole row when the field sits in a row layout', () => {
    const field = addField('<div class="field-row" style="display:flex"><input type="text" id="r"><button>x</button></div>');
    const input = /** @type {HTMLInputElement} */ (field.querySelector('input'));
    userInput(input, 'a|', 2);
    expect(field.nextElementSibling).toBe(notice());
  });

  it('goes after an existing .field-error under the row, so that code still finds its error', () => {
    const row = addField('<div class="field-row" style="display:flex"><input type="text" id="r2"></div>');
    const error = document.createElement('p');
    error.className = 'field-error';
    row.after(error);
    userInput(/** @type {HTMLInputElement} */ (row.querySelector('input')), 'a|', 2);
    expect(row.nextElementSibling).toBe(error);
    expect(error.nextElementSibling).toBe(notice());
  });

  it('is not shown when there was no pipe', () => {
    const field = addField();
    userInput(field, 'abc', 3);
    expect(notice()).toBeNull();
  });
});

describe('vibration', () => {
  it('vibrates 50 ms when the device can', () => {
    navigator.vibrate = vi.fn(() => true);
    userInput(addField(), 'a|', 2);
    expect(navigator.vibrate).toHaveBeenCalledWith(50);
  });

  it('does nothing and throws nothing without vibrate (iOS)', () => {
    delete navigator.vibrate;
    expect(() => userInput(addField(), 'a|', 2)).not.toThrow();
  });

  it('ignores a vibrate that throws', () => {
    navigator.vibrate = vi.fn(() => { throw new Error('blocked'); });
    expect(() => userInput(addField(), 'a|', 2)).not.toThrow();
  });
});

describe('works alongside other input listeners', () => {
  it('the +/- button of a number field still switches the sign of a cleaned value', async () => {
    const { renderMetadataInputs } = await import('../js/views/metadata-inputs.js');
    const container = document.createElement('div');
    document.body.appendChild(container);
    renderMetadataInputs(container, [{ key: 'reading', label: 'Reading', type: 'number', status: 'optional' }]);
    const input = /** @type {HTMLInputElement} */ (container.querySelector('[data-field="reading"]'));
    userInput(input, '5|', 2);
    expect(input.value).toBe('5/');
    container.querySelector('.btn-sign').click();
    expect(input.value).toBe('-5/');
    expect(container.querySelector('.btn-sign').getAttribute('aria-pressed')).toBe('true');
  });

  it('unsaved-input tracking still marks the form as typed into', async () => {
    const { trackTypedInput, hasUnsavedInput } = await import('../js/unsaved-input.js');
    const stop = trackTypedInput();
    const form = document.createElement('form');
    form.innerHTML = '<input type="text" id="u">';
    document.body.appendChild(form);
    const input = /** @type {HTMLInputElement} */ (form.querySelector('input'));
    userInput(input, 'a|', 2);
    expect(input.value).toBe('a/');
    expect(hasUnsavedInput()).toBe(true);
    stop();
  });
});

describe('values set from code (draft restore, scanner, defaults)', () => {
  it('writes "|" and "｜" as "/" when code sets .value, with no message', () => {
    const field = addField();
    const area = addField('<textarea id="t2"></textarea>');
    field.value = 'draft|value';
    area.value = 'notes ｜ more';
    expect(field.value).toBe('draft/value');
    expect(area.value).toBe('notes / more');
    expect(notice()).toBeNull();
  });

  it('restores the original setter on uninstall', () => {
    uninstall();
    const field = addField();
    field.value = 'a|b';
    expect(field.value).toBe('a|b');
    uninstall = installPipeGuard();
  });

  it('installing twice keeps one guard', () => {
    const again = installPipeGuard();
    const field = addField();
    let calls = 0;
    navigator.vibrate = vi.fn(() => { calls += 1; return true; });
    userInput(field, 'a|', 2);
    expect(calls).toBe(1);
    again();
  });
});
