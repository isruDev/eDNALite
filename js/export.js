// CSV and SQLite export of a project's samples.
// PapaParse and sql.js are UMD scripts: index.html loads them as globals,
// tests import them.
import { projectSchema } from './field-model.js';
import { formatEditLog } from './edit-log.js';
import { shareOrDownloadFile } from './file-share.js';

let Papa;
if (typeof window !== 'undefined' && window.Papa) {
  Papa = window.Papa;
} else {
  Papa = (await import('../lib/papaparse.min.js')).default;
}

/**
 * One export column that every project has.
 *
 * @typedef {Object} ExportColumn
 * @property {string} header - CSV header.
 * @property {string} column - SQLite column name.
 * @property {'TEXT'|'REAL'} type - SQLite column type.
 */

/**
 * Columns written before the project's metadata fields. The Darwin Core terms
 * (eventID, eventDate, decimalLatitude, decimalLongitude) keep their exact
 * camelCase in both formats, so Darwin Core tools read them without renaming.
 *
 * @type {ReadonlyArray<ExportColumn>}
 */
const FIXED_COLUMNS = Object.freeze([
  { header: 'Project Name',     column: 'project_name',     type: 'TEXT' },
  { header: 'eventID',          column: 'eventID',          type: 'TEXT' },
  { header: 'eventDate',        column: 'eventDate',        type: 'TEXT' },
  { header: 'decimalLatitude',  column: 'decimalLatitude',  type: 'REAL' },
  { header: 'decimalLongitude', column: 'decimalLongitude', type: 'REAL' },
  { header: 'GPS Accuracy',     column: 'gps_accuracy',     type: 'REAL' },
  { header: 'Photo',            column: 'photo',            type: 'TEXT' },
]);

/**
 * Columns written after the project's metadata fields.
 *
 * @type {ReadonlyArray<ExportColumn>}
 */
const TRAILING_COLUMNS = Object.freeze([
  { header: 'edit_log', column: 'edit_log', type: 'TEXT' },
]);

/** SQLite column name for a field whose label has no ASCII letter or digit. */
const FALLBACK_COLUMN_NAME = 'field';

/**
 * Converts a metadata field label into a snake_case SQLite column name.
 *
 * @param {string} label - Field label, for example "Field Name (Units)".
 * @returns {string} Lowercase ASCII letters, digits, and single underscores,
 *   for example "field_name_units". FALLBACK_COLUMN_NAME when nothing is left.
 */
function toSnakeCase(label) {
  const name = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  return name || FALLBACK_COLUMN_NAME;
}

/**
 * Lists the metadata fields to export: the project's fields, then one text
 * field for every other metadata key found on the samples.
 *
 * @param {import('./field-model.js').FieldDef[]} fields - Project fields from projectSchema().
 * @param {import('./db.js').Sample[]} samples - Samples being exported.
 * @returns {import('./field-model.js').FieldDef[]} Project fields followed by the
 *   extra keys in first-seen order.
 * @remarks Samples keep values under the keys of removed fields. Exporting
 * those keys means no stored value is missing from an export.
 */
function exportFields(fields, samples) {
  const known = new Set(fields.map((f) => f.key));
  /** @type {import('./field-model.js').FieldDef[]} */
  const extra = [];
  for (const sample of samples) {
    for (const key of Object.keys(sample.metadata ?? {})) {
      if (!known.has(key)) {
        known.add(key);
        extra.push({ key, label: key, type: 'text', status: 'optional' });
      }
    }
  }
  return [...fields, ...extra];
}

/**
 * Makes column names unique by appending _2, _3, ... to repeats.
 *
 * @param {string[]} names - Candidate column names, possibly with duplicates.
 * @param {Set<string>} taken - Names already used by other columns. Each returned name is added to it.
 * @returns {string[]} Names in the same order with duplicates suffixed.
 */
function uniqueColumnNames(names, taken) {
  return names.map((name) => {
    let candidate = name;
    let n = 2;
    while (taken.has(candidate)) candidate = `${name}_${n++}`;
    taken.add(candidate);
    return candidate;
  });
}

/**
 * Builds the function that turns a sample into one export row.
 *
 * @param {import('./field-model.js').FieldDef[]} fields - Fields to export (from exportFields()).
 * @param {string} projectTitle - Value of the Project Name column.
 * @returns {(sample: import('./db.js').Sample) => Array<string|number|null>} Row
 *   builder. Values are in column order: fixed columns, one per field, edit log.
 */
