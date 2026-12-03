import { describe, it, expect, afterEach, vi } from 'vitest';
import Papa from '../lib/papaparse.min.js';
import initSqlJs from '../lib/sql-wasm.js';
import { locateSqlWasm } from './support/package-file.js';
import { generateCSV, generateSQLite, shareOrDownload } from '../js/export.js';
import { PRESETS } from '../js/templates.js';
import PRESETS_BEFORE_MIXS from './support/presets-before-mixs.json';

/** @type {import('../js/db.js').Project} */
const V1_PROJECT = {
  id: 'proj-1',
  content: 'River Study\nSite\nCollector',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

/** @type {import('../js/db.js').Sample[]} */
const SAMPLES = [
  {
    id: 'sample-1',
    projectId: 'proj-1',
    sampleId: 'S-001',
    scannedAt: '2026-01-15T09:30:00',
    latitude: 47.6062,
    longitude: -122.3321,
    gpsAccuracy: 5,
    metadata: { Site: 'River A', Collector: 'Jane' },
    photoFilename: 'River_Study_S-001.jpg',
    createdAt: '2026-01-15T09:30:00',
    updatedAt: '2026-01-15T09:30:00',
  },
  {
    id: 'sample-2',
    projectId: 'proj-1',
    sampleId: 'S-002',
    scannedAt: '2026-01-16T10:00:00',
    latitude: null,
    longitude: null,
    gpsAccuracy: null,
    metadata: { Site: 'Lake B', Collector: 'Bob' },
    photoFilename: null,
    createdAt: '2026-01-16T10:00:00',
    updatedAt: '2026-01-16T10:00:00',
  },
];

/** Columns every export has, in order (misc_param and edit_log come last). */
const CORE_HEADERS = [
  'samp_name', 'project_name', 'collection_date', 'lat_lon', 'geodeticDatum',
  'preparations', 'dynamicProperties', 'misc_param', 'edit_log',
];

/**
 * Builds a v2 project record.
 *
 * @param {string|null} templateId - Preset id stored on the project.
 * @param {import('../js/field-model.js').FieldDef[]} fields - Project fields.
 * @returns {import('../js/db.js').Project} Project record.
 */
function v2Project(templateId, fields) {
  return { id: 'p2', title: 'Lake', templateId, fields, createdAt: '', updatedAt: '' };
}

/**
 * Parses CSV text the way a spreadsheet would.
 *
 * @param {string} csv - CSV text from generateCSV.
 * @returns {string[][]} Rows of cell text, header row first.
 */
function parseCsv(csv) {
  return Papa.parse(csv).data;
}

/**
 * Exports a project as CSV and returns its rows as header -> cell objects.
 *
 * @param {import('../js/db.js').Project} project - Project record.
 * @param {import('../js/db.js').Sample[]} samples - Samples to export.
 * @returns {{ header: string[], rows: Record<string, string>[] }} Header row and one object per sample.
 */
function csvRecords(project, samples) {
  const [header, ...rows] = parseCsv(generateCSV(project, samples));
  return { header, rows: rows.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i]]))) };
}

/**
 * Opens a generated SQLite file and runs one query against it.
 *
 * @param {Uint8Array} bytes - SQLite file contents from generateSQLite.
 * @param {string} sql - Query to run.
 * @returns {Promise<{ columns: string[], values: unknown[][] }>} The first result set.
 */
async function query(bytes, sql) {
  const SQL = await initSqlJs({ locateFile: locateSqlWasm });
  const db = new SQL.Database(bytes);
  const [result] = db.exec(sql);
  db.close();
  return result;
}

/**
 * Lists the columns of the exported samples table.
 *
 * @param {Uint8Array} bytes - SQLite file contents from generateSQLite.
 * @returns {Promise<Array<{ name: string, type: string }>>} Columns in table order.
 */
async function tableColumns(bytes) {
  const info = await query(bytes, 'PRAGMA table_info(samples)');
  return info.values.map((row) => ({ name: String(row[1]), type: String(row[2]) }));
}

