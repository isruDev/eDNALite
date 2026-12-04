// tests/views/backup-dialogs.test.js
// More > Back up all data, and More > Restore backup.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.mock('../../js/db.js', () => ({
  getAllRecords: vi.fn(),
  planRestore: vi.fn(),
  restoreRecords: vi.fn(),
  getAllProjects: vi.fn(),
  createProject: vi.fn(),
  createProjectFromSchema: vi.fn(),
  parseProject: vi.fn(),
}));

vi.mock('../../js/ui.js', () => ({
  pickFile: vi.fn(),
  showToast: vi.fn(),
}));

vi.mock('../../js/file-share.js', async (importOriginal) => ({
  ...(await importOriginal()),
  shareOrDownloadFile: vi.fn(),
}));

vi.mock('../../js/views/home.js', () => ({ renderHome: vi.fn() }));

import { getAllRecords, planRestore, restoreRecords } from '../../js/db.js';
import { pickFile, showToast } from '../../js/ui.js';
import { shareOrDownloadFile, SHARE_OUTCOME } from '../../js/file-share.js';
import { renderHome } from '../../js/views/home.js';
import { buildBackup } from '../../js/backup.js';
import { readBackupStatus, recordNewSample } from '../../js/backup-status.js';
import { resetModalHistory } from '../../js/modal-history.js';
import {
  backUpAllData, restoreBackup, isIOSDevice, IOS_RESTORE_NOTE,
} from '../../js/views/backup-dialogs.js';
import { isInstalledApp } from '../../js/platform.js';

const T = '2026-06-01T10:00:00.000Z';
const PROJECT = { id: 'p1', title: 'Lake', templateId: 'custom', fields: [], createdAt: T, updatedAt: T };

/**
 * Builds a sample record.
 *
 * @param {string} id - Record id.
 * @param {string|null} [photoFilename] - Photo file name, or null.
 * @returns {Record<string, unknown>} The record.
 */
function sample(id, photoFilename = null) {
  return {
    id, projectId: 'p1', sampleId: `S-${id}`, scannedAt: '2026-06-01T09:00', latitude: null, longitude: null,
    gpsAccuracy: null, metadata: {}, photoFilename, editLog: [], createdAt: T, updatedAt: T,
  };
}

/** Records of a phone with one project and two samples, one with a photo. */
const RECORDS = { projects: [PROJECT], samples: [sample('s1', 'Lake_S-s1.jpg'), sample('s2')] };

/** Desktop Chrome user agent (not iOS). */
const DESKTOP_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

/** iPhone Safari user agent. */
const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

/**
 * Sets navigator.userAgent for one test.
 *
 * @param {string} ua - User agent string.
 * @returns {void}
 */
function setUserAgent(ua) {
  Object.defineProperty(window.navigator, 'userAgent', { value: ua, configurable: true });
}

/**
 * Sets whether the page runs as an iOS Home Screen app (navigator.standalone).
 *
 * @param {boolean} standalone - True for the installed app, false for a Safari tab.
 * @returns {void}
 */
function setStandalone(standalone) {
  Object.defineProperty(window.navigator, 'standalone', { value: standalone, configurable: true });
}

/**
 * Waits for queued promise callbacks and timers to run.
 *
 * @returns {Promise<void>}
 */
async function flush() {
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
}

/**
 * Reads a File as text (jsdom's File has no text()).
 *
 * @param {File} file - The file.
 * @returns {Promise<string>} Its contents.
 */
function readText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file);
  });
}

/**
 * Returns the open dialog, or null.
 *
 * @returns {HTMLElement|null} The dialog box.
 */
function dialog() {
  return document.querySelector('.modal-overlay .modal-dialog');
}

/**
 * Returns the labels of the open dialog's buttons, top to bottom.
 *
 * @returns {string[]} Button labels.
 */
function buttonLabels() {
  return [...dialog().querySelectorAll('.modal-btn-row button')].map((b) => b.textContent);
}

/**
 * Taps a button of the open dialog by its label.
 *
 * @param {string} label - Exact button text.
 * @returns {Promise<void>} Resolves after the work the tap starts has run.
 */
async function tap(label) {
  const btn = [...dialog().querySelectorAll('button')].find((b) => b.textContent === label);
  if (!btn) throw new Error(`No button "${label}" in: ${buttonLabels().join(', ')}`);
  btn.click();
  await flush();
}

/**
 * Builds a stand-in for a picked file.
 *
 * @param {string} text - File contents.
 * @param {string} [name] - File name.
 * @returns {{ name: string, text: () => Promise<string> }} File-like object.
 */
