// tests/views/choice-dialog.test.js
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

import { showChoiceDialog } from '../../js/views/choice-dialog.js';

/**
 * Finds a button in the open dialog by its label.
 *
 * @param {string} text - Exact button text.
 * @returns {HTMLButtonElement|undefined} The button, if the dialog shows it.
 */
function dialogButton(text) {
  return [...document.querySelectorAll('.modal-dialog button')].find((b) => b.textContent === text);
}

/** Choices of a discard question: keep is primary and is also the dismiss value. */
const KEEP_OR_DISCARD = {
  title: 'Discard this sample?',
  message: 'Your entries will be lost.',
  choices: [
    { label: 'Keep editing', value: 'keep', primary: true },
    { label: 'Discard', value: 'discard' },
  ],
  dismissValue: 'keep',
};

beforeEach(() => {
  document.body.innerHTML = '<button id="opener">Open</button>';
  document.body.className = '';
});

describe('showChoiceDialog', () => {
  it('is a labelled modal dialog with the title, the message, and one button per choice in order', () => {
    showChoiceDialog(KEEP_OR_DISCARD);
    const dialog = document.querySelector('.modal-overlay .modal-dialog');
    expect(dialog.getAttribute('role')).toBe('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(document.getElementById(dialog.getAttribute('aria-labelledby')).textContent).toBe('Discard this sample?');
    expect(dialog.textContent).toContain('Your entries will be lost.');
    expect([...dialog.querySelectorAll('button')].map((b) => [b.textContent, b.className]))
      .toEqual([['Keep editing', 'btn-primary'], ['Discard', 'btn-secondary']]);
    expect(dialog.querySelector('.choice-dialog-name')).toBeNull();
  });

  it('shows the file name line when one is given', () => {
    showChoiceDialog({ ...KEEP_OR_DISCARD, fileName: 'Lake_S-1.jpg' });
    expect(document.querySelector('.choice-dialog-name').textContent).toBe('Lake_S-1.jpg');
  });

  it('shows each detail line as its own paragraph after the message, before the buttons', () => {
    showChoiceDialog({ ...KEEP_OR_DISCARD, details: ['First note.', 'Second note.'] });
    const dialog = document.querySelector('.modal-dialog');
    const paragraphs = [...dialog.querySelectorAll('p')].map((p) => p.textContent);
    expect(paragraphs).toEqual(['Your entries will be lost.', 'First note.', 'Second note.']);
    expect([...dialog.querySelectorAll('.choice-dialog-detail')]).toHaveLength(2);
    expect(dialog.lastElementChild.className).toBe('modal-btn-row');
  });

  it('resolves with the tapped choice and removes the dialog', async () => {
    const pending = showChoiceDialog(KEEP_OR_DISCARD);
    dialogButton('Discard').click();
    await expect(pending).resolves.toEqual({ value: 'discard' });
    expect(document.querySelector('.modal-overlay')).toBeNull();
    expect(document.body.classList.contains('modal-open')).toBe(false);
  });

  it('Escape, the backdrop, and a route change resolve with the dismiss value', async () => {
    const byEscape = showChoiceDialog(KEEP_OR_DISCARD);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await expect(byEscape).resolves.toEqual({ value: 'keep' });

    const byBackdrop = showChoiceDialog(KEEP_OR_DISCARD);
    document.querySelector('.modal-overlay').click();
    await expect(byBackdrop).resolves.toEqual({ value: 'keep' });

    const byRoute = showChoiceDialog(KEEP_OR_DISCARD);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    await expect(byRoute).resolves.toEqual({ value: 'keep' });
    expect(document.querySelector('.modal-overlay')).toBeNull();
  });

  it('runs a choice inside the tap, after the dialog is gone, and resolves with its result', async () => {
    let dialogDuringRun = 'not run';
    const run = vi.fn(() => {
      dialogDuringRun = document.querySelector('.modal-overlay');
      return Promise.resolve('shared');
    });
    const pending = showChoiceDialog({
      title: 'Save the photo', message: 'm', dismissValue: 'skip',
      choices: [{ label: 'Send / share', value: 'share', primary: true, run }, { label: 'Not now', value: 'skip' }],
    });
    dialogButton('Send / share').click();
    expect(run).toHaveBeenCalledTimes(1);
    expect(dialogDuringRun).toBeNull();
    await expect(pending).resolves.toEqual({ value: 'share', result: 'shared' });
  });

  it('rejects with the error of a choice that fails', async () => {
    const pending = showChoiceDialog({
      title: 't', message: 'm', dismissValue: 'skip',
      choices: [{ label: 'Go', value: 'go', run: () => { throw new Error('boom'); } }],
    });
    dialogButton('Go').click();
    await expect(pending).rejects.toThrow('boom');
  });

  it('moves focus into the dialog and returns it to the opener on close', async () => {
    const opener = document.getElementById('opener');
    opener.focus();
    const pending = showChoiceDialog(KEEP_OR_DISCARD);
    expect(document.activeElement).toBe(document.querySelector('.modal-dialog'));
    dialogButton('Keep editing').click();
    await pending;
    expect(document.activeElement).toBe(opener);
  });
});