/**
 * Reads the bytes of a File (jsdom has no File.arrayBuffer()).
 *
 * @param {File} file - File to read.
 * @returns {Promise<Uint8Array>} The file contents.
 */
function readBytes(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(/** @type {ArrayBuffer} */ (reader.result)));
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(file);
  });
}

/** A fully filled sample of the current Aquatic preset. */
const AQUATIC_SAMPLE = {
  ...SAMPLES[0],
  metadata: {
    samplers: 'LS, AT',
    site_name: 'Canada: Ontario, Lake Opinicon',
    sample_type: 'Equipment (Filter) Blank',
    env_broad_scale: 'freshwater lake biome [ENVO:01000252]',
    env_local_scale: 'lake [ENVO:00000020]',
    env_medium: 'Freshwater',
    collection_method: 'Peristaltic pump',
    volume_filtered_ml: '1000',
    filter: '0.22 µm Sterivex (PES)',
    samp_store_sol: 'None',
    samp_store_temp: '-20 °C (freezer)',
    samp_stor_device: 'Sterivex housing',
    water_temp_c: '18.4',
    ph: '7.9',
    conductivity_us_cm: '182',
    turbidity_ntu: '2.1',
    secchi_depth_m: '1.2',
    depth_m: '0.5',
    species_observed: 'Common loon; painted turtle',
    field_notes: 'Windy',
    qaqc_gloves_used: 'true',
    qaqc_gear_decon: 'true',
    qaqc_sample_sealed: 'true',
  },
};

/** A fully filled sample of the current Organismal preset. */
const ORGANISMAL_SAMPLE = {
  ...SAMPLES[0],
  photoFilename: null,
  metadata: {
    collectors: 'AT',
    site_name: 'Canada: Ontario, Lake Opinicon',
    organism_group: 'Plantae (Vascular)',
    taxon_id: 'Acer saccharum',
    host_tag_id: 'T-9',
    env_broad_scale: 'temperate broadleaf forest biome [ENVO:01000202]',
    env_local_scale: 'forest floor [ENVO:01001582]',
    tissue: 'Leaf/Needle punch',
    samp_store_sol: 'Silica desiccant (dry)',
    samp_store_temp: 'Room temp (no cooling)',
    samp_stor_device: 'Envelope',
    sample_size: '4 punches',
    life_stage: 'Vegetative',
    sex: 'Monoecious',
    biometric: 'DBH 38 cm',
    health: 'Healthy/Asymptomatic',
    voucher_id: 'QUBS-H-2291',
    microhabitat: 'Upland forest',
    field_notes: '',
    qaqc_gloves_used: 'true',
    qaqc_tools_sterilized: 'true',
  },
};

