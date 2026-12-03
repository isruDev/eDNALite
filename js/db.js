// IndexedDB storage for projects and samples. The only data layer of the app.
import { openDB } from 'idb';
import { diffSample } from './edit-log.js';
import { sanitizeDeep } from './reserved-pipe.js';

// Every record is written through sanitizeDeep(): "|" and "｜" are reserved by
// the app (js/reserved-pipe.js) and are stored as "/", whatever route the text
// came in by.

/**
 * A project record. v1 records carry `content`; v2 records carry `title`,
 * `templateId`, and `fields`. Read either through projectSchema() in field-model.js.
 *
 * @typedef {Object} Project
 * @property {string} id - UUID.
 * @property {string} [content] - v1 only: title line followed by one field per line.
 * @property {string} [title] - v2 only: project title.
 * @property {string|null} [templateId] - v2 only: preset the project started from.
 * @property {import('./field-model.js').FieldDef[]} [fields] - v2 only: metadata fields.
 * @property {string} createdAt - ISO 8601 UTC timestamp.
 * @property {string} updatedAt - ISO 8601 UTC timestamp.
 */

/**
 * The values a caller supplies to create a sample.
 *
 * @typedef {Object} NewSample
 * @property {string} sampleId - Identifier scanned from the label or typed by the user.
 * @property {string} scannedAt - Sampling time as entered in the form (local time, no UTC offset).
 * @property {string|null} [scannedAtOffset] - UTC offset of the device zone at the sampling
 *   time ("+HH:MM"), stored when the sample is saved. Older samples have none.
 * @property {number|null} [latitude] - Decimal degrees (WGS84), or null without a GPS fix.
 * @property {number|null} [longitude] - Decimal degrees (WGS84), or null without a GPS fix.
 * @property {number|null} [gpsAccuracy] - Horizontal accuracy in meters, or null without a GPS fix.
 * @property {Record<string, string>} [metadata] - Values keyed by field key.
 * @property {string|null} [photoFilename] - Filename of the site photo saved to the device.
 */

/**
 * A stored sample record.
 *
 * @typedef {Object} Sample
 * @property {string} id - UUID.
 * @property {string} projectId - UUID of the parent project.
 * @property {string} sampleId - Identifier scanned from the label or typed by the user.
 * @property {string} scannedAt - Sampling time as entered in the form (local time, no UTC offset).
 * @property {string|null} [scannedAtOffset] - UTC offset of the device zone at the sampling
 *   time ("+HH:MM"), or null. Missing on samples saved by older versions; exports
 *   then use the offset of the exporting device.
 * @property {number|null} latitude - Decimal degrees (WGS84), or null without a GPS fix.
 * @property {number|null} longitude - Decimal degrees (WGS84), or null without a GPS fix.
 * @property {number|null} gpsAccuracy - Horizontal accuracy in meters, or null without a GPS fix.
 * @property {Record<string, string>} metadata - Values keyed by field key.
 * @property {string|null} photoFilename - Filename of the site photo saved to the device, or null.
 * @property {import('./edit-log.js').EditLogEntry[]} [editLog] - Append-only history of edits.
 *   Samples without one are treated as having an empty history.
 * @property {string} createdAt - ISO 8601 UTC timestamp.
 * @property {string} updatedAt - ISO 8601 UTC timestamp.
 */

/** @typedef {{ title: string, fields: Array<{ name: string, type: 'text' | 'checkbox' }> }} ParsedProject */

const DB_NAME = 'edna-logger';
const DB_VERSION = 1;

/**
 * The app's connection to DB_NAME, opened on first use.
 *
 * @type {Promise<import('idb').IDBPDatabase>|null}
 */
let appConnection = null;

/**
 * Opens a database, creating the object stores when it is new.
 *
 * @param {string} name - Database name.
 * @param {() => void} [onTerminated] - Called when the browser closes the connection.
 * @returns {Promise<import('idb').IDBPDatabase>} The open database.
 * @throws {DOMException} If the browser blocks IndexedDB (for example a private window).
 */
function open(name, onTerminated) {
  return openDB(name, DB_VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains('projects')) {
        db.createObjectStore('projects', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('samples')) {
        const sampleStore = db.createObjectStore('samples', { keyPath: 'id' });
        sampleStore.createIndex('projectId', 'projectId', { unique: false });
      }
    },
    terminated: onTerminated,
  });
}

/**
 * Forgets the app connection so the next call opens a new one.
 *
 * @returns {void}
 */
function forgetAppConnection() {
  appConnection = null;
}

