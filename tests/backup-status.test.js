import { describe, it, expect, beforeEach } from 'vitest';
import {
  REMIND_AFTER_SAMPLES, REMIND_AFTER_DAYS, LOW_SPACE_BYTES, VERY_LOW_SPACE_BYTES, BACKUP_STATUS_KEY,
  readBackupStatus, hasBackupStatus, seedBackupStatus, recordBackup, recordNewSample, recordDismissal,
  warningLevels, settleDismissals, pickWarning, catchUpBackupStatus,
} from '../js/backup-status.js';

const MB = 1024 * 1024;
const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date('2026-12-03T12:00:00.000Z');

/**
 * Builds a backup status with defaults.
 *
 * @param {Partial<import('../js/backup-status.js').BackupStatus>} [over] - Values to change.
 * @returns {import('../js/backup-status.js').BackupStatus} The status.
 */
function status(over = {}) {
  return { lastBackupAt: null, samplesNotBackedUp: 0, oldestNotBackedUpAt: null, dismissed: {}, ...over };
}

/**
 * Returns an ISO time some days before NOW.
 *
 * @param {number} days - Days before NOW.
 * @returns {string} ISO timestamp.
 */
function daysAgo(days) {
  return new Date(NOW.getTime() - days * DAY).toISOString();
}

describe('reminder numbers', () => {
  it('reminds after 10 samples or 7 days, and warns at 200 MB and 50 MB free', () => {
    expect(REMIND_AFTER_SAMPLES).toBe(10);
    expect(REMIND_AFTER_DAYS).toBe(7);
    expect(LOW_SPACE_BYTES).toBe(200 * MB);
    expect(VERY_LOW_SPACE_BYTES).toBe(50 * MB);
  });
});

describe('stored backup status', () => {
  beforeEach(() => localStorage.clear());

  it('reads defaults when nothing is stored', () => {
    expect(hasBackupStatus()).toBe(false);
    expect(readBackupStatus()).toEqual(status());
  });

  it('reads defaults from damaged or foreign values', () => {
    localStorage.setItem(BACKUP_STATUS_KEY, '{not json');
    expect(readBackupStatus()).toEqual(status());
    localStorage.setItem(BACKUP_STATUS_KEY, JSON.stringify({
      lastBackupAt: 5, samplesNotBackedUp: -3, oldestNotBackedUpAt: 'garbage', dismissed: { reminder: 'x', 'low-space': 2, other: 1 },
    }));
    expect(readBackupStatus()).toEqual(status({ dismissed: { 'low-space': 2 } }));
  });

  it('seeds the count and oldest time from samples already on the phone', () => {
    seedBackupStatus([{ createdAt: '2026-11-20T10:00:00.000Z' }, { createdAt: '2026-11-01T10:00:00.000Z' }, {}]);
    expect(hasBackupStatus()).toBe(true);
    expect(readBackupStatus()).toEqual(status({ samplesNotBackedUp: 3, oldestNotBackedUpAt: '2026-11-01T10:00:00.000Z' }));
  });

  it('counts each new sample and keeps the time of the oldest one', () => {
    recordNewSample(new Date('2026-12-01T10:00:00.000Z'));
    recordNewSample(new Date('2026-12-02T10:00:00.000Z'));
    expect(readBackupStatus()).toEqual(status({ samplesNotBackedUp: 2, oldestNotBackedUpAt: '2026-12-01T10:00:00.000Z' }));
  });

  it('a backup records its time and clears the count', () => {
    recordNewSample(new Date('2026-12-01T10:00:00.000Z'));
    recordDismissal({ reason: 'not-persistent', level: 1 });
    recordBackup(NOW);
    expect(readBackupStatus()).toEqual(status({ lastBackupAt: NOW.toISOString(), dismissed: { 'not-persistent': 1 } }));
  });

  it('a dismissal stores the level that was dismissed', () => {
    recordDismissal({ reason: 'reminder', level: 2 });
    expect(readBackupStatus().dismissed).toEqual({ reminder: 2 });
  });

  it('catch-up counts a saved sample whose count was lost (app killed before the browser wrote localStorage)', () => {
    recordBackup(new Date('2026-12-01T00:00:00.000Z'));
    recordNewSample(new Date('2026-12-02T10:00:00.000Z'));
    const samples = [
      { createdAt: '2026-11-30T10:00:00.000Z' },
      { createdAt: '2026-12-02T10:00:00.000Z' },
      { createdAt: '2026-12-02T11:00:00.000Z' },
    ];
    const caught = catchUpBackupStatus(samples);
    expect(caught.samplesNotBackedUp).toBe(2);
    expect(caught.oldestNotBackedUpAt).toBe('2026-12-02T10:00:00.000Z');
    expect(readBackupStatus()).toEqual(caught);
  });

  it('catch-up with no backup yet counts every sample, and keeps an older oldest time', () => {
    recordNewSample(new Date('2026-11-01T10:00:00.000Z'));
    catchUpBackupStatus([{ createdAt: '2026-11-20T10:00:00.000Z' }, {}, { createdAt: '2026-11-21T10:00:00.000Z' }]);
    expect(readBackupStatus()).toEqual(status({ samplesNotBackedUp: 3, oldestNotBackedUpAt: '2026-11-01T10:00:00.000Z' }));
  });

  it('catch-up never lowers the count (deleted samples stay counted) and keeps dismissals', () => {
    recordNewSample(new Date('2026-12-02T10:00:00.000Z'));
    recordNewSample(new Date('2026-12-02T11:00:00.000Z'));
    recordDismissal({ reason: 'not-persistent', level: 1 });
    const before = readBackupStatus();
    expect(catchUpBackupStatus([{ createdAt: '2026-12-02T10:00:00.000Z' }])).toEqual(before);
    expect(readBackupStatus()).toEqual(before);
  });

  it('never throws when storage is blocked', () => {
    const blocked = {
      getItem: () => { throw new Error('blocked'); },
      setItem: () => { throw new Error('blocked'); },
    };
    expect(readBackupStatus(blocked)).toEqual(status());
    expect(hasBackupStatus(blocked)).toBe(false);
    expect(() => recordNewSample(NOW, blocked)).not.toThrow();
  });
});

