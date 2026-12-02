// Keeps js/templates.js in sync with docs/eDNALite_Templates.md (the source of truth).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PRESETS } from '../js/templates.js';
import { BUILTIN_FIELDS } from '../js/field-model.js';
import { fieldExport } from '../js/export-terms.js';
import {
  ENV_BROAD_SCALE_OPTIONS, ENV_LOCAL_SCALE_OPTIONS, STORAGE_SOLUTIONS, STORAGE_TEMPERATURES, STORAGE_DEVICES,
} from '../js/vocabularies.js';

const DOC = readFileSync(resolve(__dirname, '../docs/eDNALite_Templates.md'), 'utf8');

/** Terms the app used before that do not exist in MIxS v7.0.1 (docs/term-verification.md). */
const RETIRED_TERMS = [
  'samp_collect_by', 'samp_mat_type', 'host_sci_name', 'coord_uncert',
  'associated_media', 'filter_material', 'decimalLatitude', 'decimalLongitude', 'geodeticDatum',
];

/**
 * Reads a term cell of the document: backticks removed, "-" for no term.
 *
 * @param {string} cell - Cell text, e.g. "`size_frac` / `misc_param`" or "-".
 * @returns {string} The terms as code stores them, e.g. "size_frac / misc_param"; '' for "-".
 */
function termCell(cell) {
  return cell === '-' ? '' : cell.replace(/`/g, '');
}

/**
 * Parses one markdown table (the section starting at `heading`) into rows.
 *
 * @param {string} heading - Text that starts the table's "### " heading.
 * @returns {{ label: string, dataType: string, status: string, vocab: string[], dwc: string, mixs: string }[]} One entry per field row.
 */
function docRows(heading) {
  const section = DOC.split('### ').find((s) => s.startsWith(heading));
  return section.split('\n')
    .filter((line) => line.startsWith('| **'))
    .map((line) => {
      const cells = line.split('|').slice(1, -1).map((c) => c.trim());
      return {
        label: cells[0].replace(/\*\*/g, ''),
        dataType: cells[1],
        status: cells[2],
        vocab: [...cells[5].matchAll(/`([^`]+)`/g)].map((m) => m[1]),
        dwc: termCell(cells[3]),
        mixs: termCell(cells[4]),
      };
    });
}

/**
 * Maps a doc Status cell to the field status used in code.
 *
 * @param {string} status - e.g. "Required", "Required (QA/QC)", "Optional".
 * @returns {'required'|'qaqc'|'optional'} The code status.
 */
function codeStatus(status) {
  if (status.includes('QA/QC')) return 'qaqc';
  return status.startsWith('Required') ? 'required' : 'optional';
}

const builtinLabels = new Set([...BUILTIN_FIELDS.map((f) => f.label), 'Specimen / Site Photo']);

for (const [id, heading] of [['aquatic', 'Table A'], ['organismal', 'Table B']]) {
  describe(`PRESETS.${id} matches ${heading} in docs/eDNALite_Templates.md`, () => {
    const preset = PRESETS[id];
    const rows = docRows(heading).filter((r) => !builtinLabels.has(r.label));

    it('has one field per non-locked row, in document order', () => {
      expect(preset.fields.map((f) => f.label)).toEqual(rows.map((r) => r.label));
    });

    it('matches each row status', () => {
      for (const row of rows) {
        const field = preset.fields.find((f) => f.label === row.label);
        expect([row.label, field.status]).toEqual([row.label, codeStatus(row.status)]);
      }
    });

    it('offers the documented choices for controlled vocabulary rows', () => {
      for (const row of rows.filter((r) => r.dataType === 'Controlled Vocabulary')) {
        const field = preset.fields.find((f) => f.label === row.label);
        expect([row.label, field.type, field.options]).toEqual([row.label, 'choice', row.vocab]);
      }
    });

    it('uses checkboxes for boolean rows and number inputs for numeric rows', () => {
      for (const row of rows) {
        const field = preset.fields.find((f) => f.label === row.label);
        if (row.dataType.startsWith('Boolean')) expect([row.label, field.type]).toEqual([row.label, 'checkbox']);
        if (row.dataType === 'Numeric') expect([row.label, field.type]).toEqual([row.label, 'number']);
      }
    });

    it('gives every field a unique, stable snake_case key', () => {
      const keys = preset.fields.map((f) => f.key);
      expect(new Set(keys).size).toBe(keys.length);
      keys.forEach((k) => expect(k).toMatch(/^[a-z][a-z0-9_]*$/));
    });

    it('records the DwC and MIxS terms from the document', () => {
      for (const row of rows) {
        const field = preset.fields.find((f) => f.label === row.label);
        expect([row.label, field.dwc ?? '', field.mixs ?? '']).toEqual([row.label, row.dwc, row.mixs]);
      }
    });

    it('names every column the export writes for a field in its terms', () => {
      for (const f of preset.fields) {
        const terms = `${f.dwc ?? ''} / ${f.mixs ?? ''}`.split(' / ');
        const { columns } = fieldExport(f, true);
        columns.forEach((c) => expect([f.key, terms]).toEqual([f.key, expect.arrayContaining([c])]));
        if (columns.length === 0 && f.key !== 'sample_type') expect([f.key, f.mixs]).toEqual([f.key, 'misc_param']);
      }
    });

    it('uses no term that is missing from MIxS v7.0.1', () => {
      const terms = preset.fields.flatMap((f) => (f.mixs ?? '').split(' / '));
      RETIRED_TERMS.forEach((t) => expect(terms).not.toContain(t));
    });

    it('checks the location format and offers the verified ENVO and storage lists', () => {
      const byKey = Object.fromEntries(preset.fields.map((f) => [f.key, f]));
      expect(byKey.site_name.format).toBe('geo_loc_name');
      expect(byKey.env_broad_scale.options).toEqual([...ENV_BROAD_SCALE_OPTIONS]);
      expect(byKey.env_local_scale.options).toEqual([...ENV_LOCAL_SCALE_OPTIONS]);
      expect(byKey.samp_store_sol.options).toEqual([...STORAGE_SOLUTIONS]);
      expect(byKey.samp_store_temp.options).toEqual(Object.keys(STORAGE_TEMPERATURES));
      expect(byKey.samp_stor_device.options).toEqual([...STORAGE_DEVICES]);
    });
  });
}

describe('docs/eDNALite_Templates.md wording', () => {
  it('names MIxS v7.0.1 and FAIRe, not MIxS v6.0 or FAIReDNA', () => {
    expect(DOC).toMatch(/MIxS v7\.0\.1/);
    expect(DOC).not.toMatch(/FAIReDNA|MIxS v6/);
  });
});

describe('BUILTIN_FIELDS terms', () => {
  it('use no term that is missing from MIxS v7.0.1', () => {
    BUILTIN_FIELDS.forEach((f) => expect(RETIRED_TERMS).not.toContain(f.mixs));
  });
});