describe('generateCSV: core columns', () => {
  it('writes the MIxS / Darwin Core core columns for a v1 project', () => {
    const [header] = parseCsv(generateCSV(V1_PROJECT, SAMPLES));
    expect(header).toEqual(CORE_HEADERS);
  });

  it('writes the date with the offset stored at sampling time when the sample has one', () => {
    const zoned = [{ ...SAMPLES[0], scannedAtOffset: '-08:00' }, SAMPLES[1]];
    const { rows: [first, second] } = csvRecords(V1_PROJECT, zoned);
    expect(first.collection_date).toBe('2026-01-15T09:30:00-08:00');
    expect(second.collection_date).toBe('2026-01-16T10:00:00-05:00');
  });

  it('writes the sample ID, project, date with offset, lat_lon, and datum', () => {
    const { rows: [first] } = csvRecords(V1_PROJECT, SAMPLES);
    expect(first).toMatchObject({
      samp_name: 'S-001',
      project_name: 'River Study',
      collection_date: '2026-01-15T09:30:00-05:00',
      lat_lon: '47.6062 -122.3321',
      geodeticDatum: 'WGS84',
      preparations: '',
      dynamicProperties: '',
      edit_log: '',
    });
  });

  it('puts GPS accuracy, the photo, and every v1 field into misc_param', () => {
    const { rows: [first, second] } = csvRecords(V1_PROJECT, SAMPLES);
    expect(first.misc_param).toBe('GPS accuracy;5 m | Site photo;River_Study_S-001.jpg | Site;River A | Collector;Jane');
    expect(second.misc_param).toBe('Site;Lake B | Collector;Bob');
  });

  it('leaves lat_lon and geodeticDatum empty when a sample has no GPS fix', () => {
    const { rows: [, second] } = csvRecords(V1_PROJECT, SAMPLES);
    expect([second.lat_lon, second.geodeticDatum]).toEqual(['', '']);
  });

  it('writes only the header row when there are no samples', () => {
    expect(parseCsv(generateCSV(V1_PROJECT, []))).toHaveLength(1);
  });

  it('keeps commas, quotes, and non-ASCII text intact', () => {
    const tricky = 'Rivière "Nord", bras 2 étang 深い µS/cm';
    const samples = [{ ...SAMPLES[0], sampleId: 'S,"1"', metadata: { Site: tricky, Collector: '' } }];
    const { rows: [row] } = csvRecords(V1_PROJECT, samples);
    expect(row.samp_name).toBe('S,"1"');
    expect(row.misc_param).toContain(`Site;${tricky}`);
  });

  it('exports a sample record that has no metadata or edit log', () => {
    const { metadata: _metadata, ...damaged } = SAMPLES[0];
    const { rows: [row] } = csvRecords(V1_PROJECT, [damaged]);
    expect(row.misc_param).toBe('GPS accuracy;5 m | Site photo;River_Study_S-001.jpg');
    expect(row.edit_log).toBe('');
  });

  it('exports every row of a large project', () => {
    const many = Array.from({ length: 5000 }, (_, i) => ({ ...SAMPLES[0], id: `s-${i}`, sampleId: `S-${i}` }));
    const rows = parseCsv(generateCSV(V1_PROJECT, many));
    expect(rows).toHaveLength(5001);
    expect(rows.at(-1)[0]).toBe('S-4999');
  });

  it('writes the edit history with field labels in the edit_log column', () => {
    const project = v2Project(null, [{ key: 'ph', label: 'pH', type: 'number', status: 'optional' }]);
    const samples = [{
      ...SAMPLES[0],
      metadata: { ph: '7.4' },
      editLog: [{ at: '2026-05-01T14:02:00.000Z', field: 'ph', from: '7.1', to: '7.4' }],
    }];
    const { rows: [row] } = csvRecords(project, samples);
    expect(row.edit_log).toBe('2026-05-01T14:02:00.000Z pH: 7.1 -> 7.4');
  });
});