describe('warningLevels', () => {
  it('low space is 0 above 200 MB, 1 below it, 2 below 50 MB, 0 when unknown', () => {
    const base = { status: status(), persisted: true, now: NOW };
    expect(warningLevels({ ...base, freeBytes: 500 * MB })['low-space']).toBe(0);
    expect(warningLevels({ ...base, freeBytes: 199 * MB })['low-space']).toBe(1);
    expect(warningLevels({ ...base, freeBytes: 49 * MB })['low-space']).toBe(2);
    expect(warningLevels({ ...base, freeBytes: null })['low-space']).toBe(0);
  });

  it('not persistent is 1 when refused or unknown, 0 when granted', () => {
    const base = { status: status(), freeBytes: null, now: NOW };
    expect(warningLevels({ ...base, persisted: false })['not-persistent']).toBe(1);
    expect(warningLevels({ ...base, persisted: null })['not-persistent']).toBe(1);
    expect(warningLevels({ ...base, persisted: true })['not-persistent']).toBe(0);
  });

  it('the reminder level grows with every 10 samples and every 7 days', () => {
    const base = { persisted: true, freeBytes: null, now: NOW };
    const level = (over) => warningLevels({ ...base, status: status(over) }).reminder;
    expect(level({ samplesNotBackedUp: 9, oldestNotBackedUpAt: daysAgo(6) })).toBe(0);
    expect(level({ samplesNotBackedUp: 10, oldestNotBackedUpAt: daysAgo(0) })).toBe(1);
    expect(level({ samplesNotBackedUp: 1, oldestNotBackedUpAt: daysAgo(7) })).toBe(1);
    expect(level({ samplesNotBackedUp: 25, oldestNotBackedUpAt: daysAgo(1) })).toBe(2);
    expect(level({ samplesNotBackedUp: 3, oldestNotBackedUpAt: daysAgo(15) })).toBe(2);
    expect(level({ samplesNotBackedUp: 0, oldestNotBackedUpAt: null })).toBe(0);
  });
});

describe('settleDismissals', () => {
  it('lowers a dismissed level to the current level, so the warning returns when it climbs again', () => {
    const levels = { 'low-space': 0, 'not-persistent': 1, reminder: 1 };
    expect(settleDismissals({ 'low-space': 2, 'not-persistent': 1, reminder: 3 }, levels))
      .toEqual({ 'low-space': 0, 'not-persistent': 1, reminder: 1 });
  });
});

describe('pickWarning', () => {
  const at = (over, extra = {}) => pickWarning({ status: status(over), persisted: true, freeBytes: 900 * MB, now: NOW, ...extra });

  it('shows nothing while every sample is in a backup', () => {
    expect(at({}, { persisted: false, freeBytes: 10 * MB })).toBeNull();
  });

  it('warns when the browser refused to keep the data', () => {
    expect(at({ samplesNotBackedUp: 1, oldestNotBackedUpAt: daysAgo(0) }, { persisted: false })).toEqual({
      reason: 'not-persistent', level: 1,
      text: 'This browser may delete your samples when the phone is low on space.',
    });
  });

  it('low space comes first and says so plainly', () => {
    expect(at({ samplesNotBackedUp: 12, oldestNotBackedUpAt: daysAgo(9) }, { persisted: false, freeBytes: 120 * MB })).toEqual({
      reason: 'low-space', level: 1,
      text: 'This phone is almost out of space. The browser may delete your samples.',
    });
  });

  it('the reminder counts the samples and days', () => {
    expect(at({ samplesNotBackedUp: 12, oldestNotBackedUpAt: daysAgo(2) })).toEqual({
      reason: 'reminder', level: 1, text: 'No backup yet. 12 samples are only on this phone.',
    });
    expect(at({ lastBackupAt: daysAgo(9), samplesNotBackedUp: 1, oldestNotBackedUpAt: daysAgo(8) }).text)
      .toBe('Last backup 9 days ago. 1 sample is only on this phone.');
    expect(at({ lastBackupAt: daysAgo(0.2), samplesNotBackedUp: 10, oldestNotBackedUpAt: daysAgo(0.1) }).text)
      .toBe('Last backup today. 10 samples are only on this phone.');
    expect(at({ lastBackupAt: daysAgo(1.5), samplesNotBackedUp: 10, oldestNotBackedUpAt: daysAgo(1) }).text)
      .toBe('Last backup 1 day ago. 10 samples are only on this phone.');
  });

  it('a dismissed warning stays away until its level goes up', () => {
    const over = { samplesNotBackedUp: 12, oldestNotBackedUpAt: daysAgo(2), dismissed: { reminder: 1 } };
    expect(at(over)).toBeNull();
    expect(at({ ...over, samplesNotBackedUp: 20 })?.reason).toBe('reminder');
    expect(at({ ...over, dismissed: { reminder: 1, 'not-persistent': 1 } }, { persisted: false })).toBeNull();
    expect(at({ ...over, dismissed: { reminder: 1, 'low-space': 1 } }, { freeBytes: 120 * MB })).toBeNull();
    expect(at({ ...over, dismissed: { reminder: 1, 'low-space': 1 } }, { freeBytes: 20 * MB })?.level).toBe(2);
  });
});
