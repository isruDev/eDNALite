// Storage and export together: records written through js/db.js, read back,
// and exported through js/export.js.
import { describe, it, expect } from 'vitest';
import Papa from '../lib/papaparse.min.js';
import initSqlJs from '../lib/sql-wasm.js';
import { locateSqlWasm } from './support/package-file.js';
import {
  initDB,
  createProject,
  createProjectFromSchema,
  updateProjectSchema,
  getProject,
  createSample,
  updateSample,
  getSamplesByProject,
} from '../js/db.js';
import { projectSchema } from '../js/field-model.js';
import { generateCSV, generateSQLite } from '../js/export.js';

/**
 * Opens a database that no other test uses.
 *
 * @returns {Promise<import('idb').IDBPDatabase>} The open database.
 */
function openTestDB() {
  return initDB(`edna-integration-${crypto.randomUUID()}`);
}

/**
 * Exports a stored project as CSV and parses the result into objects.
 *
 * @param {string} projectId - UUID of the project.
 * @param {import('idb').IDBPDatabase} db - Database holding the project.
 * @returns {Promise<Array<Record<string, string>>>} One object per sample, keyed by CSV header.
 */
async function exportedRows(projectId, db) {
  const csv = generateCSV(await getProject(projectId, db), await getSamplesByProject(projectId, db));
  return Papa.parse(csv, { header: true }).data;
}

const NO_FIX = { latitude: null, longitude: null, gpsAccuracy: null };

describe('saved samples in the CSV export', () => {
  it('exports a GPS-tagged sample of a v1 project with every stored value', async () => {
    const db = await openTestDB();
    const project = await createProject('Field Study 2026\nCollector\nHabitat Type', db);
    await createSample(project.id, {
      sampleId: 'QR-SCAN-001',
      scannedAt: '2026-03-17T14:30',
      latitude: 47.6062,
      longitude: -122.3321,
      gpsAccuracy: 4.8,
      metadata: { Collector: 'Dr. Smith', 'Habitat Type': 'Riparian' },
      photoFilename: 'Field_Study_2026_QR-SCAN-001.jpg',
    }, db);

    expect(await exportedRows(project.id, db)).toEqual([{
      'Project Name': 'Field Study 2026',
      eventID: 'QR-SCAN-001',
      eventDate: '2026-03-17T14:30',
      decimalLatitude: '47.6062',
      decimalLongitude: '-122.3321',
      'GPS Accuracy': '4.8',
      Photo: 'Field_Study_2026_QR-SCAN-001.jpg',
      Collector: 'Dr. Smith',
      'Habitat Type': 'Riparian',
      edit_log: '',
    }]);
    db.close();
  });

  it('exports a sample saved without a GPS fix with empty coordinate cells', async () => {
    const db = await openTestDB();
    const project = await createProject('Indoor\nSite', db);
    await createSample(project.id, {
      sampleId: 'NO-GPS-001', scannedAt: '2026-03-17T08:00', ...NO_FIX, metadata: { Site: 'Lab' },
    }, db);

    const [row] = await exportedRows(project.id, db);
    expect([row.decimalLatitude, row.decimalLongitude, row['GPS Accuracy'], row.Photo]).toEqual(['', '', '', '']);
    db.close();
  });

  it('exports only the samples of the requested project, newest first', async () => {
    const db = await openTestDB();
    const a = await createProject('Project A\nField', db);
    const b = await createProject('Project B\nField', db);
    await createSample(a.id, { sampleId: 'A-001', scannedAt: '2026-03-17T09:00', ...NO_FIX, metadata: {} }, db);
    await createSample(a.id, { sampleId: 'A-002', scannedAt: '2026-03-17T09:10', ...NO_FIX, metadata: {} }, db);
    await createSample(b.id, { sampleId: 'B-001', scannedAt: '2026-03-17T09:05', ...NO_FIX, metadata: {} }, db);

    expect((await exportedRows(a.id, db)).map((row) => row.eventID)).toEqual(['A-002', 'A-001']);
    db.close();
  });

  it('exports an edited value together with its history, and keeps the sampling time', async () => {
    const db = await openTestDB();
    const project = await createProjectFromSchema({
      title: 'Lake', templateId: 'aquatic',
      fields: [{ key: 'ph', label: 'pH', type: 'number', status: 'optional' }],
    }, db);
    const sample = await createSample(project.id, {
      sampleId: 'V2-LOG', scannedAt: '2026-03-17T11:00', ...NO_FIX, metadata: { ph: '7.3' },
    }, db);
    await updateSample(sample.id, { metadata: { ph: '7.5' } }, db);

    const [row] = await exportedRows(project.id, db);
    expect(row.pH).toBe('7.5');
    expect(row.eventDate).toBe('2026-03-17T11:00');
    expect(row.edit_log).toMatch(/^\d{4}-\d{2}-\d{2}T\S+Z pH: 7\.3 -> 7\.5$/);
    db.close();
  });
});

describe('a v1 project edited into the v2 format', () => {
  it('keeps exporting the values of samples saved before the change', async () => {
    const db = await openTestDB();
    const project = await createProject('River\nSite\n[checkbox]Blank Used?', db);
    await createSample(project.id, {
      sampleId: 'OLD-1', scannedAt: '2026-03-17T10:00', ...NO_FIX,
      metadata: { Site: 'North Bank', 'Blank Used?': 'true' },
    }, db);

    const schema = projectSchema(await getProject(project.id, db));
    schema.fields[0] = { ...schema.fields[0], label: 'Location' };
    await updateProjectSchema(project.id, schema, db);

    const [row] = await exportedRows(project.id, db);
    expect(row.Location).toBe('North Bank');
    expect(row['Blank Used?']).toBe('true');
    db.close();
  });

  it('still exports a value whose field was removed from the project', async () => {
    const db = await openTestDB();
    const project = await createProject('River\nSite\nDepth', db);
    await createSample(project.id, {
      sampleId: 'OLD-1', scannedAt: '2026-03-17T10:00', ...NO_FIX, metadata: { Site: 'North Bank', Depth: '2.5' },
    }, db);

    const schema = projectSchema(await getProject(project.id, db));
    await updateProjectSchema(project.id, { ...schema, fields: schema.fields.slice(0, 1) }, db);

    const [row] = await exportedRows(project.id, db);
    expect(row.Depth).toBe('2.5');
    db.close();
  });
});

describe('saved samples in the SQLite export', () => {
  it('holds the same values as the CSV export', async () => {
    const db = await openTestDB();
    const project = await createProject('Étude Rivière\nSite', db);
    await createSample(project.id, {
      sampleId: 'SQL-1', scannedAt: '2026-03-17T10:00', latitude: -33.8688, longitude: 151.2093, gpsAccuracy: 12,
      metadata: { Site: 'Barrage "Sud", rive gauche' },
    }, db);

    const bytes = await generateSQLite(
      await getProject(project.id, db), await getSamplesByProject(project.id, db), locateSqlWasm,
    );
    const SQL = await initSqlJs({ locateFile: locateSqlWasm });
    const sqlite = new SQL.Database(bytes);
    const [result] = sqlite.exec('SELECT project_name, eventID, decimalLatitude, decimalLongitude, gps_accuracy, site FROM samples');
    sqlite.close();

    expect(result.values).toEqual([
      ['Étude Rivière', 'SQL-1', -33.8688, 151.2093, 12, 'Barrage "Sud", rive gauche'],
    ]);
    db.close();
  });
});