describe('generateCSV: current presets', () => {
  it('writes the Aquatic columns in MIxS / Darwin Core terms', () => {
    const { header } = csvRecords(v2Project('aquatic', PRESETS.aquatic.fields), [AQUATIC_SAMPLE]);
    expect(header).toEqual([
      'samp_name', 'project_name', 'collection_date', 'lat_lon', 'geodeticDatum', 'recordedBy',
      'geo_loc_name', 'env_broad_scale', 'env_local_scale', 'env_medium', 'preparations', 'dynamicProperties',
      'samp_collect_device', 'samp_vol_we_dna_ext', 'size_frac', 'samp_store_sol', 'samp_store_temp',
      'samp_stor_device', 'temp', 'ph', 'conduc', 'turbidity', 'depth', 'misc_param', 'edit_log',
    ]);
  });

  it('writes each Aquatic value in its MIxS format', () => {
    const { rows: [row] } = csvRecords(v2Project('aquatic', PRESETS.aquatic.fields), [AQUATIC_SAMPLE]);
    expect(row).toEqual({
      samp_name: 'S-001',
      project_name: 'Lake',
      collection_date: '2026-01-15T09:30:00-05:00',
      lat_lon: '47.6062 -122.3321',
      geodeticDatum: 'WGS84',
      recordedBy: 'LS, AT',
      geo_loc_name: 'Canada: Ontario, Lake Opinicon',
      env_broad_scale: 'freshwater lake biome [ENVO:01000252]',
      env_local_scale: 'lake [ENVO:00000020]',
      env_medium: 'fresh water [ENVO:00002011]',
      preparations: 'aquatic_eDNA',
      dynamicProperties: '{"sample_type": "filter negative control"}',
      samp_collect_device: 'Peristaltic pump',
      samp_vol_we_dna_ext: '1000 milliliter',
      size_frac: '0.22 micrometer',
      samp_store_sol: 'none',
      samp_store_temp: '-20 degree Celsius',
      samp_stor_device: 'Sterivex housing',
      temp: '18.4 degree Celsius',
      ph: '7.9',
      conduc: '182 microSiemens per centimeter',
      turbidity: '2.1 nephelometric turbidity units',
      depth: '0.5 meter',
      misc_param: 'GPS accuracy;5 m | Site photo;River_Study_S-001.jpg | Filter material;Sterivex (PES)'
        + ' | Secchi depth;1.2 m | Visual species observed;Common loon; painted turtle | Field notes;Windy'
        + ' | QA/QC: Sterile Gloves Worn?;true | QA/QC: Gear Decontaminated?;true | QA/QC: Sample Sealed & Shaded?;true',
      edit_log: '',
    });
  });

  it('writes the Organismal columns in MIxS host / Darwin Core terms', () => {
    const { header, rows: [row] } = csvRecords(v2Project('organismal', PRESETS.organismal.fields), [ORGANISMAL_SAMPLE]);
    expect(header).toEqual([
      'samp_name', 'project_name', 'collection_date', 'lat_lon', 'geodeticDatum', 'recordedBy',
      'geo_loc_name', 'env_broad_scale', 'env_local_scale', 'env_medium', 'preparations', 'dynamicProperties',
      'samp_store_sol', 'samp_store_temp', 'samp_stor_device', 'specific_host', 'host_subject_id', 'samp_size',
      'host_life_stage', 'host_sex', 'plant_sex', 'host_disease_stat', 'source_mat_id', 'misc_param', 'edit_log',
    ]);
    expect(row).toMatchObject({
      recordedBy: 'AT',
      env_medium: 'Leaf/Needle punch',
      preparations: 'tissue',
      dynamicProperties: '{"sample_type": "sample"}',
      samp_store_sol: 'Silica desiccant (dry)',
      samp_store_temp: 'ambient temperature',
      specific_host: 'Acer saccharum',
      host_sex: '',
      plant_sex: 'Monoecious',
      misc_param: 'GPS accuracy;5 m | Organism group;Plantae (Vascular) | Biometric measurement;DBH 38 cm'
        + ' | Microhabitat;Upland forest | QA/QC: Fresh Gloves Worn?;true | QA/QC: Tools Sterilized?;true',
    });
  });

  it('puts custom fields and values of removed fields into misc_param', () => {
    const fields = [
      PRESETS.aquatic.fields.find((f) => f.key === 'ph'),
      { key: 'custom_ab12cd34', label: 'Ice Thickness', type: 'text', status: 'optional' },
    ];
    const samples = [{ ...SAMPLES[1], metadata: { ph: '7', custom_ab12cd34: '12 cm', depth_m: '3' } }];
    const { header, rows: [row] } = csvRecords(v2Project('custom', fields), samples);
    expect(header).toContain('depth');
    expect(row).toMatchObject({ ph: '7', depth: '3 meter', misc_param: 'Ice Thickness;12 cm' });
  });
});

