// tests/views/unsaved-guard.test.js
import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('../../js/db.js', () => ({
  getAllProjects: vi.fn(),
  createProject: vi.fn(),
  createProjectFromSchema: vi.fn(),
  parseProject: vi.fn(),
}));

vi.mock('../../js/ui.js', () => ({
  showToast: vi.fn(),
  pickFile: vi.fn(),
}));

vi.mock('../../js/modal-history.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    /**
     * Records the route and opens it at once, as when no history work is queued.
     *
     * @param {string} hash - Target hash.
     * @returns {void}
     */
    goToRoute: vi.fn((hash) => { window.location.hash = hash; }),
  };
});

import { guardForm, releaseForm, confirmLeave, confirmReload, allowRouteChange, guardFormState, readFormDraft } from '../../js/views/unsaved-guard.js';
import { goToRoute } from '../../js/modal-history.js';
import { saveDraft } from '../../js/form-draft.js';
import { hasUnsavedInput, registerUnsavedInputCheck } from '../../js/unsaved-input.js';

/**
 * Waits for the discard question and taps one of its buttons.
 *
 * @param {string} label - 'Keep editing' or 'Discard'.
 * @returns {Promise<void>} Resolves after the tap.
 */
async function answer(label) {
  let button;
  await vi.waitFor(() => {
    button = [...document.querySelectorAll('.modal-dialog button')].find((b) => b.textContent === label);
    expect(button).toBeDefined();
  });
  button.click();
}

/**
 * Builds a guard whose form has unsaved input or not.
 *
 * @param {boolean} dirty - What the form check returns.
 * @returns {import('../../js/views/unsaved-guard.js').FormGuard} The guard, with spies.
 */
function formGuard(dirty) {
  return {
    check: vi.fn(() => dirty),
    saveDraft: vi.fn(),
    discard: vi.fn(),
    title: 'Discard this sample?',
    message: 'Your entries will be lost.',
  };
}

beforeEach(() => {
  document.body.innerHTML = '';
  releaseForm();
  window.location.hash = '#/project/p1/scan';
});

describe('confirmLeave', () => {
  it('lets the user leave at once when no form is guarded', async () => {
    await expect(confirmLeave()).resolves.toBe(true);
    expect(document.querySelector('.modal-overlay')).toBeNull();
  });

  it('lets the user leave at once when the form has no unsaved input', async () => {
    const guard = formGuard(false);
    guardForm(guard);
    await expect(confirmLeave()).resolves.toBe(true);
    expect(document.querySelector('.modal-overlay')).toBeNull();
    expect(guard.discard).toHaveBeenCalledTimes(1);
  });

  it('asks first, with Keep editing as the primary button', async () => {
    guardForm(formGuard(true));
    const leaving = confirmLeave();
    await vi.waitFor(() => expect(document.getElementById('choice-dialog-title')?.textContent).toBe('Discard this sample?'));
    expect(document.querySelector('.modal-dialog').textContent).toContain('Your entries will be lost.');
    expect([...document.querySelectorAll('.modal-dialog button')].map((b) => [b.textContent, b.className]))
      .toEqual([['Keep editing', 'btn-primary'], ['Discard', 'btn-secondary']]);
    await answer('Keep editing');
    await expect(leaving).resolves.toBe(false);
  });

  it('Keep editing keeps the form guarded; Escape counts as Keep editing', async () => {
    const guard = formGuard(true);
    guardForm(guard);
    const first = confirmLeave();
    await answer('Keep editing');
    await expect(first).resolves.toBe(false);

    const second = confirmLeave();
    await vi.waitFor(() => expect(document.querySelector('.modal-dialog')).not.toBeNull());
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await expect(second).resolves.toBe(false);
    expect(guard.discard).not.toHaveBeenCalled();
  });

  it('Discard drops the form and releases the guard', async () => {
    const guard = formGuard(true);
    guardForm(guard);
    const leaving = confirmLeave();
    await answer('Discard');
    await expect(leaving).resolves.toBe(true);
    expect(guard.discard).toHaveBeenCalledTimes(1);
    await expect(confirmLeave()).resolves.toBe(true);
    expect(guard.check).toHaveBeenCalledTimes(1);
  });
});

