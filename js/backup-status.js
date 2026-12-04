// js/backup-status.js
// When to warn that samples are at risk: the rules behind the backup banner
// (js/views/backup-banner.js), and the small record they read from
// localStorage. localStorage, not IndexedDB: when a browser clears the
// database to free space, this record says what was not backed up.

/** New samples since the last backup that bring a reminder. */
export const REMIND_AFTER_SAMPLES = 10;

/** Days since the oldest sample not in a backup that bring a reminder. */
export const REMIND_AFTER_DAYS = 7;

/** Free space (bytes) below which the low-space warning shows. */
export const LOW_SPACE_BYTES = 200 * 1024 * 1024;

/** Free space (bytes) below which the low-space warning comes back after a dismissal. */
export const VERY_LOW_SPACE_BYTES = 50 * 1024 * 1024;

/** localStorage key of the backup status. */
export const BACKUP_STATUS_KEY = 'edna-backup-status';

/** Milliseconds in one day. */
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Why the banner shows, most urgent first.
 *
 * @typedef {'low-space'|'reminder'|'not-persistent'} WarningReason
 */

/** Every reason, most urgent first: the banner shows the first that applies. */
const REASONS = /** @type {const} */ (['low-space', 'reminder', 'not-persistent']);

/**
 * What the app knows about backups.
 *
 * @typedef {Object} BackupStatus
 * @property {string|null} lastBackupAt - ISO time of the last backup file handed over, or null.
 * @property {number} samplesNotBackedUp - New samples saved since that backup.
 * @property {string|null} oldestNotBackedUpAt - ISO time the first of them was saved, or null.
 * @property {Partial<Record<WarningReason, number>>} dismissed - Level of each warning the user dismissed.
 */

/**
 * One warning for the banner.
 *
 * @typedef {Object} BackupWarning
 * @property {WarningReason} reason - Why it shows.
 * @property {number} level - How bad it is; a dismissed warning returns only at a higher level.
 * @property {string} text - The one line the user reads.
 */

/**
 * Everything the rules look at.
 *
 * @typedef {Object} WarningInput
 * @property {BackupStatus} status - The stored backup status.
 * @property {boolean|null} persisted - True when the browser keeps the data; null when unknown.
 * @property {number|null} freeBytes - Space the app may still use, or null when unknown.
 * @property {Date} now - Current time.
 */

/**
 * The part of the Storage interface used here, so tests can pass a stand-in.
 *
 * @typedef {{ getItem(key: string): string|null, setItem(key: string, value: string): void }} KeyValueStore
 */

/**
 * Returns an empty backup status.
 *
 * @returns {BackupStatus} No backup, no samples counted, nothing dismissed.
 */
function emptyStatus() {
  return { lastBackupAt: null, samplesNotBackedUp: 0, oldestNotBackedUpAt: null, dismissed: {} };
}

/**
 * Tests whether a value is a date string that Date can read.
 *
 * @param {unknown} value - Any value.
 * @returns {value is string} True for a parseable date string.
 */
function isTime(value) {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value));
}

/**
 * Keeps only the valid dismissed levels of a stored value.
 *
 * @param {unknown} value - Stored dismissed map.
 * @returns {Partial<Record<WarningReason, number>>} Known reasons with a whole level of 0 or more.
 */
function cleanDismissed(value) {
  /** @type {Partial<Record<WarningReason, number>>} */
  const out = {};
  if (typeof value !== 'object' || value === null) return out;
  for (const reason of REASONS) {
    const level = /** @type {Record<string, unknown>} */ (value)[reason];
    if (Number.isInteger(level) && level >= 0) out[reason] = level;
  }
  return out;
}

/**
 * Reads the stored text of the backup status.
 *
 * @param {KeyValueStore} storage - Where it is stored.
 * @returns {string|null} The stored text, or null when absent or storage is blocked.
 */
function readRaw(storage) {
  try {
    return storage.getItem(BACKUP_STATUS_KEY);
  } catch {
    return null;
  }
}

