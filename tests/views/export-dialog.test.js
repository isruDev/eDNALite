// tests/views/export-dialog.test.js
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.mock('../../js/db.js', () => ({
  getProject: vi.fn(),
  getSamplesByProject: vi.fn(),
  getAllProjects: vi.fn(),
  createProject: vi.fn(),
  createProjectFromSchema: vi.fn(),
  parseProject: vi.fn(),
}));

vi.mock('../../js/ui.js', () => ({
  showToast: vi.fn(),
  pickFile: vi.fn(),
}));

vi.mock('../../js/export.js', () => ({
  generateCSV: vi.fn(),
  generateSQLite: vi.fn(),
  shareOrDownload: vi.fn(),
}));

import { getProject, getSamplesByProject } from '../../js/db.js';
import { showToast } from '../../js/ui.js';
import { generateCSV, generateSQLite, shareOrDownload } from '../../js/export.js';
import { showExportDialog } from '../../js/views/export-dialog.js';

const PROJECT = { id: 'proj-1', title: 'River Study #1', templateId: 'custom', fields: [] };
const SAMPLES = [{ id: 's1', sampleId: 'S-001' }, { id: 's2', sampleId: 'S-002' }];

/**
 * Finds a dialog button by its label.
 *
 * @param {string} text - Exact button text.
 * @returns {HTMLButtonElement|undefined} The button, if the dialog shows it.
 */
function dialogButton(text) {
  return [...document.querySelectorAll('.modal-dialog button')].find((b) => b.textContent === text);
}

/**
 * Lets pending promise callbacks and timers of the current turn run.
 *
 * @returns {Promise<void>}
 */
function settle() {
  return new Promise((r) => setTimeout(r, 0));
}

beforeEach(() => {
  document.body.innerHTML = '<button id="export-btn">Export Data</button>';
  vi.clearAllMocks();
  getProject.mockResolvedValue(PROJECT);
  getSamplesByProject.mockResolvedValue(SAMPLES);
  generateCSV.mockReturnValue('a,b');
  generateSQLite.mockResolvedValue(new Uint8Array([1, 2]));
  shareOrDownload.mockResolvedValue('shared');
});

afterEach(() => {
  vi.useRealTimers();
});

describe('showExportDialog', () => {
  it('shows the number of samples', async () => {
    await showExportDialog('proj-1');
    expect(document.querySelector('.export-count').textContent).toBe('2 samples in this project');
  });

  it('uses the singular for one sample', async () => {
    getSamplesByProject.mockResolvedValue([SAMPLES[0]]);
    await showExportDialog('proj-1');
    expect(document.querySelector('.export-count').textContent).toBe('1 sample in this project');
  });

  it('is a labelled modal dialog', async () => {
    await showExportDialog('proj-1');
    const dialog = document.querySelector('.modal-dialog');
    expect(dialog.getAttribute('role')).toBe('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(document.getElementById(dialog.getAttribute('aria-labelledby')).textContent).toBe('Export Samples');
  });

  it('says so and shows no dialog when the project no longer exists', async () => {
    getProject.mockResolvedValue(undefined);
    await showExportDialog('gone');
    expect(document.querySelector('.modal-overlay')).toBeNull();
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('not found'), 'error');
  });

  it('shows one dialog when Export Data is tapped twice', async () => {
    await Promise.all([showExportDialog('proj-1'), showExportDialog('proj-1')]);
    expect(document.querySelectorAll('.modal-overlay')).toHaveLength(1);
  });

  it('Export CSV hands over a .csv named after the project and the local date and time, then closes', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 2, 17, 23, 30));
    await showExportDialog('proj-1');

    dialogButton('Export CSV').click();
    await settle();

    expect(generateCSV).toHaveBeenCalledWith(PROJECT, SAMPLES);
    expect(shareOrDownload).toHaveBeenCalledWith('a,b', 'River_Study_1_2026-03-17_233000.csv', 'text/csv');
    expect(document.querySelector('.modal-overlay')).toBeNull();
  });

  it('a second export on the same day gets a new file name, so the browser does not ask to download again', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 2, 17, 9, 5, 7));
    await showExportDialog('proj-1');
    dialogButton('Export SQLite').click();
    await settle();
    vi.setSystemTime(new Date(2026, 2, 17, 9, 5, 9));
    await showExportDialog('proj-1');
    dialogButton('Export SQLite').click();
    await settle();

    expect(shareOrDownload.mock.calls.map((call) => call[1]))
      .toEqual(['River_Study_1_2026-03-17_090507.db', 'River_Study_1_2026-03-17_090509.db']);
  });

  it('Export SQLite hands over a .db file, then closes', async () => {
    await showExportDialog('proj-1');

    dialogButton('Export SQLite').click();
    await settle();

    expect(generateSQLite).toHaveBeenCalledWith(PROJECT, SAMPLES);
    expect(shareOrDownload).toHaveBeenCalledWith(
      expect.any(Uint8Array), expect.stringMatching(/^River_Study_1_\d{4}-\d{2}-\d{2}_\d{6}\.db$/), 'application/x-sqlite3',
    );
    expect(document.querySelector('.modal-overlay')).toBeNull();
  });

  it('a second tap while an export runs does not export twice', async () => {
    let finishShare;
    shareOrDownload.mockReturnValue(new Promise((resolve) => { finishShare = resolve; }));
    await showExportDialog('proj-1');

    dialogButton('Export CSV').click();
    await settle();
    dialogButton('Export CSV').click();
    dialogButton('Export SQLite').click();
    finishShare();
    await settle();

    expect(shareOrDownload).toHaveBeenCalledTimes(1);
  });

  it('reports a failed export and closes', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    shareOrDownload.mockRejectedValue(new Error('share failed'));
    await showExportDialog('proj-1');

    dialogButton('Export CSV').click();
    await settle();

    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('CSV export failed'), 'error');
    expect(document.querySelector('.modal-overlay')).toBeNull();
  });

  it('reports a failed SQLite build and closes', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    generateSQLite.mockRejectedValue(new Error('wasm missing'));
    await showExportDialog('proj-1');

    dialogButton('Export SQLite').click();
    await settle();

    expect(shareOrDownload).not.toHaveBeenCalled();
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('SQLite export failed'), 'error');
    expect(document.querySelector('.modal-overlay')).toBeNull();
  });
});