describe('Discard on the form button, then the route change', () => {
  it('the form counts as unsaved until the route changes, so an update reload lands on the new route', async () => {
    const guard = formGuard(true);
    guardForm(guard);
    const leaving = confirmLeave();
    await answer('Discard');
    await expect(leaving).resolves.toBe(true);
    expect(guard.discard).toHaveBeenCalledTimes(1);
    expect(hasUnsavedInput()).toBe(true);

    window.location.hash = '#/project/p1';
    await expect(allowRouteChange()).resolves.toBe(true);
    expect(document.querySelectorAll('.modal-dialog')).toHaveLength(0);
    expect(hasUnsavedInput()).toBe(false);
  });

  it('a page hide after Discard stores no draft', async () => {
    localStorage.clear();
    document.body.innerHTML = '<form id="f"><input id="name"></form>';
    const input = /** @type {HTMLInputElement} */ (document.getElementById('name'));
    guardFormState({
      root: document.getElementById('f'),
      read: () => ({ name: input.value }),
      baseline: { name: '' },
      title: 'Discard this sample?',
      message: 'Your entries will be lost.',
    });
    input.value = 'Pond';
    const leaving = confirmLeave();
    await answer('Discard');
    await leaving;
    window.dispatchEvent(new Event('pagehide'));
    expect(readFormDraft()).toBeNull();
  });
});

describe('the shared unsaved-input registry', () => {
  it('counts a guarded form with unsaved input until the form is released', () => {
    const guard = formGuard(true);
    guardForm(guard);
    expect(hasUnsavedInput()).toBe(true);
    releaseForm(guard);
    expect(hasUnsavedInput()).toBe(false);
  });
});

describe('confirmReload ("Reload now" on the "Update ready" banner)', () => {
  it('reloads at once when nothing is unsaved', async () => {
    guardForm(formGuard(false));
    await expect(confirmReload()).resolves.toBe(true);
    expect(document.querySelector('.modal-overlay')).toBeNull();
  });

  it('asks the discard question first, with Keep editing as the primary button', async () => {
    guardForm(formGuard(true));
    const result = confirmReload();
    await vi.waitFor(() => expect(document.querySelector('.modal-dialog')).not.toBeNull());
    expect(document.querySelector('.modal-dialog h2').textContent).toBe('Discard this sample?');
    expect(document.querySelector('.modal-dialog').textContent).toContain('Your entries will be lost.');
    expect(document.querySelector('.modal-dialog .btn-primary').textContent).toBe('Keep editing');
    await answer('Keep editing');
    await expect(result).resolves.toBe(false);
  });

  it('Keep editing keeps the form guarded and its entries', async () => {
    const guard = formGuard(true);
    guardForm(guard);
    const result = confirmReload();
    await answer('Keep editing');
    await expect(result).resolves.toBe(false);
    expect(guard.discard).not.toHaveBeenCalled();
    expect(hasUnsavedInput()).toBe(true);
  });

  it('Discard allows the reload, drops the draft and releases the guard', async () => {
    const guard = formGuard(true);
    guardForm(guard);
    const result = confirmReload();
    await answer('Discard');
    await expect(result).resolves.toBe(true);
    expect(guard.discard).toHaveBeenCalledTimes(1);
    expect(hasUnsavedInput()).toBe(false);
  });

  it('after Discard, the reload finds no draft, so the form does not come back', async () => {
    localStorage.clear();
    document.body.innerHTML = '<form id="f"><input id="name"></form>';
    const input = /** @type {HTMLInputElement} */ (document.getElementById('name'));
    guardFormState({
      root: document.getElementById('f'),
      read: () => ({ name: input.value }),
      baseline: { name: '' },
      title: 'Discard this sample?',
      message: 'Your entries will be lost.',
    });
    input.value = 'held form';
    const result = confirmReload();
    await answer('Discard');
    await expect(result).resolves.toBe(true);
    window.dispatchEvent(new Event('pagehide'));
    expect(readFormDraft()).toBeNull();
  });

  it('Keep editing after the question keeps the draft stored', async () => {
    localStorage.clear();
    document.body.innerHTML = '<form id="f"><input id="name"></form>';
    const input = /** @type {HTMLInputElement} */ (document.getElementById('name'));
    guardFormState({
      root: document.getElementById('f'),
      read: () => ({ name: input.value }),
      baseline: { name: '' },
      title: 'Discard this sample?',
      message: 'Your entries will be lost.',
    });
    input.value = 'held form';
    const result = confirmReload();
    await answer('Keep editing');
    await expect(result).resolves.toBe(false);
    expect(readFormDraft()?.state).toEqual({ name: 'held form' });
  });

  it('asks the same question for typed input outside a guarded form', async () => {
    const unregister = registerUnsavedInputCheck(() => true);
    const result = confirmReload();
    await vi.waitFor(() => expect(document.querySelector('.modal-dialog')).not.toBeNull());
    expect(document.querySelector('.modal-dialog h2').textContent).toBe('Discard this sample?');
    expect(document.querySelector('.modal-dialog').textContent).toContain('Your entries will be lost.');
    await answer('Discard');
    await expect(result).resolves.toBe(true);
    unregister();
  });
});