/**
 * Tells whether a backup status was ever stored on this device.
 *
 * @param {KeyValueStore} [storage=localStorage] - Where it is stored.
 * @returns {boolean} False on first use of this app version (and when storage is blocked).
 * @example
 * if (!hasBackupStatus()) seedBackupStatus((await getAllRecords()).samples);
 */
export function hasBackupStatus(storage = localStorage) {
  return readRaw(storage) !== null;
}

/**
 * Reads the backup status.
 *
 * @param {KeyValueStore} [storage=localStorage] - Where it is stored.
 * @returns {BackupStatus} The stored status; defaults for anything missing or damaged.
 * @example
 * const { lastBackupAt } = readBackupStatus();
 */
export function readBackupStatus(storage = localStorage) {
  const raw = readRaw(storage);
  if (raw === null) return emptyStatus();
  /** @type {unknown} */
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return emptyStatus();
  }
  if (typeof data !== 'object' || data === null) return emptyStatus();
  const d = /** @type {Record<string, unknown>} */ (data);
  const count = Number.isInteger(d.samplesNotBackedUp) && d.samplesNotBackedUp > 0 ? /** @type {number} */ (d.samplesNotBackedUp) : 0;
  return {
    lastBackupAt: isTime(d.lastBackupAt) ? d.lastBackupAt : null,
    samplesNotBackedUp: count,
    oldestNotBackedUpAt: count > 0 && isTime(d.oldestNotBackedUpAt) ? d.oldestNotBackedUpAt : null,
    dismissed: cleanDismissed(d.dismissed),
  };
}

/**
 * Stores the backup status.
 *
 * @param {BackupStatus} status - Status to store.
 * @param {KeyValueStore} storage - Where to store it.
 * @returns {void}
 * @remarks A blocked or full storage is ignored: the banner is a hint and
 * must never stop a save.
 */
function writeBackupStatus(status, storage) {
  try {
    storage.setItem(BACKUP_STATUS_KEY, JSON.stringify(status));
  } catch {
    // Storage blocked or full: the warning rules fall back to defaults.
  }
}

/**
 * Changes the stored status with one function.
 *
 * @param {(status: BackupStatus) => BackupStatus} change - Returns the new status.
 * @param {KeyValueStore} storage - Where it is stored.
 * @returns {BackupStatus} The stored new status.
 */
function updateStatus(change, storage) {
  const next = change(readBackupStatus(storage));
  writeBackupStatus(next, storage);
  return next;
}

/**
 * Stores the first status on a device that already has samples: none of them
 * is counted as backed up.
 *
 * @param {Array<{ createdAt?: unknown }>} samples - Every sample on the device.
 * @param {KeyValueStore} [storage=localStorage] - Where to store it.
 * @returns {BackupStatus} The stored status.
 * @remarks Users who update from a version without this record get their
 * reminder at once when they already have many or old samples.
 * @example
 * seedBackupStatus((await getAllRecords()).samples);
 */
export function seedBackupStatus(samples, storage = localStorage) {
  const times = samples.map((s) => s.createdAt).filter(isTime).sort();
  return updateStatus((s) => ({
    ...s,
    samplesNotBackedUp: samples.length,
    oldestNotBackedUpAt: samples.length > 0 ? (times[0] ?? null) : null,
  }), storage);
}

/**
 * Raises the stored count to the samples in the database that were saved
 * after the last backup, when the stored count is lower.
 *
 * @param {Array<{ createdAt?: unknown }>} samples - Every sample in the database.
 * @param {KeyValueStore} [storage=localStorage] - Where the status is stored.
 * @returns {BackupStatus} The status after the catch-up (stored only when it changed).
 * @remarks Chromium writes localStorage to disk some seconds after a change;
 * IndexedDB is written when its transaction completes. When Android kills the
 * browser inside that delay, a saved sample stays in the database but its
 * count (recordNewSample) is lost. The database is the record of truth, so
 * the count is caught up from it once per app session. With no backup yet,
 * every sample counts. The count never goes down here: deleted samples stay
 * counted until the next backup, as with recordNewSample.
 * @example
 * catchUpBackupStatus((await getAllRecords()).samples);
 */
