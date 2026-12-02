// tests/views/file-handover.test.js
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

vi.mock('../../js/photo.js', () => ({
  savePhotoToDevice: vi.fn(),
}));

import { showToast } from '../../js/ui.js';
import { savePhotoToDevice } from '../../js/photo.js';
import { SHARE_OUTCOME } from '../../js/file-share.js';
import { showFileDialog, reportHandover, savePhotoOrAsk } from '../../js/views/file-handover.js';

const PHOTO = new File(['data'], 'Lake_S-1.jpg', { type: 'image/jpeg' });

/**
 * Finds a button in the open file dialog by its label.
 *
 * @param {string} text - Exact button text.
 * @returns {HTMLButtonElement|undefined} The button, if the dialog shows it.
 */
function dialogButton(text) {
  return [...document.querySelectorAll('.modal-dialog button')].find((b) => b.textContent === text);
}

/**
 * Lets pending promise callbacks of the current turn run.
 *
 * @returns {Promise<void>}
 */
function settle() {
  return new Promise((r) => setTimeout(r, 0));
}

beforeEach(() => {
  document.body.innerHTML = '<button id="opener">Open</button>';
  vi.clearAllMocks();
});

describe('showFileDialog', () => {
  it('is a labelled modal dialog with the title, the file name, and the message', () => {
    showFileDialog({ title: 'Saved to Downloads', fileName: 'Lake.db', message: 'Some text.', closeLabel: 'Done' });

    const dialog = document.querySelector('.modal-dialog');
    expect(dialog.getAttribute('role')).toBe('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(document.getElementById(dialog.getAttribute('aria-labelledby')).textContent).toBe('Saved to Downloads');
    expect(dialog.querySelector('.choice-dialog-name').textContent).toBe('Lake.db');
    expect(dialog.textContent).toContain('Some text.');
  });

  it('shows only the close button when there is no action', () => {
    showFileDialog({ title: 'T', fileName: 'f', message: 'm', closeLabel: 'Done' });
    expect([...document.querySelectorAll('.modal-dialog button')].map((b) => b.textContent)).toEqual(['Done']);
    expect(dialogButton('Done').className).toBe('btn-primary');
  });

  it('shows the action as the primary button above the close button', () => {
    showFileDialog({
      title: 'T', fileName: 'f', message: 'm', closeLabel: 'Done',
      action: { label: 'Share as CSV instead', run: vi.fn() },
    });
    const buttons = [...document.querySelectorAll('.modal-dialog button')];
    expect(buttons.map((b) => b.textContent)).toEqual(['Share as CSV instead', 'Done']);
    expect(buttons.map((b) => b.className)).toEqual(['btn-primary', 'btn-secondary']);
  });

  it('stays open until the close button is tapped, then resolves without acting', async () => {
    const closed = showFileDialog({ title: 'T', fileName: 'f', message: 'm', closeLabel: 'Done' });
    await settle();
    expect(document.querySelector('.modal-overlay')).not.toBeNull();

    dialogButton('Done').click();

    await expect(closed).resolves.toEqual({ acted: false });
    expect(document.querySelector('.modal-overlay')).toBeNull();
  });

  it('runs the action inside the tap, after the dialog is gone, and resolves with its result', async () => {
    let openDuringRun = null;
    const run = vi.fn(() => {
      openDuringRun = document.querySelector('.modal-overlay') !== null;
      return Promise.resolve('shared');
    });
    const closed = showFileDialog({ title: 'T', fileName: 'f', message: 'm', closeLabel: 'Done', action: { label: 'Go', run } });

    dialogButton('Go').click();

    expect(run).toHaveBeenCalledTimes(1);
    expect(openDuringRun).toBe(false);
    await expect(closed).resolves.toEqual({ acted: true, result: 'shared' });
  });

  it('rejects with the action error', async () => {
    const failure = new Error('boom');
    const closed = showFileDialog({
      title: 'T', fileName: 'f', message: 'm', closeLabel: 'Done', action: { label: 'Go', run: () => Promise.reject(failure) },
    });
    dialogButton('Go').click();
    await expect(closed).rejects.toBe(failure);
  });

  it.each([
    ['Escape', () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))],
    ['a tap on the backdrop', () => document.querySelector('.modal-overlay').click()],
    ['a route change (system back)', () => window.dispatchEvent(new Event('hashchange'))],
  ])('%s closes it without acting', async (_case, dismiss) => {
    const run = vi.fn();
    const closed = showFileDialog({ title: 'T', fileName: 'f', message: 'm', closeLabel: 'Done', action: { label: 'Go', run } });
    dismiss();
    await expect(closed).resolves.toEqual({ acted: false });
    expect(run).not.toHaveBeenCalled();
    expect(document.querySelector('.modal-overlay')).toBeNull();
  });

  it('moves focus into the dialog and returns it to the opener on close', () => {
    const opener = document.getElementById('opener');
    opener.focus();
    showFileDialog({ title: 'T', fileName: 'f', message: 'm', closeLabel: 'Done' });
    expect(document.querySelector('.modal-dialog').contains(document.activeElement)).toBe(true);
    dialogButton('Done').click();
    expect(document.activeElement).toBe(opener);
  });
});