describe('generateCSV: projects made before the MIxS export', () => {
  const OLD_AQUATIC = v2Project('aquatic', PRESETS_BEFORE_MIXS.aquatic);
  const OLD_ORGANISMAL = v2Project('organismal', PRESETS_BEFORE_MIXS.organismal);

  it('exports an old Aquatic sample with no value lost', () => {
    const sample = {
      ...SAMPLES[0],
      scannedAt: '2026-06-12T09:14',
      metadata: {
        samplers: 'LS', site_name: 'Lake Opinicon', sample_type: 'Equipment Blank', env_medium: 'Sediment',
        collection_method: 'Sediment core', volume_filtered_ml: '250', filter: 'Other',
        preservation: 'Cold chain / Ice (4°C)', water_temp_c: '12', ph: '7', conductivity_us_cm: '90',
        turbidity: '3.3', depth_m: '1', species_observed: 'Pike',
        qaqc_gloves_used: 'true', qaqc_gear_decon: 'true', qaqc_sample_sealed: 'true',
      },
    };
    const { header, rows: [row] } = csvRecords(OLD_AQUATIC, [sample]);
    expect(header).toEqual([
      'samp_name', 'project_name', 'collection_date', 'lat_lon', 'geodeticDatum', 'recordedBy', 'geo_loc_name',
      'env_medium', 'preparations', 'dynamicProperties', 'samp_collect_device', 'samp_vol_we_dna_ext',
      'size_frac', 'samp_store_sol', 'samp_store_temp', 'samp_stor_device', 'temp', 'ph', 'conduc', 'depth',
      'misc_param', 'edit_log',
    ]);
    expect(row).toMatchObject({
      collection_date: '2026-06-12T09:14:00-04:00',
      geo_loc_name: 'Lake Opinicon',
      env_medium: 'sediment [ENVO:00002007]',
      preparations: 'sed_eDNA',
      dynamicProperties: '{"sample_type": "filter negative control"}',
      samp_store_sol: '',
      samp_store_temp: '4 degree Celsius',
      samp_stor_device: '',
      size_frac: '',
      conduc: '90 microSiemens per centimeter',
    });
    expect(row.misc_param).toBe('GPS accuracy;5 m | Site photo;River_Study_S-001.jpg | Filter material;Other'
      + ' | Turbidity (NTU) / Secchi (m);3.3 | Visual species observed;Pike | QA/QC: Sterile Gloves Worn?;true'
      + ' | QA/QC: Gear Decontaminated?;true | QA/QC: Sample Sealed & Shaded?;true');
  });

  it('exports an old Organismal sample, splitting Preservation & Container', () => {
    const sample = {
      ...SAMPLES[0],
      metadata: {
        collectors: 'AT', site_name: 'Opinicon', organism_group: 'Animalia (Vertebrate)', taxon_id: 'Chrysemys picta',
        tissue: 'Mucosal/Skin swab', preservation: 'RNAlater (Cryovial)', sex: 'Female',
        microhabitat: 'Basking log', qaqc_gloves_used: 'true', qaqc_tools_sterilized: 'true',
      },
    };
    const { rows: [row] } = csvRecords(OLD_ORGANISMAL, [sample]);
    expect(row).toMatchObject({
      recordedBy: 'AT',
      env_medium: 'Mucosal/Skin swab',
      preparations: 'tissue',
      dynamicProperties: '{"sample_type": "sample"}',
      samp_store_sol: 'RNAlater',
      samp_stor_device: 'Cryovial / tube',
      specific_host: 'Chrysemys picta',
      host_sex: 'female',
    });
    expect(row.misc_param).toContain('Microhabitat;Basking log');
  });

  it('lets the new storage fields win over an old Preservation value on the same sample', () => {
    const fields = [...PRESETS_BEFORE_MIXS.aquatic, ...PRESETS.aquatic.fields.filter((f) => f.key.startsWith('samp_stor'))];
    const sample = { ...SAMPLES[1], metadata: { preservation: 'Frozen (-20°C)', samp_store_temp: '-80 °C (deep freezer)' } };
    const { rows: [row] } = csvRecords(v2Project('aquatic', fields), [sample]);
    expect(row.samp_store_temp).toBe('-80 degree Celsius');
  });

  it('keeps an old Preservation choice that has no mapping in misc_param', () => {
    const sample = { ...SAMPLES[1], metadata: { preservation: 'Dry ice' } };
    const { rows: [row] } = csvRecords(OLD_AQUATIC, [sample]);
    expect(row.misc_param).toBe('Preservation;Dry ice');
  });

  it('writes an old UTC timestamp as local time with its offset', () => {
    const sample = { ...SAMPLES[1], scannedAt: '2026-01-16T15:00:00.000Z' };
    const { rows: [row] } = csvRecords(V1_PROJECT, [sample]);
    expect(row.collection_date).toBe('2026-01-16T10:00:00-05:00');
  });
});

