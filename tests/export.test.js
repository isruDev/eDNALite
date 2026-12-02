import { describe, it, expect, afterEach, vi } from 'vitest';
import Papa from '../lib/papaparse.min.js';
import initSqlJs from '../lib/sql-wasm.js';
import { locateSqlWasm } from './support/package-file.js';
import { generateCSV, generateSQLite, shareOrDownload } from '../js/export.js';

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

const FIXED_HEADERS = [
  'Project Name', 'eventID', 'eventDate', 'decimalLatitude', 'decimalLongitude', 'GPS Accuracy', 'Photo',
];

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

describe('generateCSV', () => {
  it('writes the fixed headers, then the project fields, then edit_log', () => {
    const [header] = parseCsv(generateCSV(V1_PROJECT, SAMPLES));
    expect(header).toEqual([...FIXED_HEADERS, 'Site', 'Collector', 'edit_log']);
  });

  it('writes one row per sample with each value under its header', () => {
    const [, first] = parseCsv(generateCSV(V1_PROJECT, SAMPLES));
    expect(first).toEqual([
      'River Study', 'S-001', '2026-01-15T09:30:00', '47.6062', '-122.3321', '5',
      'River_Study_S-001.jpg', 'River A', 'Jane', '',
    ]);
  });

  it('leaves the coordinate, accuracy, and photo cells empty when a sample has none', () => {
    const [, , second] = parseCsv(generateCSV(V1_PROJECT, SAMPLES));
    expect(second.slice(3, 7)).toEqual(['', '', '', '']);
  });

  it('writes only the header row when there are no samples', () => {
    expect(parseCsv(generateCSV(V1_PROJECT, []))).toHaveLength(1);
  });

  it('keeps commas, quotes, line breaks, and non-ASCII text intact', () => {
    const tricky = 'Rivière "Nord", bras 2\nétang 深い µS/cm';
    const samples = [{ ...SAMPLES[0], sampleId: 'S,"1"', metadata: { Site: tricky, Collector: '' } }];
    const [header, row] = parseCsv(generateCSV(V1_PROJECT, samples));
    expect(row[header.indexOf('eventID')]).toBe('S,"1"');
    expect(row[header.indexOf('Site')]).toBe(tricky);
  });

  it('reads the values of a v2 project by field key and writes the labels as headers', () => {
    const project = {
      id: 'p2', title: 'Lake', templateId: 'aquatic', createdAt: '', updatedAt: '',
      fields: [{ key: 'ph', label: 'pH', type: 'number', status: 'optional' }],
    };
    const samples = [{ ...SAMPLES[0], metadata: { ph: '7.3' } }];
    const [header, row] = parseCsv(generateCSV(project, samples));
    expect(row[0]).toBe('Lake');
    expect(row[header.indexOf('pH')]).toBe('7.3');
  });

  it('adds a column for values stored under a field the project no longer has', () => {
    const samples = [{ ...SAMPLES[0], metadata: { ...SAMPLES[0].metadata, 'Old Field': 'kept' } }, SAMPLES[1]];
    const [header, first, second] = parseCsv(generateCSV(V1_PROJECT, samples));
    expect(header.slice(-2)).toEqual(['Old Field', 'edit_log']);
    expect(first[header.indexOf('Old Field')]).toBe('kept');
    expect(second[header.indexOf('Old Field')]).toBe('');
  });

  it('writes the edit history with field labels in the edit_log column', () => {
    const project = {
      id: 'p2', title: 'Lake', templateId: null, createdAt: '', updatedAt: '',
      fields: [{ key: 'ph', label: 'pH', type: 'number', status: 'optional' }],
    };
    const samples = [{
      ...SAMPLES[0],
      metadata: { ph: '7.4' },
      editLog: [{ at: '2026-05-01T14:02:00.000Z', field: 'ph', from: '7.1', to: '7.4' }],
    }];
    const [, row] = parseCsv(generateCSV(project, samples));
    expect(row.at(-1)).toBe('2026-05-01T14:02:00.000Z pH: 7.1 -> 7.4');
  });

  it('exports a sample record that has no metadata or edit log', () => {
    const { metadata: _metadata, ...damaged } = SAMPLES[0];
    const [, row] = parseCsv(generateCSV(V1_PROJECT, [damaged]));
    expect(row.slice(7)).toEqual(['', '', '']);
  });

  it('exports every row of a large project', () => {
    const many = Array.from({ length: 5000 }, (_, i) => ({ ...SAMPLES[0], id: `s-${i}`, sampleId: `S-${i}` }));
    const rows = parseCsv(generateCSV(V1_PROJECT, many));
    expect(rows).toHaveLength(5001);
    expect(rows.at(-1)[1]).toBe('S-4999');
  });
});

