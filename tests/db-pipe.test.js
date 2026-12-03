// Every save into IndexedDB applies the reserved pipe rule (js/reserved-pipe.js),
// so a "|" or "｜" is never stored, even when the UI is bypassed.
import { describe, it, expect, afterEach } from 'vitest';
import {
  initDB, createProject, createProjectFromSchema, updateProjectSchema, createSample, updateSample,
} from '../js/db.js';

/** Matches either reserved pipe character anywhere in a JSON text. */
const ANY_PIPE = /[|｜]/;

/** @type {import('idb').IDBPDatabase[]} */
const open = [];

/**
 * Opens a fresh, uniquely named database for one test.
 *
 * @returns {Promise<import('idb').IDBPDatabase>} The open database.
 */
async function freshDb() {
  const db = await initDB(`pipe-test-${crypto.randomUUID()}`);
  open.push(db);
  return db;
}

afterEach(() => {
  while (open.length) open.pop().close();
});

/** A schema with pipes in the title, a field key, label, options, unit, and description. */
const SCHEMA = {
  title: 'Lake | North ｜ 2026',
  templateId: 'custom',
  fields: [
    { key: 'k|1', label: 'Depth | m', type: 'choice', status: 'optional', options: ['a|b', 'c｜d'], unit: 'm|s', description: 'x|y' },
  ],
};

describe('save paths store no reserved pipe', () => {
  it('createProject (v1 content)', async () => {
    const db = await freshDb();
    const project = await createProject('River | Survey\nSite｜Name\n[checkbox]A|B', db);
    expect(project.content).toBe('River / Survey\nSite/Name\n[checkbox]A/B');
    expect(JSON.stringify(await db.get('projects', project.id))).not.toMatch(ANY_PIPE);
  });

  it('createProjectFromSchema (title, custom field definitions)', async () => {
    const db = await freshDb();
    const project = await createProjectFromSchema(SCHEMA, db);
    expect(project.title).toBe('Lake / North / 2026');
    expect(project.fields[0]).toMatchObject({ key: 'k/1', label: 'Depth / m', options: ['a/b', 'c/d'], unit: 'm/s', description: 'x/y' });
    expect(JSON.stringify(await db.get('projects', project.id))).not.toMatch(ANY_PIPE);
  });

  it('updateProjectSchema', async () => {
    const db = await freshDb();
    const project = await createProjectFromSchema({ title: 'T', templateId: 'custom', fields: [] }, db);
    const updated = await updateProjectSchema(project.id, SCHEMA, db);
    expect(updated.title).toBe('Lake / North / 2026');
    expect(JSON.stringify(await db.get('projects', project.id))).not.toMatch(ANY_PIPE);
  });

  it('createSample (sample ID, time, metadata keys and values, photo name)', async () => {
    const db = await freshDb();
    const sample = await createSample('p', {
      sampleId: 'S|001', scannedAt: '2026｜06', metadata: { 'k|1': 'a|b', ok: 'c｜d' }, photoFilename: 'x|y.jpg',
    }, db);
    expect(sample).toMatchObject({ sampleId: 'S/001', scannedAt: '2026/06', metadata: { 'k/1': 'a/b', ok: 'c/d' }, photoFilename: 'x/y.jpg' });
    expect(JSON.stringify(await db.get('samples', sample.id))).not.toMatch(ANY_PIPE);
  });

  it('updateSample (values and the edit log)', async () => {
    const db = await freshDb();
    const sample = await createSample('p', { sampleId: 'S-1', scannedAt: '2026-06-12T09:14', metadata: { note: 'old' } }, db);
    const updated = await updateSample(sample.id, { sampleId: 'S|2', metadata: { note: 'new | text' } }, db);
    expect(updated.sampleId).toBe('S/2');
    expect(updated.metadata.note).toBe('new / text');
    expect(updated.editLog.map((e) => e.to)).toEqual(['S/2', 'new / text']);
    expect(JSON.stringify(await db.get('samples', sample.id))).not.toMatch(ANY_PIPE);
  });

  it('updateSample cleans old stored data without logging a change the user did not make', async () => {
    const db = await freshDb();
    const legacy = {
      id: 'old', projectId: 'p', sampleId: 'S|1', scannedAt: '2026-06-12T09:14', latitude: null, longitude: null,
      gpsAccuracy: null, metadata: { note: 'a|b' }, photoFilename: null,
      editLog: [{ at: 't', field: 'note', from: 'x|y', to: 'a|b' }], createdAt: 't', updatedAt: 't',
    };
    await db.put('samples', legacy);
    const updated = await updateSample('old', { metadata: { note: 'a|b' } }, db);
    expect(updated.editLog).toEqual([{ at: 't', field: 'note', from: 'x/y', to: 'a/b' }]);
    expect(JSON.stringify(await db.get('samples', 'old'))).not.toMatch(ANY_PIPE);
  });
});
