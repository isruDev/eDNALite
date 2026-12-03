// Property test for the reserved pipe rule in exports: whatever a project and
// its samples hold, the only "|" characters in a CSV or SQLite export are the
// " | " separators between misc_param entries, and "｜" never appears.
import { describe, it, expect } from 'vitest';
import Papa from '../lib/papaparse.min.js';
import initSqlJs from '../lib/sql-wasm.js';
import { locateSqlWasm } from './support/package-file.js';
import { generateCSV, generateSQLite } from '../js/export.js';
import { PRESETS } from '../js/templates.js';
import { LEGACY_PRESERVATION, MISC_PARAM_ENTRY_SEPARATOR } from '../js/export-terms.js';

/** Projects generated per run. Seeds are fixed, so every run checks the same data. */
const RUNS = 60;

/** Matches either reserved pipe character. */
const ANY_PIPE = /[|｜]/;

/**
 * Builds a small deterministic pseudo-random generator (mulberry32).
 *
 * @param {number} seed - 32-bit seed.
 * @returns {() => number} Returns a number in [0, 1) on each call.
 */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Pieces random text is built from: both pipes in several spacings, plus CSV and misc_param specials. */
const PIECES = ['|', '｜', ' | ', '||', ' ｜ ', ';', ',', '"', '\n', ' ', 'a', 'Lake', 'é', '7.2', '/', '\\', '—', '🐟'];

/**
 * Builds random text that always holds at least one reserved pipe.
 *
 * @param {() => number} rand - Random source.
 * @returns {string} Text of 2 to 8 pieces, one of them a pipe.
 */
function pipeText(rand) {
  const count = 2 + Math.floor(rand() * 7);
  const parts = [];
  for (let i = 0; i < count; i += 1) parts.push(PIECES[Math.floor(rand() * PIECES.length)]);
  parts.splice(Math.floor(rand() * parts.length), 0, rand() < 0.5 ? '|' : '｜');
  return parts.join('');
}

/**
 * Picks one item of an array.
 *
 * @template T
 * @param {() => number} rand - Random source.
 * @param {T[]} items - Items to pick from.
 * @returns {T} One item.
 */
function pick(rand, items) {
  return items[Math.floor(rand() * items.length)];
}

/**
 * Returns a copy of a field with pipes in its label, options, and sometimes key.
 *
 * @param {() => number} rand - Random source.
 * @param {import('../js/field-model.js').FieldDef} field - Preset or custom field.
 * @returns {import('../js/field-model.js').FieldDef} The changed copy.
 */
function pipeField(rand, field) {
  const out = { ...field, label: `${field.label}${pipeText(rand)}` };
  if (field.options) out.options = [...field.options, pipeText(rand)];
  if (rand() < 0.3) out.key = `${field.key}${pipeText(rand)}`;
  return out;
}

/**
 * Builds a stored value for a field: a real choice (so every mapping branch
 * runs), a number, or text with pipes.
 *
 * @param {() => number} rand - Random source.
 * @param {import('../js/field-model.js').FieldDef} field - Field the value is for.
 * @returns {string} The value.
 */
function fieldValue(rand, field) {
  const roll = rand();
  if (field.type === 'checkbox') return roll < 0.5 ? 'true' : pipeText(rand);
  if (field.options && roll < 0.4) return pick(rand, field.options);
  if (roll < 0.5) return String(Math.round(rand() * 1000) / 10);
  if (field.key === 'preservation' && roll < 0.6) return pick(rand, Object.keys(LEGACY_PRESERVATION));
  return pipeText(rand);
}

/**
 * Builds one random project with pipes everywhere, and its samples.
 *
 * @param {number} seed - Seed for this project.
 * @returns {{ project: import('../js/db.js').Project, samples: import('../js/db.js').Sample[] }}
 */
function randomProject(seed) {
  const rand = rng(seed);
  const kind = pick(rand, ['v1', 'aquatic', 'organismal', 'custom']);
  const custom = Array.from({ length: 1 + Math.floor(rand() * 3) }, (_, i) => ({
    key: `custom_${i}${rand() < 0.3 ? pipeText(rand) : ''}`,
    label: pipeText(rand),
    type: pick(rand, ['text', 'number', 'checkbox']),
    status: 'optional',
  }));
  /** @type {import('../js/db.js').Project} */
  let project;
  /** @type {import('../js/field-model.js').FieldDef[]} */
  let fields;
  if (kind === 'v1') {
    const names = custom.map((f) => f.label.replace(/\n/g, ' '));
    project = { id: `p${seed}`, content: [pipeText(rand).replace(/\n/g, ' '), ...names].join('\n'), createdAt: '', updatedAt: '' };
    fields = names.map((name) => ({ key: name.trim(), label: name.trim(), type: 'text', status: 'optional' }));
  } else {
    const preset = kind === 'custom' ? [] : PRESETS[kind].fields;
    fields = [...preset.map((f) => (rand() < 0.5 ? pipeField(rand, f) : { ...f })), ...custom];
    // Both people fields fill recordedBy, and the old Preservation field fills
    // the storage columns: these exercise two values meeting in one cell.
    fields.push({ key: 'samplers', label: 'Sampler(s)', type: 'text', status: 'optional' });
    fields.push({ key: 'collectors', label: 'Collector(s)', type: 'text', status: 'optional' });
    fields.push({ key: 'preservation', label: 'Preservation', type: 'text', status: 'optional' });
    const unique = new Map(fields.map((f) => [f.key, f]));
    fields = [...unique.values()];
    project = { id: `p${seed}`, title: pipeText(rand), templateId: kind, fields, createdAt: '', updatedAt: '' };
  }

  const samples = Array.from({ length: 1 + Math.floor(rand() * 4) }, (_, i) => {
    /** @type {Record<string, string>} */
    const metadata = {};
    for (const field of fields) if (rand() < 0.85) metadata[field.key] = fieldValue(rand, field);
    metadata[`removed${pipeText(rand)}`] = pipeText(rand);
    const hasFix = rand() < 0.7;
    return {
      id: `s${seed}-${i}`,
      projectId: project.id,
      sampleId: pipeText(rand),
      scannedAt: rand() < 0.5 ? '2026-06-12T09:14' : pipeText(rand),
      latitude: hasFix ? 44.5 : null,
      longitude: hasFix ? -76.3 : null,
      gpsAccuracy: rand() < 0.5 ? 4.8 : /** @type {number} */ (/** @type {unknown} */ (pipeText(rand))),
      metadata,
      photoFilename: rand() < 0.5 ? pipeText(rand) : null,
      editLog: [
        { at: pipeText(rand), field: pick(rand, [...Object.keys(metadata), 'sampleId', pipeText(rand)]), from: pipeText(rand), to: pipeText(rand) },
      ],
      createdAt: '',
      updatedAt: '',
    };
  });
  return { project, samples };
}