export function catchUpBackupStatus(samples, storage = localStorage) {
  const status = readBackupStatus(storage);
  const since = status.lastBackupAt === null ? null : Date.parse(status.lastBackupAt);
  const notBackedUp = since === null
    ? samples
    : samples.filter((s) => isTime(s.createdAt) && Date.parse(s.createdAt) > since);
  if (notBackedUp.length <= status.samplesNotBackedUp) return status;
  const times = notBackedUp.map((s) => s.createdAt).filter(isTime);
  if (status.oldestNotBackedUpAt) times.push(status.oldestNotBackedUpAt);
  const oldest = times.length > 0
    ? times.reduce((a, b) => (Date.parse(b) < Date.parse(a) ? b : a))
    : null;
  return updateStatus((s) => ({ ...s, samplesNotBackedUp: notBackedUp.length, oldestNotBackedUpAt: oldest }), storage);
}

/**
 * Counts one new sample that is not in a backup yet.
 *
 * @param {Date} now - When it was saved.
 * @param {KeyValueStore} [storage=localStorage] - Where the status is stored.
 * @returns {BackupStatus} The stored status.
 * @example
 * recordNewSample(new Date());
 */
export function recordNewSample(now, storage = localStorage) {
  return updateStatus((s) => ({
    ...s,
    samplesNotBackedUp: s.samplesNotBackedUp + 1,
    oldestNotBackedUpAt: s.oldestNotBackedUpAt ?? now.toISOString(),
  }), storage);
}

/**
 * Records a backup file handed to the user: its time, and no sample left out.
 *
 * @param {Date} now - When the backup was made.
 * @param {KeyValueStore} [storage=localStorage] - Where the status is stored.
 * @returns {BackupStatus} The stored status.
 * @remarks The reminder's dismissal is cleared, so the next reminder starts
 * from level 1. Other dismissals stay: a backup changes neither the free
 * space nor the browser's choice to keep the data.
 * @example
 * recordBackup(new Date());
 */
export function recordBackup(now, storage = localStorage) {
  return updateStatus((s) => {
    const { reminder, ...dismissed } = s.dismissed;
    return { ...s, lastBackupAt: now.toISOString(), samplesNotBackedUp: 0, oldestNotBackedUpAt: null, dismissed };
  }, storage);
}

/**
 * Records that the user dismissed a warning at its current level.
 *
 * @param {Pick<BackupWarning, 'reason'|'level'>} warning - The dismissed warning.
 * @param {KeyValueStore} [storage=localStorage] - Where the status is stored.
 * @returns {BackupStatus} The stored status.
 * @example
 * recordDismissal({ reason: 'reminder', level: 1 });
 */
export function recordDismissal(warning, storage = localStorage) {
  return updateStatus((s) => ({ ...s, dismissed: { ...s.dismissed, [warning.reason]: warning.level } }), storage);
}

/**
 * Stores new dismissed levels.
 *
 * @param {Partial<Record<WarningReason, number>>} dismissed - Dismissed level per reason.
 * @param {KeyValueStore} [storage=localStorage] - Where the status is stored.
 * @returns {BackupStatus} The stored status.
 * @example
 * saveDismissals(settleDismissals(status.dismissed, levels));
 */
export function saveDismissals(dismissed, storage = localStorage) {
  return updateStatus((s) => ({ ...s, dismissed }), storage);
}

/**
 * Computes how bad each reason is now.
 *
 * @param {WarningInput} input - Status, persistence, free space, and time.
 * @returns {Record<WarningReason, number>} Level per reason; 0 means it does not apply.
 * @remarks low-space: 1 below LOW_SPACE_BYTES, 2 below VERY_LOW_SPACE_BYTES.
 * not-persistent: 1 when the browser refused to keep the data or cannot say.
 * reminder: one level per REMIND_AFTER_SAMPLES new samples and per
 * REMIND_AFTER_DAYS days since the oldest of them, whichever is higher.
 * @example
 * warningLevels({ status, persisted: false, freeBytes: null, now: new Date() });
 */
