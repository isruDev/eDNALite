// CSV and SQLite export of a project's samples. Columns are MIxS v7.0.1 and
// Darwin Core terms (js/export-terms.js); both formats hold the same table.
// PapaParse and sql.js are UMD scripts: index.html loads them as globals,
// tests import them.
import { projectSchema } from './field-model.js';
import { formatEditLog } from './edit-log.js';
import { shareOrDownloadFile } from './file-share.js';
import {
  EXPORT_COLUMNS, fieldExport, formatCollectionDate, formatLatLon, formatMiscParam,
  derivePreparations, deriveDynamicProperties, SHARED_COLUMN_SEPARATOR,
} from './export-terms.js';
import { sanitizePipes } from './reserved-pipe.js';

let Papa;
if (typeof window !== 'undefined' && window.Papa) {
  Papa = window.Papa;
} else {
  Papa = (await import('../lib/papaparse.min.js')).default;
}

/** Value of geodeticDatum for every sample with coordinates: device GPS is WGS84. */
const GEODETIC_DATUM = 'WGS84';

/**
 * The export of one project: column names and one row of cells per sample.
 *
 * @typedef {Object} ExportTable
 * @property {string[]} columns - Column names in order.
 * @property {string[][]} rows - Cell text per sample, in column order.
 */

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
 * Builds the export table of a project.
 *
 * @param {import('./db.js').Project} project - The project record (v1 or v2).
 * @param {import('./db.js').Sample[]} samples - Samples belonging to the project.
 * @returns {ExportTable} Columns and rows shared by the CSV and SQLite exports.
 * @remarks Columns marked `always` in EXPORT_COLUMNS are always written; the
 * others only when a project field (or a value stored under a removed field)
 * fills them. Values with no MIxS term are joined into misc_param. When two
 * fields fill the same column the values are joined with "; "; a fallback
 * field (the old single Preservation field) fills only cells left blank.
 * Every cell is written with the reserved pipes "|" and "｜" as "/", so the
 * only "|" in an export are the misc_param entry separators (also for old
 * data saved before the rule).
 */
function buildExportTable(project, samples) {
  const { title, templateId, fields: projectFields } = projectSchema(project);
  const useTerms = templateId !== null;
  const fields = exportFields(projectFields, samples);
  const exports = fields.map((field) => ({ field, spec: fieldExport(field, useTerms) }));
  const filled = new Set(exports.flatMap(({ spec }) => spec.columns));
  const columns = EXPORT_COLUMNS.filter((c) => c.always || filled.has(c.name)).map((c) => c.name);
  const labels = Object.fromEntries(fields.map((f) => [f.key, f.label]));

  const rows = samples.map((sample) => {
    const metadata = sample.metadata ?? {};
    const hasFix = typeof sample.latitude === 'number' && typeof sample.longitude === 'number';
    /** @type {Record<string, string>} */
    const cells = {
      samp_name: sample.sampleId ?? '',
      project_name: title,
      collection_date: formatCollectionDate(sample.scannedAt, sample.scannedAtOffset),
      lat_lon: formatLatLon(sample.latitude, sample.longitude),
      geodeticDatum: hasFix ? GEODETIC_DATUM : '',
      preparations: derivePreparations(templateId, metadata),
      dynamicProperties: deriveDynamicProperties(templateId, metadata),
    };
    /** @type {Array<[string, string]>} */
    const misc = [
      ['GPS accuracy', sample.gpsAccuracy == null ? '' : `${sample.gpsAccuracy} m`],
      ['Site photo', sample.photoFilename ?? ''],
    ];
    /** @type {Record<string, string>} */
    const fallbackCells = {};

    for (const { field, spec } of exports) {
      const value = String(metadata[field.key] ?? '').trim();
      if (value === '') continue;
      const parts = spec.map(value);
      const target = spec.fallback ? fallbackCells : cells;
      for (const [name, text] of Object.entries(parts.cells)) {
        if (text === '') continue;
        target[name] = target[name] ? `${target[name]}${SHARED_COLUMN_SEPARATOR}${text}` : text;
      }
      misc.push(...parts.misc);
    }
    for (const [name, text] of Object.entries(fallbackCells)) {
      if (!cells[name]) cells[name] = text;
    }
    cells.misc_param = formatMiscParam(misc);
    cells.edit_log = formatEditLog(sample.editLog, labels);
    return columns.map((name) => (name === 'misc_param' ? cells[name] : sanitizePipes(cells[name] ?? '')));
  });

  return { columns, rows };
}

/**
 * Generates a CSV string from a project and its samples.
 *
 * @param {import('./db.js').Project} project - The project record.
 * @param {import('./db.js').Sample[]} samples - Samples belonging to the project.
 * @returns {string} CSV text with a header row of MIxS / Darwin Core terms and
 *   one row per sample.
 * @remarks docs/data-dictionary.md explains every column.
 * @example
 * const csv = generateCSV(project, samples);
 * await shareOrDownload(csv, 'export.csv', 'text/csv');
 */
export function generateCSV(project, samples) {
  const { columns, rows } = buildExportTable(project, samples);
  return Papa.unparse([columns, ...rows]);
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
 * @remarks The file has one `samples` table with the CSV's columns, names, and
 * cells, all TEXT. Column names come from the fixed term list (never from user
 * input) and values are bound as statement parameters, so no value can alter the SQL.
 * @example
 * const bytes = await generateSQLite(project, samples);
 * await shareOrDownload(bytes, 'export.db', 'application/x-sqlite3');
 */
export async function generateSQLite(project, samples, locateFile = () => './lib/sql-wasm.wasm') {
  const { columns, rows } = buildExportTable(project, samples);

  const initSqlJs = typeof window !== 'undefined' && window.initSqlJs
    ? window.initSqlJs
    : (await import('../lib/sql-wasm.js')).default;
  const SQL = await initSqlJs({ locateFile });
  const db = new SQL.Database();

  try {
    db.run(`CREATE TABLE samples (${columns.map((c) => `"${c}" TEXT`).join(', ')})`);

    if (rows.length > 0) {
      const stmt = db.prepare(`INSERT INTO samples VALUES (${columns.map(() => '?').join(', ')})`);
      try {
        for (const row of rows) {
          stmt.run(row);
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
