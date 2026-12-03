// tests/backup.test.js
// The backup file format: building it, and checking a picked file before any write.
import { describe, it, expect } from 'vitest';
import {
  BACKUP_FORMAT, BACKUP_VERSION, BackupFileError,
  backupFileName, buildBackup, parseBackupFile, restoreSummary,
} from '../js/backup.js';
import { projectSchema } from '../js/field-model.js';
import { templateToJSON } from '../js/template-share.js';

const T1 = '2026-06-01T10:00:00.000Z';
const T2 = '2026-06-02T10:00:00.000Z';

/**
 * Builds a v2 project record.
 *
 * @param {string} id - Project id.
 * @param {Record<string, unknown>} [overrides] - Properties to replace.
 * @returns {Record<string, unknown>} The project record.
 */
function v2Project(id, overrides = {}) {
  return {
    id,
    title: `Lake ${id}`,
    templateId: 'custom',
    fields: [{ key: 'ph', label: 'pH', type: 'number', status: 'optional' }],
    createdAt: T1,
    updatedAt: T1,
    ...overrides,
  };
}

/**
 * Builds a sample record.
 *
 * @param {string} id - Sample record id.
 * @param {string} projectId - Parent project id.
 * @param {Record<string, unknown>} [overrides] - Properties to replace.
 * @returns {Record<string, unknown>} The sample record.
 */
function sample(id, projectId, overrides = {}) {
  return {
    id,
    projectId,
    sampleId: `S-${id}`,
    scannedAt: '2026-06-01T09:00',
    scannedAtOffset: '-04:00',
    latitude: 44.5,
    longitude: -76.3,
    gpsAccuracy: 4.8,
    metadata: { ph: '7.4' },
    photoFilename: null,
    editLog: [],
    createdAt: T1,
    updatedAt: T1,
    ...overrides,
  };
}

/** A v1 project: content string only, as the first app version stored it. */
const V1_PROJECT = { id: 'v1', content: 'Old Creek\nSite\n[checkbox]Gloves', createdAt: T1, updatedAt: T1 };

/**
 * Serializes a backup object as file text.
 *
 * @param {Record<string, unknown>} overrides - Header or record properties to replace.
 * @returns {string} JSON text.
 */
function backupText(overrides = {}) {
  return JSON.stringify({
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    createdAt: T2,
    projects: [v2Project('p1')],
    samples: [sample('s1', 'p1')],
    ...overrides,
  });
}

/**
 * Runs parseBackupFile and returns the error it throws.
 *
 * @param {string} text - File text.
 * @returns {unknown} The thrown error.
 */
function rejection(text) {
  try {
    parseBackupFile(text);
  } catch (err) {
    return err;
  }
  throw new Error('parseBackupFile accepted the file');
}

describe('backupFileName', () => {
  it('names the file after the local date and time, to the second', () => {
    expect(backupFileName(new Date(2026, 11, 3, 14, 15, 2))).toBe('eDNALite-backup-2026-12-03-141502.json');
  });

  it('pads month, day, hours, minutes, and seconds', () => {
    expect(backupFileName(new Date(2027, 0, 5, 9, 4, 7))).toBe('eDNALite-backup-2027-01-05-090407.json');
  });

  it('gives a second backup on the same day another name, so Chrome never asks "Download file again?" (#42)', () => {
    const first = backupFileName(new Date(2026, 11, 3, 14, 15, 2));
    expect(backupFileName(new Date(2026, 11, 3, 14, 15, 3))).not.toBe(first);
  });
});

describe('buildBackup', () => {
  const records = {
    projects: [v2Project('p1'), V1_PROJECT],
    samples: [sample('s1', 'p1', { photoFilename: 'Lake_S-1.jpg' }), sample('s2', 'v1', { metadata: { Site: 'A' } })],
  };

  it('writes a format and version header and every record', () => {
    const backup = buildBackup(records, new Date(2026, 11, 3));
    const data = JSON.parse(backup.text);
    expect(data.format).toBe('ednalite-backup');
    expect(data.version).toBe(1);
    expect(typeof data.createdAt).toBe('string');
    expect(data.projects).toEqual(records.projects);
    expect(data.samples).toEqual(records.samples);
  });

  it('counts what it holds and leaves the file name to each save (#42)', () => {
    const backup = buildBackup(records, new Date(2026, 11, 3));
    expect(backup).not.toHaveProperty('fileName');
    expect(backup.projectCount).toBe(2);
    expect(backup.sampleCount).toBe(2);
  });

  it('counts the photos left out: samples that name a photo file', () => {
    expect(buildBackup(records, new Date()).photosLeftOut).toBe(1);
    expect(buildBackup({ projects: [V1_PROJECT], samples: [] }, new Date()).photosLeftOut).toBe(0);
  });
});

