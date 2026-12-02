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

import { guardForm, releaseForm, confirmLeave, allowRouteChange } from '../../js/views/unsaved-guard.js';
import { hasUnsavedInput } from '../../js/unsaved-input.js';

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

describe('the shared unsaved-input registry', () => {
  it('counts a guarded form with unsaved input until the form is released', () => {
    const guard = formGuard(true);
    guardForm(guard);
    expect(hasUnsavedInput()).toBe(true);
    releaseForm(guard);
    expect(hasUnsavedInput()).toBe(false);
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