function pickedFile(text, name = 'eDNALite-backup-2026-12-03.json') {
  return { name, text: async () => text };
}

beforeEach(async () => {
  document.body.innerHTML = '<div id="toast-container"></div>';
  document.body.className = '';
  window.location.hash = '';
  // The route change fires later; let it pass before a dialog opens, or it closes it.
  await flush();
  vi.clearAllMocks();
  setUserAgent(DESKTOP_UA);
  setStandalone(false);
  getAllRecords.mockResolvedValue(RECORDS);
  shareOrDownloadFile.mockResolvedValue(SHARE_OUTCOME.SHARED);
  planRestore.mockResolvedValue({ added: 3, replaced: 0, unchanged: 0 });
  restoreRecords.mockResolvedValue({ added: 3, replaced: 0, unchanged: 0 });
});

afterEach(() => {
  document.querySelectorAll('.modal-overlay').forEach((o) => o.remove());
  resetModalHistory();
});

describe('backUpAllData', () => {
  it('says what goes into the file, with Save backup file as the main button', async () => {
    backUpAllData();
    await flush();
    expect(dialog().querySelector('h2').textContent).toBe('Back up all data');
    expect(dialog().textContent).toContain('1 project and 2 samples go into one file.');
    expect(buttonLabels()).toEqual(['Save backup file', 'Cancel']);
    expect(dialog().querySelector('.btn-primary').textContent).toBe('Save backup file');
    // The name is set at the tap; a name shown before it could be wrong.
    expect(dialog().querySelector('.choice-dialog-name')).toBeNull();
  });

  it('says plainly that photos are not in the file when a sample has one', async () => {
    backUpAllData();
    await flush();
    expect(dialog().textContent).toContain('This file has no photos. 1 sample has a photo: copy that picture from this phone yourself.');
  });

  it('says nothing about photos when no sample has one', async () => {
    getAllRecords.mockResolvedValue({ projects: [PROJECT], samples: [sample('s1')] });
    backUpAllData();
    await flush();
    expect(dialog().textContent).not.toMatch(/photo/i);
  });

  it('hands one dated backup file with every record to the share sheet, inside the tap', async () => {
    const done = backUpAllData();
    await flush();
    await tap('Save backup file');
    await done;

    expect(shareOrDownloadFile).toHaveBeenCalledOnce();
    const [file] = shareOrDownloadFile.mock.calls[0];
    expect(file.name).toMatch(/^eDNALite-backup-\d{4}-\d{2}-\d{2}-\d{6}\.json$/);
    expect(file.type).toBe('application/json');
    const data = JSON.parse(await readText(file));
    expect(data.format).toBe('ednalite-backup');
    expect(data.projects).toEqual(RECORDS.projects);
    expect(data.samples).toEqual(RECORDS.samples);
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('Backup sent'));
  });

  it('Cancel saves nothing', async () => {
    const done = backUpAllData();
    await flush();
    await tap('Cancel');
    await done;
    expect(shareOrDownloadFile).not.toHaveBeenCalled();
    expect(dialog()).toBeNull();
  });

  describe.each([SHARE_OUTCOME.DOWNLOADED, SHARE_OUTCOME.REFUSED_DOWNLOADED])(
    'a download gives no sign that the file saved (%s)',
    (outcome) => {
      beforeEach(() => {
        localStorage.clear();
        recordNewSample(new Date('2026-06-01T09:00:00.000Z'));
        shareOrDownloadFile.mockResolvedValue(outcome);
      });

      it('asks whether the file saved, with Try again as the main button, and records nothing yet', async () => {
        backUpAllData();
        await flush();
        await tap('Save backup file');

        expect(dialog().querySelector('h2').textContent).toBe('Did the backup file save?');
        expect(dialog().textContent).toContain('If you tapped Cancel, it did not save.');
        // The browser may have renamed the download ("(1)"): name no exact file.
        expect(dialog().querySelector('.choice-dialog-name')).toBeNull();
        expect(dialog().textContent).not.toMatch(/eDNALite-backup-\d/);
        expect(dialog().textContent).toContain('Its name starts with eDNALite-backup.');
        expect(buttonLabels()).toEqual(['Try again', 'Yes, it saved', 'Not now']);
        expect(dialog().querySelector('.btn-primary').textContent).toBe('Try again');
        expect(readBackupStatus()).toMatchObject({ lastBackupAt: null, samplesNotBackedUp: 1 });
        expect(showToast).not.toHaveBeenCalledWith(expect.stringContaining('Saved'));
      });

      it('Yes, it saved records the backup and says so', async () => {
        const done = backUpAllData();
        await flush();
        await tap('Save backup file');
        await tap('Yes, it saved');
        await done;

        const status = readBackupStatus();
        expect(Date.parse(status.lastBackupAt)).toBeGreaterThan(Date.now() - 60000);
        expect(status.samplesNotBackedUp).toBe(0);
        expect(showToast).toHaveBeenCalledWith('Backup saved.');
        expect(dialog()).toBeNull();
      });

      it('Try again saves the file again inside the tap, under a new name, then asks again', async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date(2026, 11, 3, 14, 15, 2));
        const done = backUpAllData();
        await flush();
        await tap('Save backup file');
        vi.setSystemTime(new Date(2026, 11, 3, 14, 15, 9));
        await tap('Try again');
        vi.useRealTimers();

        expect(shareOrDownloadFile).toHaveBeenCalledTimes(2);
        const [first, second] = shareOrDownloadFile.mock.calls.map(([f]) => f);
        expect(first.name).toBe('eDNALite-backup-2026-12-03-141502.json');
        expect(second.name).toBe('eDNALite-backup-2026-12-03-141509.json');
        expect(await readText(second)).toBe(await readText(first));
        expect(dialog().querySelector('h2').textContent).toBe('Did the backup file save?');
        expect(readBackupStatus().samplesNotBackedUp).toBe(1);

        await tap('Yes, it saved');
        await done;
        expect(readBackupStatus().samplesNotBackedUp).toBe(0);
      });

      it('Not now records no backup', async () => {
        const done = backUpAllData();
        await flush();
        await tap('Save backup file');
        await tap('Not now');
        await done;

        expect(dialog()).toBeNull();
        expect(readBackupStatus()).toMatchObject({ lastBackupAt: null, samplesNotBackedUp: 1 });
      });

      it('closing the question (Escape) records no backup', async () => {
        const done = backUpAllData();
        await flush();
        await tap('Save backup file');
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        await done;

        expect(dialog()).toBeNull();
        expect(readBackupStatus()).toMatchObject({ lastBackupAt: null, samplesNotBackedUp: 1 });
      });

      it('Try again that the phone then shares records the backup at once', async () => {
        const done = backUpAllData();
        await flush();
        await tap('Save backup file');
        shareOrDownloadFile.mockResolvedValueOnce(SHARE_OUTCOME.SHARED);
        await tap('Try again');
        await done;

        expect(dialog()).toBeNull();
        expect(readBackupStatus().samplesNotBackedUp).toBe(0);
      });
    },
  );

  it('a closed share screen asks again, and the second tap shares again', async () => {
    shareOrDownloadFile.mockResolvedValueOnce(SHARE_OUTCOME.DISMISSED);
    const done = backUpAllData();
    await flush();
    await tap('Save backup file');

    expect(dialog().querySelector('h2').textContent).toBe('Backup not saved yet');
    expect(dialog().textContent).toContain('The share screen closed before the file was sent.');
    expect(dialog().querySelector('.btn-primary').textContent).toBe('Save backup file');

    await tap('Save backup file');
    await done;
    expect(shareOrDownloadFile).toHaveBeenCalledTimes(2);
    expect(dialog()).toBeNull();
  });

  it('a failed save asks again with a storage hint', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    shareOrDownloadFile.mockRejectedValueOnce(new DOMException('fail', 'DataError'));
    backUpAllData();
    await flush();
    await tap('Save backup file');
    expect(dialog().querySelector('h2').textContent).toBe('Backup not saved yet');
    expect(dialog().textContent).toContain('free storage');
    expect(dialog().querySelector('.btn-primary').textContent).toBe('Save backup file');
  });

  it('a file the share sheet took records the backup time and clears the sample count at once', async () => {
    localStorage.clear();
    recordNewSample(new Date('2026-06-01T09:00:00.000Z'));
    shareOrDownloadFile.mockResolvedValue(SHARE_OUTCOME.SHARED);
    const done = backUpAllData();
    await flush();
    await tap('Save backup file');
    await done;
    const status = readBackupStatus();
    expect(Date.parse(status.lastBackupAt)).toBeGreaterThan(Date.now() - 60000);
    expect(status.samplesNotBackedUp).toBe(0);
    expect(dialog()).toBeNull();
  });

  it('Cancel or a closed share screen records no backup', async () => {
    localStorage.clear();
    recordNewSample(new Date('2026-06-01T09:00:00.000Z'));
    shareOrDownloadFile.mockResolvedValue(SHARE_OUTCOME.DISMISSED);
    const done = backUpAllData();
    await flush();
    await tap('Save backup file');
    await tap('Cancel');
    await done;
    expect(readBackupStatus()).toMatchObject({ lastBackupAt: null, samplesNotBackedUp: 1 });
  });

  it('with no projects, says there is nothing to back up and opens no dialog', async () => {
    getAllRecords.mockResolvedValue({ projects: [], samples: [] });
    await backUpAllData();
    expect(dialog()).toBeNull();
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('Nothing to back up'), 'warning');
  });

  it('when the data cannot be read, offers Try again', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    getAllRecords.mockRejectedValueOnce(new Error('blocked'));
    backUpAllData();
    await flush();
    expect(dialog().querySelector('h2').textContent).toBe('Backup not made');
    expect(dialog().querySelector('.btn-primary').textContent).toBe('Try again');

    await tap('Try again');
    expect(getAllRecords).toHaveBeenCalledTimes(2);
    expect(dialog().querySelector('h2').textContent).toBe('Back up all data');
  });
});

