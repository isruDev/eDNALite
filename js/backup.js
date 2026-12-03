// The backup file: every project and sample in one JSON file, and the full
// check a picked file must pass before a restore writes anything.
// Photos are never in IndexedDB (the app saves them to the phone as files),
// so a backup cannot hold them; it counts the samples that name one.
import { pad2 } from './util.js';
import { sanitizeDeep } from './reserved-pipe.js';

/** Format marker written into every backup file. */
export const BACKUP_FORMAT = 'ednalite-backup';

/** Backup file version this app writes and reads. */
export const BACKUP_VERSION = 1;

/** Field types and statuses a project field may have (see field-model.js). */
const FIELD_TYPES = ['text', 'number', 'choice', 'checkbox'];
const FIELD_STATUSES = ['required', 'qaqc', 'optional'];

/**
 * Keys that cannot be used as a property of a stored object: assigning to
 * them changes the object itself instead of storing a value.
 */
const UNSTORABLE_KEYS = ['__proto__', 'constructor', 'prototype'];

/**
 * Every project and sample of the app database.
 *
 * @typedef {Object} BackupRecords
 * @property {import('./db.js').Project[]} projects - Project records, as stored.
 * @property {import('./db.js').Sample[]} samples - Sample records, as stored.
 */

/**
 * A backup ready to hand to the user.
 *
 * @typedef {Object} Backup
 * @property {string} text - JSON text of the backup file.
 * @property {number} projectCount - Projects in the file.
 * @property {number} sampleCount - Samples in the file.
 * @property {number} photosLeftOut - Samples that name a photo file; the photos are not in the backup.
 */

/**
 * What a restore does to each record of a backup.
 *
 * @typedef {Object} RestoreCounts
 * @property {number} added - Records this phone does not have yet.
 * @property {number} replaced - Records whose backup copy is newer than the copy on this phone.
 * @property {number} unchanged - Records this phone already has in the same or a newer version.
 */

/**
 * A picked file that cannot be restored. The message says what is wrong and
 * what to do; nothing has been written when it is thrown.
 */
export class BackupFileError extends Error {
  /**
   * Creates a backup file error.
   *
   * @param {string} message - User-facing explanation and fix.
   */
  constructor(message) {
    super(message);
    this.name = 'BackupFileError';
  }
}

/**
 * Returns the backup file name for a moment, in the device's local time.
 *
 * @param {Date} date - When the file is saved.
 * @returns {string} For example 'eDNALite-backup-2026-12-03-141502.json'.
 * @remarks The time, to the second, makes each save a new name: Chrome on
 * Android asks "Download file again?" for a name it already downloaded, and a
 * download it then renames ("(1)") is a name the app cannot know. Try again
 * comes at least DOWNLOAD_SETTLE_MS (1 s) after the last save, so it gets a
 * new name too.
 * @example
 * backupFileName(new Date()); // 'eDNALite-backup-2026-12-03-141502.json'
 */
