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
import PRESETS_BEFORE_MIXS from './support/presets-before-mixs.json';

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
      samp_name: 'QR-SCAN-001',
      project_name: 'Field Study 2026',
      collection_date: '2026-03-17T14:30:00-04:00',
      lat_lon: '47.6062 -122.3321',
      geodeticDatum: 'WGS84',
      preparations: '',
      dynamicProperties: '',
      misc_param: 'GPS accuracy;4.8 m | Site photo;Field_Study_2026_QR-SCAN-001.jpg | Collector;Dr. Smith | Habitat Type;Riparian',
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
    expect([row.lat_lon, row.geodeticDatum, row.misc_param]).toEqual(['', '', 'Site;Lab']);
    db.close();
  });

  it('exports only the samples of the requested project, newest first', async () => {
    const db = await openTestDB();
    const a = await createProject('Project A\nField', db);
    const b = await createProject('Project B\nField', db);
    await createSample(a.id, { sampleId: 'A-001', scannedAt: '2026-03-17T09:00', ...NO_FIX, metadata: {} }, db);
    await createSample(a.id, { sampleId: 'A-002', scannedAt: '2026-03-17T09:10', ...NO_FIX, metadata: {} }, db);
    await createSample(b.id, { sampleId: 'B-001', scannedAt: '2026-03-17T09:05', ...NO_FIX, metadata: {} }, db);

    expect((await exportedRows(a.id, db)).map((row) => row.samp_name)).toEqual(['A-002', 'A-001']);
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
    expect(row.ph).toBe('7.5');
    expect(row.collection_date).toBe('2026-03-17T11:00:00-04:00');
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
    expect(row.misc_param).toBe('Location;North Bank | Blank Used?;true');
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
    expect(row.misc_param).toBe('Site;North Bank | Depth;2.5');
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
    const [result] = sqlite.exec('SELECT project_name, samp_name, lat_lon, geodeticDatum, misc_param FROM samples');
    sqlite.close();

    expect(result.values).toEqual([
      ['Étude Rivière', 'SQL-1', '-33.8688 151.2093', 'WGS84', 'GPS accuracy;12 m | Site;Barrage "Sud", rive gauche'],
    ]);
    db.close();
  });
});

describe('projects stored before the MIxS export (old preset fields)', () => {
  /**
   * Stores a project with the preset fields as they were before the MIxS
   * export, the way a phone that used the earlier version holds it.
   *
   * @param {'aquatic'|'organismal'} presetId - Which old preset to copy.
   * @param {import('idb').IDBPDatabase} db - Database to write to.
   * @returns {Promise<import('../js/db.js').Project>} The stored project.
   */
  function oldProject(presetId, db) {
    return createProjectFromSchema({
      title: `Old ${presetId}`, templateId: presetId, fields: PRESETS_BEFORE_MIXS[presetId],
    }, db);
  }

  it('opens an old Aquatic project with the renamed Sample Type choice and its old fields', async () => {
    const db = await openTestDB();
    const project = await oldProject('aquatic', db);
    const { fields } = projectSchema(await getProject(project.id, db));
    expect(fields.find((f) => f.key === 'sample_type').options).toContain('Equipment (Filter) Blank');
    expect(fields.map((f) => f.key)).toContain('preservation');
    db.close();
  });

  it('exports an old Aquatic sample, then exports it again after an edit, with no value lost', async () => {
    const db = await openTestDB();
    const project = await oldProject('aquatic', db);
    const sample = await createSample(project.id, {
      sampleId: 'OLD-AQ-1', scannedAt: '2026-06-12T09:14', latitude: 44.5, longitude: -76.3, gpsAccuracy: 6,
      metadata: {
        samplers: 'LS', site_name: 'Lake Opinicon', sample_type: 'Equipment Blank', env_medium: 'Marine water',
        collection_method: 'Surface grab', volume_filtered_ml: '500', filter: '0.45 µm Cellulose Nitrate',
        preservation: '95% Ethanol', turbidity: '4', qaqc_gloves_used: 'true', qaqc_gear_decon: 'true',
        qaqc_sample_sealed: 'true',
      },
    }, db);

    const expected = {
      recordedBy: 'LS',
      geo_loc_name: 'Lake Opinicon',
      env_medium: 'ocean water [ENVO:00002149]',
      preparations: 'aquatic_eDNA',
      dynamicProperties: '{"sample_type": "filter negative control"}',
      samp_collect_device: 'Surface grab',
      samp_vol_we_dna_ext: '500 milliliter',
      size_frac: '0.45 micrometer',
      samp_store_sol: '95% Ethanol',
      misc_param: 'GPS accuracy;6 m | Filter material;Cellulose Nitrate | Turbidity (NTU) / Secchi (m);4'
        + ' | QA/QC: Sterile Gloves Worn?;true | QA/QC: Gear Decontaminated?;true | QA/QC: Sample Sealed & Shaded?;true',
    };
    const [before] = await exportedRows(project.id, db);
    expect(before).toMatchObject(expected);

    await updateSample(sample.id, { metadata: { site_name: 'Canada: Ontario, Lake Opinicon' } }, db);
    const [after] = await exportedRows(project.id, db);
    expect(after).toMatchObject({ ...expected, geo_loc_name: 'Canada: Ontario, Lake Opinicon' });
    expect(after.edit_log).toMatch(/Site \/ Location Name: Lake Opinicon -> Canada: Ontario, Lake Opinicon$/);
    db.close();
  });

  it('exports an old Organismal sample with its storage split and host terms', async () => {
    const db = await openTestDB();
    const project = await oldProject('organismal', db);
    await createSample(project.id, {
      sampleId: 'OLD-OT-1', scannedAt: '2026-06-13T08:45', ...NO_FIX,
      metadata: {
        collectors: 'AT', site_name: 'Opinicon', organism_group: 'Fungi/Lichen', taxon_id: 'Cladonia sp.',
        tissue: 'Whole organism', preservation: 'Silica desiccant (Zip-lock/Envelope)', sex: 'Indeterminate / N/A',
        qaqc_gloves_used: 'true', qaqc_tools_sterilized: 'true',
      },
    }, db);

    const [row] = await exportedRows(project.id, db);
    expect(row).toMatchObject({
      env_medium: 'Whole organism',
      preparations: 'tissue',
      dynamicProperties: '{"sample_type": "sample"}',
      samp_store_sol: 'Silica desiccant (dry)',
      samp_stor_device: 'Zip-lock bag or envelope',
      specific_host: 'Cladonia sp.',
      host_sex: 'undeclared',
    });
    db.close();
  });
});