describe('allowRouteChange (Android Back, browser Back, header tap)', () => {
  it('allows the guarded route itself without asking (a re-render of the form)', async () => {
    guardForm(formGuard(true));
    await expect(allowRouteChange()).resolves.toBe(true);
    expect(document.querySelector('.modal-overlay')).toBeNull();
  });

  it('Keep editing saves the draft and goes back to the form route', async () => {
    const guard = formGuard(true);
    guardForm(guard);
    window.location.hash = '#/project/p1';
    const allowed = allowRouteChange();
    await answer('Keep editing');
    await expect(allowed).resolves.toBe(false);
    expect(guard.saveDraft).toHaveBeenCalled();
    expect(window.location.hash).toBe('#/project/p1/scan');
  });

  it('Keep editing returns through goToRoute, after the dialog removes its own history entry', async () => {
    guardForm(formGuard(true));
    window.location.hash = '#/project/p1';
    const allowed = allowRouteChange();
    await answer('Keep editing');
    await allowed;
    expect(goToRoute).toHaveBeenCalledWith('#/project/p1/scan');
  });

  it('Discard lets the new route render and drops the form', async () => {
    const guard = formGuard(true);
    guardForm(guard);
    window.location.hash = '#/';
    const allowed = allowRouteChange();
    await answer('Discard');
    await expect(allowed).resolves.toBe(true);
    expect(guard.discard).toHaveBeenCalledTimes(1);
    expect(window.location.hash).toBe('#/');
  });

  it('a form with no unsaved input is released without asking', async () => {
    const guard = formGuard(false);
    guardForm(guard);
    window.location.hash = '#/';
    await expect(allowRouteChange()).resolves.toBe(true);
    expect(document.querySelector('.modal-overlay')).toBeNull();
    expect(guard.discard).toHaveBeenCalledTimes(1);
  });

  it('releaseForm with an older guard leaves the current guard in place', async () => {
    const older = formGuard(true);
    const current = formGuard(true);
    guardForm(older);
    guardForm(current);
    releaseForm(older);
    const leaving = confirmLeave();
    await answer('Discard');
    await leaving;
    expect(current.discard).toHaveBeenCalledTimes(1);
  });
});