function rowBuilder(fields, projectTitle) {
  const labels = Object.fromEntries(fields.map((f) => [f.key, f.label]));
  return (sample) => {
    const metadata = sample.metadata ?? {};
    return [
      projectTitle,
      sample.sampleId,
      sample.scannedAt,
      sample.latitude ?? null,
      sample.longitude ?? null,
      sample.gpsAccuracy ?? null,
      sample.photoFilename ?? '',
      ...fields.map((f) => metadata[f.key] ?? ''),
      formatEditLog(sample.editLog, labels),
    ];
  };
}

/**
 * Generates a CSV string from a project and its samples.
 *
 * @param {import('./db.js').Project} project - The project record.
 * @param {import('./db.js').Sample[]} samples - Samples belonging to the project.
 * @returns {string} CSV text with a header row and one row per sample.
 * @remarks Columns: the fixed columns, the project's fields in order (labels
 * as headers), any other metadata keys stored on the samples, then edit_log.
 * A missing coordinate or accuracy is an empty cell.
 * @example
 * const csv = generateCSV(project, samples);
 * await shareOrDownload(csv, 'export.csv', 'text/csv');
 */
export function generateCSV(project, samples) {
  const { title, fields: projectFields } = projectSchema(project);
  const fields = exportFields(projectFields, samples);
  const headers = [
    ...FIXED_COLUMNS.map((c) => c.header),
    ...fields.map((f) => f.label),
    ...TRAILING_COLUMNS.map((c) => c.header),
  ];
  return Papa.unparse([headers, ...samples.map(rowBuilder(fields, title))]);
}

/**
 * Generates a SQLite database file from a project and its samples.
 *
 * @param {import('./db.js').Project} project - The project record.
 * @param {import('./db.js').Sample[]} samples - Samples belonging to the project.
 * @param {(file: string) => string} [locateFile] - Returns the URL or path of
 *   the sql.js WASM binary. Defaults to the page-relative `./lib/sql-wasm.wasm`.
 * @returns {Promise<Uint8Array>} The SQLite database file as a byte array.
 * @throws {Error} If the sql.js WASM binary cannot be loaded.
 * @remarks The file has one `samples` table with the CSV's columns in the
 * same order. Field labels become snake_case column names; names that collide
 * get _2, _3 suffixes. Coordinates and accuracy are REAL (NULL when missing),
 * everything else is TEXT. Column names contain only [a-z0-9_] and values are
 * bound as statement parameters, so no label or value can alter the SQL.
 * @example
 * const bytes = await generateSQLite(project, samples);
 * await shareOrDownload(bytes, 'export.db', 'application/x-sqlite3');
 */
export async function generateSQLite(project, samples, locateFile = () => './lib/sql-wasm.wasm') {
  const { title, fields: projectFields } = projectSchema(project);
  const fields = exportFields(projectFields, samples);

  const initSqlJs = typeof window !== 'undefined' && window.initSqlJs
    ? window.initSqlJs
    : (await import('../lib/sql-wasm.js')).default;
  const SQL = await initSqlJs({ locateFile });
  const db = new SQL.Database();

  const taken = new Set([...FIXED_COLUMNS, ...TRAILING_COLUMNS].map((c) => c.column));
  const fieldColumns = uniqueColumnNames(fields.map((f) => toSnakeCase(f.label)), taken)
    .map((column) => ({ column, type: 'TEXT' }));
  const columns = [...FIXED_COLUMNS, ...fieldColumns, ...TRAILING_COLUMNS];

  try {
    db.run(`CREATE TABLE samples (${columns.map((c) => `"${c.column}" ${c.type}`).join(', ')})`);

    if (samples.length > 0) {
      const toRow = rowBuilder(fields, title);
      const stmt = db.prepare(`INSERT INTO samples VALUES (${columns.map(() => '?').join(', ')})`);
      try {
        for (const sample of samples) {
          stmt.run(toRow(sample));
        }
      } finally {
        stmt.free();
      }
    }

    return db.export();
  } finally {
    db.close();
  }
}

/**
 * Shares or downloads generated file content (see shareOrDownloadFile).
 *
 * @param {string|Uint8Array} data - File content: a string for text formats or
 *   a Uint8Array for binary formats.
 * @param {string} filename - The suggested filename including extension.
 * @param {string} mimeType - MIME type string (e.g. 'text/csv').
 * @returns {Promise<import('./file-share.js').SHARE_OUTCOME>} What happened to
 *   the file. Resolves when the share sheet closes or the download starts.
 * @throws {Error} Any share failure that shareOrDownloadFile does not handle.
 * @example
 * await shareOrDownload(csvString, 'samples_2026-03-17.csv', 'text/csv');
 * const outcome = await shareOrDownload(sqliteBytes, 'samples_2026-03-17.db', 'application/x-sqlite3');
 */
export async function shareOrDownload(data, filename, mimeType) {
  return shareOrDownloadFile(new File([data], filename, { type: mimeType }));
}