/**
 * Checks the reserved pipe rule on one export table.
 *
 * @param {string[]} columns - Column names.
 * @param {string[][]} rows - Cell text per row.
 * @returns {number} The number of misc_param separators seen.
 * @throws {Error} Through expect() when a cell breaks the rule.
 */
function checkTable(columns, rows) {
  for (const name of columns) expect(name).not.toMatch(ANY_PIPE);
  const miscIndex = columns.indexOf('misc_param');
  expect(miscIndex).toBeGreaterThanOrEqual(0);
  let separators = 0;
  for (const row of rows) {
    row.forEach((cell, i) => {
      const text = cell == null ? '' : String(cell);
      if (i !== miscIndex) {
        expect(text, `column ${columns[i]}`).not.toMatch(ANY_PIPE);
        return;
      }
      if (text === '') return;
      const entries = text.split(MISC_PARAM_ENTRY_SEPARATOR);
      separators += entries.length - 1;
      for (const entry of entries) {
        expect(entry, 'misc_param entry').not.toMatch(ANY_PIPE);
        expect(entry, 'misc_param entry has name;value').toContain(';');
      }
    });
  }
  return separators;
}

/**
 * Counts the occurrences of a character in a string.
 *
 * @param {string} text - Text to search.
 * @param {string} char - One character.
 * @returns {number} How many times it occurs.
 */
function countChar(text, char) {
  return text.split(char).length - 1;
}

describe('reserved pipe rule in exports (property test)', () => {
  it(`CSV: in ${RUNS} random projects the only "|" are misc_param separators`, () => {
    for (let seed = 1; seed <= RUNS; seed += 1) {
      const { project, samples } = randomProject(seed);
      const csv = generateCSV(project, samples);
      const parsed = Papa.parse(csv, { skipEmptyLines: true });
      expect(parsed.errors).toEqual([]);
      const [columns, ...rows] = /** @type {string[][]} */ (parsed.data);
      expect(rows).toHaveLength(samples.length);
      const separators = checkTable(columns, rows);
      expect(countChar(csv, '|'), `seed ${seed}: every "|" in the file is a separator`).toBe(separators);
      expect(countChar(csv, '｜')).toBe(0);
    }
  });

  it(`SQLite: in ${RUNS} random projects the only "|" are misc_param separators`, async () => {
    const SQL = await initSqlJs({ locateFile: locateSqlWasm });
    for (let seed = 1; seed <= RUNS; seed += 1) {
      const { project, samples } = randomProject(seed);
      const db = new SQL.Database(await generateSQLite(project, samples, locateSqlWasm));
      try {
        const [result] = db.exec('SELECT * FROM samples');
        const separators = checkTable(result.columns, result.values.map((r) => r.map((v) => (v == null ? '' : String(v)))));
        const all = result.values.flat().map(String).join('');
        expect(countChar(all, '|'), `seed ${seed}`).toBe(separators);
        expect(countChar(all, '｜')).toBe(0);
      } finally {
        db.close();
      }
    }
  });

  it('old data with "|" in two fields of one column exports without "|"', () => {
    const project = {
      id: 'p', title: 'T', templateId: 'aquatic', createdAt: '', updatedAt: '',
      fields: [
        { key: 'samplers', label: 'Sampler(s)', type: 'text', status: 'optional' },
        { key: 'collectors', label: 'Collector(s)', type: 'text', status: 'optional' },
      ],
    };
    const sample = {
      id: 's', projectId: 'p', sampleId: 'S|1', scannedAt: '2026-06-12T09:14', latitude: null, longitude: null,
      gpsAccuracy: null, metadata: { samplers: 'LS|AT', collectors: 'JB' }, photoFilename: null, editLog: [], createdAt: '', updatedAt: '',
    };
    const [, row] = Papa.parse(generateCSV(project, [sample]), { skipEmptyLines: true }).data;
    expect(row[0]).toBe('S/1');
    expect(row).toContain('LS/AT; JB');
  });
});