describe('guardFormState (a form whose state is plain data)', () => {
  /**
   * Builds a form root with one text input and a state reader.
   *
   * @param {string} [value=''] - Starting value of the input.
   * @returns {{ root: HTMLFormElement, input: HTMLInputElement, read: () => { name: string } }} The form parts.
   */
  function buildForm(value = '') {
    document.body.innerHTML = '<form id="f"><input id="name"></form>';
    const root = /** @type {HTMLFormElement} */ (document.getElementById('f'));
    const input = /** @type {HTMLInputElement} */ (document.getElementById('name'));
    input.value = value;
    return { root, input, read: () => ({ name: input.value }) };
  }

  /**
   * Guards a built form with the sample question.
   *
   * @param {ReturnType<typeof buildForm>} form - The form parts.
   * @returns {ReturnType<typeof guardFormState>} The guarded form handle.
   */
  function guardBuilt(form) {
    return guardFormState({
      root: form.root,
      read: form.read,
      baseline: form.read(),
      title: 'Discard this sample?',
      message: 'Your entries will be lost.',
    });
  }

  beforeEach(() => {
    localStorage.clear();
  });

  it('stores a draft at once, so a reload of an untouched form brings it back', () => {
    guardBuilt(buildForm('Lake'));
    expect(readFormDraft()).toEqual({ state: { name: 'Lake' }, baseline: { name: 'Lake' } });
  });

  it('counts the form as unsaved only while its state differs from the baseline', () => {
    const form = buildForm('');
    guardBuilt(form);
    expect(hasUnsavedInput()).toBe(false);
    form.input.value = 'Pond';
    expect(hasUnsavedInput()).toBe(true);
    form.input.value = '';
    expect(hasUnsavedInput()).toBe(false);
  });

  it('typing updates the draft', async () => {
    const form = buildForm('');
    guardBuilt(form);
    form.input.value = 'Pond';
    form.input.dispatchEvent(new Event('input', { bubbles: true }));
    await vi.waitFor(() => expect(readFormDraft()).toEqual({ state: { name: 'Pond' }, baseline: { name: '' } }));
  });

  it('a page hide (app reload or switch) updates the draft', () => {
    const form = buildForm('');
    guardBuilt(form);
    form.input.value = 'Creek';
    window.dispatchEvent(new Event('pagehide'));
    expect(readFormDraft()).toEqual({ state: { name: 'Creek' }, baseline: { name: '' } });
  });

  it('persist() stores a change that no event reports (a new photo)', () => {
    const form = buildForm('');
    const guarded = guardBuilt(form);
    form.input.value = 'Bay';
    guarded.persist();
    expect(readFormDraft()).toEqual({ state: { name: 'Bay' }, baseline: { name: '' } });
  });

  it('saved() drops the draft and the guard; later events store nothing', async () => {
    const form = buildForm('');
    const guarded = guardBuilt(form);
    form.input.value = 'Pond';
    guarded.saved();
    expect(readFormDraft()).toBeNull();
    expect(hasUnsavedInput()).toBe(false);
    form.input.dispatchEvent(new Event('input', { bubbles: true }));
    window.dispatchEvent(new Event('pagehide'));
    await new Promise((r) => setTimeout(r, 5));
    expect(readFormDraft()).toBeNull();
  });

  it('Discard drops the draft', async () => {
    const form = buildForm('');
    guardBuilt(form);
    form.input.value = 'Pond';
    const leaving = confirmLeave();
    await answer('Discard');
    await expect(leaving).resolves.toBe(true);
    expect(readFormDraft()).toBeNull();
  });

  it('leaving an untouched form drops its draft without asking', async () => {
    guardBuilt(buildForm('Lake'));
    await expect(confirmLeave()).resolves.toBe(true);
    expect(document.querySelector('.modal-overlay')).toBeNull();
    expect(readFormDraft()).toBeNull();
  });

  it('readFormDraft ignores a damaged draft', () => {
    saveDraft(window.location.hash, 'not an object');
    expect(readFormDraft()).toBeNull();
    saveDraft(window.location.hash, { state: { name: 'x' } });
    expect(readFormDraft()).toBeNull();
  });
});