/**
 * Returns the heading of the open choice dialog.
 *
 * @returns {string|undefined} The title text, or undefined when no choice dialog shows.
 */
const dialogTitle = () => document.getElementById('choice-dialog-title')?.textContent;

/**
 * Returns the labels of the buttons in the open dialog, top to bottom.
 *
 * @returns {string[]} Button labels.
 */
const buttonLabels = () => [...document.querySelectorAll('.modal-dialog button')].map((b) => b.textContent);

/**
 * Taps an export button and waits for the export to finish.
 *
 * @param {string} label - Export button label.
 * @returns {Promise<void>}
 */
async function exportWith(label) {
  await showExportDialog('proj-1');
  dialogButton(label).click();
  await settle();
}

/** Buttons of the "Did the file save?" question, top to bottom. */
const QUESTION_BUTTONS = ['Try again', 'Yes, it saved', 'Not now'];

describe('export that ends in a download (#49)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 2, 17, 10, 0));
  });

  it('a plain CSV download asks if the file saved and says nothing is saved yet', async () => {
    shareOrDownload.mockResolvedValue('downloaded');

    await exportWith('Export CSV');

    expect(document.getElementById('export-dialog-title')).toBeNull();
    expect(dialogTitle()).toBe('Did the CSV file save?');
    expect(buttonLabels()).toEqual(QUESTION_BUTTONS);
    expect(document.querySelector('.modal-dialog').textContent)
      .toContain('Its name starts with River_Study_1_2026-03-17_100000.');
    expect(document.querySelector('.choice-dialog-name')).toBeNull();
    expect(showToast).not.toHaveBeenCalled();
  });

  it('Yes, it saved says so without a file name', async () => {
    shareOrDownload.mockResolvedValue('downloaded');
    await exportWith('Export CSV');

    dialogButton('Yes, it saved').click();
    await settle();

    expect(document.querySelector('.modal-overlay')).toBeNull();
    expect(showToast).toHaveBeenCalledWith('CSV file saved.');
    expect(showToast).toHaveBeenCalledTimes(1);
  });

  it('Not now closes and says nothing', async () => {
    shareOrDownload.mockResolvedValue('downloaded');
    await exportWith('Export SQLite');

    dialogButton('Not now').click();
    await settle();

    expect(document.querySelector('.modal-overlay')).toBeNull();
    expect(showToast).not.toHaveBeenCalled();
  });

  it('Escape is not a yes', async () => {
    shareOrDownload.mockResolvedValue('downloaded');
    await exportWith('Export CSV');

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await settle();

    expect(document.querySelector('.modal-overlay')).toBeNull();
    expect(showToast).not.toHaveBeenCalled();
  });

  it('Try again exports the same format again under a new name, then asks again', async () => {
    shareOrDownload.mockResolvedValue('downloaded');
    await exportWith('Export SQLite');
    expect(dialogTitle()).toBe('Did the SQLite file save?');

    vi.setSystemTime(new Date(2026, 2, 17, 10, 0, 5));
    dialogButton('Try again').click();
    await settle();

    expect(generateSQLite).toHaveBeenCalledTimes(2);
    expect(shareOrDownload.mock.calls.map((call) => call[1]))
      .toEqual(['River_Study_1_2026-03-17_100000.db', 'River_Study_1_2026-03-17_100005.db']);
    expect(dialogTitle()).toBe('Did the SQLite file save?');
    expect(document.querySelector('.modal-dialog').textContent)
      .toContain('Its name starts with River_Study_1_2026-03-17_100005.');

    dialogButton('Yes, it saved').click();
    await settle();
    expect(showToast).toHaveBeenCalledWith('SQLite file saved.');
  });

  it('a Try again that the share sheet takes ends the question', async () => {
    shareOrDownload.mockResolvedValueOnce('downloaded').mockResolvedValueOnce('shared');
    await exportWith('Export CSV');

    dialogButton('Try again').click();
    await settle();

    expect(document.querySelector('.modal-overlay')).toBeNull();
    expect(showToast).not.toHaveBeenCalled();
  });

  it('a Try again that fails is reported and ends the question', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    shareOrDownload.mockResolvedValueOnce('downloaded').mockRejectedValueOnce(new Error('download failed'));
    await exportWith('Export CSV');

    dialogButton('Try again').click();
    await settle();

    expect(document.querySelector('.modal-overlay')).toBeNull();
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('CSV export failed'), 'error');
  });

  it('a refused SQLite share that was downloaded asks, and offers the CSV', async () => {
    shareOrDownload.mockResolvedValue('refused-downloaded');

    await exportWith('Export SQLite');

    expect(document.querySelectorAll('.modal-overlay')).toHaveLength(1);
    expect(dialogTitle()).toBe('Did the SQLite file save?');
    expect(document.querySelector('.choice-dialog-name')).toBeNull();
    expect(document.querySelector('.modal-dialog').textContent)
      .toContain("This phone can't share .db files. The CSV has the same data and can be shared.");
    expect(buttonLabels()).toEqual(['Try again', 'Yes, it saved', 'Share as CSV instead', 'Not now']);
    expect(document.querySelector('.modal-dialog').textContent).not.toContain('Saved to Downloads');
    expect(showToast).not.toHaveBeenCalled();
  });

  it('Share as CSV instead hands over the CSV built the same way as Export CSV', async () => {
    shareOrDownload.mockResolvedValueOnce('refused-downloaded').mockResolvedValueOnce('shared');
    await exportWith('Export SQLite');

    dialogButton('Share as CSV instead').click();
    await settle();

    expect(generateCSV).toHaveBeenCalledWith(PROJECT, SAMPLES);
    expect(shareOrDownload).toHaveBeenLastCalledWith('a,b', 'River_Study_1_2026-03-17_100000.csv', 'text/csv');
    expect(document.querySelector('.modal-overlay')).toBeNull();
    expect(showToast).not.toHaveBeenCalled();
  });

  it('a CSV from Share as CSV instead that downloads asks about the CSV', async () => {
    shareOrDownload.mockResolvedValueOnce('refused-downloaded').mockResolvedValueOnce('downloaded');
    await exportWith('Export SQLite');

    dialogButton('Share as CSV instead').click();
    await settle();

    expect(dialogTitle()).toBe('Did the CSV file save?');
    expect(buttonLabels()).toEqual(QUESTION_BUTTONS);
  });

  it('a refused CSV share that was downloaded asks, without the CSV button', async () => {
    shareOrDownload.mockResolvedValue('refused-downloaded');

    await exportWith('Export CSV');

    expect(dialogTitle()).toBe('Did the CSV file save?');
    expect(buttonLabels()).toEqual(QUESTION_BUTTONS);
  });

  it('a failed CSV share from the dialog is reported', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    shareOrDownload.mockResolvedValueOnce('refused-downloaded').mockRejectedValueOnce(new Error('share failed'));
    await exportWith('Export SQLite');

    dialogButton('Share as CSV instead').click();
    await settle();

    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('CSV export failed'), 'error');
    expect(document.querySelector('.modal-overlay')).toBeNull();
  });
});