/**
 * Opens the database, creating the object stores when it is new.
 *
 * @param {string} [name] - Database name. Tests pass a unique name for isolation.
 * @returns {Promise<import('idb').IDBPDatabase>} With no name: the app's database
 *   connection, shared by every call. With a name: a new connection the caller closes.
 * @throws {DOMException} If the browser blocks IndexedDB (for example a private window).
 * @remarks The shared connection is reopened on the next call when opening
 * fails or the browser closes it.
 * @example
 * const db = await initDB();
 */
export function initDB(name) {
  if (name !== undefined) return open(name);
  if (!appConnection) {
    appConnection = open(DB_NAME, forgetAppConnection);
    appConnection.catch(forgetAppConnection);
  }
  return appConnection;
}

/**
 * Asks the browser to keep the app's data when the device runs low on storage.
 *
 * @returns {Promise<boolean>} True when storage is persistent. False when the
 *   browser refuses, has no Storage API, or the request fails.
 * @remarks Without this, browsers may evict IndexedDB data of sites that have
 * not been opened for a while. Safari grants it mainly to apps added to the
 * Home Screen; Firefox asks the user.
 * @example
 * if (!(await requestPersistentStorage())) console.warn('Browser may evict stored samples.');
 */
export async function requestPersistentStorage() {
  if (typeof navigator.storage?.persist !== 'function') return false;
  try {
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

/**
 * Builds a comparator that sorts records by a timestamp string, newest first.
 *
 * @param {'updatedAt'|'scannedAt'} key - Record property holding the timestamp.
 * @returns {(a: Record<string, unknown>, b: Record<string, unknown>) => number} Comparator for
 *   Array.prototype.sort. Records without the property sort last.
 */
function newestFirst(key) {
  return (a, b) => {
    const left = String(a[key] ?? '');
    const right = String(b[key] ?? '');
    if (left === right) return 0;
    return left < right ? 1 : -1;
  };
}

/**
 * Parses a v1 project content string.
 *
 * @param {string} content - Newline-separated text: the first non-empty line is
 *   the title, each later non-empty line is a field name. A `[checkbox]` prefix
 *   marks a checkbox field.
 * @returns {ParsedProject} Title and fields, trimmed of whitespace.
 * @example
 * parseProject('River\nSite\n[checkbox]Blank?');
 * // { title: 'River', fields: [{ name: 'Site', type: 'text' }, { name: 'Blank?', type: 'checkbox' }] }
 */
export function parseProject(content) {
  const [title = '', ...fieldLines] = content
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const fields = fieldLines.map((line) => (line.startsWith('[checkbox]')
    ? { name: line.slice('[checkbox]'.length), type: /** @type {const} */ ('checkbox') }
    : { name: line, type: /** @type {const} */ ('text') }));
  return { title, fields };
}

/**
 * Creates a project in the v1 format (content string).
 *
 * @param {string} content - Title line followed by one field per line (see parseProject).
 * @param {import('idb').IDBPDatabase} [db] - Open database. Defaults to the app's database.
 * @returns {Promise<Project>} The new project record.
 * @example
 * const project = await createProject('River Survey\nSite\npH');
 */
export async function createProject(content, db) {
  const conn = db ?? await initDB();
  const now = new Date().toISOString();
  const project = sanitizeDeep({
    id: crypto.randomUUID(),
    content,
    createdAt: now,
    updatedAt: now,
  });
  await conn.put('projects', project);
  return project;
}

/**
 * Creates a project in the v2 format (title and field definitions).
 *
 * @param {import('./field-model.js').ProjectSchema} schema - Project schema.
 * @param {import('idb').IDBPDatabase} [db] - Open database. Defaults to the app's database.
 * @returns {Promise<Project>} The new project record.
 * @example
 * await createProjectFromSchema({ title: 'Lake', templateId: 'aquatic', fields: PRESETS.aquatic.fields });
 */
export async function createProjectFromSchema(schema, db) {
  const conn = db ?? await initDB();
  const now = new Date().toISOString();
  const project = sanitizeDeep({
    id: crypto.randomUUID(),
    title: schema.title,
    templateId: schema.templateId,
    fields: schema.fields,
    createdAt: now,
    updatedAt: now,
  });
  await conn.put('projects', project);
  return project;
}

/**
 * Replaces a project's title and field definitions, writing the v2 format.
 *
 * @param {string} id - The project UUID.
 * @param {import('./field-model.js').ProjectSchema} schema - New schema.
 * @param {import('idb').IDBPDatabase} [db] - Open database. Defaults to the app's database.
 * @returns {Promise<Project>} The updated project record.
 * @throws {Error} If no project exists with the given id.
 * @remarks A v1 project loses its content string and becomes a v2 project.
 * Samples are not touched: the caller keeps each field's key, so stored values
 * stay attached when a label changes.
 * @example
 * await updateProjectSchema(project.id, { ...projectSchema(project), title: 'New Title' });
 */
export async function updateProjectSchema(id, schema, db) {
  const conn = db ?? await initDB();
  const tx = conn.transaction('projects', 'readwrite');
  const existing = await tx.store.get(id);
  if (!existing) {
    throw new Error(`Project not found: ${id}`);
  }
  const { content: _v1Content, ...rest } = existing;
  const updated = sanitizeDeep({
    ...rest,
    title: schema.title,
    templateId: schema.templateId,
    fields: schema.fields,
    updatedAt: new Date().toISOString(),
  });
  await tx.store.put(updated);
  await tx.done;
  return updated;
}

/**
 * Retrieves all projects, most recently updated first.
 *
 * @param {import('idb').IDBPDatabase} [db] - Open database. Defaults to the app's database.
 * @returns {Promise<Project[]>} All project records.
 * @example
 * const projects = await getAllProjects();
 */
export async function getAllProjects(db) {
  const conn = db ?? await initDB();
  const all = await conn.getAll('projects');
  return all.sort(newestFirst('updatedAt'));
}

/**
 * Retrieves a single project by its ID.
 *
 * @param {string} id - The project UUID.
 * @param {import('idb').IDBPDatabase} [db] - Open database. Defaults to the app's database.
 * @returns {Promise<Project|undefined>} The project, or undefined if not found.
 * @example
 * const project = await getProject('abc-123'); // undefined when missing
 */
export async function getProject(id, db) {
  const conn = db ?? await initDB();
  return conn.get('projects', id);
}

/**
 * Deletes a project and all of its samples in a single transaction.
 *
 * @param {string} id - The project UUID to delete.
 * @param {import('idb').IDBPDatabase} [db] - Open database. Defaults to the app's database.
 * @returns {Promise<void>}
 * @throws {Error} If no project exists with the given id.
 * @example
 * await deleteProject(project.id);
 */
export async function deleteProject(id, db) {
  const conn = db ?? await initDB();
  const tx = conn.transaction(['projects', 'samples'], 'readwrite');
  const projectStore = tx.objectStore('projects');
  const sampleStore = tx.objectStore('samples');

  if (!(await projectStore.get(id))) {
    throw new Error(`Project not found: ${id}`);
  }
  const sampleKeys = await sampleStore.index('projectId').getAllKeys(id);
  await Promise.all([
    projectStore.delete(id),
    ...sampleKeys.map((key) => sampleStore.delete(key)),
    tx.done,
  ]);
}

/**
 * Creates a sample with an empty edit log.
 *
 * @param {string} projectId - UUID of the parent project.
 * @param {NewSample} sampleData - Values of the new sample. Coordinates,
 *   accuracy, scannedAtOffset, and photoFilename default to null, metadata to {}.
 * @param {import('idb').IDBPDatabase} [db] - Open database. Defaults to the app's database.
 * @returns {Promise<Sample>} The new sample record.
 * @example
 * await createSample(project.id, { sampleId: 'S-001', scannedAt: '2026-03-17T10:00',
 *   latitude: null, longitude: null, gpsAccuracy: null, metadata: {} });
 */
export async function createSample(projectId, sampleData, db) {
  const conn = db ?? await initDB();
  const now = new Date().toISOString();
  const sample = sanitizeDeep({
    id: crypto.randomUUID(),
    projectId,
    sampleId: sampleData.sampleId,
    scannedAt: sampleData.scannedAt,
    scannedAtOffset: sampleData.scannedAtOffset ?? null,
    latitude: sampleData.latitude ?? null,
    longitude: sampleData.longitude ?? null,
    gpsAccuracy: sampleData.gpsAccuracy ?? null,
    metadata: sampleData.metadata ?? {},
    photoFilename: sampleData.photoFilename ?? null,
    editLog: [],
    createdAt: now,
    updatedAt: now,
  });
  await conn.put('samples', sample);
  return sample;
}

/**
 * Retrieves all samples of a project, latest sampling time first.
 *
 * @param {string} projectId - UUID of the parent project.
 * @param {import('idb').IDBPDatabase} [db] - Open database. Defaults to the app's database.
 * @returns {Promise<Sample[]>} The project's samples. Empty for an unknown project.
 * @example
 * const samples = await getSamplesByProject(project.id);
 */
export async function getSamplesByProject(projectId, db) {
  const conn = db ?? await initDB();
  const all = await conn.getAllFromIndex('samples', 'projectId', projectId);
  return all.sort(newestFirst('scannedAt'));
}

/**
 * Retrieves a single sample by its UUID.
 *
 * @param {string} id - The sample UUID.
 * @param {import('idb').IDBPDatabase} [db] - Open database. Defaults to the app's database.
 * @returns {Promise<Sample|undefined>} The sample, or undefined if not found.
 * @example
 * const sample = await getSample('def-456'); // undefined when missing
 */
export async function getSample(id, db) {
  const conn = db ?? await initDB();
  return conn.get('samples', id);
}

/**
 * Merges updates into a sample and records every changed value in its edit log.
 *
 * @param {string} id - The sample UUID to update.
 * @param {Partial<Sample>} updates - Properties to change. id, projectId,
 *   createdAt, and editLog are ignored.
 * @param {import('idb').IDBPDatabase} [db] - Open database. Defaults to the app's database.
 * @returns {Promise<Sample>} The updated sample record.
 * @throws {Error} If no sample exists with the given id.
 * @remarks Properties absent from `updates` keep their value, so the sampling
 * time changes only when `updates.scannedAt` is set. Metadata is merged key by
 * key: values under keys absent from `updates.metadata` (for example a removed
 * field) are kept. The read and the write share one transaction.
 * @example
 * await updateSample(sample.id, { metadata: { ph: '7.4' } }); // appends to sample.editLog
 */
export async function updateSample(id, updates, db) {
  const conn = db ?? await initDB();
  const tx = conn.transaction('samples', 'readwrite');
  const stored = await tx.store.get(id);
  if (!stored) {
    throw new Error(`Sample not found: ${id}`);
  }
  // Both sides are cleaned before the diff, so a value saved before the
  // reserved pipe rule logs no change the user did not make.
  const existing = sanitizeDeep(stored);
  const changes = sanitizeDeep(updates);
  const now = new Date().toISOString();
  const updated = {
    ...existing,
    ...changes,
    metadata: { ...(existing.metadata ?? {}), ...(changes.metadata ?? {}) },
    editLog: [...(existing.editLog ?? []), ...diffSample(existing, changes, now)],
    id: existing.id,
    projectId: existing.projectId,
    createdAt: existing.createdAt,
    updatedAt: now,
  };
  await tx.store.put(updated);
  await tx.done;
  return updated;
}

/**
 * Deletes a single sample by its UUID.
 *
 * @param {string} id - The sample UUID to delete.
 * @param {import('idb').IDBPDatabase} [db] - Open database. Defaults to the app's database.
 * @returns {Promise<void>}
 * @throws {Error} If no sample exists with the given id.
 * @example
 * await deleteSample(sample.id);
 */
export async function deleteSample(id, db) {
  const conn = db ?? await initDB();
  const tx = conn.transaction('samples', 'readwrite');
  if (!(await tx.store.get(id))) {
    throw new Error(`Sample not found: ${id}`);
  }
  await tx.store.delete(id);
  await tx.done;
}

/**
 * Finds the sample of a project that carries a given sample ID.
 *
 * @param {string} projectId - UUID of the parent project.
 * @param {string} sampleId - Sample ID to look for. Compared exactly, case-sensitive.
 * @param {import('idb').IDBPDatabase} [db] - Open database. Defaults to the app's database.
 * @returns {Promise<Sample|undefined>} The matching sample, or undefined if there is none.
 * @example
 * const duplicate = await getSampleBySampleId(project.id, 'S-001');
 */
export async function getSampleBySampleId(projectId, sampleId, db) {
  const conn = db ?? await initDB();
  const samples = await conn.getAllFromIndex('samples', 'projectId', projectId);
  return samples.find((s) => s.sampleId === sampleId);
}

/** The object stores a backup holds, in the order they are written. */
const BACKUP_STORES = /** @type {const} */ (['projects', 'samples']);

/**
 * Reads every project and every sample, for a backup.
 *
 * @param {import('idb').IDBPDatabase} [db] - Open database. Defaults to the app's database.
 * @returns {Promise<import('./backup.js').BackupRecords>} All records, as stored.
 * @remarks Both stores are read in one transaction, so the two lists match.
 * @example
 * const backup = buildBackup(await getAllRecords(), new Date());
 */
export async function getAllRecords(db) {
  const conn = db ?? await initDB();
  const tx = conn.transaction(BACKUP_STORES, 'readonly');
  const [projects, samples] = await Promise.all([
    tx.objectStore('projects').getAll(),
    tx.objectStore('samples').getAll(),
    tx.done,
  ]);
  return { projects, samples };
}

/**
 * Tests whether a backup copy of a record is newer than the copy on this phone.
 *
 * @param {{ updatedAt?: string }} incoming - Record from the backup.
 * @param {{ updatedAt?: string }} existing - Record stored on this phone.
 * @returns {boolean} True when the backup's updatedAt is later. A stored record
 *   without a readable updatedAt counts as older than any dated backup copy.
 */
function isNewer(incoming, existing) {
  const theirs = Date.parse(incoming.updatedAt ?? '');
  const ours = Date.parse(existing.updatedAt ?? '');
  if (Number.isNaN(theirs)) return false;
  return Number.isNaN(ours) || theirs > ours;
}

/**
 * Sorts the records of a backup into new, newer, and already stored.
 *
 * @param {import('idb').IDBPTransaction<unknown, string[], IDBTransactionMode>} tx - Transaction over both backup stores.
 * @param {import('./backup.js').BackupRecords} records - Records from the backup, already sanitized.
 * @returns {Promise<{ counts: import('./backup.js').RestoreCounts, writes: Array<{ store: string, record: Record<string, unknown> }> }>}
 *   The counts over projects and samples together, and the records to store.
 */
async function sortRestore(tx, records) {
  const counts = { added: 0, replaced: 0, unchanged: 0 };
  /** @type {Array<{ store: string, record: Record<string, unknown> }>} */
  const writes = [];
  for (const store of BACKUP_STORES) {
    const stored = new Map((await tx.objectStore(store).getAll()).map((r) => [r.id, r]));
    for (const record of records[store]) {
      const existing = stored.get(record.id);
      if (!existing) counts.added++;
      else if (isNewer(record, existing)) counts.replaced++;
      else {
        counts.unchanged++;
        continue;
      }
      writes.push({ store, record });
    }
  }
  return { counts, writes };
}

/**
 * Works out what restoring a backup will do, without writing anything.
 *
 * @param {import('./backup.js').BackupRecords} records - Records from parseBackupFile.
 * @param {import('idb').IDBPDatabase} [db] - Open database. Defaults to the app's database.
 * @returns {Promise<import('./backup.js').RestoreCounts>} New, replaced, and
 *   already-stored records, over projects and samples together.
 * @example
 * const counts = await planRestore(parseBackupFile(text));
 */
export async function planRestore(records, db) {
  const conn = db ?? await initDB();
  const tx = conn.transaction(BACKUP_STORES, 'readonly');
  const { counts } = await sortRestore(tx, sanitizeDeep(records));
  await tx.done;
  return counts;
}

/**
 * Restores a backup: adds every record this phone does not have, and replaces
 * a stored record only when the backup copy is newer (updatedAt).
 *
 * @param {import('./backup.js').BackupRecords} records - Records from parseBackupFile.
 * @param {import('idb').IDBPDatabase} [db] - Open database. Defaults to the app's database.
 * @returns {Promise<import('./backup.js').RestoreCounts>} What was done, over projects and samples together.
 * @throws {DOMException} When a record cannot be stored (for example the
 *   storage is full). The transaction is then aborted: nothing is changed.
 * @remarks Never deletes. Records are stored as they are in the backup
 * (v1 projects stay v1), through sanitizeDeep like every other save. The
 * reads and all writes share one transaction, so a restore is all or nothing.
 * @example
 * const { added } = await restoreRecords(parseBackupFile(text));
 */
export async function restoreRecords(records, db) {
  const conn = db ?? await initDB();
  const tx = conn.transaction(BACKUP_STORES, 'readwrite');
  /** @type {Promise<unknown>[]} */
  const pending = [];
  try {
    const { counts, writes } = await sortRestore(tx, sanitizeDeep(records));
    for (const { store, record } of writes) pending.push(tx.objectStore(store).put(record));
    await Promise.all([...pending, tx.done]);
    return counts;
  } catch (err) {
    // The writes already started fail with the abort; their errors are this one.
    for (const write of pending) write.catch(() => {});
    tx.done.catch(() => {});
    try {
      tx.abort();
    } catch {
      // The transaction has already ended (the browser aborted it).
    }
    throw err;
  }
}
