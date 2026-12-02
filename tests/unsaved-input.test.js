// The unsaved-input registry: tells the update flow whether reloading the page
// now would throw away something the user typed.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

/** @type {typeof import('../js/unsaved-input.js')} */
let registry;
/** @type {Array<() => void>} */
let cleanups;

beforeEach(async () => {
  vi.resetModules();
  registry = await import('../js/unsaved-input.js');
  cleanups = [];
  document.body.innerHTML = '<form id="f"><input id="field"></form><input id="loose">';
  window.location.hash = '#/project/new';
});

afterEach(() => {
  cleanups.forEach((cleanup) => cleanup());
  document.body.innerHTML = '';
});

/**
 * Fires the event a browser sends when the user types into an element.
 *
 * @param {string} id - Id of the element typed into.
 * @param {'input'|'change'} [type='input'] - Event type.
 * @returns {void}
 */
function typeInto(id, type = 'input') {
  document.getElementById(id).dispatchEvent(new Event(type, { bubbles: true }));
}

describe('registered checks', () => {
  it('reports no unsaved input when nothing is registered and nothing was typed', () => {
    expect(registry.hasUnsavedInput()).toBe(false);
  });

  it('reports unsaved input while a registered check says so', () => {
    let dirty = true;
    cleanups.push(registry.registerUnsavedInputCheck(() => dirty));
    expect(registry.hasUnsavedInput()).toBe(true);
    dirty = false;
    expect(registry.hasUnsavedInput()).toBe(false);
  });

  it('forgets a check once it is unregistered, and tells the listeners', () => {
    const listener = vi.fn();
    cleanups.push(registry.onUnsavedInputChange(listener));
    const unregister = registry.registerUnsavedInputCheck(() => true);

    unregister();

    expect(registry.hasUnsavedInput()).toBe(false);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('treats a check that throws as unsaved input, so typed data is never thrown away', () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    cleanups.push(() => logged.mockRestore());
    cleanups.push(registry.registerUnsavedInputCheck(() => { throw new Error('form gone'); }));
    expect(registry.hasUnsavedInput()).toBe(true);
  });

  it('stops calling a listener after it unsubscribes', () => {
    const listener = vi.fn();
    const unsubscribe = registry.onUnsavedInputChange(listener);
    unsubscribe();
    registry.markInputSaved();
    expect(listener).not.toHaveBeenCalled();
  });
});

describe('typed-input tracking', () => {
  beforeEach(() => {
    cleanups.push(registry.trackTypedInput());
  });

  it('counts typing into a form field as unsaved input', () => {
    typeInto('field');
    expect(registry.hasUnsavedInput()).toBe(true);
  });

  it('counts a changed select or checkbox in a form as unsaved input', () => {
    typeInto('field', 'change');
    expect(registry.hasUnsavedInput()).toBe(true);
  });

  it('ignores typing outside a form (search boxes, settings toggles)', () => {
    typeInto('loose');
    expect(registry.hasUnsavedInput()).toBe(false);
  });

  it('tells the listeners when the first keystroke makes the page dirty', () => {
    const listener = vi.fn();
    cleanups.push(registry.onUnsavedInputChange(listener));
    typeInto('field');
    typeInto('field');
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('clears the typed input when the screen changes, because every save leaves the form', async () => {
    const listener = vi.fn();
    cleanups.push(registry.onUnsavedInputChange(listener));
    typeInto('field');
    listener.mockClear();

    window.location.hash = '#/project/abc';
    await vi.waitFor(() => expect(listener).toHaveBeenCalledTimes(1));

    expect(registry.hasUnsavedInput()).toBe(false);
  });

  it('clears the typed input when a form reports it saved', () => {
    const listener = vi.fn();
    cleanups.push(registry.onUnsavedInputChange(listener));
    typeInto('field');

    registry.markInputSaved();

    expect(registry.hasUnsavedInput()).toBe(false);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('still reports a registered check after the typed input is cleared', () => {
    cleanups.push(registry.registerUnsavedInputCheck(() => true));
    typeInto('field');
    registry.markInputSaved();
    expect(registry.hasUnsavedInput()).toBe(true);
  });

  it('stops tracking when the returned stop function is called', () => {
    cleanups.pop()();
    typeInto('field');
    expect(registry.hasUnsavedInput()).toBe(false);
  });
});
