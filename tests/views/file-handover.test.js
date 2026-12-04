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
  downloadPhoto: vi.fn(),
  sharePhoto: vi.fn(),
}));

vi.mock('../../js/platform.js', () => ({
  isIOSDevice: vi.fn(() => false),
}));

import { showToast } from '../../js/ui.js';
import { downloadPhoto, sharePhoto } from '../../js/photo.js';
import { isIOSDevice } from '../../js/platform.js';
import { SHARE_OUTCOME } from '../../js/file-share.js';
import {
  showFileDialog, reportHandover, askToSavePhoto, askIfDownloadSaved,
} from '../../js/views/file-handover.js';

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

/**
 * Lists the labels of the open dialog's buttons.
 *
 * @returns {string[]} Button texts, top to bottom.
 */
const buttonLabels = () => [...document.querySelectorAll('.modal-dialog button')].map((b) => b.textContent);

/**
 * Returns the heading of the open dialog.
 *
 * @returns {string|undefined} The title text, or undefined when no dialog shows.
 */
const dialogTitle = () => document.getElementById('choice-dialog-title')?.textContent;

describe('askIfDownloadSaved (#42, #44)', () => {
  /** Buttons of the question, top to bottom. */
  const QUESTION_BUTTONS = ['Try again', 'Yes, it saved', 'Not now'];

  it('asks plainly, with Try again as the main button, and names no exact file', async () => {
    askIfDownloadSaved({ title: 'Did the photo save?', namePrefix: 'Lake_S-1', retry: vi.fn() });
    await settle();
    expect(dialogTitle()).toBe('Did the photo save?');
    expect(buttonLabels()).toEqual(QUESTION_BUTTONS);
    expect(document.querySelector('.modal-dialog .btn-primary').textContent).toBe('Try again');
    const text = document.querySelector('.modal-dialog').textContent;
    expect(text).toContain('If you tapped Cancel, it did not save. Tap Try again.');
    expect(text).toContain('A saved file is in the Downloads folder on this phone. Its name starts with Lake_S-1.');
    expect(document.querySelector('.choice-dialog-name')).toBeNull();
  });

  it('Try again runs retry inside the tap and resolves with its result', async () => {
    const retry = vi.fn(() => 'attempt');
    const answer = askIfDownloadSaved({ title: 'T', namePrefix: 'p', retry });
    await settle();
    dialogButton('Try again').click();
    expect(retry).toHaveBeenCalledOnce();
    await expect(answer).resolves.toEqual({ value: 'retry', result: 'attempt' });
  });

  it.each([
    ['Yes, it saved', 'yes'],
    ['Not now', 'skip'],
  ])('%s resolves with %s and runs nothing', async (label, value) => {
    const retry = vi.fn();
    const answer = askIfDownloadSaved({ title: 'T', namePrefix: 'p', retry });
    await settle();
    dialogButton(label).click();
    await expect(answer).resolves.toEqual({ value });
    expect(retry).not.toHaveBeenCalled();
  });

  it('Escape is not a yes', async () => {
    const answer = askIfDownloadSaved({ title: 'T', namePrefix: 'p', retry: vi.fn() });
    await settle();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await expect(answer).resolves.toEqual({ value: 'skip' });
  });

  it('a note adds one line under the name line', async () => {
    askIfDownloadSaved({ title: 'T', namePrefix: 'Lake', retry: vi.fn(), note: 'This phone cannot share .db files.' });
    await settle();
    const lines = [...document.querySelectorAll('.modal-dialog p')].map((p) => p.textContent);
    expect(lines.slice(-2)).toEqual([
      'A saved file is in the Downloads folder on this phone. Its name starts with Lake.',
      'This phone cannot share .db files.',
    ]);
  });

  it('an other choice is a button above Not now that runs inside the tap', async () => {
    const run = vi.fn(() => 'csv attempt');
    const retry = vi.fn();
    const answer = askIfDownloadSaved({ title: 'T', namePrefix: 'p', retry, other: { label: 'Share as CSV instead', run } });
    await settle();
    expect(buttonLabels()).toEqual(['Try again', 'Yes, it saved', 'Share as CSV instead', 'Not now']);
    expect(document.querySelector('.modal-dialog .btn-primary').textContent).toBe('Try again');
    dialogButton('Share as CSV instead').click();
    expect(run).toHaveBeenCalledOnce();
    expect(retry).not.toHaveBeenCalled();
    await expect(answer).resolves.toEqual({ value: 'other', result: 'csv attempt' });
  });
});