export function backupFileName(date) {
  const day = `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
  const time = `${pad2(date.getHours())}${pad2(date.getMinutes())}${pad2(date.getSeconds())}`;
  return `eDNALite-backup-${day}-${time}.json`;
}

/**
 * Serializes every project and sample as a backup file.
 *
 * @param {BackupRecords} records - All records of the app database.
 * @param {Date} now - When the backup is made (createdAt header). Each save names the file itself (backupFileName).
 * @returns {Backup} The file text and what it holds.
 * @remarks Records are written as stored, so a restore puts back exactly the
 * same records (v1 projects included).
 * @example
 * const backup = buildBackup(await getAllRecords(), new Date());
 */
export function buildBackup(records, now) {
  const text = JSON.stringify({
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    createdAt: now.toISOString(),
    note: 'Photos are not in this file. They are saved as separate files on the phone that took them.',
    projects: records.projects,
    samples: records.samples,
  });
  return {
    text,
    projectCount: records.projects.length,
    sampleCount: records.samples.length,
    photosLeftOut: records.samples.filter((s) => typeof s.photoFilename === 'string' && s.photoFilename !== '').length,
  };
}

/**
 * Tests whether a value is a plain object (a JSON object).
 *
 * @param {unknown} value - Any value.
 * @returns {value is Record<string, unknown>} True for a non-null object that is not an array.
 */
function isObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Tests whether a value is a non-empty string.
 *
 * @param {unknown} value - Any value.
 * @returns {value is string} True for a string with at least one character.
 */
function isId(value) {
  return typeof value === 'string' && value !== '';
}

/**
 * Tests whether a value is a timestamp string that Date can read.
 *
 * @param {unknown} value - Any value.
 * @returns {boolean} True for a parseable date string.
 */
function isTimestamp(value) {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value));
}

/**
 * Tests whether a value is absent, null, or of one primitive type.
 *
 * @param {unknown} value - Any value.
 * @param {'string'|'number'} type - The allowed type.
 * @returns {boolean} True for undefined, null, a string (type 'string'), or a finite number (type 'number').
 */
function isOptional(value, type) {
  if (value === undefined || value === null) return true;
  return type === 'number' ? Number.isFinite(value) : typeof value === type;
}

/**
 * Tests whether a key can be stored as an object property.
 *
 * @param {string} key - Property name.
 * @returns {boolean} False for keys that would change the object itself.
 */
function isStorableKey(key) {
  return !UNSTORABLE_KEYS.includes(key);
}

/**
 * Tests whether a value is one valid project field definition.
 *
 * @param {unknown} field - Field from the file.
 * @returns {boolean} True when key, label, type, and status are valid.
 */
function isField(field) {
  return isObject(field)
    && isId(field.key) && isStorableKey(field.key)
    && typeof field.label === 'string'
    && FIELD_TYPES.includes(/** @type {string} */ (field.type))
    && FIELD_STATUSES.includes(/** @type {string} */ (field.status))
    && (field.options === undefined || (Array.isArray(field.options) && field.options.every((o) => typeof o === 'string')));
}

/**
 * Says what is wrong with one project record, if anything.
 *
 * @param {unknown} project - Project from the file.
 * @returns {string|null} A short description of the problem, or null when the project is valid.
 * @remarks A v1 project has a content string; a v2 project has a title and a field list.
 */
function projectProblem(project) {
  if (!isObject(project)) return 'a project is not readable';
  if (!isId(project.id)) return 'a project has no id';
  if (!isTimestamp(project.createdAt) || !isTimestamp(project.updatedAt)) return 'a project has no valid date';
  if (Array.isArray(project.fields)) {
    if (typeof project.title !== 'string') return 'a project has no title';
    if (!project.fields.every(isField)) return 'a project has a field the app cannot read';
    return null;
  }
  return typeof project.content === 'string' ? null : 'a project has no title or fields';
}

/**
 * Tests whether a value is a valid sample.metadata object.
 *
 * @param {unknown} metadata - Metadata from the file.
 * @returns {boolean} True for an object whose keys are storable and whose values are text, numbers, booleans, or null.
 */
function isMetadata(metadata) {
  if (!isObject(metadata)) return false;
  return Object.entries(metadata).every(([key, value]) => isStorableKey(key)
    && (value === null || ['string', 'number', 'boolean'].includes(typeof value)));
}

/**
 * Says what is wrong with one sample record, if anything.
 *
 * @param {unknown} sample - Sample from the file.
 * @param {Set<string>} projectIds - Ids of the projects in the file.
 * @returns {string|null} A short description of the problem, or null when the sample is valid.
 */
function sampleProblem(sample, projectIds) {
  if (!isObject(sample)) return 'a sample is not readable';
  if (!isId(sample.id)) return 'a sample has no id';
  if (!projectIds.has(/** @type {string} */ (sample.projectId))) return 'a sample belongs to a project that is not in the file';
  if (typeof sample.sampleId !== 'string' || typeof sample.scannedAt !== 'string') return 'a sample has no sample ID or date';
  if (!isTimestamp(sample.createdAt) || !isTimestamp(sample.updatedAt)) return 'a sample has no valid date';
  if (!['latitude', 'longitude', 'gpsAccuracy'].every((k) => isOptional(sample[k], 'number'))) return 'a sample has unreadable GPS values';
  if (!isOptional(sample.photoFilename, 'string') || !isOptional(sample.scannedAtOffset, 'string')) return 'a sample has an unreadable value';
  if (sample.metadata !== undefined && !isMetadata(sample.metadata)) return 'a sample has unreadable field values';
  if (sample.editLog !== undefined && !(Array.isArray(sample.editLog) && sample.editLog.every(isObject))) {
    return 'a sample has an unreadable edit history';
  }
  return null;
}

/**
 * Tests whether two records of a list share an id.
 *
 * @param {Array<Record<string, unknown>>} records - Records with an id.
 * @returns {boolean} True when two records share an id.
 */
function hasRepeatedId(records) {
  return new Set(records.map((r) => r.id)).size !== records.length;
}

/**
 * Builds the error for a backup file whose contents are damaged.
 *
 * @param {string} problem - What is wrong, for example 'a sample has no id'.
 * @returns {BackupFileError} Error that says nothing was changed and what to do.
 */
function damaged(problem) {
  return new BackupFileError(
    `This backup file is damaged: ${problem}. Nothing was changed. Make a new backup on the phone that has the data, then try again.`,
  );
}

/**
 * Parses and fully checks the text of a backup file, before anything is written.
 *
 * @param {string} text - File contents.
 * @returns {BackupRecords} Every project and sample in the file, with every
 *   reserved pipe ("|", "｜") written as "/" (js/reserved-pipe.js).
 * @throws {BackupFileError} If the text is not an eDNALite backup, comes from
 *   a newer app version, or holds a record the app cannot read.
 * @remarks Records are kept as they are (unknown properties included), so v1
 * projects and samples saved by older versions restore unchanged. The checks
 * run on the file as written; the pipe rule is applied after them.
 * @example
 * const records = parseBackupFile(await file.text());
 */
export function parseBackupFile(text) {
  const notBackup = new BackupFileError(
    'This is not an eDNALite backup file. Pick the eDNALite-backup .json file made with Back up all data.',
  );
  /** @type {unknown} */
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw notBackup;
  }
  if (!isObject(data) || data.format !== BACKUP_FORMAT) throw notBackup;
  if (typeof data.version !== 'number' || data.version > BACKUP_VERSION) {
    throw new BackupFileError('This backup is from a newer version of eDNALite. Update the app (reload it), then try again.');
  }
  const { projects, samples } = data;
  if (!Array.isArray(projects) || !Array.isArray(samples)) throw damaged('the project or sample list is missing');
  if (projects.length === 0) throw damaged('it holds no projects');

  for (const project of projects) {
    const problem = projectProblem(project);
    if (problem) throw damaged(problem);
  }
  if (hasRepeatedId(projects)) throw damaged('two projects have the same id');
  const projectIds = new Set(projects.map((p) => p.id));
  for (const sample of samples) {
    const problem = sampleProblem(sample, projectIds);
    if (problem) throw damaged(problem);
  }
  if (hasRepeatedId(samples)) throw damaged('two samples have the same id');

  return { projects: sanitizeDeep(projects), samples: sanitizeDeep(samples) };
}

/**
 * Writes "1 project" or "2 projects".
 *
 * @param {number} count - How many.
 * @param {string} noun - Singular noun that takes an "s" in the plural.
 * @returns {string} Count and noun, plural unless the count is 1.
 * @example
 * plural(2, 'sample'); // '2 samples'
 */
export function plural(count, noun) {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

/**
 * Writes the one-line summary shown before a restore.
 *
 * @param {{ projects: number, samples: number }} totals - Projects and samples in the backup.
 * @param {RestoreCounts} counts - What the restore will do, over projects and samples together.
 * @returns {string} For example '12 projects, 340 samples: 3 new, 0 replaced, 337 already here.'
 * @example
 * restoreSummary({ projects: 1, samples: 2 }, { added: 3, replaced: 0, unchanged: 0 });
 */
export function restoreSummary(totals, counts) {
  return `${plural(totals.projects, 'project')}, ${plural(totals.samples, 'sample')}: `
    + `${counts.added} new, ${counts.replaced} replaced, ${counts.unchanged} already here.`;
}
