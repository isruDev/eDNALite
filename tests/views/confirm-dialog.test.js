// tests/views/confirm-dialog.test.js
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { confirmDestructive, CONFIRM_MIN_GAP_MS } from '../../js/views/confirm-dialog.js';
import { resetModalHistory } from '../../js/modal-history.js';
import { installFakeHistory } from '../support/fake-history.js';

/** @type {ReturnType<typeof installFakeHistory>} */
let fake;
/** @type {import('vitest').MockInstance} */
let now;

const OPTIONS = {
  title: 'Delete project?',
  message: 'Delete Creek and its 12 samples? This cannot be undone.',
  confirmLabel: 'Delete',
};

/**
 * Returns the dialog button with the given text.
 *
 * @param {string} text - Button text.
 * @returns {HTMLButtonElement|undefined} The button.
 */
function button(text) {
  return [...document.querySelectorAll('.confirm-dialog button')].find((b) => b.textContent === text);
}

beforeEach(() => {
  document.body.innerHTML = '';
  fake = installFakeHistory();
  now = vi.spyOn(Date, 'now').mockReturnValue(10_000);
});

afterEach(() => {
  resetModalHistory();
  vi.restoreAllMocks();
});

describe('confirmDestructive', () => {
  it('shows the title, the message, and Cancel before Delete', () => {
    confirmDestructive(OPTIONS);
    const dialog = document.querySelector('.confirm-dialog');
    expect(dialog.getAttribute('role')).toBe('alertdialog');
    expect(dialog.textContent).toContain('Delete project?');
    expect(dialog.textContent).toContain('Delete Creek and its 12 samples? This cannot be undone.');
    const labels = [...dialog.querySelectorAll('button')].map((b) => b.textContent);
    expect(labels).toEqual(['Cancel', 'Delete']);
  });

  it('makes Cancel the large primary button and gives it focus', () => {
    confirmDestructive(OPTIONS);
    expect(button('Cancel').classList.contains('btn-primary')).toBe(true);
    expect(button('Delete').classList.contains('btn-danger')).toBe(true);
    expect(document.activeElement).toBe(button('Cancel'));
  });

  it('Cancel resolves false and removes the dialog', async () => {
    const answer = confirmDestructive(OPTIONS);
    now.mockReturnValue(10_000 + CONFIRM_MIN_GAP_MS);
    button('Cancel').click();
    await expect(answer).resolves.toBe(false);
    expect(document.querySelector('.confirm-dialog')).toBeNull();
  });

  it('Delete resolves true once the minimum gap has passed', async () => {
    const answer = confirmDestructive(OPTIONS);
    now.mockReturnValue(10_000 + CONFIRM_MIN_GAP_MS);
    button('Delete').click();
    await expect(answer).resolves.toBe(true);
    expect(document.querySelector('.confirm-dialog')).toBeNull();
  });

  it('ignores a Delete tap that comes right after the dialog opened (double tap)', async () => {
    const settled = vi.fn();
    confirmDestructive(OPTIONS).then(settled);
    now.mockReturnValue(10_000 + CONFIRM_MIN_GAP_MS - 1);
    button('Delete').click();
    await Promise.resolve();
    expect(settled).not.toHaveBeenCalled();
    expect(document.querySelector('.confirm-dialog')).not.toBeNull();
  });

  it('a backdrop tap right after opening (second half of a double tap) keeps the dialog', async () => {
    const settled = vi.fn();
    confirmDestructive(OPTIONS).then(settled);
    now.mockReturnValue(10_000 + CONFIRM_MIN_GAP_MS - 1);
    document.querySelector('.modal-overlay').click();
    await Promise.resolve();
    expect(settled).not.toHaveBeenCalled();
    expect(document.querySelector('.confirm-dialog')).not.toBeNull();
  });

  it('a Cancel tap right after opening (second half of a double tap) keeps the dialog', async () => {
    const settled = vi.fn();
    confirmDestructive(OPTIONS).then(settled);
    now.mockReturnValue(10_000 + CONFIRM_MIN_GAP_MS - 1);
    button('Cancel').click();
    await Promise.resolve();
    expect(settled).not.toHaveBeenCalled();
    expect(document.querySelector('.confirm-dialog')).not.toBeNull();
  });

  it('a later backdrop tap resolves false', async () => {
    const answer = confirmDestructive(OPTIONS);
    now.mockReturnValue(10_000 + CONFIRM_MIN_GAP_MS);
    document.querySelector('.modal-overlay').click();
    await expect(answer).resolves.toBe(false);
  });

  it('Escape resolves false', async () => {
    const answer = confirmDestructive(OPTIONS);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await expect(answer).resolves.toBe(false);
  });

  it('the device Back button resolves false', async () => {
    const answer = confirmDestructive(OPTIONS);
    await fake.userBack();
    await expect(answer).resolves.toBe(false);
    expect(document.querySelector('.confirm-dialog')).toBeNull();
  });

  it('the minimum gap is at least 600 ms', () => {
    expect(CONFIRM_MIN_GAP_MS).toBeGreaterThanOrEqual(600);
  });
});
