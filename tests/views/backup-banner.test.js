// tests/views/backup-banner.test.js
// The one-line backup warning on the home screen and project dashboard (#41).
import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('../../js/db.js', () => ({
  getAllRecords: vi.fn(),
  requestPersistentStorage: vi.fn(),
}));

vi.mock('../../js/views/backup-dialogs.js', () => ({ backUpAllData: vi.fn() }));

import { getAllRecords, requestPersistentStorage } from '../../js/db.js';
import { backUpAllData } from '../../js/views/backup-dialogs.js';
import { readBackupStatus, recordNewSample, recordBackup, BACKUP_STATUS_KEY } from '../../js/backup-status.js';
import {
  refreshBackupBanner, noteSampleSaved, watchAppInstall, resetBackupBannerState, BACKUP_BANNER_ID,
} from '../../js/views/backup-banner.js';

const MB = 1024 * 1024;

/**
 * Builds a navigator stand-in with a Storage API.
 *
 * @param {{ persisted?: boolean, free?: number }} [opts] - What the browser says.
 * @returns {{ storage: { persisted: () => Promise<boolean>, estimate: () => Promise<{ quota: number, usage: number }> } }} The stand-in.
 */
function fakeNav({ persisted = false, free = 900 * MB } = {}) {
  return {
    storage: {
      persisted: async () => persisted,
      estimate: async () => ({ quota: free + 1000, usage: 1000 }),
    },
  };
}

/**
 * Returns the banner, or null.
 *
 * @returns {HTMLElement|null} The banner element.
 */
function banner() {
  return document.getElementById(BACKUP_BANNER_ID);
}

/**
 * Waits for queued promise callbacks to run.
 *
 * @returns {Promise<void>}
 */
async function flush() {
  for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0));
}

/**
 * Shows one view the way showView does.
 *
 * @param {string} name - data-view of the view to show.
 * @returns {void}
 */
function activate(name) {
  document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.dataset.view === name));
}

beforeEach(() => {
  document.body.innerHTML = `
    <div class="view" data-view="home"><div id="project-list"></div></div>
    <div class="view" data-view="project-dashboard"><div class="dashboard-header"></div></div>
    <div class="view" data-view="sample-entry"><div id="scanner-container"></div></div>`;
  activate('home');
  localStorage.clear();
  vi.clearAllMocks();
  resetBackupBannerState();
  getAllRecords.mockResolvedValue({ projects: [], samples: [] });
  requestPersistentStorage.mockResolvedValue(false);
  backUpAllData.mockResolvedValue(undefined);
});