describe('export through the share sheet (#49)', () => {
  it('a finished share closes the dialog and asks nothing', async () => {
    shareOrDownload.mockResolvedValue('shared');

    await exportWith('Export CSV');

    expect(document.querySelector('.modal-overlay')).toBeNull();
    expect(showToast).not.toHaveBeenCalled();
  });

  it('a closed share sheet says the file is not saved yet, with Try again as the main button', async () => {
    shareOrDownload.mockResolvedValue('dismissed');

    await exportWith('Export CSV');

    expect(dialogTitle()).toBe('CSV file not saved yet');
    expect(document.querySelector('.modal-dialog').textContent)
      .toContain('The share screen closed before the file was sent. Tap Try again.');
    expect(buttonLabels()).toEqual(['Try again', 'Not now']);
    expect(document.querySelector('.modal-dialog .btn-primary').textContent).toBe('Try again');
    expect(showToast).not.toHaveBeenCalled();
  });

  it('Try again shares the same format again; a finished share ends it', async () => {
    shareOrDownload.mockResolvedValueOnce('dismissed').mockResolvedValueOnce('shared');
    await exportWith('Export SQLite');

    dialogButton('Try again').click();
    await settle();

    expect(generateSQLite).toHaveBeenCalledTimes(2);
    expect(shareOrDownload).toHaveBeenCalledTimes(2);
    expect(document.querySelector('.modal-overlay')).toBeNull();
  });

  it('Try again that is closed again shows the not-saved dialog again', async () => {
    shareOrDownload.mockResolvedValue('dismissed');
    await exportWith('Export CSV');

    dialogButton('Try again').click();
    await settle();

    expect(dialogTitle()).toBe('CSV file not saved yet');
  });

  it('Try again that ends in a download asks if the file saved', async () => {
    shareOrDownload.mockResolvedValueOnce('dismissed').mockResolvedValueOnce('refused-downloaded');
    await exportWith('Export SQLite');

    dialogButton('Try again').click();
    await settle();

    expect(dialogTitle()).toBe('Did the SQLite file save?');
  });

  it('Not now closes and says nothing', async () => {
    shareOrDownload.mockResolvedValue('dismissed');
    await exportWith('Export CSV');

    dialogButton('Not now').click();
    await settle();

    expect(document.querySelector('.modal-overlay')).toBeNull();
    expect(shareOrDownload).toHaveBeenCalledTimes(1);
    expect(showToast).not.toHaveBeenCalled();
  });
});