export function warningLevels({ status, persisted, freeBytes, now }) {
  let lowSpace = 0;
  if (typeof freeBytes === 'number') {
    if (freeBytes < VERY_LOW_SPACE_BYTES) lowSpace = 2;
    else if (freeBytes < LOW_SPACE_BYTES) lowSpace = 1;
  }
  const ageDays = status.oldestNotBackedUpAt ? (now.getTime() - Date.parse(status.oldestNotBackedUpAt)) / DAY_MS : 0;
  const reminder = status.samplesNotBackedUp > 0
    ? Math.max(Math.floor(status.samplesNotBackedUp / REMIND_AFTER_SAMPLES), Math.floor(ageDays / REMIND_AFTER_DAYS))
    : 0;
  return { 'low-space': lowSpace, reminder, 'not-persistent': persisted === true ? 0 : 1 };
}

/**
 * Lowers each dismissed level to the current level, so a warning that went
 * away and comes back counts as worse again.
 *
 * @param {Partial<Record<WarningReason, number>>} dismissed - Stored dismissed levels.
 * @param {Record<WarningReason, number>} levels - Current levels (warningLevels).
 * @returns {Partial<Record<WarningReason, number>>} New dismissed levels.
 * @example
 * settleDismissals({ 'low-space': 1 }, { 'low-space': 0, reminder: 0, 'not-persistent': 0 }); // { 'low-space': 0 }
 */
export function settleDismissals(dismissed, levels) {
  /** @type {Partial<Record<WarningReason, number>>} */
  const out = {};
  for (const reason of REASONS) {
    if (dismissed[reason] !== undefined) out[reason] = Math.min(dismissed[reason], levels[reason]);
  }
  return out;
}

/**
 * Writes "1 sample is" or "12 samples are".
 *
 * @param {number} count - How many samples.
 * @returns {string} Count, noun, and verb.
 */
function samplesAre(count) {
  return count === 1 ? '1 sample is' : `${count} samples are`;
}

/**
 * Writes the reminder line.
 *
 * @param {BackupStatus} status - The stored status.
 * @param {Date} now - Current time.
 * @returns {string} For example 'Last backup 9 days ago. 12 samples are only on this phone.'
 */
function reminderText(status, now) {
  const onPhone = `${samplesAre(status.samplesNotBackedUp)} only on this phone.`;
  if (!status.lastBackupAt) return `No backup yet. ${onPhone}`;
  const days = Math.floor((now.getTime() - Date.parse(status.lastBackupAt)) / DAY_MS);
  let when = 'today';
  if (days === 1) when = '1 day ago';
  else if (days > 1) when = `${days} days ago`;
  return `Last backup ${when}. ${onPhone}`;
}

/**
 * Picks the one warning the banner shows, if any.
 *
 * @param {WarningInput} input - Status, persistence, free space, and time.
 * @returns {BackupWarning|null} The most urgent warning whose level is above
 *   its dismissed level, or null.
 * @remarks Nothing shows while every sample is in a backup: "Back up now"
 * would then save nothing new. Low space therefore shows from the first new
 * sample on, before more samples are saved.
 * @example
 * const warning = pickWarning({ status: readBackupStatus(), persisted, freeBytes, now: new Date() });
 */
export function pickWarning(input) {
  const { status, now } = input;
  if (status.samplesNotBackedUp === 0) return null;
  const levels = warningLevels(input);
  const dismissed = settleDismissals(status.dismissed, levels);
  const reason = REASONS.find((r) => levels[r] > (dismissed[r] ?? 0));
  if (!reason) return null;
  /** @type {Record<WarningReason, string>} */
  const texts = {
    'low-space': 'This phone is almost out of space. The browser may delete your samples.',
    reminder: reminderText(status, now),
    'not-persistent': 'This browser may delete your samples when the phone is low on space.',
  };
  return { reason, level: levels[reason], text: texts[reason] };
}