describe('generateSQLite', () => {
  it('creates a samples table with one row per sample', async () => {
    const bytes = await generateSQLite(V1_PROJECT, SAMPLES, locateSqlWasm);
    const result = await query(bytes, 'SELECT eventID FROM samples ORDER BY eventID');
    expect(result.values).toEqual([['S-001'], ['S-002']]);
  });

  it('creates an empty samples table when there are no samples', async () => {
    const bytes = await generateSQLite(V1_PROJECT, [], locateSqlWasm);
    const result = await query(bytes, 'SELECT COUNT(*) FROM samples');
    expect(result.values[0][0]).toBe(0);
  });

  it('names the columns like the CSV layout, with REAL coordinates and TEXT elsewhere', async () => {
    const bytes = await generateSQLite(V1_PROJECT, SAMPLES, locateSqlWasm);
    expect(await tableColumns(bytes)).toEqual([
      { name: 'project_name', type: 'TEXT' },
      { name: 'eventID', type: 'TEXT' },
      { name: 'eventDate', type: 'TEXT' },
      { name: 'decimalLatitude', type: 'REAL' },
      { name: 'decimalLongitude', type: 'REAL' },
      { name: 'gps_accuracy', type: 'REAL' },
      { name: 'photo', type: 'TEXT' },
      { name: 'site', type: 'TEXT' },
      { name: 'collector', type: 'TEXT' },
      { name: 'edit_log', type: 'TEXT' },
    ]);
  });

  it('stores numbers for a GPS fix and NULL for a missing one', async () => {
    const bytes = await generateSQLite(V1_PROJECT, SAMPLES, locateSqlWasm);
    const result = await query(bytes, 'SELECT decimalLatitude, decimalLongitude, gps_accuracy FROM samples ORDER BY eventID');
    expect(result.values).toEqual([[47.6062, -122.3321, 5], [null, null, null]]);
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

  it('gives columns unique names when labels collide after snake_case conversion', async () => {
    const samples = [{ ...SAMPLES[0], metadata: { ...SAMPLES[0].metadata, site: 'lowercase twin' } }];
    const bytes = await generateSQLite(V1_PROJECT, samples, locateSqlWasm);
    const result = await query(bytes, 'SELECT site, site_2 FROM samples');
    expect(result.values[0]).toEqual(['River A', 'lowercase twin']);
  });

  it('does not let a field label clash with a fixed column', async () => {
    const project = { ...V1_PROJECT, content: 'River Study\nPhoto\nedit log' };
    const samples = [{ ...SAMPLES[0], metadata: { Photo: 'user value', 'edit log': 'user log' } }];
    const bytes = await generateSQLite(project, samples, locateSqlWasm);
    const result = await query(bytes, 'SELECT photo, photo_2, edit_log_2 FROM samples');
    expect(result.values[0]).toEqual(['River_Study_S-001.jpg', 'user value', 'user log']);
  });

  it('names a column "field" when the label has no ASCII letters or digits', async () => {
    const project = { ...V1_PROJECT, content: 'River Study\n深度\n°' };
    const samples = [{ ...SAMPLES[0], metadata: { 深度: '3', '°': '12' } }];
    const bytes = await generateSQLite(project, samples, locateSqlWasm);
    const names = (await tableColumns(bytes)).map((c) => c.name);
    expect(names.slice(7, 9)).toEqual(['field', 'field_2']);
    const result = await query(bytes, 'SELECT field, field_2 FROM samples');
    expect(result.values[0]).toEqual(['3', '12']);
  });

  it('stores SQL text in labels and values as plain data', async () => {
    const label = 'x"); DROP TABLE samples; --';
    const project = { ...V1_PROJECT, content: `River Study\n${label}` };
    const samples = [{ ...SAMPLES[0], metadata: { [label]: "'); DELETE FROM samples; --" } }];
    const bytes = await generateSQLite(project, samples, locateSqlWasm);
    const result = await query(bytes, 'SELECT x_drop_table_samples FROM samples');
    expect(result.values[0][0]).toBe("'); DELETE FROM samples; --");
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