describe('restoreBackup', () => {
  const VALID = buildBackup(RECORDS, new Date(2026, 11, 3)).text;

  it('asks for a .json file first', async () => {
    pickFile.mockResolvedValue(null);
    await restoreBackup();
    expect(pickFile).toHaveBeenCalledWith(expect.stringContaining('.json'));
  });

  it('does nothing when the picker is cancelled', async () => {
    pickFile.mockResolvedValue(null);
    await restoreBackup();
    expect(planRestore).not.toHaveBeenCalled();
    expect(dialog()).toBeNull();
  });

  it('shows the summary before anything changes, with Restore as the main button', async () => {
    pickFile.mockResolvedValue(pickedFile(VALID));
    planRestore.mockResolvedValue({ added: 1, replaced: 0, unchanged: 2 });
    restoreBackup();
    await flush();

    expect(dialog().querySelector('h2').textContent).toBe('Restore this backup?');
    expect(dialog().querySelector('.choice-dialog-name').textContent).toBe('eDNALite-backup-2026-12-03.json');
    expect(dialog().textContent).toContain('1 project, 2 samples: 1 new, 0 replaced, 2 already here.');
    expect(dialog().textContent).toContain('Nothing on this phone is deleted.');
    expect(buttonLabels()).toEqual(['Restore', 'Cancel']);
    expect(dialog().querySelector('.btn-primary').textContent).toBe('Restore');
    expect(restoreRecords).not.toHaveBeenCalled();
  });

  it('checks the file against this phone with the parsed records', async () => {
    pickFile.mockResolvedValue(pickedFile(VALID));
    restoreBackup();
    await flush();
    expect(planRestore).toHaveBeenCalledWith(RECORDS);
  });

  it('Restore stores the records, says what was done, and shows the project list', async () => {
    pickFile.mockResolvedValue(pickedFile(VALID));
    const done = restoreBackup();
    await flush();
    await tap('Restore');
    await done;

    expect(restoreRecords).toHaveBeenCalledWith(RECORDS);
    expect(showToast).toHaveBeenCalledWith('Backup restored: 3 new, 0 replaced.');
    expect(renderHome).toHaveBeenCalledOnce();
    expect(dialog()).toBeNull();
  });

  it('Cancel changes nothing', async () => {
    pickFile.mockResolvedValue(pickedFile(VALID));
    const done = restoreBackup();
    await flush();
    await tap('Cancel');
    await done;
    expect(restoreRecords).not.toHaveBeenCalled();
  });

  it('when everything is already here, says so and offers only Done', async () => {
    pickFile.mockResolvedValue(pickedFile(VALID));
    planRestore.mockResolvedValue({ added: 0, replaced: 0, unchanged: 3 });
    const done = restoreBackup();
    await flush();

    expect(dialog().querySelector('h2').textContent).toBe('Nothing to restore');
    expect(dialog().textContent).toContain('Everything in this backup is already on this phone.');
    expect(buttonLabels()).toEqual(['Done']);
    await tap('Done');
    await done;
    expect(restoreRecords).not.toHaveBeenCalled();
  });

  it('shows no iOS line on other devices', async () => {
    pickFile.mockResolvedValue(pickedFile(VALID));
    restoreBackup();
    await flush();
    expect(dialog().textContent).not.toContain(IOS_RESTORE_NOTE);
  });

  it('on iOS, adds one short line: restore in the installed app, not in Safari', async () => {
    setUserAgent(IPHONE_UA);
    pickFile.mockResolvedValue(pickedFile(VALID));
    restoreBackup();
    await flush();
    expect(dialog().textContent).toContain(IOS_RESTORE_NOTE);
    expect(IOS_RESTORE_NOTE).toMatch(/installed app/);
    expect(IOS_RESTORE_NOTE).toMatch(/Safari/);
  });

  it('on iOS inside the installed app, shows no line telling the user to go there', async () => {
    setUserAgent(IPHONE_UA);
    setStandalone(true);
    pickFile.mockResolvedValue(pickedFile(VALID));
    restoreBackup();
    await flush();
    expect(dialog().textContent).not.toContain(IOS_RESTORE_NOTE);
  });

  it('a damaged file shows what is wrong, changes nothing, and offers Pick another file', async () => {
    pickFile.mockResolvedValue(pickedFile(VALID.slice(0, 50), 'broken.json'));
    restoreBackup();
    await flush();

    expect(dialog().querySelector('h2').textContent).toBe('Cannot restore this file');
    expect(dialog().querySelector('.choice-dialog-name').textContent).toBe('broken.json');
    expect(dialog().textContent).toContain('not an eDNALite backup file');
    expect(buttonLabels()).toEqual(['Pick another file', 'Close']);
    expect(planRestore).not.toHaveBeenCalled();
    expect(restoreRecords).not.toHaveBeenCalled();

    pickFile.mockResolvedValue(pickedFile(VALID));
    await tap('Pick another file');
    expect(pickFile).toHaveBeenCalledTimes(2);
    expect(dialog().querySelector('h2').textContent).toBe('Restore this backup?');
  });

  it('a file the phone cannot read offers Pick another file', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    pickFile.mockResolvedValue({ name: 'x.json', text: () => Promise.reject(new Error('NotReadableError')) });
    restoreBackup();
    await flush();
    expect(dialog().querySelector('h2').textContent).toBe('Cannot restore this file');
    expect(dialog().textContent).toContain('could not read this file');
    expect(buttonLabels()[0]).toBe('Pick another file');
  });

  it('a failed write says nothing was changed and offers Try again', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    pickFile.mockResolvedValue(pickedFile(VALID));
    restoreRecords.mockRejectedValueOnce(new DOMException('full', 'QuotaExceededError'));
    restoreBackup();
    await flush();
    await tap('Restore');

    expect(dialog().querySelector('h2').textContent).toBe('Restore failed');
    expect(dialog().textContent).toContain('Nothing was changed.');
    expect(buttonLabels()).toEqual(['Try again', 'Close']);
    expect(renderHome).not.toHaveBeenCalled();

    await tap('Try again');
    expect(planRestore).toHaveBeenCalledTimes(2);
    await tap('Restore');
    expect(restoreRecords).toHaveBeenCalledTimes(2);
    expect(showToast).toHaveBeenCalledWith('Backup restored: 3 new, 0 replaced.');
  });

  it('a failure after the records are stored is not reported as a failed restore', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    pickFile.mockResolvedValue(pickedFile(VALID));
    renderHome.mockRejectedValueOnce(new Error('render failed'));
    const done = restoreBackup();
    await flush();
    await tap('Restore');
    await done;

    expect(dialog()).toBeNull();
    expect(restoreRecords).toHaveBeenCalledOnce();
    expect(showToast).toHaveBeenCalledWith('Backup restored. Reload the app to see the projects.', 'warning');
  });

  it('on another screen, goes to the project list after a restore', async () => {
    window.location.hash = '#/settings';
    await flush();
    pickFile.mockResolvedValue(pickedFile(VALID));
    const done = restoreBackup();
    await flush();
    await tap('Restore');
    await done;
    await flush();
    expect(window.location.hash).toBe('#/');
  });
});

describe('isIOSDevice', () => {
  it.each([
    ['iPhone', { userAgent: IPHONE_UA, platform: 'iPhone', maxTouchPoints: 5 }, true],
    ['iPad with a desktop user agent', { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 5 }, true],
    ['a Mac', { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 0 }, false],
    ['Android', { userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7)', platform: 'Linux armv8l', maxTouchPoints: 5 }, false],
  ])('%s', (_name, nav, expected) => {
    expect(isIOSDevice(nav)).toBe(expected);
  });
});

describe('isInstalledApp', () => {
  it.each([
    ['iOS Home Screen app', { navigator: { standalone: true }, matchMedia: () => ({ matches: false }) }, true],
    ['installed app on Android', { navigator: {}, matchMedia: () => ({ matches: true }) }, true],
    ['Safari tab', { navigator: { standalone: false }, matchMedia: () => ({ matches: false }) }, false],
    ['browser without matchMedia', { navigator: {} }, false],
  ])('%s', (_name, win, expected) => {
    expect(isInstalledApp(win)).toBe(expected);
  });
});
