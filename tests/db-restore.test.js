// tests/db-restore.test.js
// Reading every record for a backup, and restoring one: adds only, newer wins,
// one transaction.
import { describe, it, expect, afterEach } from 'vitest';
import {
  initDB, createProject, createProjectFromSchema, createSample, updateSample,
  getAllRecords, planRestore, restoreRecords, getProject, getSample,
} from '../js/db.js';
import { buildBackup, parseBackupFile } from '../js/backup.js';
import { projectSchema } from '../js/field-model.js';

/** Databases opened by a test, closed after it. */
const opened = [];

/**
 * Opens a fresh, empty database for one test.
 *
 * @returns {Promise<import('idb').IDBPDatabase>} The open database.
 */
async function freshDB() {
  const db = await initDB(`restore-test-${crypto.randomUUID()}`);
  opened.push(db);
  return db;
}

afterEach(() => {
  while (opened.length) opened.pop().close();
});

const OLD = '2026-01-01T00:00:00.000Z';
const NEW = '2026-06-01T00:00:00.000Z';

/**
 * Builds a v2 project record.
 *
 * @param {string} id - Project id.
 * @param {string} updatedAt - Last change time.
 * @param {string} [title] - Project title.
 * @returns {import('../js/db.js').Project} The record.
 */
function project(id, updatedAt, title = `Lake ${id}`) {
  return { id, title, templateId: 'custom', fields: [], createdAt: OLD, updatedAt };
}

/**
 * Builds a sample record.
 *
 * @param {string} id - Record id.
 * @param {string} projectId - Parent project id.
 * @param {string} updatedAt - Last change time.
 * @param {Record<string, string>} [metadata] - Field values.
 * @returns {import('../js/db.js').Sample} The record.
 */
function sample(id, projectId, updatedAt, metadata = {}) {
  return {
    id, projectId, sampleId: `S-${id}`, scannedAt: '2026-01-01T09:00', scannedAtOffset: null,
    latitude: null, longitude: null, gpsAccuracy: null, metadata, photoFilename: null, editLog: [],
    createdAt: OLD, updatedAt,
  };
}

/**
 * Stores records straight into a database, bypassing the save paths.
 *
 * @param {import('idb').IDBPDatabase} db - Open database.
 * @param {{ projects?: object[], samples?: object[] }} records - Records to put as-is.
 * @returns {Promise<void>}
 */
async function seed(db, { projects = [], samples = [] }) {
  const tx = db.transaction(['projects', 'samples'], 'readwrite');
  await Promise.all([
    ...projects.map((p) => tx.objectStore('projects').put(p)),
    ...samples.map((s) => tx.objectStore('samples').put(s)),
    tx.done,
  ]);
}

/**
 * Reads both stores, sorted by id, for comparing whole databases.
 *
 * @param {import('idb').IDBPDatabase} db - Open database.
 * @returns {Promise<{ projects: object[], samples: object[] }>} All records.
 */
async function snapshot(db) {
  const byId = (a, b) => (a.id < b.id ? -1 : 1);
  return {
    projects: (await db.getAll('projects')).sort(byId),
    samples: (await db.getAll('samples')).sort(byId),
  };
}

describe('getAllRecords', () => {
  it('returns every project and every sample of every project', async () => {
    const db = await freshDB();
    const a = await createProject('Creek\nSite', db);
    const b = await createProjectFromSchema({ title: 'Lake', templateId: 'custom', fields: [] }, db);
    await createSample(a.id, { sampleId: 'A-1', scannedAt: '2026-01-01T09:00' }, db);
    await createSample(b.id, { sampleId: 'B-1', scannedAt: '2026-01-01T09:00' }, db);
    await createSample(b.id, { sampleId: 'B-2', scannedAt: '2026-01-01T10:00' }, db);

    const records = await getAllRecords(db);
    expect(records.projects.map((p) => p.id).sort()).toEqual([a.id, b.id].sort());
    expect(records.samples.map((s) => s.sampleId).sort()).toEqual(['A-1', 'B-1', 'B-2']);
  });
});