describe('askToSavePhoto', () => {
  /** Buttons of the photo dialog, top to bottom. */
  const PHOTO_BUTTONS = ['Save to phone', 'Send / share', 'Not now'];

  /**
   * Waits for the "Did the photo save?" question and answers it.
   *
   * @param {string} label - Button to tap: 'Yes, it saved', 'Try again', or 'Not now'.
   * @returns {Promise<void>} Resolves after the tap.
   */
  const answerQuestion = async (label) => {
    await vi.waitFor(() => expect(dialogTitle()).toBe('Did the photo save?'));
    dialogButton(label).click();
    await settle();
  };

  beforeEach(() => {
    downloadPhoto.mockReset();
    sharePhoto.mockReset();
    isIOSDevice.mockReturnValue(false);
  });

  /**
   * Returns the message line of the open photo dialog.
   *
   * @returns {string} The text of the paragraph after the file name.
   */
  const dialogMessage = () => document.querySelector('.choice-dialog-name').nextElementSibling.textContent;

  it('Android: Save to phone downloads; the message does not mention Save Image', async () => {
    downloadPhoto.mockResolvedValue(SHARE_OUTCOME.DOWNLOADED);
    const saved = askToSavePhoto(PHOTO);
    await settle();
    expect(dialogMessage()).not.toContain('Save Image');
    dialogButton('Save to phone').click();
    expect(downloadPhoto).toHaveBeenCalledWith(PHOTO);
    expect(sharePhoto).not.toHaveBeenCalled();
    await answerQuestion('Yes, it saved');
    await expect(saved).resolves.toBe(true);
  });

  describe('on iOS (a download only opens a file preview)', () => {
    beforeEach(() => {
      isIOSDevice.mockReturnValue(true);
    });

    it('says to tap Save Image in the share screen', async () => {
      askToSavePhoto(PHOTO);
      await settle();
      expect(dialogMessage()).toContain('Save Image');
      expect(buttonLabels()).toEqual(PHOTO_BUTTONS);
      expect(document.querySelector('.modal-dialog .btn-primary').textContent).toBe('Save to phone');
    });

    it('Save to phone opens the share sheet inside the tap, never a download; a share counts as saved', async () => {
      sharePhoto.mockResolvedValue(SHARE_OUTCOME.SHARED);
      const saved = askToSavePhoto(PHOTO);
      await settle();
      dialogButton('Save to phone').click();
      expect(sharePhoto).toHaveBeenCalledWith(PHOTO);
      expect(downloadPhoto).not.toHaveBeenCalled();
      await expect(saved).resolves.toBe(true);
    });

    it.each([SHARE_OUTCOME.DISMISSED, SHARE_OUTCOME.REFUSED])(
      'Save to phone with a %s sheet is not saved: the dialog comes back with Save to phone as the big retry',
      async (outcome) => {
        sharePhoto.mockResolvedValueOnce(outcome).mockResolvedValueOnce(SHARE_OUTCOME.SHARED);
        const saved = askToSavePhoto(PHOTO);
        await settle();
        dialogButton('Save to phone').click();
        await vi.waitFor(() => expect(document.getElementById('choice-dialog-title')?.textContent).toBe('Photo not saved yet'));
        expect(document.querySelector('.modal-dialog .btn-primary').textContent).toBe('Save to phone');
        expect(dialogMessage()).toContain('Tap Save to phone, then Save Image.');

        dialogButton('Save to phone').click();
        await expect(saved).resolves.toBe(true);
        expect(sharePhoto).toHaveBeenCalledTimes(2);
        expect(downloadPhoto).not.toHaveBeenCalled();
      },
    );

    it('Not now after a closed sheet leaves the photo not saved', async () => {
      sharePhoto.mockResolvedValue(SHARE_OUTCOME.DISMISSED);
      const saved = askToSavePhoto(PHOTO);
      await settle();
      dialogButton('Save to phone').click();
      await vi.waitFor(() => expect(document.getElementById('choice-dialog-title')?.textContent).toBe('Photo not saved yet'));
      dialogButton('Not now').click();
      await expect(saved).resolves.toBe(false);
    });
  });

  it('asks first: nothing is shared or downloaded before a tap', async () => {
    askToSavePhoto(PHOTO);
    await settle();
    expect(document.getElementById('choice-dialog-title').textContent).toBe('Save the photo');
    expect(document.querySelector('.choice-dialog-name').textContent).toBe('Lake_S-1.jpg');
    expect(buttonLabels()).toEqual(PHOTO_BUTTONS);
    expect(downloadPhoto).not.toHaveBeenCalled();
    expect(sharePhoto).not.toHaveBeenCalled();
  });

  describe('a download gives no sign that the photo saved (#44)', () => {
    beforeEach(() => {
      downloadPhoto.mockResolvedValue(SHARE_OUTCOME.DOWNLOADED);
    });

    it('Save to phone downloads inside the tap, then asks; the photo is not saved before the answer', async () => {
      let resolved = false;
      const saved = askToSavePhoto(PHOTO);
      saved.then(() => { resolved = true; });
      await settle();
      dialogButton('Save to phone').click();
      expect(downloadPhoto).toHaveBeenCalledWith(PHOTO);
      await vi.waitFor(() => expect(dialogTitle()).toBe('Did the photo save?'));
      expect(resolved).toBe(false);
      expect(buttonLabels()).toEqual(['Try again', 'Yes, it saved', 'Not now']);
      expect(document.querySelector('.modal-dialog .btn-primary').textContent).toBe('Try again');
      expect(document.querySelector('.modal-dialog').textContent).toContain('Its name starts with Lake_S-1.');
      expect(document.querySelector('.choice-dialog-name')).toBeNull();
      expect(document.querySelector('.modal-dialog').textContent).not.toContain('Lake_S-1.jpg');
    });

    it('Yes, it saved counts the photo as saved', async () => {
      const saved = askToSavePhoto(PHOTO);
      await settle();
      dialogButton('Save to phone').click();
      await answerQuestion('Yes, it saved');
      await expect(saved).resolves.toBe(true);
      expect(document.querySelector('.modal-overlay')).toBeNull();
    });

    it('Not now leaves the photo not saved', async () => {
      const saved = askToSavePhoto(PHOTO);
      await settle();
      dialogButton('Save to phone').click();
      await answerQuestion('Not now');
      await expect(saved).resolves.toBe(false);
    });

    it('Try again downloads again inside the tap, then asks again', async () => {
      const saved = askToSavePhoto(PHOTO);
      await settle();
      dialogButton('Save to phone').click();
      await answerQuestion('Try again');
      expect(downloadPhoto).toHaveBeenCalledTimes(2);
      await answerQuestion('Yes, it saved');
      await expect(saved).resolves.toBe(true);
    });

    it('Send / share that ends in a download asks too, and Try again shares again', async () => {
      sharePhoto.mockResolvedValueOnce(SHARE_OUTCOME.DOWNLOADED).mockResolvedValueOnce(SHARE_OUTCOME.SHARED);
      const saved = askToSavePhoto(PHOTO);
      await settle();
      dialogButton('Send / share').click();
      await answerQuestion('Try again');
      expect(sharePhoto).toHaveBeenCalledTimes(2);
      expect(downloadPhoto).not.toHaveBeenCalled();
      await expect(saved).resolves.toBe(true);
    });

    it('a failed Try again brings back the photo dialog as "Photo not saved yet"', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      const saved = askToSavePhoto(PHOTO);
      await settle();
      dialogButton('Save to phone').click();
      downloadPhoto.mockRejectedValueOnce(new Error('no space'));
      await answerQuestion('Try again');
      await vi.waitFor(() => expect(dialogTitle()).toBe('Photo not saved yet'));
      expect(buttonLabels()).toEqual(PHOTO_BUTTONS);
      dialogButton('Not now').click();
      await expect(saved).resolves.toBe(false);
      consoleError.mockRestore();
    });
  });

  it('Send / share counts a finished share as saved at once', async () => {
    sharePhoto.mockResolvedValue(SHARE_OUTCOME.SHARED);
    const saved = askToSavePhoto(PHOTO);
    await settle();
    dialogButton('Send / share').click();
    expect(sharePhoto).toHaveBeenCalledWith(PHOTO);
    await expect(saved).resolves.toBe(true);
  });

  it.each([
    ['a closed share sheet', () => sharePhoto.mockResolvedValueOnce(SHARE_OUTCOME.DISMISSED), 'Send / share'],
    ['a refused share', () => sharePhoto.mockResolvedValueOnce(SHARE_OUTCOME.REFUSED), 'Send / share'],
    ['a failed share', () => sharePhoto.mockRejectedValueOnce(new DOMException('x', 'DataError')), 'Send / share'],
    ['a failed download', () => downloadPhoto.mockRejectedValueOnce(new Error('no space')), 'Save to phone'],
  ])('%s is not saved: the choice comes back until the photo is saved', async (_case, arrange, label) => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    arrange();
    downloadPhoto.mockResolvedValue(SHARE_OUTCOME.DOWNLOADED);
    const saved = askToSavePhoto(PHOTO);
    await settle();
    dialogButton(label).click();
    await vi.waitFor(() => expect(document.getElementById('choice-dialog-title')?.textContent).toBe('Photo not saved yet'));
    expect(buttonLabels()).toEqual(PHOTO_BUTTONS);
    expect(document.querySelector('.choice-dialog-name').textContent).toBe('Lake_S-1.jpg');

    dialogButton('Save to phone').click();
    await answerQuestion('Yes, it saved');
    await expect(saved).resolves.toBe(true);
    consoleError.mockRestore();
  });

  it('Not now, Escape, or Back leave the photo not saved', async () => {
    const byButton = askToSavePhoto(PHOTO);
    await settle();
    dialogButton('Not now').click();
    await expect(byButton).resolves.toBe(false);

    const byEscape = askToSavePhoto(PHOTO);
    await settle();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await expect(byEscape).resolves.toBe(false);

    sharePhoto.mockResolvedValueOnce(SHARE_OUTCOME.DISMISSED);
    const afterClosedSheet = askToSavePhoto(PHOTO);
    await settle();
    dialogButton('Send / share').click();
    await vi.waitFor(() => expect(document.getElementById('choice-dialog-title')?.textContent).toBe('Photo not saved yet'));
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    await expect(afterClosedSheet).resolves.toBe(false);
    expect(downloadPhoto).not.toHaveBeenCalled();
  });
});