describe('parseBackupFile', () => {
  it('reads back exactly what buildBackup wrote (round trip)', () => {
    const records = {
      projects: [v2Project('p1'), V1_PROJECT],
      samples: [sample('s1', 'p1'), sample('s2', 'v1', { metadata: { Site: 'A', Gloves: 'true' }, latitude: null, longitude: null, gpsAccuracy: null })],
    };
    expect(parseBackupFile(buildBackup(records, new Date()).text)).toEqual(records);
  });

  it('keeps a v1 project as it is, and projectSchema reads it', () => {
    const { projects } = parseBackupFile(backupText({ projects: [V1_PROJECT], samples: [] }));
    expect(projects[0]).toEqual(V1_PROJECT);
    expect(projectSchema(projects[0])).toEqual({
      title: 'Old Creek',
      templateId: null,
      fields: [
        { key: 'Site', label: 'Site', type: 'text', status: 'optional' },
        { key: 'Gloves', label: 'Gloves', type: 'checkbox', status: 'optional' },
      ],
    });
  });

  it('keeps samples saved by older versions (no editLog, no offset)', () => {
    const old = sample('s1', 'p1');
    delete old.editLog;
    delete old.scannedAtOffset;
    const { samples } = parseBackupFile(backupText({ samples: [old] }));
    expect(samples[0]).toEqual(old);
  });

  it('writes every reserved pipe as "/", in values and keys, at any depth', () => {
    const text = backupText({
      projects: [v2Project('p1', { title: 'Lake | North', fields: [{ key: 'a|b', label: 'A ｜ B', type: 'choice', status: 'optional', options: ['x|y'] }] })],
      samples: [sample('s1', 'p1', { sampleId: 'S|1', metadata: { 'a|b': 'x|y' }, editLog: [{ at: T2, field: 'A|B', from: '1|2', to: '3' }] })],
    });
    const { projects, samples } = parseBackupFile(text);
    expect(projects[0].title).toBe('Lake / North');
    expect(projects[0].fields[0]).toMatchObject({ key: 'a/b', label: 'A / B', options: ['x/y'] });
    expect(samples[0].sampleId).toBe('S/1');
    expect(samples[0].metadata).toEqual({ 'a/b': 'x/y' });
    expect(samples[0].editLog[0]).toEqual({ at: T2, field: 'A/B', from: '1/2', to: '3' });
    expect(JSON.stringify({ projects, samples })).not.toMatch(/[|｜]/);
  });

  describe('rejects a file that is not an eDNALite backup', () => {
    it.each([
      ['text that is not JSON', 'hello'],
      ['a half-written file', backupText().slice(0, 60)],
      ['an empty file', ''],
      ['a JSON list', '[1, 2]'],
      ['JSON null', 'null'],
      ['some other JSON', '{"hello": 1}'],
      ['a template file', templateToJSON({ title: 'Lake', templateId: 'custom', fields: [] })],
    ])('%s', (_name, text) => {
      const err = rejection(text);
      expect(err).toBeInstanceOf(BackupFileError);
      expect(err.message).toMatch(/not an eDNALite backup file/);
      expect(err.message).toMatch(/Back up all data/);
    });
  });

  it('asks for an app update when the backup is from a newer version', () => {
    const err = rejection(backupText({ version: BACKUP_VERSION + 1 }));
    expect(err).toBeInstanceOf(BackupFileError);
    expect(err.message).toMatch(/newer version of eDNALite/);
    expect(err.message).toMatch(/reload/i);
  });

  describe('rejects a damaged backup, and says nothing was changed', () => {
    it.each([
      ['no project list', { projects: undefined }],
      ['no sample list', { samples: 'none' }],
      ['no projects at all', { projects: [], samples: [] }],
      ['a project that is not an object', { projects: ['p1'] }],
      ['a project without an id', { projects: [v2Project('')] }],
      ['a project with no title or fields', { projects: [{ id: 'p1', createdAt: T1, updatedAt: T1 }] }],
      ['a project with a bad updatedAt', { projects: [v2Project('p1', { updatedAt: 'yesterday' })] }],
      ['a project with a bad field', { projects: [v2Project('p1', { fields: [{ key: 'ph', label: 'pH', type: 'color', status: 'optional' }] })] }],
      ['a project field with an unstorable key', { projects: [v2Project('p1', { fields: [{ key: '__proto__', label: 'x', type: 'text', status: 'optional' }] })] }],
      ['two projects with one id', { projects: [v2Project('p1'), v2Project('p1')] }],
      ['a sample of a project not in the file', { samples: [sample('s1', 'p9')] }],
      ['a sample without a sample ID', { samples: [sample('s1', 'p1', { sampleId: 7 })] }],
      ['a sample with text coordinates', { samples: [sample('s1', 'p1', { latitude: '44.5' })] }],
      ['a sample with list metadata', { samples: [sample('s1', 'p1', { metadata: ['7.4'] })] }],
      ['a sample with an object metadata value', { samples: [sample('s1', 'p1', { metadata: { ph: { v: 1 } } })] }],
      ['a sample with a bad edit history', { samples: [sample('s1', 'p1', { editLog: 'none' })] }],
      ['a sample with a bad photo name', { samples: [sample('s1', 'p1', { photoFilename: 5 })] }],
      ['two samples with one id', { samples: [sample('s1', 'p1'), sample('s1', 'p1')] }],
    ])('%s', (_name, overrides) => {
      const err = rejection(backupText(overrides));
      expect(err).toBeInstanceOf(BackupFileError);
      expect(err.message).toMatch(/damaged/);
      expect(err.message).toMatch(/Nothing was changed/);
    });
  });

  it('rejects metadata stored under an unstorable key', () => {
    const text = backupText().replace('"metadata":{"ph":"7.4"}', '"metadata":{"__proto__":"x"}');
    expect(rejection(text)).toBeInstanceOf(BackupFileError);
  });
});

describe('restoreSummary', () => {
  it('reads like the issue: counts, then new, replaced, already here', () => {
    expect(restoreSummary({ projects: 12, samples: 340 }, { added: 3, replaced: 0, unchanged: 337 }))
      .toBe('12 projects, 340 samples: 3 new, 0 replaced, 337 already here.');
  });

  it('uses the singular for one', () => {
    expect(restoreSummary({ projects: 1, samples: 1 }, { added: 2, replaced: 0, unchanged: 0 }))
      .toBe('1 project, 1 sample: 2 new, 0 replaced, 0 already here.');
  });
});