describe('reportHandover', () => {
  it.each([SHARE_OUTCOME.SHARED, SHARE_OUTCOME.DISMISSED])('says nothing after %s', async (outcome) => {
    await reportHandover(outcome, 'Lake.csv', { refusedMessage: 'm' });
    expect(showToast).not.toHaveBeenCalled();
    expect(document.querySelector('.modal-overlay')).toBeNull();
  });

  it('names the file in a toast after a plain download', async () => {
    await reportHandover(SHARE_OUTCOME.DOWNLOADED, 'Lake.csv', { refusedMessage: 'm' });
    expect(showToast).toHaveBeenCalledWith('Saved to Downloads: Lake.csv');
    expect(document.querySelector('.modal-overlay')).toBeNull();
  });

  it('shows a dialog that stays until tapped after a refused share was downloaded', async () => {
    const done = reportHandover(SHARE_OUTCOME.REFUSED_DOWNLOADED, 'Lake.db', { refusedMessage: 'Why it happened.' });
    await settle();

    expect(document.getElementById('choice-dialog-title').textContent).toBe('Saved to Downloads');
    expect(document.querySelector('.choice-dialog-name').textContent).toBe('Lake.db');
    expect(document.querySelector('.modal-dialog').textContent).toContain('Why it happened.');
    expect(showToast).not.toHaveBeenCalled();

    dialogButton('Done').click();
    await done;
    expect(document.querySelector('.modal-overlay')).toBeNull();
  });

  it('offers the action in the refused dialog', async () => {
    const run = vi.fn().mockResolvedValue(undefined);
    reportHandover(SHARE_OUTCOME.REFUSED_DOWNLOADED, 'Lake.db', {
      refusedMessage: 'm', action: { label: 'Share as CSV instead', run },
    });
    dialogButton('Share as CSV instead').click();
    expect(run).toHaveBeenCalledTimes(1);
  });
});

describe('savePhotoOrAsk', () => {
  it('saves through the share sheet first, without the download fallback', async () => {
    savePhotoToDevice.mockResolvedValue(SHARE_OUTCOME.SHARED);
    await expect(savePhotoOrAsk(PHOTO)).resolves.toBe(true);
    expect(savePhotoToDevice).toHaveBeenCalledWith(PHOTO, { downloadIfRefused: false });
    expect(document.querySelector('.modal-overlay')).toBeNull();
  });

  it.each([SHARE_OUTCOME.DOWNLOADED, SHARE_OUTCOME.DISMISSED])('counts %s as saved', async (outcome) => {
    savePhotoToDevice.mockResolvedValue(outcome);
    await expect(savePhotoOrAsk(PHOTO)).resolves.toBe(true);
  });

  it('asks for a tap when the share is refused, and Save photo tries again with the fallback', async () => {
    savePhotoToDevice.mockResolvedValueOnce(SHARE_OUTCOME.REFUSED).mockResolvedValueOnce(SHARE_OUTCOME.SHARED);
    const saved = savePhotoOrAsk(PHOTO);
    await settle();

    expect(document.getElementById('choice-dialog-title').textContent).toBe('Save the photo to this phone');
    expect(document.querySelector('.choice-dialog-name').textContent).toBe('Lake_S-1.jpg');
    expect(document.querySelector('.modal-dialog p:not(.choice-dialog-name)').textContent).not.toMatch(/storage/i);
    expect([...document.querySelectorAll('.modal-dialog button')].map((b) => b.textContent)).toEqual(['Save photo', 'Not now']);

    dialogButton('Save photo').click();

    expect(savePhotoToDevice).toHaveBeenLastCalledWith(PHOTO);
    await expect(saved).resolves.toBe(true);
  });

  it('reports not saved when the user taps Not now', async () => {
    savePhotoToDevice.mockResolvedValue(SHARE_OUTCOME.REFUSED);
    const saved = savePhotoOrAsk(PHOTO);
    await settle();
    dialogButton('Not now').click();
    await expect(saved).resolves.toBe(false);
    expect(savePhotoToDevice).toHaveBeenCalledTimes(1);
  });

  it('rejects when the share fails for another reason', async () => {
    const failure = new DOMException('Share target failed', 'DataError');
    savePhotoToDevice.mockRejectedValue(failure);
    await expect(savePhotoOrAsk(PHOTO)).rejects.toBe(failure);
  });
});