describe('refreshBackupBanner', () => {
  it('shows nothing while every sample is in a backup', async () => {
    await refreshBackupBanner({ nav: fakeNav({ persisted: false, free: 10 * MB }) });
    expect(banner()).toBeNull();
  });

  it('when the browser refused to keep the data, shows one line and one big Back up now button at the top of the screen', async () => {
    recordNewSample(new Date());
    await refreshBackupBanner({ nav: fakeNav({ persisted: false }) });
    expect(banner()).not.toBeNull();
    expect(document.querySelector('[data-view="home"]').firstElementChild).toBe(banner());
    expect(banner().querySelector('.backup-banner-text').textContent)
      .toBe('This browser may delete your samples when the phone is low on space.');
    const main = banner().querySelector('.btn-primary');
    expect(main.textContent).toBe('Back up now');
    expect(main.classList.contains('btn-large')).toBe(true);
    expect(banner().querySelectorAll('.btn-primary')).toHaveLength(1);
    expect(banner().querySelector('.backup-banner-dismiss').textContent).toBe('Not now');
  });

  it('shows nothing when the browser keeps the data and no reminder is due', async () => {
    recordNewSample(new Date());
    await refreshBackupBanner({ nav: fakeNav({ persisted: true }) });
    expect(banner()).toBeNull();
  });

  it('warns about low space before more samples are saved', async () => {
    recordNewSample(new Date());
    await refreshBackupBanner({ nav: fakeNav({ persisted: true, free: 100 * MB }) });
    expect(banner().textContent).toContain('This phone is almost out of space.');
  });

  it('shows on the project dashboard but not on the sample form', async () => {
    recordNewSample(new Date());
    activate('project-dashboard');
    await refreshBackupBanner({ nav: fakeNav() });
    expect(document.querySelector('[data-view="project-dashboard"]').firstElementChild).toBe(banner());
    activate('sample-entry');
    await refreshBackupBanner({ nav: fakeNav() });
    expect(banner()).toBeNull();
  });

  it('Back up now runs the backup and hides the banner once the backup is recorded', async () => {
    recordNewSample(new Date());
    backUpAllData.mockImplementation(async () => { recordBackup(new Date()); });
    await refreshBackupBanner({ nav: fakeNav() });
    banner().querySelector('.btn-primary').click();
    await flush();
    expect(backUpAllData).toHaveBeenCalledOnce();
    expect(banner()).toBeNull();
  });

  it('Not now hides it until the reason gets worse', async () => {
    recordNewSample(new Date());
    await refreshBackupBanner({ nav: fakeNav({ persisted: true, free: 150 * MB }) });
    banner().querySelector('.backup-banner-dismiss').click();
    expect(banner()).toBeNull();
    expect(readBackupStatus().dismissed).toEqual({ 'low-space': 1 });

    await refreshBackupBanner({ nav: fakeNav({ persisted: true, free: 150 * MB }) });
    expect(banner()).toBeNull();
    await refreshBackupBanner({ nav: fakeNav({ persisted: true, free: 20 * MB }) });
    expect(banner().textContent).toContain('almost out of space');
  });

  it('on first use, counts the samples already on the phone as not backed up', async () => {
    const old = { createdAt: '2026-01-01T10:00:00.000Z' };
    getAllRecords.mockResolvedValue({ projects: [{}], samples: Array.from({ length: 12 }, () => old) });
    await refreshBackupBanner({ nav: fakeNav({ persisted: true }) });
    expect(readBackupStatus().samplesNotBackedUp).toBe(12);
    expect(banner().textContent).toContain('No backup yet. 12 samples are only on this phone.');
    getAllRecords.mockClear();
    await refreshBackupBanner({ nav: fakeNav({ persisted: true }) });
    expect(getAllRecords).not.toHaveBeenCalled();
  });

  it('at the start of a session, counts a saved sample whose count was lost when the app was killed', async () => {
    recordBackup(new Date('2026-12-01T00:00:00.000Z'));
    getAllRecords.mockResolvedValue({ projects: [{}], samples: [{ createdAt: '2026-12-02T10:00:00.000Z' }] });
    await refreshBackupBanner({ nav: fakeNav({ persisted: false }) });
    expect(readBackupStatus().samplesNotBackedUp).toBe(1);
    expect(banner()).not.toBeNull();
    getAllRecords.mockClear();
    await refreshBackupBanner({ nav: fakeNav({ persisted: false }) });
    expect(getAllRecords).not.toHaveBeenCalled();
  });

  it('never rejects, even when the database cannot be read', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    getAllRecords.mockRejectedValue(new Error('blocked'));
    await expect(refreshBackupBanner({ nav: fakeNav() })).resolves.toBeUndefined();
    expect(localStorage.getItem(BACKUP_STATUS_KEY)).toBeNull();
  });

  it('keeps a single banner when called twice at once', async () => {
    recordNewSample(new Date());
    await Promise.all([refreshBackupBanner({ nav: fakeNav() }), refreshBackupBanner({ nav: fakeNav() })]);
    expect(document.querySelectorAll(`#${BACKUP_BANNER_ID}`)).toHaveLength(1);
  });
});

describe('noteSampleSaved', () => {
  it('counts the sample and asks again to keep the data after the first save only', async () => {
    noteSampleSaved({ nav: fakeNav() });
    noteSampleSaved({ nav: fakeNav() });
    await flush();
    expect(readBackupStatus().samplesNotBackedUp).toBe(2);
    expect(requestPersistentStorage).toHaveBeenCalledOnce();
  });
});

describe('watchAppInstall', () => {
  it('asks again to keep the data when the app is installed', async () => {
    const win = new EventTarget();
    const stop = watchAppInstall(win, { nav: fakeNav() });
    win.dispatchEvent(new Event('appinstalled'));
    await flush();
    expect(requestPersistentStorage).toHaveBeenCalledOnce();
    stop();
    win.dispatchEvent(new Event('appinstalled'));
    expect(requestPersistentStorage).toHaveBeenCalledOnce();
  });
});