describe('generateSQLite', () => {
  it('creates a samples table with one row per sample', async () => {
    const bytes = await generateSQLite(V1_PROJECT, SAMPLES, locateSqlWasm);
    const result = await query(bytes, 'SELECT samp_name FROM samples ORDER BY samp_name');
    expect(result.values).toEqual([['S-001'], ['S-002']]);
  });

  it('creates an empty samples table when there are no samples', async () => {
    const bytes = await generateSQLite(V1_PROJECT, [], locateSqlWasm);
    const result = await query(bytes, 'SELECT COUNT(*) FROM samples');
    expect(result.values[0][0]).toBe(0);
  });

  it('names the columns exactly like the CSV headers, all TEXT', async () => {
    const project = v2Project('aquatic', PRESETS.aquatic.fields);
    const bytes = await generateSQLite(project, [AQUATIC_SAMPLE], locateSqlWasm);
    const [header] = parseCsv(generateCSV(project, [AQUATIC_SAMPLE]));
    expect(await tableColumns(bytes)).toEqual(header.map((name) => ({ name, type: 'TEXT' })));
  });

  it('stores the same cells as the CSV', async () => {
    const project = v2Project('organismal', PRESETS.organismal.fields);
    const samples = [ORGANISMAL_SAMPLE, { ...SAMPLES[1], metadata: {} }];
    const bytes = await generateSQLite(project, samples, locateSqlWasm);
    const [, ...csvRows] = parseCsv(generateCSV(project, samples));
    const result = await query(bytes, 'SELECT * FROM samples');
    expect(result.values).toEqual(csvRows);
  });

  it('stores the formatted edit history in edit_log', async () => {
    const edited = [{
      ...SAMPLES[0],
      editLog: [{ at: '2026-05-01T14:02:00.000Z', field: 'Site', from: 'A', to: 'B' }],
    }];
    const bytes = await generateSQLite(V1_PROJECT, edited, locateSqlWasm);
    const result = await query(bytes, 'SELECT edit_log FROM samples');
    expect(result.values[0][0]).toBe('2026-05-01T14:02:00.000Z Site: A -> B');
  });

  it('stores SQL text in labels and values as plain data', async () => {
    const label = 'x"); DROP TABLE samples; --';
    const project = { ...V1_PROJECT, content: `River Study\n${label}` };
    const samples = [{ ...SAMPLES[1], metadata: { [label]: "'); DELETE FROM samples" } }];
    const bytes = await generateSQLite(project, samples, locateSqlWasm);
    const result = await query(bytes, 'SELECT misc_param FROM samples');
    expect(result.values[0][0]).toBe(`x"), DROP TABLE samples, --;'); DELETE FROM samples`);
  });
});

describe('shareOrDownload', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('hands the content over as a file with the given name and type', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { canShare: () => true, share });

    await shareOrDownload('a,b\n1,2', 'samples.csv', 'text/csv');

    const [file] = share.mock.calls[0][0].files;
    expect(file.name).toBe('samples.csv');
    expect(file.type).toBe('text/csv');
    expect(new TextDecoder().decode(await readBytes(file))).toBe('a,b\n1,2');
  });

  it('passes the share outcome back to the caller', async () => {
    vi.stubGlobal('navigator', { canShare: () => true, share: vi.fn().mockResolvedValue(undefined) });

    await expect(shareOrDownload('a,b', 'samples.csv', 'text/csv')).resolves.toBe('shared');
  });

  it('keeps binary content byte for byte', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { canShare: () => true, share });
    const bytes = new Uint8Array([0, 255, 83, 81, 76]);

    await shareOrDownload(bytes, 'samples.db', 'application/x-sqlite3');

    const [file] = share.mock.calls[0][0].files;
    expect(await readBytes(file)).toEqual(bytes);
  });
});