describe('restoreRecords', () => {
  it('round trip: a backup restored into an empty database gives the same records', async () => {
    const source = await freshDB();
    const v1 = await createProject('Old Creek\nSite\n[checkbox]Gloves', source);
    const v2 = await createProjectFromSchema({ title: 'Lake', templateId: 'aquatic', fields: [{ key: 'ph', label: 'pH', type: 'number', status: 'optional' }] }, source);
    const s1 = await createSample(v1.id, { sampleId: 'C-1', scannedAt: '2026-01-01T09:00', metadata: { Site: 'Bridge', Gloves: 'true' } }, source);
    await createSample(v2.id, { sampleId: 'L-1', scannedAt: '2026-01-01T10:00', latitude: 44.5, longitude: -76.3, gpsAccuracy: 4, metadata: { ph: '7.4' }, photoFilename: 'Lake_L-1.jpg' }, source);
    await updateSample(s1.id, { metadata: { Site: 'Weir' } }, source);

    const text = buildBackup(await getAllRecords(source), new Date()).text;
    const target = await freshDB();
    const counts = await restoreRecords(parseBackupFile(text), target);

    expect(counts).toEqual({ added: 4, replaced: 0, unchanged: 0 });
    expect(await snapshot(target)).toEqual(await snapshot(source));
  });

  it('restores a v1 project as it is, and the app reads it', async () => {
    const db = await freshDB();
    const v1 = { id: 'v1', content: 'Old Creek\nSite', createdAt: OLD, updatedAt: OLD };
    await restoreRecords({ projects: [v1], samples: [] }, db);
    const stored = await getProject('v1', db);
    expect(stored).toEqual(v1);
    expect(projectSchema(stored).title).toBe('Old Creek');
    expect(projectSchema(stored).fields.map((f) => f.key)).toEqual(['Site']);
  });

  it('replaces a record only when the backup copy is newer', async () => {
    const db = await freshDB();
    await seed(db, {
      projects: [project('older-here', OLD, 'Phone old'), project('newer-here', NEW, 'Phone new'), project('same', OLD, 'Phone same')],
    });
    const counts = await restoreRecords({
      projects: [project('older-here', NEW, 'Backup new'), project('newer-here', OLD, 'Backup old'), project('same', OLD, 'Backup same')],
      samples: [],
    }, db);

    expect(counts).toEqual({ added: 0, replaced: 1, unchanged: 2 });
    expect((await getProject('older-here', db)).title).toBe('Backup new');
    expect((await getProject('newer-here', db)).title).toBe('Phone new');
    expect((await getProject('same', db)).title).toBe('Phone same');
  });

  it('a record on the phone with no updatedAt counts as older', async () => {
    const db = await freshDB();
    const { updatedAt: _drop, ...undated } = project('p', OLD, 'Phone');
    await seed(db, { projects: [undated] });
    const counts = await restoreRecords({ projects: [project('p', OLD, 'Backup')], samples: [] }, db);
    expect(counts.replaced).toBe(1);
    expect((await getProject('p', db)).title).toBe('Backup');
  });

  it('never deletes: records missing from the backup stay', async () => {
    const db = await freshDB();
    await seed(db, { projects: [project('only-here', OLD)], samples: [sample('s-here', 'only-here', OLD), sample('s-mine', 'p', OLD)] });
    await restoreRecords({ projects: [project('p', NEW)], samples: [sample('s-new', 'p', NEW)] }, db);

    const after = await snapshot(db);
    expect(after.projects.map((p) => p.id)).toEqual(['only-here', 'p']);
    expect(after.samples.map((s) => s.id)).toEqual(['s-here', 's-mine', 's-new']);
  });

  it('restoring the same backup twice adds nothing the second time', async () => {
    const db = await freshDB();
    const records = { projects: [project('p', OLD)], samples: [sample('s1', 'p', OLD), sample('s2', 'p', OLD)] };
    expect(await restoreRecords(records, db)).toEqual({ added: 3, replaced: 0, unchanged: 0 });
    expect(await restoreRecords(records, db)).toEqual({ added: 0, replaced: 0, unchanged: 3 });
    expect((await snapshot(db)).samples).toHaveLength(2);
  });

  it('writes every reserved pipe as "/", even in records that were not checked first', async () => {
    const db = await freshDB();
    await restoreRecords({
      projects: [project('p', OLD, 'Lake | North')],
      samples: [sample('s', 'p', OLD, { 'a｜b': 'x|y' })],
    }, db);
    expect((await getProject('p', db)).title).toBe('Lake / North');
    expect((await getSample('s', db)).metadata).toEqual({ 'a/b': 'x/y' });
  });

  it('is one transaction: a record that fails to store leaves the database unchanged', async () => {
    const db = await freshDB();
    await seed(db, { projects: [project('p', OLD, 'Phone')], samples: [sample('s-here', 'p', OLD)] });
    const before = await snapshot(db);

    const broken = { ...sample('s-bad', 'p', NEW), id: undefined };
    await expect(restoreRecords({
      projects: [project('p', NEW, 'Backup'), project('q', NEW)],
      samples: [sample('s-new', 'q', NEW), broken],
    }, db)).rejects.toThrow();

    expect(await snapshot(db)).toEqual(before);
  });
});

describe('planRestore', () => {
  it('gives the counts restoreRecords will give, and writes nothing', async () => {
    const db = await freshDB();
    await seed(db, { projects: [project('p', OLD), project('r', NEW)], samples: [sample('s1', 'p', OLD)] });
    const before = await snapshot(db);
    const records = {
      projects: [project('p', NEW), project('q', OLD), project('r', OLD)],
      samples: [sample('s1', 'p', OLD), sample('s2', 'q', OLD)],
    };

    const plan = await planRestore(records, db);
    expect(plan).toEqual({ added: 2, replaced: 1, unchanged: 2 });
    expect(await snapshot(db)).toEqual(before);
    expect(await restoreRecords(records, db)).toEqual(plan);
  });
});