describe('export dialog dismissal', () => {
  it('Cancel closes without exporting', async () => {
    await showExportDialog('proj-1');
    dialogButton('Cancel').click();
    expect(document.querySelector('.modal-overlay')).toBeNull();
    expect(shareOrDownload).not.toHaveBeenCalled();
  });

  it('Escape closes', async () => {
    await showExportDialog('proj-1');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(document.querySelector('.modal-overlay')).toBeNull();
  });

  it('a tap on the backdrop closes; a tap inside the dialog does not', async () => {
    await showExportDialog('proj-1');
    document.querySelector('.modal-dialog').click();
    expect(document.querySelector('.modal-overlay')).not.toBeNull();
    document.querySelector('.modal-overlay').click();
    expect(document.querySelector('.modal-overlay')).toBeNull();
  });

  it('a route change (system back) closes', async () => {
    await showExportDialog('proj-1');
    window.dispatchEvent(new Event('hashchange'));
    expect(document.querySelector('.modal-overlay')).toBeNull();
  });

  it('locks page scrolling while open and unlocks it on close', async () => {
    await showExportDialog('proj-1');
    expect(document.body.classList.contains('modal-open')).toBe(true);
    dialogButton('Cancel').click();
    expect(document.body.classList.contains('modal-open')).toBe(false);
  });

  it('moves focus into the dialog and returns it to the opener on close', async () => {
    const opener = document.getElementById('export-btn');
    opener.focus();
    await showExportDialog('proj-1');
    expect(document.querySelector('.modal-dialog').contains(document.activeElement)).toBe(true);

    dialogButton('Cancel').click();

    expect(document.activeElement).toBe(opener);
  });
});
